'use strict';
/** The list of commands. commands.js and groupcmds.js fill it, handler.js reads it. */
const byName = new Map();
const list = [];

function add(def) {
    if (!def || !def.name || typeof def.run !== 'function') throw new Error('invalid command definition');
    def.category = def.category || 'general';
    list.push(def);
    byName.set(def.name, def);
    for (const a of def.aliases || []) byName.set(a, def);
    return def;
}

module.exports = { add, get: (name) => byName.get(name), list };
