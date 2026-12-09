'use strict';
/**
 * group.js — helpers shared by the handler, the group commands and the group guards:
 * message parsing, WhatsApp id matching (phone-number ids AND @lid ids), group metadata cache.
 */

// ---------- message parsing ----------
function unwrap(message) {
    let m = message;
    for (let i = 0; i < 4 && m; i++) {
        const next =
            (m.ephemeralMessage && m.ephemeralMessage.message) ||
            (m.viewOnceMessage && m.viewOnceMessage.message) ||
            (m.viewOnceMessageV2 && m.viewOnceMessageV2.message) ||
            (m.documentWithCaptionMessage && m.documentWithCaptionMessage.message);
        if (!next) break;
        m = next;
    }
    return m || {};
}

function textOf(msg) {
    return (
        msg.conversation ||
        (msg.extendedTextMessage && msg.extendedTextMessage.text) ||
        (msg.imageMessage && msg.imageMessage.caption) ||
        (msg.videoMessage && msg.videoMessage.caption) ||
        ''
    );
}

/** contextInfo (mentions, quoted message ...) of whatever kind of message this is */
function contextInfoOf(msg) {
    for (const v of Object.values(msg || {})) {
        if (v && typeof v === 'object' && v.contextInfo) return v.contextInfo;
    }
    return null;
}

function quotedTextOf(ci) {
    const q = ci && ci.quotedMessage ? unwrap(ci.quotedMessage) : null;
    return q ? textOf(q).trim() : '';
}

// ---------- ids ----------
/** '50937...:12@s.whatsapp.net' -> '50937...@s.whatsapp.net' (device part removed) */
function strip(jid) {
    if (!jid) return '';
    const [user, server] = String(jid).split('@');
    return user.split(':')[0] + '@' + (server || '');
}
const userOf = (jid) => strip(jid).split('@')[0];
const tag = (jid) => '@' + userOf(jid);

function idsOf(p) {
    const out = new Set();
    if (typeof p === 'string') { out.add(strip(p)); return out; }
    for (const k of ['id', 'lid', 'phoneNumber']) {
        if (p && typeof p[k] === 'string' && p[k]) out.add(strip(p[k]));
    }
    return out;
}

/** participant of `meta` matching any of the candidate ids (pn or lid), or null */
function findParticipant(meta, candidates) {
    const want = (candidates || []).filter(Boolean).map(strip);
    if (!want.length) return null;
    for (const p of (meta && meta.participants) || []) {
        const ids = idsOf(p);
        if (want.some((w) => ids.has(w))) return p;
    }
    return null;
}

const isAdmin = (p) => !!p && (p.admin === 'admin' || p.admin === 'superadmin' || p.isAdmin === true || p.isSuperAdmin === true);
const isSuper = (p) => !!p && (p.admin === 'superadmin' || p.isSuperAdmin === true);

function botCandidates(sock) {
    const u = (sock && sock.user) || {};
    return [u.id, u.lid];
}
function isBot(sock, p) {
    const mine = new Set(botCandidates(sock).filter(Boolean).map(strip));
    for (const id of idsOf(p)) if (mine.has(id)) return true;
    return false;
}
function senderCandidates(m, sock) {
    if (m.key.fromMe) return botCandidates(sock);
    const k = m.key;
    return [k.participant, k.participantAlt, k.participantPn];
}

// ---------- targets of a command (@mention, replied message, or typed number) ----------
function targetJids(ctx) {
    const ci = ctx.contextInfo || {};
    const out = [];
    for (const j of ci.mentionedJid || []) out.push(j);
    if (!out.length && ci.participant && ci.quotedMessage) out.push(ci.participant);
    if (!out.length) {
        for (const a of ctx.args || []) {
            if (/^[@+]?\d{8,15}$/.test(a)) out.push(a.replace(/[^0-9]/g, '') + '@s.whatsapp.net');
        }
    }
    return out;
}

/** match targets against the group: { found: [participants], missing: [jids not in group] } */
function resolveTargets(meta, jids) {
    const found = [];
    const missing = [];
    const seen = new Set();
    for (const j of jids) {
        const p = findParticipant(meta, [j]);
        if (!p) { missing.push(j); continue; }
        const key = strip(p.id);
        if (seen.has(key)) continue;
        seen.add(key);
        found.push(p);
    }
    return { found, missing };
}

// ---------- group metadata cache (20 s) ----------
async function getMeta(sock, jid, { fresh = false, maxAge = 20000 } = {}) {
    const cache = sock.__metaCache || (sock.__metaCache = new Map());
    const hit = cache.get(jid);
    if (!fresh && hit && Date.now() - hit.t < maxAge) return hit.meta;
    const meta = await sock.groupMetadata(jid);
    cache.set(jid, { t: Date.now(), meta });
    if (cache.size > 100) cache.delete(cache.keys().next().value);
    return meta;
}
function invalidate(sock, jid) {
    if (sock && sock.__metaCache) sock.__metaCache.delete(jid);
}

module.exports = {
    unwrap, textOf, contextInfoOf, quotedTextOf,
    strip, userOf, tag, idsOf,
    findParticipant, isAdmin, isSuper, isBot, botCandidates, senderCandidates,
    targetJids, resolveTargets,
    getMeta, invalidate,
};
