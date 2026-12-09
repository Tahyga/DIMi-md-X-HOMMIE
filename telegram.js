'use strict';
/**
 * telegram.js — runs the same bot on Telegram (official Bot API, no extra dependency).
 *
 * How it works: Telegram updates are turned into the same message objects the WhatsApp side uses,
 * and a small "sock" object translates the group actions (promote, kick, mute ...) into Telegram
 * Bot API calls. So handler.js and every command in commands.js / groupcmds.js work unchanged.
 *
 * Needs the TELEGRAM_BOT_TOKEN variable (create the bot with @BotFather). Nothing to "connect":
 * people just open the bot, and add it as an admin to their groups.
 *
 * Limits of Telegram (not of this bot): bots cannot list all the members of a group, so
 * .tagall / .tag / .kickall work on the admins plus the members the bot has already seen talk or join.
 */
const fs = require('fs');
const path = require('path');
const site = require('./site');
const store = require('./store');
const handler = require('./handler');
const guards = require('./guards');
const registry = require('./registry');
const { SESSIONS_DIR } = require('./paths');

const API_BASE = (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/$/, '');
const NUMBER = 'telegram'; // key of the Telegram bot in the settings store / cooldowns
const TOKEN = site.telegram.token;
const DATA_DIR = path.join(SESSIONS_DIR, NUMBER);
const MEMBERS_FILE = path.join(DATA_DIR, 'members.json');
const MAX_SEEN_PER_CHAT = 3000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const scrub = (msg) => String(msg || '').split(TOKEN || '\u0000').join('***'); // never print the token

// ---------------------------------------------------------------- Bot API
async function api(method, params = {}, { timeoutMs = 35000 } = {}) {
    for (let attempt = 0; attempt < 2; attempt++) {
        let data;
        try {
            const res = await fetch(`${API_BASE}/bot${TOKEN}/${method}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(params),
                signal: AbortSignal.timeout(timeoutMs),
            });
            data = await res.json().catch(() => ({}));
            if (!data.ok && !data.description) data.description = `HTTP ${res.status}`;
        } catch (e) {
            throw new Error(scrub(e && e.message));
        }
        if (data.ok) return data.result;
        if (data.error_code === 429 && attempt === 0) {
            await sleep(((data.parameters && data.parameters.retry_after) || 1) * 1000 + 200);
            continue;
        }
        const err = new Error(scrub(data.description));
        err.code = data.error_code;
        throw err;
    }
    throw new Error('Telegram API: too many retries');
}

/** same, but uploading a file (Buffer) with the request */
async function apiForm(method, params, field, buffer, filename) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(params)) fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    fd.append(field, new Blob([buffer]), filename);
    const res = await fetch(`${API_BASE}/bot${TOKEN}/${method}`, { method: 'POST', body: fd, signal: AbortSignal.timeout(60000) });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) { const e = new Error(scrub(data.description || `HTTP ${res.status}`)); e.code = data.error_code; throw e; }
    return data.result;
}

// ---------------------------------------------------------------- people we have seen
let me = null;
const seen = new Map();      // chatId -> Map(userId -> { id, name, username })
const names = new Map();     // userId -> display name
const usernames = new Map(); // lowercase username -> userId
const threads = new Map();   // chatId -> message_thread_id (forum topics)
let dirty = false;

const userJid = (id) => `${id}@s.whatsapp.net`;
const userPart = (jid) => String(jid).split('@')[0].split(':')[0];
const displayName = (u) => [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username || String(u.id);

function noteUser(chat, u) {
    if (!u || !u.id || u.is_bot) return;
    const name = displayName(u);
    names.set(String(u.id), name);
    if (u.username) usernames.set(u.username.toLowerCase(), String(u.id));
    if (chat && chat.type !== 'private') {
        let m = seen.get(chat.id);
        if (!m) { m = new Map(); seen.set(chat.id, m); }
        m.set(String(u.id), { id: String(u.id), name, username: u.username || '' });
        if (m.size > MAX_SEEN_PER_CHAT) m.delete(m.keys().next().value);
        dirty = true;
    }
}
function forgetUser(chatId, userId) {
    const m = seen.get(chatId);
    if (m && m.delete(String(userId))) dirty = true;
}

function loadMembers() {
    try {
        const data = JSON.parse(fs.readFileSync(MEMBERS_FILE, 'utf8'));
        for (const [chatId, list] of Object.entries(data.chats || {})) {
            const m = new Map();
            for (const [id, name, username] of list) {
                m.set(String(id), { id: String(id), name, username: username || '' });
                names.set(String(id), name);
                if (username) usernames.set(String(username).toLowerCase(), String(id));
            }
            seen.set(Number(chatId), m);
        }
    } catch (e) { /* first run */ }
}
function saveMembers() {
    if (!dirty) return;
    dirty = false;
    try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const chats = {};
        for (const [chatId, m] of seen) chats[chatId] = [...m.values()].map((r) => [r.id, r.name, r.username]);
        fs.writeFileSync(MEMBERS_FILE + '.tmp', JSON.stringify({ chats }));
        fs.renameSync(MEMBERS_FILE + '.tmp', MEMBERS_FILE);
    } catch (e) { /* best effort */ }
}

// ---------------------------------------------------------------- text conversion (WhatsApp style -> Telegram HTML)
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function toHtml(text, mentions) {
    let out = escapeHtml(text)
        .replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
        .replace(/(^|[\s(>])_([^_\n]+)_(?=$|[\s).,!?<])/g, '$1<i>$2</i>')
        .replace(/~([^~\n]+)~/g, '<s>$1</s>');
    for (const id of mentions || []) {
        const u = userPart(id);
        const label = escapeHtml(names.get(u) || u);
        out = out.replace(new RegExp('@' + u + '(?!\\d)', 'g'), `<a href="tg://user?id=${u}">${label}</a>`);
    }
    return out;
}
const stripTags = (s) => String(s).replace(/<[^>]+>/g, '');
const hiddenLink = (id) => `<a href="tg://user?id=${userPart(id)}">&#8203;</a>`;

function splitText(text, max) {
    if (text.length <= max) return [text];
    const out = [];
    let cur = '';
    for (const line of text.split('\n')) {
        if ((cur + '\n' + line).length > max && cur) { out.push(cur); cur = line; }
        else cur = cur ? cur + '\n' + line : line;
    }
    if (cur) out.push(cur);
    return out;
}

// ---------------------------------------------------------------- sending
function baseParams(jid, opts) {
    const chat_id = jid.split('@')[0];
    const base = { chat_id };
    const thread = threads.get(Number(chat_id));
    if (thread) base.message_thread_id = thread;
    const q = opts && opts.quoted;
    if (q && q.key && /^\d+$/.test(String(q.key.id))) {
        base.reply_parameters = { message_id: Number(q.key.id), allow_sending_without_reply: true };
    }
    return base;
}

async function sendHtml(base, method, extra, html, plain) {
    try {
        return await api(method, { ...base, ...extra, parse_mode: 'HTML' });
    } catch (e) {
        if (e.code === 400 && /parse|entit/i.test(e.message)) {
            const copy = { ...base, ...extra };
            if (copy.text !== undefined) copy.text = plain; else if (copy.caption !== undefined) copy.caption = plain;
            return api(method, copy);
        }
        throw e;
    }
}

async function sendTextMessage(base, text, mentions) {
    const inText = (mentions || []).filter((id) => new RegExp('@' + userPart(id) + '(?!\\d)').test(text));
    const hidden = (mentions || []).filter((id) => !inText.includes(id)); // e.g. .tag: notify without showing a list
    const pieces = splitText(text, 3500);
    let last;
    for (let i = 0; i < pieces.length; i++) {
        let html = toHtml(pieces[i], inText);
        if (i === 0 && hidden.length) html += hidden.slice(0, 40).map(hiddenLink).join('');
        last = await sendHtml(base, 'sendMessage', { text: html, link_preview_options: { is_disabled: true } }, html, stripTags(html));
    }
    for (let i = 40; i < hidden.length; i += 40) { // more than 40 hidden mentions: extra messages
        const html = '📢' + hidden.slice(i, i + 40).map(hiddenLink).join('');
        last = await api('sendMessage', { ...base, text: html, parse_mode: 'HTML' });
        await sleep(1000);
    }
    return last;
}

async function sendMedia(base, kind, media, caption, mentions) {
    const field = kind === 'photo' ? 'photo' : 'video';
    const method = kind === 'photo' ? 'sendPhoto' : 'sendVideo';
    const short = caption && caption.length <= 1000;
    const html = short ? toHtml(caption, mentions) : '';
    const extra = short ? { caption: html } : {};
    let res;
    if (Buffer.isBuffer(media)) {
        res = await apiForm(method, { ...base, ...extra, ...(short ? { parse_mode: 'HTML' } : {}) }, field, media, kind === 'photo' ? 'image.png' : 'video.mp4');
    } else {
        const url = media && media.url ? media.url : String(media);
        res = await sendHtml(base, method, { [field]: url, ...extra }, html, stripTags(html));
    }
    if (caption && !short) await sendTextMessage(base, caption, mentions);
    return res;
}

const ALL_SEND = ['can_send_messages', 'can_send_audios', 'can_send_documents', 'can_send_photos', 'can_send_videos',
    'can_send_video_notes', 'can_send_voice_notes', 'can_send_polls', 'can_send_other_messages', 'can_add_web_page_previews'];
const DEFAULT_PERMS = Object.fromEntries([...ALL_SEND.map((k) => [k, true]), ['can_invite_users', true], ['can_change_info', false], ['can_pin_messages', false]]);

const adminRights = (on) => ({
    can_manage_chat: on, can_delete_messages: on, can_restrict_members: on, can_invite_users: on,
    can_pin_messages: on, can_manage_video_chats: on, can_promote_members: false, can_change_info: false,
});

// ---------------------------------------------------------------- the "sock" the handler talks to
const sock = {
    platform: 'telegram',
    partialMembers: true, // the member list is only admins + members already seen (Telegram does not give more)
    user: null, // filled in by start(): { id, name }

    isOwner(sender, m) {
        if (sender && site.telegram.ownerIds.includes(String(sender))) return true;
        return !!(site.telegram.ownerUsername && m && m.telegramUsername === site.telegram.ownerUsername);
    },

    async sendMessage(jid, content, opts) {
        const base = baseParams(jid, opts);
        let res;
        if (content.delete) {
            await api('deleteMessage', { chat_id: base.chat_id, message_id: Number(content.delete.id) });
            return { key: { id: '' } };
        }
        if (content.contacts) {
            const vcard = (content.contacts.contacts[0] || {}).vcard || '';
            const phone = (/waid=(\d+)/.exec(vcard) || /TEL[^:]*:\+?(\d+)/.exec(vcard) || [])[1];
            if (!phone) throw new Error('no phone number in the contact card');
            res = await api('sendContact', { ...base, phone_number: '+' + phone, first_name: content.contacts.displayName || 'Contact' });
        } else if (content.image) {
            res = await sendMedia(base, 'photo', content.image, content.caption, content.mentions);
        } else if (content.video) {
            res = await sendMedia(base, 'video', content.video, content.caption, content.mentions);
        } else if (typeof content.text === 'string') {
            res = await sendTextMessage(base, content.text, content.mentions);
        } else {
            throw new Error('unsupported message type');
        }
        return { key: { id: String(res && res.message_id ? res.message_id : '') } };
    },

    async groupMetadata(jid) {
        const chat_id = jid.split('@')[0];
        const [chat, admins, size] = await Promise.all([
            api('getChat', { chat_id }),
            api('getChatAdministrators', { chat_id }),
            api('getChatMemberCount', { chat_id }).catch(() => null),
        ]);
        const people = new Map();
        let creator;
        for (const a of admins || []) {
            const u = a.user;
            if (!u) continue;
            if (u.is_bot && !(me && u.id === me.id)) continue; // other bots are not "members" to tag/kick
            if (!u.is_bot) names.set(String(u.id), displayName(u));
            people.set(String(u.id), { id: userJid(u.id), admin: a.status === 'creator' ? 'superadmin' : 'admin', name: displayName(u) });
            if (a.status === 'creator') creator = userJid(u.id);
        }
        for (const r of (seen.get(chat.id) || new Map()).values()) {
            if (!people.has(r.id)) people.set(r.id, { id: userJid(r.id), admin: null, name: r.name });
        }
        return {
            id: jid,
            subject: chat.title || '',
            desc: chat.description || '',
            owner: creator,
            ownerPn: creator,
            announce: !!(chat.permissions && chat.permissions.can_send_messages === false),
            size: size || people.size,
            participants: [...people.values()],
        };
    },

    async groupParticipantsUpdate(jid, ids, action) {
        const chat_id = jid.split('@')[0];
        const results = [];
        for (const id of ids) {
            const user_id = Number(userPart(id));
            try {
                if (action === 'promote') await api('promoteChatMember', { chat_id, user_id, ...adminRights(true) });
                else if (action === 'demote') await api('promoteChatMember', { chat_id, user_id, ...adminRights(false) });
                else if (action === 'remove') {
                    await api('banChatMember', { chat_id, user_id });
                    await api('unbanChatMember', { chat_id, user_id, only_if_banned: true }).catch(() => {}); // kick, not ban: they can rejoin
                    forgetUser(Number(chat_id), user_id);
                } else throw new Error('unsupported action');
                results.push({ status: '200', jid: id });
            } catch (e) {
                results.push({ status: '500', jid: id, error: e && e.message });
            }
        }
        return results;
    },

    async groupSettingUpdate(jid, setting) {
        const chat_id = jid.split('@')[0];
        if (setting === 'announcement') {
            const chat = await api('getChat', { chat_id });
            const current = chat.permissions || DEFAULT_PERMS;
            if (current.can_send_messages !== false) store.setGroup(NUMBER, jid, { savedPerms: current }); // remember them to restore later
            const muted = { ...current };
            for (const k of ALL_SEND) muted[k] = false;
            await api('setChatPermissions', { chat_id, permissions: muted, use_independent_chat_permissions: true });
        } else {
            const saved = store.getGroup(NUMBER, jid).savedPerms;
            await api('setChatPermissions', { chat_id, permissions: saved || DEFAULT_PERMS, use_independent_chat_permissions: true });
        }
    },

    async groupInviteCode(jid) { return api('exportChatInviteLink', { chat_id: jid.split('@')[0] }); },
    async groupRevokeInvite(jid) { return api('exportChatInviteLink', { chat_id: jid.split('@')[0] }); }, // generates a new primary link, the old one stops working
    async groupUpdateSubject(jid, title) { await api('setChatTitle', { chat_id: jid.split('@')[0], title }); },
    async groupUpdateDescription(jid, description) { await api('setChatDescription', { chat_id: jid.split('@')[0], description }); },
};

// ---------------------------------------------------------------- incoming updates
const unique = (a) => [...new Set(a)];

/** Telegram message -> the message object handler.js expects (or null to ignore) */
function toMessage(msg) {
    const chat = msg.chat;
    const from = msg.from;
    if (!chat || chat.type === 'channel' || !from || from.is_bot) return null;
    if (from.id === 1087968824) return null; // "anonymous admin" of the group: we cannot know who it is
    const isGroup = chat.type !== 'private';
    const jid = isGroup ? `${chat.id}@g.us` : `${chat.id}@s.whatsapp.net`;
    noteUser(chat, from);

    const original = msg.text || msg.caption || '';
    if (!original) return null;
    let text = original;

    // "/menu@MyBot arg" -> ".menu arg" (and ignore commands addressed to another bot)
    const mm = /^\/([A-Za-z0-9_]+)(?:@([A-Za-z0-9_]+))?(?=\s|$)/.exec(text);
    if (mm) {
        if (mm[2] && me && mm[2].toLowerCase() !== String(me.username).toLowerCase()) return null;
        text = site.bot.prefix + mm[1] + text.slice(mm[0].length);
    }

    const mentioned = [];
    for (const e of msg.entities || msg.caption_entities || []) {
        if (e.type === 'text_mention' && e.user) { noteUser(chat, e.user); mentioned.push(userJid(e.user.id)); }
        else if (e.type === 'mention') {
            const id = usernames.get(original.substr(e.offset + 1, e.length - 1).toLowerCase());
            if (id) mentioned.push(userJid(id));
        } else if (e.type === 'text_link' && e.url) text += ' ' + e.url; // hidden links count for anti-link
    }

    const ci = {};
    if (mentioned.length) ci.mentionedJid = unique(mentioned);
    const r = msg.reply_to_message;
    const isTopicRoot = r && ((msg.is_topic_message && r.message_id === msg.message_thread_id) || r.forum_topic_created);
    if (r && r.from && !isTopicRoot) {
        noteUser(chat, r.from);
        ci.participant = userJid(r.from.id);
        ci.stanzaId = String(r.message_id);
        ci.quotedMessage = { conversation: r.text || r.caption || '' };
    }
    if (msg.is_topic_message && msg.message_thread_id) threads.set(chat.id, msg.message_thread_id); else threads.delete(chat.id);

    return {
        key: { id: String(msg.message_id), remoteJid: jid, fromMe: false, participant: isGroup ? userJid(from.id) : undefined },
        messageTimestamp: msg.date,
        pushName: displayName(from),
        telegramUsername: (from.username || '').toLowerCase(),
        message: Object.keys(ci).length ? { extendedTextMessage: { text, contextInfo: ci } } : { conversation: text },
    };
}

async function processUpdate(update) {
    const msg = update.message;
    if (!msg) return;
    const chat = msg.chat;
    if (!chat || chat.type === 'channel') return;
    const jid = chat.type === 'private' ? `${chat.id}@s.whatsapp.net` : `${chat.id}@g.us`;

    // people joining / leaving -> same event as WhatsApp (welcome messages)
    if (msg.new_chat_members || msg.left_chat_member) {
        if (chat.type === 'private') return;
        if (msg.new_chat_members) {
            for (const u of msg.new_chat_members) noteUser(chat, u);
            await guards.onParticipants(sock, NUMBER, { id: jid, action: 'add', participants: msg.new_chat_members.map((u) => ({ id: userJid(u.id) })) });
        }
        if (msg.left_chat_member) {
            forgetUser(chat.id, msg.left_chat_member.id);
            await guards.onParticipants(sock, NUMBER, { id: jid, action: 'remove', participants: [{ id: userJid(msg.left_chat_member.id) }] });
        }
        return;
    }

    const m = toMessage(msg);
    if (!m) return;
    await handler.onMessages(sock, NUMBER, { type: 'notify', messages: [m] });
}

// ---------------------------------------------------------------- start / stop
let running = false;
let saveTimer = null;

async function poll() {
    let offset = 0;
    let errors = 0;
    while (running) {
        try {
            const updates = await api('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] }, { timeoutMs: 40000 });
            errors = 0;
            for (const u of updates) {
                offset = u.update_id + 1;
                // not awaited: a long command (kickall) must not block the other chats
                processUpdate(u).catch((e) => console.log('[telegram] update error:', scrub(e && e.message)));
            }
        } catch (e) {
            if (!running) break;
            if (e.code === 409) await sleep(Number(process.env.TELEGRAM_CONFLICT_WAIT_MS) || 8000); // another instance is polling (Render deploys overlap for a moment)
            else if (e.code === 401) { console.log('[telegram] invalid token, stopping'); running = false; }
            else { errors++; console.log('[telegram] polling error:', scrub(e && e.message)); await sleep(Math.min(30000, 2000 * errors)); }
        }
    }
}

async function start() {
    if (!TOKEN) return;
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* ignore */ }
    me = await api('getMe');
    sock.user = { id: userJid(me.id), name: me.first_name };
    if (!site.telegram.username) site.telegram.username = me.username || '';
    await api('deleteWebhook', { drop_pending_updates: false }).catch(() => {}); // polling and webhooks cannot be mixed

    // the "/" menu of Telegram: names only
    const commands = registry.list
        .filter((c) => !c.hidden && (!c.platforms || c.platforms.includes('telegram')) && /^[a-z0-9_]{1,32}$/.test(c.name))
        .map((c) => ({ command: c.name, description: site.bot.t(site.bot.defaultLang, 'cat.' + c.category) }))
        .slice(0, 100);
    await api('setMyCommands', { commands }).catch((e) => console.log('[telegram] setMyCommands failed:', scrub(e && e.message)));

    loadMembers();
    saveTimer = setInterval(saveMembers, 15000);
    if (saveTimer.unref) saveTimer.unref();
    running = true;
    poll();
    console.log(`[telegram] @${me.username} is running`);
}

function stop() {
    running = false;
    if (saveTimer) clearInterval(saveTimer);
    saveMembers();
}

module.exports = { start, stop, sock, processUpdate, toMessage, toHtml, api, _seen: seen, _names: names };
