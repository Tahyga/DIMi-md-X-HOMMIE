'use strict';
/** Small helpers to make every reply look the same. Replies must never start with the command prefix. */

const ok = (t) => `✅ ${t}`;
const warn = (t) => `⚠️ ${t}`;
const err = (t) => `❌ ${t}`;
const info = (t) => `ℹ️ ${t}`;

/** ╭━━〔 TITLE 〕━━⬣ + ┃ rows + ╰━━⬣ */
function panel(heading, rows) {
    return `╭━━━〔 ${heading} 〕━━━⬣\n` + rows.map((r) => `┃ ${r}`).join('\n') + '\n╰━━━━━━━━━━━━━━━━━━━⬣';
}

/** ╭─❮ NAME ❯ + │ rows + ╰──⬣ */
function section(name, rows) {
    return `╭─❮ ${name} ❯\n` + rows.map((r) => `│ ${r}`).join('\n') + '\n╰──────────⬣';
}

module.exports = { ok, warn, err, info, panel, section };
