'use strict';
/** Which language to answer in: the chat's own choice (.lang), else the bot instance's, else the default (English). */
const site = require('./site');
const store = require('./store');

function langOf(number, jid) {
    const n = site.i18n.normalize;
    return n(store.getGroup(number, jid).lang) || n(store.getGroup(number, '_bot').lang) || site.bot.defaultLang;
}

module.exports = { langOf };
