'use strict';
/**
 * groupcmds.js — group administration commands (WhatsApp AND Telegram).
 *
 * Flags understood by handler.js (see commands.js for the full list):
 *   group      only inside a group
 *   admin      the sender must be a group admin (or the account holder)
 *   botAdmin   the bot's own account must be admin of the group
 *
 * ctx also provides here: ctx.meta (group metadata), ctx.botIsAdmin, ctx.getMeta(),
 * ctx.send(content), ctx.replyMentions(text, jids), ctx.t(key, vars).
 * All texts are in i18n.js.
 */
const { add } = require('./registry');
const store = require('./store');
const ui = require('./ui');
const G = require('./group');
const guards = require('./guards');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KICK_BATCH = 5;
const KICK_DELAY = process.env.KICK_DELAY_MS !== undefined ? Number(process.env.KICK_DELAY_MS) : 2000; // pause between batches (anti-ban)
const KICK_MAX = 200; // per run

const GROUP = { category: 'group', group: true };
const ADMIN = { ...GROUP, admin: true };
const ADMIN_BOT = { ...GROUP, admin: true, botAdmin: true };

const tagIds = (list) => list.map((id) => G.tag(id)).join(', ');
const idsOf = (list) => list.map((p) => p.id);
const yes = (a) => ['confirm', 'confirme', 'konfime', 'yes', 'wi'].includes(String(a || '').toLowerCase());

/** apply a participants action; returns which ids worked and which did not */
async function applyUpdate(ctx, idList, action) {
    const res = await ctx.sock.groupParticipantsUpdate(ctx.jid, idList, action);
    G.invalidate(ctx.sock, ctx.jid);
    const failed = new Set();
    for (const r of Array.isArray(res) ? res : []) {
        if (r && r.jid && String(r.status) !== '200') failed.add(G.strip(r.jid));
    }
    return {
        okIds: idList.filter((id) => !failed.has(G.strip(id))),
        failIds: idList.filter((id) => failed.has(G.strip(id))),
    };
}

const usage = (ctx, cmd) => ctx.reply(ui.info(ctx.t('usage.target', { p: ctx.prefix, cmd })));
const missingLine = (ctx, n) => ctx.t('who.missing', { n });

// ====================================================================== members

add({
    ...ADMIN_BOT,
    name: 'promote',
    aliases: ['pwomote'],
    run: async (ctx) => {
        const { found, missing } = G.resolveTargets(ctx.meta, G.targetJids(ctx));
        if (!found.length && !missing.length) return usage(ctx, 'promote');
        const already = found.filter(G.isAdmin);
        const todo = found.filter((p) => !G.isAdmin(p));
        const lines = [];
        const mentions = [];
        if (todo.length) {
            const r = await applyUpdate(ctx, idsOf(todo), 'promote');
            if (r.okIds.length) { lines.push(ctx.t('promote.done', { who: tagIds(r.okIds) })); mentions.push(...r.okIds); }
            if (r.failIds.length) { lines.push(ctx.t('promote.fail', { who: tagIds(r.failIds) })); mentions.push(...r.failIds); }
        }
        if (already.length) { lines.push(ctx.t('promote.already', { who: tagIds(idsOf(already)) })); mentions.push(...idsOf(already)); }
        if (missing.length) lines.push(missingLine(ctx, missing.length));
        await ctx.replyMentions(lines.join('\n'), mentions);
    },
});

add({
    ...ADMIN_BOT,
    name: 'demote',
    aliases: ['retrograde'],
    run: async (ctx) => {
        const { found, missing } = G.resolveTargets(ctx.meta, G.targetJids(ctx));
        if (!found.length && !missing.length) return usage(ctx, 'demote');
        const supers = found.filter(G.isSuper);
        const notAdmin = found.filter((p) => !G.isAdmin(p));
        const todo = found.filter((p) => G.isAdmin(p) && !G.isSuper(p));
        const lines = [];
        const mentions = [];
        if (todo.length) {
            const r = await applyUpdate(ctx, idsOf(todo), 'demote');
            if (r.okIds.length) { lines.push(ctx.t('demote.done', { who: tagIds(r.okIds) })); mentions.push(...r.okIds); }
            if (r.failIds.length) { lines.push(ctx.t('demote.fail', { who: tagIds(r.failIds) })); mentions.push(...r.failIds); }
        }
        if (supers.length) { lines.push(ctx.t('demote.super', { who: tagIds(idsOf(supers)) })); mentions.push(...idsOf(supers)); }
        if (notAdmin.length) { lines.push(ctx.t('demote.notadmin', { who: tagIds(idsOf(notAdmin)) })); mentions.push(...idsOf(notAdmin)); }
        if (missing.length) lines.push(missingLine(ctx, missing.length));
        await ctx.replyMentions(lines.join('\n'), mentions);
    },
});

add({
    ...ADMIN_BOT,
    name: 'kick',
    aliases: ['remove', 'retire'],
    run: async (ctx) => {
        const { found, missing } = G.resolveTargets(ctx.meta, G.targetJids(ctx));
        if (!found.length && !missing.length) return usage(ctx, 'kick');
        const guarded = found.filter((p) => G.isSuper(p) || G.isBot(ctx.sock, p));
        const todo = found.filter((p) => !guarded.includes(p));
        const lines = [];
        const mentions = [];
        if (todo.length) {
            const r = await applyUpdate(ctx, idsOf(todo), 'remove');
            if (r.okIds.length) { lines.push(ctx.t('kick.done', { who: tagIds(r.okIds) })); mentions.push(...r.okIds); }
            if (r.failIds.length) { lines.push(ctx.t('kick.fail', { who: tagIds(r.failIds) })); mentions.push(...r.failIds); }
        }
        if (guarded.length) lines.push(ctx.t('kick.guard'));
        if (missing.length) lines.push(missingLine(ctx, missing.length));
        await ctx.replyMentions(lines.join('\n'), mentions);
    },
});

const kickRunning = new Set();
add({
    ...ADMIN_BOT,
    name: 'kickall',
    aliases: ['removeall'],
    run: async (ctx) => {
        const key = ctx.number + ':' + ctx.jid;
        if (kickRunning.has(key)) return ctx.reply(ctx.t('kickall.running'));
        const victims = ctx.meta.participants.filter((p) => !G.isAdmin(p) && !G.isBot(ctx.sock, p));
        if (!victims.length) return ctx.reply(ctx.t('kickall.none'));
        if (!yes(ctx.args[0])) {
            return ctx.reply(ctx.t('kickall.confirm', { n: victims.length, p: ctx.prefix }) + (ctx.platform === 'telegram' ? ctx.t('kickall.tg') : ''));
        }
        kickRunning.add(key);
        try {
            const targets = victims.slice(0, KICK_MAX);
            await ctx.reply(ctx.t('kickall.start', { n: targets.length }));
            let removed = 0;
            let failed = 0;
            for (let i = 0; i < targets.length; i += KICK_BATCH) {
                const chunk = targets.slice(i, i + KICK_BATCH).map((p) => p.id);
                try {
                    const r = await applyUpdate(ctx, chunk, 'remove');
                    removed += r.okIds.length;
                    failed += r.failIds.length;
                } catch (e) { failed += chunk.length; }
                if (i + KICK_BATCH < targets.length) await sleep(KICK_DELAY);
            }
            let text = ctx.t('kickall.done', { removed, failed: failed ? ctx.t('kickall.failed', { f: failed }) : '' });
            if (victims.length > KICK_MAX) text += ctx.t('kickall.more', { n: victims.length - KICK_MAX });
            await ctx.reply(text);
        } finally {
            kickRunning.delete(key);
        }
    },
});

// ====================================================================== open / close

const muteTimers = new Map();

add({
    ...ADMIN_BOT,
    name: 'mute',
    aliases: ['close', 'femen'],
    run: async (ctx) => {
        const minutes = Math.min(parseInt(ctx.args[0], 10) || 0, 1440);
        await ctx.sock.groupSettingUpdate(ctx.jid, 'announcement');
        G.invalidate(ctx.sock, ctx.jid);
        const key = ctx.number + ':' + ctx.jid;
        clearTimeout(muteTimers.get(key));
        muteTimers.delete(key);
        if (minutes > 0) {
            const t = setTimeout(async () => {
                muteTimers.delete(key);
                try {
                    await ctx.sock.groupSettingUpdate(ctx.jid, 'not_announcement');
                    G.invalidate(ctx.sock, ctx.jid);
                    await ctx.sock.sendMessage(ctx.jid, { text: ctx.t('mute.reopened') });
                } catch (e) { /* connection closed meanwhile */ }
            }, minutes * 60000);
            if (t.unref) t.unref();
            muteTimers.set(key, t);
            return ctx.reply(ctx.t('mute.timed', { m: minutes }));
        }
        await ctx.reply(ctx.t('mute.done', { p: ctx.prefix }));
    },
});

add({
    ...ADMIN_BOT,
    name: 'unmute',
    aliases: ['open', 'louvri'],
    run: async (ctx) => {
        const key = ctx.number + ':' + ctx.jid;
        clearTimeout(muteTimers.get(key));
        muteTimers.delete(key);
        await ctx.sock.groupSettingUpdate(ctx.jid, 'not_announcement');
        G.invalidate(ctx.sock, ctx.jid);
        await ctx.reply(ctx.t('unmute.done'));
    },
});

// ====================================================================== tagging

add({
    ...ADMIN,
    name: 'tag',
    aliases: ['hidetag', 'htag'],
    run: async (ctx) => {
        const text = ctx.text || G.quotedTextOf(ctx.contextInfo);
        if (!text) return ctx.reply(ui.info(ctx.t('tag.usage', { p: ctx.prefix })));
        await ctx.send({ text, mentions: idsOf(ctx.meta.participants) });
    },
});

add({
    ...ADMIN,
    name: 'tagall',
    aliases: ['everyone', 'all'],
    run: async (ctx) => {
        const members = ctx.meta.participants;
        const note = ctx.text || ctx.t('tagall.default');
        const CHUNK = ctx.chunk;
        for (let i = 0; i < members.length; i += CHUNK) {
            const part = members.slice(i, i + CHUNK);
            const head = i === 0
                ? ui.panel(ctx.t('tagall.title'), [ctx.t(ctx.platform === 'telegram' ? 'tagall.tg' : 'tagall.members', { n: members.length }), `✉️ ${note}`]) + '\n\n'
                : '';
            const text = head + part.map((p) => `➜ ${G.tag(p.id)}`).join('\n');
            await ctx.send({ text, mentions: idsOf(part) }, i === 0);
            if (i + CHUNK < members.length) await sleep(1500);
        }
    },
});

add({
    ...ADMIN,
    name: 'tagadmins',
    run: async (ctx) => {
        const admins = ctx.meta.participants.filter(G.isAdmin);
        const note = ctx.text || ctx.t('tagadmins.default');
        const text = ui.panel(ctx.t('tagadmins.title'), [`✉️ ${note}`]) + '\n\n' + admins.map((p) => `➜ ${G.tag(p.id)}`).join('\n');
        await ctx.send({ text, mentions: idsOf(admins) }, true);
    },
});

add({
    ...GROUP,
    name: 'admins',
    aliases: ['adminlist'],
    run: async (ctx) => {
        const meta = await ctx.getMeta();
        const admins = meta.participants.filter(G.isAdmin);
        const rows = admins.map((p) => `${G.isSuper(p) ? '👑' : '🛡'} ${G.tag(p.id)}`);
        await ctx.replyMentions(ui.panel(ctx.t('admins.title', { n: admins.length }), rows.length ? rows : [ctx.t('admins.none')]), idsOf(admins));
    },
});

// ====================================================================== protections

const MODES = {
    on: 'delete', delete: 'delete', efase: 'delete',
    kick: 'kick', retire: 'kick',
    off: 'off', stop: 'off',
};

add({
    ...ADMIN,
    name: 'antilink',
    run: async (ctx) => {
        const arg = String(ctx.args[0] || '').toLowerCase();
        const cur = store.getGroup(ctx.number, ctx.jid).antilink || { mode: 'off', scope: 'all' };
        const mode = MODES[arg] || null;

        if (!mode) {
            return ctx.reply(ui.panel(ctx.t('antilink.title'), [
                ctx.t('antilink.state', { v: ctx.t('state.' + (cur.mode || 'off')) }),
                ctx.t('antilink.type', { v: ctx.t('scope.' + (cur.scope === 'wa' ? 'wa' : 'all')) }),
                '',
                ctx.t('antilink.u1', { p: ctx.prefix }),
                ctx.t('antilink.u2', { p: ctx.prefix }),
                ctx.t('antilink.u3', { p: ctx.prefix }),
                ctx.t('antilink.u4', { p: ctx.prefix }),
            ]));
        }
        const scope = String(ctx.args[1] || '').toLowerCase() === 'wa' ? 'wa' : 'all';
        store.setGroup(ctx.number, ctx.jid, { antilink: { mode, scope } });
        let text = mode === 'off'
            ? ctx.t('antilink.off')
            : ctx.t('antilink.on', { action: ctx.t('action.' + mode), scope: ctx.t('scope.' + scope) });
        if (mode !== 'off' && !ctx.botIsAdmin) text += '\n' + ui.warn(ctx.t('warn.botNotAdminShort'));
        await ctx.reply(text);
    },
});

add({
    ...ADMIN,
    name: 'antimention',
    aliases: ['antitag'],
    run: async (ctx) => {
        const arg = String(ctx.args[0] || '').toLowerCase();
        const cur = store.getGroup(ctx.number, ctx.jid).antimention || { mode: 'off', limit: guards.DEFAULT_MENTION_LIMIT };
        const mode = MODES[arg] || null;

        if (!mode) {
            return ctx.reply(ui.panel(ctx.t('antimention.title'), [
                ctx.t('antilink.state', { v: ctx.t('state.' + (cur.mode || 'off')) }),
                ctx.t('antimention.limit', { n: cur.limit || guards.DEFAULT_MENTION_LIMIT }),
                ctx.t('antimention.info'),
                '',
                ctx.t('antimention.u1', { p: ctx.prefix }),
                ctx.t('antimention.u2', { p: ctx.prefix }),
                ctx.t('antimention.u3', { p: ctx.prefix }),
                ctx.t('antimention.u4', { p: ctx.prefix }),
            ]));
        }
        const n = parseInt(ctx.args[1], 10);
        const limit = n >= 2 && n <= 100 ? n : (cur.limit || guards.DEFAULT_MENTION_LIMIT);
        store.setGroup(ctx.number, ctx.jid, { antimention: { mode, limit } });
        let text = mode === 'off'
            ? ctx.t('antimention.off')
            : ctx.t('antimention.on', { n: limit, action: ctx.t('action2.' + mode) });
        if (mode !== 'off' && !ctx.botIsAdmin) text += '\n' + ui.warn(ctx.t('warn.botNotAdminShort'));
        await ctx.reply(text);
    },
});

add({
    ...ADMIN,
    name: 'welcome',
    aliases: ['byenveni'],
    run: async (ctx) => {
        const arg = String(ctx.args[0] || '').toLowerCase();
        if (arg !== 'on' && arg !== 'off') {
            const on = !!store.getGroup(ctx.number, ctx.jid).welcome;
            return ctx.reply(ui.info(ctx.t('welcome.status', { v: ctx.t(on ? 'enabled' : 'disabled'), p: ctx.prefix })));
        }
        store.setGroup(ctx.number, ctx.jid, { welcome: arg === 'on' });
        await ctx.reply(ctx.t(arg === 'on' ? 'welcome.on' : 'welcome.off'));
    },
});

// ====================================================================== group settings & info

add({
    ...ADMIN_BOT,
    name: 'link',
    aliases: ['invite', 'gclink'],
    run: async (ctx) => {
        const code = await ctx.sock.groupInviteCode(ctx.jid);
        if (!code) return ctx.reply(ctx.t('link.fail'));
        await ctx.reply(`${ctx.t('link.title')}\n${ctx.inviteUrl(code)}`);
    },
});

add({
    ...ADMIN_BOT,
    name: 'revoke',
    aliases: ['resetlink'],
    run: async (ctx) => {
        const code = await ctx.sock.groupRevokeInvite(ctx.jid);
        if (!code) return ctx.reply(ctx.t('revoke.fail'));
        await ctx.reply(ctx.t('revoke.ok', { url: ctx.inviteUrl(code) }));
    },
});

add({
    ...ADMIN_BOT,
    name: 'setname',
    run: async (ctx) => {
        if (!ctx.text) return ctx.reply(ui.info(ctx.t('setname.usage', { p: ctx.prefix })));
        if (ctx.text.length > 100) return ctx.reply(ctx.t('setname.long'));
        await ctx.sock.groupUpdateSubject(ctx.jid, ctx.text);
        G.invalidate(ctx.sock, ctx.jid);
        await ctx.reply(ctx.t('setname.ok'));
    },
});

add({
    ...ADMIN_BOT,
    name: 'setdesc',
    run: async (ctx) => {
        const text = ctx.text || G.quotedTextOf(ctx.contextInfo);
        if (!text) return ctx.reply(ui.info(ctx.t('setdesc.usage', { p: ctx.prefix })));
        if (text.length > 2000) return ctx.reply(ctx.t('setdesc.long'));
        await ctx.sock.groupUpdateDescription(ctx.jid, text);
        G.invalidate(ctx.sock, ctx.jid);
        await ctx.reply(ctx.t('setdesc.ok'));
    },
});

add({
    ...ADMIN_BOT,
    name: 'del',
    aliases: ['delete', 'efase'],
    run: async (ctx) => {
        const ci = ctx.contextInfo || {};
        if (!ci.stanzaId) return ctx.reply(ui.info(ctx.t('del.usage', { p: ctx.prefix })));
        await ctx.sock.sendMessage(ctx.jid, {
            delete: { remoteJid: ctx.jid, fromMe: false, id: ci.stanzaId, participant: ci.participant },
        });
    },
});

add({
    ...GROUP,
    name: 'groupinfo',
    aliases: ['ginfo', 'infogwoup'],
    run: async (ctx) => {
        const meta = await ctx.getMeta({ fresh: true });
        const s = store.getGroup(ctx.number, ctx.jid);
        const admins = meta.participants.filter(G.isAdmin);
        const owner = meta.ownerPn || meta.owner;
        const created = meta.creation ? new Date(meta.creation * 1000).toISOString().slice(0, 10) : '—';
        const on = (v) => (v && v.mode && v.mode !== 'off' ? `✅ ${v.mode}` : '❌');
        const rows = [
            ctx.t('ginfo.name', { v: meta.subject }),
            ctx.t('ginfo.members', { v: meta.size || meta.participants.length }),
            ctx.t('ginfo.admins', { v: admins.length }),
            owner ? ctx.t('ginfo.creator', { v: G.tag(owner) }) : null,
            meta.creation ? ctx.t('ginfo.created', { v: created }) : null,
            ctx.t('ginfo.msgs', { v: ctx.t(meta.announce ? 'ginfo.msgs.admins' : 'ginfo.msgs.all') }),
            ctx.t('ginfo.antilink', { v: on(s.antilink) }),
            ctx.t('ginfo.antimention', { v: on(s.antimention) }),
            ctx.t('ginfo.welcome', { v: s.welcome ? '✅' : '❌' }),
        ].filter(Boolean);
        let text = ui.panel(ctx.t('ginfo.title'), rows);
        const desc = meta.desc ? String(meta.desc).trim() : '';
        if (desc) text += `\n\n${ctx.t('ginfo.desc')}\n${desc.length > 300 ? desc.slice(0, 300) + '…' : desc}`;
        await ctx.replyMentions(text, owner ? [owner] : []);
    },
});
