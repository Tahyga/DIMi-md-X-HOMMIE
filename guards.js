'use strict';
/**
 * guards.js — things the bot does on its own in groups (no command needed):
 *   - anti-link     delete (and optionally remove) people who post links
 *   - anti-mention  delete (and optionally remove) people who mass-tag or mention the group in a status
 *   - welcome       greet new members / say goodbye
 *
 * All of them only act when the bot is admin, and never touch group admins.
 * Works for WhatsApp and Telegram (the Telegram adapter feeds the same events).
 */
const site = require('./site');
const store = require('./store');
const ui = require('./ui');
const G = require('./group');
const { langOf } = require('./lang');

const LINK_ANY = /(?:https?:\/\/|www\.)\S+|(?:chat\.whatsapp\.com|wa\.me|whatsapp\.com\/channel|t\.me|telegram\.me)\/\S+|\b[a-z0-9][a-z0-9-]*\.(?:com|net|org|io|me|co|info|xyz|ly|gl|link|app|dev|tv|gg|tk|ml|ga|cf)(?:\/\S*)?\b/i;
// "wa" scope = group invite links (WhatsApp group / channel, Telegram invite links)
const LINK_WA = /(?:chat\.whatsapp\.com|whatsapp\.com\/(?:channel|invite)|t\.me\/(?:\+|joinchat\/)|telegram\.me\/joinchat\/)\S+/i;

const DEFAULT_MENTION_LIMIT = 5;

function violatesLink(cfg, body) {
    if (!cfg || !cfg.mode || cfg.mode === 'off' || !body) return false;
    return (cfg.scope === 'wa' ? LINK_WA : LINK_ANY).test(body);
}

function violatesMention(cfg, m, msg) {
    if (!cfg || !cfg.mode || cfg.mode === 'off') return false;
    const m0 = m.message || {};
    if (m0.groupStatusMentionMessage || m0.groupMentionedMessage) return true; // "group mentioned in a status"
    const ci = G.contextInfoOf(msg) || {};
    const limit = Number(cfg.limit) || DEFAULT_MENTION_LIMIT;
    if ((ci.mentionedJid || []).length >= limit) return true; // mass tag
    if (Number(ci.nonJidMentions) > 0) return true; // @everyone style mention
    return false;
}

/** returns true when the message was handled (deleted) and must not be processed further */
async function onGroupMessage(sock, number, m, msg, body) {
    const jid = m.key.remoteJid;
    const s = store.getGroup(number, jid);

    let kind = null;
    let mode = null;
    if (violatesLink(s.antilink, body)) { kind = 'link'; mode = s.antilink.mode; }
    else if (violatesMention(s.antimention, m, msg)) { kind = 'mention'; mode = s.antimention.mode; }
    if (!kind) return false; // cheap checks first: no network call for normal messages

    let meta = await G.getMeta(sock, jid);
    let bot = G.findParticipant(meta, G.botCandidates(sock));
    if (!bot || !G.isAdmin(bot)) {
        // maybe the bot just became admin: re-read the group (at most every 10 s) before giving up
        meta = await G.getMeta(sock, jid, { maxAge: 10000 });
        bot = G.findParticipant(meta, G.botCandidates(sock));
    }
    if (!bot || !G.isAdmin(bot)) return false; // cannot act without being admin
    let sender = G.findParticipant(meta, G.senderCandidates(m, sock));
    if (!sender && sock.partialMembers) {
        // Telegram only lists admins (+ members already seen): somebody who is not listed is a regular member
        const jid0 = G.senderCandidates(m, sock).find(Boolean);
        if (jid0) sender = { id: jid0, admin: null };
    }
    if (!sender || G.isAdmin(sender)) return false; // admins are never touched

    await sock.sendMessage(jid, { delete: m.key });

    const lang = langOf(number, jid);
    const T = (k, v) => site.bot.t(lang, k, v);
    const who = G.tag(sender.id);
    const reason = T(kind === 'link' ? 'guard.link' : 'guard.mention');
    if (mode === 'kick') {
        try {
            await sock.groupParticipantsUpdate(jid, [sender.id], 'remove');
            G.invalidate(sock, jid);
            await sock.sendMessage(jid, { text: ui.warn(T('guard.kicked', { who, reason })), mentions: [sender.id] });
        } catch (e) {
            await sock.sendMessage(jid, { text: ui.warn(T('guard.kickfail', { who, reason })), mentions: [sender.id] });
        }
    } else {
        await sock.sendMessage(jid, { text: ui.warn(T('guard.deleted', { who, reason })), mentions: [sender.id] });
    }
    return true;
}

/** group-participants.update event: welcome / goodbye */
async function onParticipants(sock, number, ev) {
    if (!ev || !ev.id) return;
    G.invalidate(sock, ev.id);
    const s = store.getGroup(number, ev.id);
    if (!s.welcome) return;
    if (ev.action !== 'add' && ev.action !== 'remove') return;

    const people = (ev.participants || [])
        .map((p) => (typeof p === 'string' ? p : p && p.id))
        .filter(Boolean)
        .filter((id) => !G.isBot(sock, id));
    if (!people.length) return;

    const lang = langOf(number, ev.id);
    const T = (k, v) => site.bot.t(lang, k, v);
    const meta = await G.getMeta(sock, ev.id, { fresh: true }).catch(() => null);
    const name = (meta && meta.subject) || T('welcome.group');
    const tags = people.map((id) => G.tag(id)).join(', ');

    if (ev.action === 'add') {
        let text = T('welcome.msg', { who: tags, group: name });
        const desc = meta && meta.desc ? String(meta.desc).trim() : '';
        if (desc) text += '\n\n' + T('welcome.rules', { desc: desc.length > 400 ? desc.slice(0, 400) + '…' : desc });
        await sock.sendMessage(ev.id, { text, mentions: people });
    } else {
        await sock.sendMessage(ev.id, { text: T('welcome.bye', { who: tags, group: name }), mentions: people });
    }
}

module.exports = { onGroupMessage, onParticipants, violatesLink, violatesMention, DEFAULT_MENTION_LIMIT };
