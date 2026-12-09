'use strict';
/**
 * store.js — small per-number, per-group settings (anti-link, anti-mention, welcome).
 * Saved in SESSIONS_DIR/<number>/settings.json, next to the WhatsApp session, so it is
 * removed together with it when the person logs out.
 */
const fs = require('fs');
const path = require('path');
const { SESSIONS_DIR } = require('./paths');

const cache = new Map(); // number -> { data, timer }

const dirOf = (number) => path.join(SESSIONS_DIR, number);
const fileOf = (number) => path.join(dirOf(number), 'settings.json');

function entry(number) {
    let e = cache.get(number);
    if (e) return e;
    let data = { groups: {} };
    try {
        const parsed = JSON.parse(fs.readFileSync(fileOf(number), 'utf8'));
        if (parsed && typeof parsed === 'object' && parsed.groups) data = parsed;
    } catch (e2) { /* no file yet */ }
    e = { data, timer: null };
    cache.set(number, e);
    return e;
}

function scheduleSave(number) {
    const e = entry(number);
    if (e.timer) return;
    e.timer = setTimeout(() => {
        e.timer = null;
        try {
            if (!fs.existsSync(dirOf(number))) return; // session already removed (logout): do not recreate it
            const tmp = fileOf(number) + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(e.data));
            fs.renameSync(tmp, fileOf(number));
        } catch (err) { /* settings are best-effort */ }
    }, 400);
    if (e.timer.unref) e.timer.unref();
}

function getGroup(number, jid) {
    return entry(number).data.groups[jid] || {};
}

function setGroup(number, jid, patch) {
    const e = entry(number);
    e.data.groups[jid] = { ...(e.data.groups[jid] || {}), ...patch };
    scheduleSave(number);
    return e.data.groups[jid];
}

/** Forget everything in memory for this number (used when its session is deleted). */
function forget(number) {
    const e = cache.get(number);
    if (e && e.timer) clearTimeout(e.timer);
    cache.delete(number);
}

/** Write pending changes now (used by tests / shutdown). */
function flush(number) {
    const e = cache.get(number);
    if (!e || !e.timer) return;
    clearTimeout(e.timer);
    e.timer = null;
    try {
        if (fs.existsSync(dirOf(number))) fs.writeFileSync(fileOf(number), JSON.stringify(e.data));
    } catch (err) { /* ignore */ }
}

module.exports = { getGroup, setGroup, forget, flush };
