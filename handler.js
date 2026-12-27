'use strict';
/**
 * handler.js
 *
 * Receives every incoming message (WhatsApp or Telegram), applies the group protections
 * (anti-link, anti-mention), detects the command prefix, checks permissions and runs the
 * matching command. You normally do not need to edit this file: add your own commands in
 * commands.js (or groupcmds.js for group commands).
 */
const site = require('./site');
const commands = require('./commands');
const guards = require('./guards');
const ui = require('./ui');
const G = require('./group');
const store = require('./store');
const { langOf } = require('./lang');

const sentIds = new Set(); // ids of messages sent by the bot itself (to never react to them)
const lastUse = new Map(); // sender -> timestamp (simple anti-spam)

function remember(res) {
    const id = res && res.key && res.key.id;
    if (!id) return;
    sentIds.add(id);
    if (sentIds.size > 500) sentIds.delete(sentIds.values().next().value);
}

/** Send text, remembering the message id. */
async function sendText(sock, jid, text, quoted) {
    const res = await sock.sendMessage(jid, { text }, quoted ? { quoted } : undefined);
    remember(res);
    return res;
}

/** Send the logo with a caption; falls back to plain text if the image cannot be sent. */
async function sendWithLogo(sock, jid, caption, quoted) {
    const img = site.bot.logoSource();
    if (img) {
        try {
            const res = await sock.sendMessage(jid, { image: img, caption }, quoted ? { quoted } : undefined);
            remember(res);
            return res;
        } catch (e) {
            console.log('logo could not be sent, using text:', e && e.message);
        }
    }
    return sendText(sock, jid, caption, quoted);
}

/** Send a video with the text as its caption; falls back to plain text if the video cannot be sent. */
async function sendWithVideo(sock, jid, caption, quoted) {
    const vid = site.bot.videoSource();
    if (vid) {
        try {
            const res = await sock.sendMessage(jid, { video: vid, caption, mimetype: 'video/mp4' }, quoted ? { quoted } : undefined);
            remember(res);
            return res;
        } catch (e) {
            console.log('video could not be sent, using text:', e && e.message);
        }
    }
    return sendText(sock, jid, caption, quoted);
}

const digitsOf = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

/** Phone number (digits) of the sender, or '' when WhatsApp only exposed a LID. */
function senderNumber(sock, m) {
    if (m.key.fromMe) return digitsOf(sock.user && sock.user.id);
    const k = m.key;
    const candidates = [k.participantAlt, k.participantPn, k.participant, k.remoteJidAlt, k.remoteJid];
    for (const c of candidates) {
        if (c && String(c).endsWith('@s.whatsapp.net')) return digitsOf(c);
    }
    return '';
}

async function onMessages(sock, number, upsert) {
    if (!upsert || upsert.type !== 'notify') return;
    for (const m of upsert.messages || []) {
        try {
            await handleOne(sock, number, m);
        } catch (e) {
            console.log(`[${number}] command error:`, e && e.message);
        }
    }
}

async function handleOne(sock, number, m) {
    if (!m || !m.message || !m.key) return;
    const jid = m.key.remoteJid;
    if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;
    if (m.key.id && sentIds.has(m.key.id)) return; // our own reply

    const msg = G.unwrap(m.message);
    const body = G.textOf(msg).trim();
    const isGroup = jid.endsWith('@g.us');

    // group protections run first (and may delete the message)
    if (isGroup && !m.key.fromMe) {
        let handled = false;
        try {
            handled = await guards.onGroupMessage(sock, number, m, msg, body);
        } catch (e) {
            console.log(`[${number}] guard error:`, e && e.message);
        }
        if (handled) return;
    }

    const prefix = site.bot.prefix;
    if (!body || !body.startsWith(prefix)) return;

    const parts = body.slice(prefix.length).trim().split(/\s+/);
    const name = (parts.shift() || '').toLowerCase();
    let cmd = commands.get(name);
    // two-word spellings: ". Hommie GPT hello" -> hommiegpt, ".fack chat" -> fackchat, ".chack ban" -> chackban
    if (!cmd && parts.length) {
        const joined = commands.get(name + String(parts[0]).toLowerCase());
        if (joined) { cmd = joined; parts.shift(); }
    }
    if (!cmd) return;

    const platform = sock.platform || 'whatsapp';
    if (cmd.platforms && !cmd.platforms.includes(platform)) return;

    const sender = senderNumber(sock, m);
    const who = number + ':' + (sender || jid);
    const now = Date.now();
    if (now - (lastUse.get(who) || 0) < 1200) return; // ignore flooding
    lastUse.set(who, now);
    if (lastUse.size > 2000) lastUse.delete(lastUse.keys().next().value);

    const lang = langOf(number, jid);
    const T = (key, vars) => site.bot.t(lang, key, vars);
    const isSelf = !!m.key.fromMe; // the account holder (the person who linked this WhatsApp number)
    const isOwner = platform === 'telegram'
        ? !!(sock.isOwner && sock.isOwner(sender, m))
        : !!sender && sender === site.bot.ownerDigits; // owner set in clone.js

    // users banned with .ban cannot use the bot in this chat (the account holder and the owner are never blocked)
    if (platform === 'whatsapp' && !isSelf && !isOwner) {
        const banned = (store.getGroup(number, jid).banned) || [];
        if (banned.length) {
            const ids = G.senderCandidates(m, sock).map(digitsOf);
            if (sender) ids.push(sender);
            if (ids.some((x) => x && banned.includes(x))) return;
        }
    }

    if (cmd.ownerOnly && !isOwner) return sendText(sock, jid, ui.err(T('err.ownerOnly')), m);
    if (cmd.selfOnly && !isSelf) return sendText(sock, jid, ui.err(T('err.selfOnly')), m);

    const ci = G.contextInfoOf(msg) || {};
    const sendRaw = async (content, quoted) => {
        const res = await sock.sendMessage(jid, content, quoted ? { quoted: m } : undefined);
        remember(res);
        return res;
    };
    const shownPrefix = platform === 'telegram' ? '/' : prefix; // Telegram commands are tappable with "/"
    const ctx = {
        sock, m, jid, number, sender, isSelf, isOwner, isGroup, platform, lang,
        args: parts,
        text: parts.join(' '),
        prefix: shownPrefix,
        contextInfo: ci,
        mentions: ci.mentionedJid || [],
        t: T,
        chunk: platform === 'telegram' ? 40 : 100, // mentions per message in .tagall
        inviteUrl: (code) => (/^https?:\/\//.test(code) ? code : 'https://chat.whatsapp.com/' + code),
        withFooter: (text) => site.bot.withFooter(text, lang, platform),
        reply: (text) => sendText(sock, jid, text, m),
        replyLogo: (caption) => sendWithLogo(sock, jid, caption, m),
        replyVideo: (caption) => sendWithVideo(sock, jid, caption, m),
        replyMentions: (text, mentions) => sendRaw({ text, mentions: mentions || [] }, true),
        send: (content, quoted) => sendRaw(content, !!quoted),
        getMeta: (opts) => G.getMeta(sock, jid, opts),
        remember,
    };

    // ---- group permissions
    if (cmd.group && !isGroup) {
        return sendText(sock, jid, ui.err(T('err.groupOnly')), m);
    }
    if (isGroup && (cmd.admin || cmd.botAdmin)) {
        let meta;
        try {
            meta = await ctx.getMeta();
        } catch (e) {
            console.log(`[${number}] group metadata error:`, e && e.message);
            return sendText(sock, jid, ui.err(T('err.meta')), m);
        }
        const compute = (mt) => {
            const botP = G.findParticipant(mt, G.botCandidates(sock));
            const senderP = G.findParticipant(mt, G.senderCandidates(m, sock));
            ctx.meta = mt;
            ctx.botIsAdmin = !!botP && G.isAdmin(botP);
            ctx.senderIsAdmin = isSelf ? ctx.botIsAdmin : !!senderP && G.isAdmin(senderP);
        };
        compute(meta);
        // the cached group info may be a few seconds old (someone just became admin): re-read once before refusing
        if ((cmd.admin && !ctx.senderIsAdmin && !isSelf) || (cmd.botAdmin && !ctx.botIsAdmin)) {
            try { compute(await ctx.getMeta({ maxAge: 3000 })); } catch (e) { /* keep the cached answer */ }
        }
        if (cmd.admin && !ctx.senderIsAdmin && !isSelf) {
            return sendText(sock, jid, ui.err(T('err.adminOnly')), m);
        }
        if (cmd.botAdmin && !ctx.botIsAdmin) {
            return sendText(sock, jid, ui.warn(T('warn.botNotAdmin')), m);
        }
    }

    await cmd.run(ctx);
}

module.exports = { onMessages, sendText, sendWithLogo, sendWithVideo, handleOne };
