'use strict';
/**
 * commands.js  —  ADD YOUR OWN COMMANDS HERE  (group commands are in groupcmds.js)
 *
 * Each command is an object:
 *   name       command word (without prefix)
 *   aliases    other words that run the same command (optional)
 *   category   'general' (default) | 'group' | 'owner'  -> section of the menu
 *   hidden     true = not listed in the menu (optional)
 *   platforms  ['whatsapp'] or ['telegram'] = only on that platform (optional, default: both)
 *   ownerOnly  true = only the owner (clone.js / Telegram owner id) can use it (optional)
 *   selfOnly   true = only the account holder (the linked WhatsApp number) can use it (optional)
 *   group      true = only works inside a group (optional)
 *   admin      true = only group admins (and the account holder) can use it (optional)
 *   botAdmin   true = the bot's own account must be admin of the group (optional)
 *   run(ctx)   the code. ctx has: sock, m, jid, number, sender, isSelf, isOwner, isGroup,
 *              platform ('whatsapp' | 'telegram'), lang, prefix, args, text, contextInfo, mentions,
 *              t(key, vars)  translated text from i18n.js,
 *              reply(text), replyLogo(caption), replyVideo(caption),
 *              replyMentions(text, jids), send(content), getMeta(), withFooter(text)
 *              (+ meta, senderIsAdmin, botIsAdmin when admin/botAdmin is set)
 *
 * The menu only lists the command names (no descriptions), so a new command appears there by itself.
 *
 * Example of a new command:
 *
 *   add({
 *       name: 'hello',
 *       run: (ctx) => ctx.reply('Hello! 👋'),
 *   });
 *
 * Texts that should be translated go in i18n.js and are used with ctx.t('your.key').
 * IMPORTANT: a reply must never start with the command prefix (it would be seen as a command again).
 */
const site = require('./site');
const ui = require('./ui');
const store = require('./store');
const registry = require('./registry');

const { add } = registry;
const i18n = site.i18n;

const startedAt = Date.now();
function formatUptime(ms, t) {
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const parts = [];
    if (d) parts.push(d + ' ' + t('time.d'));
    if (h || d) parts.push(h + ' ' + t('time.h'));
    parts.push(m + ' ' + t('time.m'));
    return parts.join(' ');
}

// sections of the menu, in this order
const CATS = [
    { key: 'general', aliases: ['general', 'jeneral', 'main'] },
    { key: 'group', aliases: ['group', 'gwoup', 'grup', 'groupe'] },
    { key: 'owner', aliases: ['owner', 'pwopriyete', 'pwopriyetè'] },
];

// ------------------------------------------------------------------ commands

add({
    name: 'menu',
    aliases: ['help', 'aide'],
    run: async (ctx) => {
        const p = ctx.prefix;
        const wanted = String(ctx.args[0] || '').toLowerCase();
        const cat = wanted ? CATS.find((c) => c.aliases.includes(wanted)) : null;
        if (wanted && !cat) return ctx.reply(ui.info(ctx.t('menu.unknown', { p })));

        const visible = registry.list.filter((c) => !c.hidden && (!c.platforms || c.platforms.includes(ctx.platform)));
        // only the command names are listed
        const sections = (cat ? [cat] : CATS)
            .map((c) => {
                const rows = visible.filter((x) => x.category === c.key).map((x) => `➜ ${p}${x.name}`);
                return rows.length ? ui.section(ctx.t('cat.' + c.key), rows) : null;
            })
            .filter(Boolean)
            .join('\n\n');

        const header = ui.panel(`✦ ${site.bot.botName} ✦`, [
            ...(site.bot.ownerNumber ? [`👑 ${ctx.t('menu.owner')} : ${site.bot.ownerNumber}`] : []),
            `⚙️ ${ctx.t('menu.prefix')} : ${p}`,
            `⏱️ ${ctx.t('menu.uptime')} : ${formatUptime(Date.now() - startedAt, ctx.t)}`,
            `📚 ${ctx.t('menu.count')} : ${visible.length}`,
        ]);
        await ctx.replyLogo(header);
        await ctx.reply(ctx.withFooter(sections));
    },
});

// Telegram: /start
add({
    name: 'start',
    hidden: true,
    platforms: ['telegram'],
    run: async (ctx) => {
        const user = (ctx.m && ctx.m.pushName) || '';
        await ctx.reply(ctx.withFooter(ctx.t('tg.start', { user, p: ctx.prefix })));
    },
});

add({
    name: 'ping',
    run: async (ctx) => {
        const sentAt = Number(ctx.m.messageTimestamp) * 1000;
        const ms = sentAt ? Math.max(0, Date.now() - sentAt) : 0;
        await ctx.replyVideo(`🏓 Pong ! ${ms} ms`);
    },
});

add({
    name: 'alive',
    run: async (ctx) => {
        const caption = ui.panel(ctx.t('alive.title'), [
            ctx.t('alive.line'),
            ctx.t('alive.uptime', { v: formatUptime(Date.now() - startedAt, ctx.t) }),
            ctx.t('alive.hint', { p: ctx.prefix }),
        ]);
        await ctx.replyVideo(ctx.withFooter(caption));
    },
});

add({
    name: 'runtime',
    aliases: ['uptime'],
    run: (ctx) => ctx.reply(ctx.t('runtime.msg', { v: formatUptime(Date.now() - startedAt, ctx.t) })),
});

add({
    name: 'owner',
    aliases: ['creator', 'pwopriyetè'],
    run: async (ctx) => {
        if (!site.bot.ownerDigits) return ctx.reply(ctx.t('owner.none'));
        const name = site.bot.ownerName;
        const vcard =
            'BEGIN:VCARD\nVERSION:3.0\n' +
            `FN:${name}\n` +
            `TEL;type=CELL;type=VOICE;waid=${site.bot.ownerDigits}:${site.bot.ownerNumber}\n` +
            'END:VCARD';
        await ctx.send({ contacts: { displayName: name, contacts: [{ vcard }] } }, true);
        await ctx.reply(ctx.withFooter(ui.panel(ctx.t('owner.title'), [`📛 ${name}`, `📞 ${site.bot.ownerNumber}`])));
    },
});

add({
    name: 'group',
    aliases: ['gwoup', 'grup'],
    run: async (ctx) => {
        const footer = site.bot.footer(ctx.lang, ctx.platform);
        await ctx.reply(footer || ctx.t('group.none'));
    },
});

add({
    name: 'lang',
    aliases: ['language', 'lan'],
    admin: true, // in a group only admins can change the language (private chats: anybody)
    run: async (ctx) => {
        const list = i18n.LANGS.map((l) => `${l} = ${i18n.LANG_NAMES[l] || l}`).join(', ');
        const arg = String(ctx.args[0] || '').trim();
        if (!arg) {
            return ctx.reply(ctx.t('lang.current', { lang: `${ctx.lang} (${i18n.LANG_NAMES[ctx.lang] || ctx.lang})`, list, p: ctx.prefix }));
        }
        const code = i18n.normalize(arg);
        if (!code) return ctx.reply(ctx.t('lang.invalid', { list }));
        store.setGroup(ctx.number, ctx.jid, { lang: code });
        if (ctx.isSelf) store.setGroup(ctx.number, '_bot', { lang: code }); // the account holder sets the language of the whole bot
        await ctx.send({ text: site.bot.t(code, 'lang.set', { lang: i18n.LANG_NAMES[code] || code }) }, true);
    },
});

add({
    name: 'id',
    run: (ctx) => ctx.reply(ctx.t('id.msg', { user: ctx.sender || '—', chat: ctx.jid.split('@')[0], platform: ctx.platform })),
});

add({
    name: 'logout',
    aliases: ['dekonekte'],
    selfOnly: true,
    platforms: ['whatsapp'],
    run: async (ctx) => {
        const manager = require('./manager'); // loaded here to avoid a circular require
        await ctx.reply(ctx.t('logout.msg'));
        setTimeout(() => manager.stop(ctx.number, { logout: true }).catch(() => {}), 1500);
    },
});

add({
    name: 'users',
    category: 'owner',
    ownerOnly: true,
    run: (ctx) => {
        const manager = require('./manager');
        const c = manager.count();
        let text = ctx.t('users.msg', { c: c.connected, total: c.total, max: site.bot.maxSessions });
        if (site.telegram.enabled) text += ctx.t('users.tg', { state: ctx.t(site.telegram.username ? 'users.on' : 'users.off') });
        return ctx.reply(text);
    },
});

// group administration commands (promote, kick, tagall, antilink ...)
require('./groupcmds');
// extra commands: .vv .ban .unban .checkban .fakechat .pays .hommiegpt
require('./extracmds');

module.exports = { get: registry.get, list: registry.list, add };
