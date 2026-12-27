'use strict';
/**
 * extracmds.js — .vv  .ban  .unban  .checkban  .fakechat  .pays  .hommiegpt
 *
 * Settings for .hommiegpt (environment variables on Render):
 *   AI_API_KEY    required  (key of your AI provider)
 *   AI_PROVIDER   'groq' (fast, free tier) | 'gemini' (Google AI Studio, has a free tier) | 'anthropic' (default) | 'openai' (any OpenAI-compatible API)
 *   AI_MODEL      model name (default: gemini-flash-latest / claude-haiku-5-5 / gpt-4o-mini)
 *   AI_BASE_URL   only for 'openai' (default https://api.openai.com/v1)
 */
const site = require('./site');
const ui = require('./ui');
const store = require('./store');
const G = require('./group');
const { add } = require('./registry');

const digitsOf = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
const L = (ctx, ht, en) => (ctx.lang === 'ht' ? ht : en);

// =====================================================================  .vv  (view-once)
function unwrapViewOnce(q) {
    if (!q) return null;
    const inner =
        (q.viewOnceMessageV2 && q.viewOnceMessageV2.message) ||
        (q.viewOnceMessage && q.viewOnceMessage.message) ||
        (q.viewOnceMessageV2Extension && q.viewOnceMessageV2Extension.message) ||
        q;
    return inner;
}

add({
    name: 'vv',
    aliases: ['viewonce', 'rvo'],
    platforms: ['whatsapp'],
    selfOnly: true, // only the account holder: the media is sent to the holder's own chat, not to the group
    run: async (ctx) => {
        const ci = ctx.contextInfo || {};
        const inner = unwrapViewOnce(ci.quotedMessage);
        if (!inner) return ctx.reply(L(ctx, '↩️ Reponn yon foto/videyo "yon sèl fwa" ak kòmand sa a.', '↩️ Reply to a view-once photo/video with this command.'));
        const type = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => inner[k]);
        if (!type) return ctx.reply(L(ctx, '❌ Mesaj sa a pa yon foto, videyo oswa odyo.', '❌ That message is not a photo, video or audio.'));
        try {
            const baileys = require('@whiskeysockets/baileys');
            const media = JSON.parse(JSON.stringify(inner)); // copy, then drop the view-once flag
            media[type].viewOnce = false;
            const fake = { key: { remoteJid: ctx.jid, id: ci.stanzaId, fromMe: false, participant: ci.participant }, message: media };
            const buf = await baileys.downloadMediaMessage(fake, 'buffer', {}, { reuploadRequest: ctx.sock.updateMediaMessage });
            const me = ctx.sock.user && ctx.sock.user.id ? digitsOf(ctx.sock.user.id) + '@s.whatsapp.net' : ctx.jid;
            const caption = media[type].caption || '';
            let content;
            if (type === 'imageMessage') content = { image: buf, caption };
            else if (type === 'videoMessage') content = { video: buf, caption, mimetype: media[type].mimetype || 'video/mp4' };
            else content = { audio: buf, mimetype: media[type].mimetype || 'audio/ogg; codecs=opus', ptt: !!media[type].ptt };
            await ctx.sock.sendMessage(me, content);
            if (me !== ctx.jid) await ctx.reply(L(ctx, '✅ Voye nan chat pèsonèl ou.', '✅ Sent to your own chat.'));
        } catch (e) {
            console.log('vv error:', e && e.message);
            await ctx.reply(L(ctx, '❌ Mwen pa t ka rekipere medya a (li ka ekspire).', '❌ Could not retrieve the media (it may have expired).'));
        }
    },
});

// =====================================================================  ban / unban / checkban
function targetOf(ctx) {
    const ci = ctx.contextInfo || {};
    const jid = (ctx.mentions && ctx.mentions[0]) || ci.participant || '';
    let d = digitsOf(jid);
    if (!d) d = String(ctx.args.find((a) => /^\+?\d{6,}$/.test(a)) || '').replace(/\D/g, '');
    return d;
}
function canManage(ctx) {
    return ctx.isSelf || ctx.isOwner || (ctx.isGroup && ctx.senderIsAdmin);
}
const noTarget = (ctx) => ctx.reply(L(ctx,
    `↩️ Make yon moun (@) oswa reponn mesaj li. Egzanp : ${ctx.prefix}ban @moun`,
    `↩️ Mention someone (@) or reply to their message. Example: ${ctx.prefix}ban @user`));

add({
    name: 'ban',
    category: 'group',
    platforms: ['whatsapp'],
    admin: true,
    run: async (ctx) => {
        if (!canManage(ctx)) return ctx.reply(ui.err(L(ctx, 'Sèlman admin yo.', 'Admins only.')));
        const target = targetOf(ctx);
        if (!target) return noTarget(ctx);
        const me = digitsOf(ctx.sock.user && ctx.sock.user.id);
        if (target === me || target === site.bot.ownerDigits) {
            return ctx.reply(ui.err(L(ctx, 'Mwen pa ka bani kont bot la oswa pwopriyetè a.', "I can't ban the bot account or the owner.")));
        }
        const list = store.getGroup(ctx.number, ctx.jid).banned || [];
        if (!list.includes(target)) store.setGroup(ctx.number, ctx.jid, { banned: [...list, target] });
        await ctx.reply(L(ctx, `🚫 +${target} pa ka itilize bot la nan chat sa a ankò.`, `🚫 +${target} can no longer use the bot in this chat.`));
    },
});

add({
    name: 'unban',
    category: 'group',
    platforms: ['whatsapp'],
    admin: true,
    run: async (ctx) => {
        if (!canManage(ctx)) return ctx.reply(ui.err(L(ctx, 'Sèlman admin yo.', 'Admins only.')));
        const target = targetOf(ctx);
        if (!target) return noTarget(ctx);
        const list = store.getGroup(ctx.number, ctx.jid).banned || [];
        if (!list.includes(target)) return ctx.reply(L(ctx, `ℹ️ +${target} pa bani.`, `ℹ️ +${target} is not banned.`));
        store.setGroup(ctx.number, ctx.jid, { banned: list.filter((x) => x !== target) });
        await ctx.reply(L(ctx, `✅ +${target} ka itilize bot la ankò.`, `✅ +${target} can use the bot again.`));
    },
});

add({
    name: 'checkban',
    aliases: ['chackban', 'banlist', 'bans'],
    category: 'group',
    platforms: ['whatsapp'],
    admin: true,
    run: async (ctx) => {
        const list = store.getGroup(ctx.number, ctx.jid).banned || [];
        const target = targetOf(ctx);
        if (target) {
            return ctx.reply(list.includes(target)
                ? L(ctx, `🚫 +${target} bani nan chat sa a.`, `🚫 +${target} is banned in this chat.`)
                : L(ctx, `✅ +${target} pa bani.`, `✅ +${target} is not banned.`));
        }
        if (!list.length) return ctx.reply(L(ctx, '✅ Pa gen moun ki bani nan chat sa a.', '✅ Nobody is banned in this chat.'));
        await ctx.reply(L(ctx, '🚫 Moun ki bani :\n', '🚫 Banned users:\n') + list.map((x) => `➜ +${x}`).join('\n'));
    },
});

// =====================================================================  .fakechat
// Builds a clearly-labelled "fake chat" card from the names and messages you type.
// Usage:  .fakechat Marie: hello | Jean: hi, how are you?
add({
    name: 'fakechat',
    aliases: ['fackchat'],
    run: async (ctx) => {
        const raw = ctx.text.trim();
        if (!raw) {
            return ctx.reply(L(ctx,
                `💬 Kreye yon fo konvèsasyon.\nEgzanp :\n${ctx.prefix}fakechat Marie: bonjou | Jean: salut, kijan ou ye ?`,
                `💬 Create a fake conversation.\nExample:\n${ctx.prefix}fakechat Mary: hello | John: hi, how are you?`));
        }
        const lines = raw.split('|').map((x) => x.trim()).filter(Boolean).slice(0, 12);
        const rows = lines.map((l, i) => {
            const k = l.indexOf(':');
            if (k > 0 && k < 25) return `${i % 2 ? '🟦' : '🟩'} *${l.slice(0, k).trim()}*\n${l.slice(k + 1).trim().slice(0, 300)}`;
            return `${i % 2 ? '🟦' : '🟩'} ${l.slice(0, 300)}`;
        });
        const card = '💬 *FAKE CHAT*\n━━━━━━━━━━━━━━\n' + rows.join('\n\n') + '\n━━━━━━━━━━━━━━\n_' + L(ctx, 'Sa a se yon fo konvèsasyon, pou amizman.', 'This is a fake chat, for fun.') + '_';
        await ctx.reply(card);
    },
});

// =====================================================================  .pays  (country flags)
const COUNTRIES = ('AF Afghanistan|AL Albania|DZ Algeria|AD Andorra|AO Angola|AG Antigua and Barbuda|AR Argentina|AM Armenia|AU Australia|AT Austria|AZ Azerbaijan|' +
    'BS Bahamas|BH Bahrain|BD Bangladesh|BB Barbados|BY Belarus|BE Belgium|BZ Belize|BJ Benin|BT Bhutan|BO Bolivia|BA Bosnia and Herzegovina|BW Botswana|BR Brazil|BN Brunei|BG Bulgaria|BF Burkina Faso|BI Burundi|' +
    'CV Cape Verde|KH Cambodia|CM Cameroon|CA Canada|CF Central African Republic|TD Chad|CL Chile|CN China|CO Colombia|KM Comoros|CG Congo|CD DR Congo|CR Costa Rica|CI Ivory Coast|HR Croatia|CU Cuba|CY Cyprus|CZ Czechia|' +
    'DK Denmark|DJ Djibouti|DM Dominica|DO Dominican Republic|EC Ecuador|EG Egypt|SV El Salvador|GQ Equatorial Guinea|ER Eritrea|EE Estonia|SZ Eswatini|ET Ethiopia|FJ Fiji|FI Finland|FR France|' +
    'GA Gabon|GM Gambia|GE Georgia|DE Germany|GH Ghana|GR Greece|GD Grenada|GT Guatemala|GN Guinea|GW Guinea-Bissau|GY Guyana|HT Haiti|HN Honduras|HU Hungary|' +
    'IS Iceland|IN India|ID Indonesia|IR Iran|IQ Iraq|IE Ireland|IL Israel|IT Italy|JM Jamaica|JP Japan|JO Jordan|KZ Kazakhstan|KE Kenya|KI Kiribati|KW Kuwait|KG Kyrgyzstan|' +
    'LA Laos|LV Latvia|LB Lebanon|LS Lesotho|LR Liberia|LY Libya|LI Liechtenstein|LT Lithuania|LU Luxembourg|MG Madagascar|MW Malawi|MY Malaysia|MV Maldives|ML Mali|MT Malta|MH Marshall Islands|MR Mauritania|MU Mauritius|MX Mexico|FM Micronesia|MD Moldova|MC Monaco|MN Mongolia|ME Montenegro|MA Morocco|MZ Mozambique|MM Myanmar|' +
    'NA Namibia|NR Nauru|NP Nepal|NL Netherlands|NZ New Zealand|NI Nicaragua|NE Niger|NG Nigeria|KP North Korea|MK North Macedonia|NO Norway|OM Oman|PK Pakistan|PW Palau|PS Palestine|PA Panama|PG Papua New Guinea|PY Paraguay|PE Peru|PH Philippines|PL Poland|PT Portugal|QA Qatar|' +
    'RO Romania|RU Russia|RW Rwanda|KN Saint Kitts and Nevis|LC Saint Lucia|VC Saint Vincent and the Grenadines|WS Samoa|SM San Marino|ST Sao Tome and Principe|SA Saudi Arabia|SN Senegal|RS Serbia|SC Seychelles|SL Sierra Leone|SG Singapore|SK Slovakia|SI Slovenia|SB Solomon Islands|SO Somalia|ZA South Africa|KR South Korea|SS South Sudan|ES Spain|LK Sri Lanka|SD Sudan|SR Suriname|SE Sweden|CH Switzerland|SY Syria|' +
    'TW Taiwan|TJ Tajikistan|TZ Tanzania|TH Thailand|TL Timor-Leste|TG Togo|TO Tonga|TT Trinidad and Tobago|TN Tunisia|TR Turkey|TM Turkmenistan|TV Tuvalu|UG Uganda|UA Ukraine|AE United Arab Emirates|GB United Kingdom|US United States|UY Uruguay|UZ Uzbekistan|VU Vanuatu|VA Vatican City|VE Venezuela|VN Vietnam|YE Yemen|ZM Zambia|ZW Zimbabwe|' +
    'XK Kosovo|HK Hong Kong|MO Macao|PR Puerto Rico|GP Guadeloupe|MQ Martinique|GF French Guiana|RE Reunion|GL Greenland|NC New Caledonia|PF French Polynesia')
    .split('|').map((x) => ({ code: x.slice(0, 2), name: x.slice(3) }));

// French / Kreyòl / common alternative names
const ALIASES = {
    ayiti: 'HT', haïti: 'HT', haiti: 'HT',
    etazini: 'US', 'etats-unis': 'US', 'états-unis': 'US', 'etats unis': 'US', usa: 'US', america: 'US', amerique: 'US',
    'repiblik dominikèn': 'DO', 'republique dominicaine': 'DO', 'république dominicaine': 'DO', dominikani: 'DO',
    frans: 'FR', allemagne: 'DE', almay: 'DE', espagne: 'ES', espay: 'ES', italie: 'IT', itali: 'IT', bresil: 'BR', brésil: 'BR', brezil: 'BR',
    chine: 'CN', chin: 'CN', japon: 'JP', japan: 'JP', jamaique: 'JM', jamaïque: 'JM', jamayik: 'JM', 'royaume-uni': 'GB', uk: 'GB', angleterre: 'GB', england: 'GB', angletè: 'GB',
    suisse: 'CH', swis: 'CH', belgique: 'BE', beljik: 'BE', 'pays-bas': 'NL', 'pay ba': 'NL', russie: 'RU', risi: 'RU', mexique: 'MX', meksik: 'MX',
    'cote d ivoire': 'CI', "côte d'ivoire": 'CI', 'kot divwa': 'CI', maroc: 'MA', maròk: 'MA', algerie: 'DZ', alje: 'DZ', tunisie: 'TN', tinizi: 'TN', egypte: 'EG', ejip: 'EG',
    turquie: 'TR', tiki: 'TR', inde: 'IN', lend: 'IN', coree: 'KR', 'corée du sud': 'KR', 'coree du sud': 'KR', 'corée du nord': 'KP', 'coree du nord': 'KP',
    'afrique du sud': 'ZA', 'afrik di sid': 'ZA', 'arabie saoudite': 'SA', 'arabi saoudit': 'SA', 'emirats arabes unis': 'AE', 'émirats arabes unis': 'AE', uae: 'AE',
    'rd congo': 'CD', drc: 'CD', 'republique du congo': 'CG', 'république du congo': 'CG', 'nouvelle-zelande': 'NZ', 'nouvelle zélande': 'NZ', pologne: 'PL', polòy: 'PL',
    grece: 'GR', grès: 'GR', suede: 'SE', syèd: 'SE', norvege: 'NO', norvèj: 'NO', danemark: 'DK', danmak: 'DK', irlande: 'IE', islann: 'IE', islande: 'IS', autriche: 'AT', otrich: 'AT',
    perou: 'PE', pewou: 'PE', bolivie: 'BO', kolonbi: 'CO', colombie: 'CO', venezuela: 'VE', venezwela: 'VE', equateur: 'EC', ekwatè: 'EC', 'costa rica': 'CR', kiba: 'CU', canada: 'CA', kanada: 'CA',
};

const flagOf = (code) => String.fromCodePoint(...[...code.toUpperCase()].map((ch) => 0x1F1E6 + ch.charCodeAt(0) - 65));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const ALIAS_N = Object.fromEntries(Object.entries(ALIASES).map(([k, v]) => [norm(k), v]));

function findCountries(q) {
    const n = norm(q);
    if (!n) return [];
    if (n.length === 2) {
        const byCode = COUNTRIES.find((c) => c.code.toLowerCase() === n);
        if (byCode) return [byCode];
    }
    if (ALIAS_N[n]) return COUNTRIES.filter((c) => c.code === ALIAS_N[n]);
    const exact = COUNTRIES.find((c) => norm(c.name) === n);
    if (exact) return [exact];
    const starts = COUNTRIES.filter((c) => norm(c.name).startsWith(n));
    if (starts.length) return starts;
    return COUNTRIES.filter((c) => norm(c.name).includes(n));
}

add({
    name: 'pays',
    aliases: ['peyi', 'country', 'flag', 'drapo', 'drapeau'],
    run: async (ctx) => {
        const q = ctx.text.trim();
        const sorted = COUNTRIES.slice().sort((a, b) => a.name.localeCompare(b.name));

        if (!q) {
            const r = COUNTRIES[Math.floor(Math.random() * COUNTRIES.length)];
            return ctx.reply(L(ctx,
                `🌍 Voye non yon peyi pou w wè drapo li.\nEgzanp : ${ctx.prefix}pays Haiti\n${ctx.prefix}pays list = tout drapo yo\n\nHasard : ${flagOf(r.code)} ${r.name}`,
                `🌍 Send a country name to get its flag.\nExample: ${ctx.prefix}pays Haiti\n${ctx.prefix}pays list = all flags\n\nRandom: ${flagOf(r.code)} ${r.name}`));
        }

        if (['list', 'lis', 'all', 'tout'].includes(q.toLowerCase())) {
            const size = 65;
            for (let i = 0; i < sorted.length; i += size) {
                const part = sorted.slice(i, i + size).map((c) => `${flagOf(c.code)} ${c.name}`).join('\n');
                await ctx.reply(part);
            }
            return;
        }

        const found = findCountries(q);
        if (!found.length) return ctx.reply(L(ctx, `❌ Pa jwenn peyi "${q}".`, `❌ Country "${q}" not found.`));
        if (found.length > 1) {
            const shown = found.slice(0, 25).map((c) => `${flagOf(c.code)} ${c.name} (${c.code})`).join('\n');
            return ctx.reply(L(ctx, `🔎 Plizyè rezilta :\n${shown}`, `🔎 Several matches:\n${shown}`));
        }
        const c = found[0];
        const caption = `${flagOf(c.code)} ${c.name} (${c.code})`;
        if (ctx.platform === 'whatsapp') {
            try {
                await ctx.send({ image: { url: `https://flagcdn.com/w640/${c.code.toLowerCase()}.png` }, caption }, true);
                return;
            } catch (e) { /* fall back to the emoji below */ }
        }
        await ctx.reply(`${flagOf(c.code)}\n${caption}`);
    },
});

// =====================================================================  .hommiegpt  (AI assistant)
const history = new Map(); // chat+sender -> [{role, content}]
const MAX_TURNS = 6;

const SYSTEM = () => `You are Hommie GPT, the AI assistant of the bot "${site.bot.name}" on WhatsApp and Telegram. ` +
    'Answer questions like a helpful, friendly AI assistant (general knowledge, explanations, writing, translation, coding, advice). ' +
    'LANGUAGE: reply in English by default. Only if the user clearly writes in another language (Haitian Creole, French, Spanish...) or asks for one, reply in that language. ' +
    'EMOJIS: add 1-3 emojis that fit the situation and the mood (e.g. 😊 greetings, 💡 tips, 😂 jokes, 🙏 thanks, ⚠️ warnings, 😔 sad news). Do not put an emoji in every sentence. ' +
    'Keep answers clear and reasonably short for a chat app (no long markdown tables, no headings). ' +
    'If you do not know something or it may have changed recently, say so instead of inventing it.';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function postJson(url, headers, body, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 40000);
    try {
        const res = await fetch(url, { method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
        const raw = await res.text();
        let data = null;
        try { data = JSON.parse(raw); } catch (e) { /* not JSON */ }
        if (!res.ok) {
            const msg = (data && data.error && data.error.message) || (Array.isArray(data) && data[0] && data[0].error && data[0].error.message) || raw.slice(0, 200);
            const err = new Error(`HTTP ${res.status} ${msg}`);
            err.status = res.status;
            throw err;
        }
        return data;
    } finally {
        clearTimeout(timer);
    }
}

async function openaiStyle(base, key, model, messages, timeoutMs) {
    const data = await postJson(base + '/chat/completions', { Authorization: 'Bearer ' + key }, {
        model,
        max_tokens: 700,
        messages: [{ role: 'system', content: SYSTEM() }, ...messages],
    }, timeoutMs);
    return String(data.choices[0].message.content || '').trim();
}

// Gemini: short timeout per try, then switch quickly to other (lighter) "flash" models. Whole answer capped at ~35 s.
async function askGemini(key, messages) {
    const base = 'https://generativelanguage.googleapis.com/v1beta/openai';
    const wanted = process.env.AI_MODEL || 'gemini-flash-latest';
    const deadline = Date.now() + 35000;
    let lastErr;
    const attempt = async (model, tries) => {
        for (let i = 0; i < tries; i++) {
            const left = deadline - Date.now();
            if (left < 4000) throw lastErr || new Error('timeout');
            try {
                return await openaiStyle(base, key, model, messages, Math.min(12000, left));
            } catch (e) {
                lastErr = e;
                console.log(`hommiegpt [${model}] ${e.message}`);
                if (e.status && ![429, 500, 502, 503, 504].includes(e.status)) throw e; // 400/401/403/404: retrying is useless
                await sleep(800);
            }
        }
        throw lastErr;
    };
    try {
        return await attempt(wanted, 1);
    } catch (e) {
        if (process.env.AI_MODEL) { try { return await attempt(wanted, 1); } catch (e2) { throw e2; } } // the owner chose the model: no silent switch
        let ids = [];
        try {
            const res = await fetch(base + '/models', { headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(5000) });
            const j = await res.json();
            ids = (j.data || []).map((m) => String(m.id || '').replace(/^models\//, ''))
                .filter((id) => /flash/i.test(id) && !/(image|tts|live|audio|preview-|embedding)/i.test(id) && id !== wanted)
                .sort((x, y) => (/lite/i.test(y) ? 1 : 0) - (/lite/i.test(x) ? 1 : 0)); // lighter models first
        } catch (e2) { console.log('hommiegpt models list failed:', e2 && e2.message); }
        const known = ['gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'].filter((id) => id !== wanted && !ids.includes(id));
        ids = [...ids, ...known];
        console.log('hommiegpt fallback models:', ids.slice(0, 5).join(', '));
        for (const id of ids.slice(0, 5)) {
            try { return await attempt(id, 1); } catch (e3) { if (Date.now() > deadline - 4000) break; }
        }
        throw lastErr || e;
    }
}

// Groq: ask the API which chat models this key can use (cached 10 min), fastest-looking first
let groqCache = { at: 0, ids: [] };
async function groqModels(base, key) {
    if (groqCache.ids.length && Date.now() - groqCache.at < 600000) return groqCache.ids;
    try {
        const res = await fetch(base + '/models', { headers: { Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(8000) });
        const j = await res.json();
        const ids = (j.data || [])
            .filter((m) => m && m.id && m.active !== false)
            .map((m) => String(m.id))
            .filter((id) => !/(whisper|tts|guard|embed|playai|orpheus|safeguard|vision-preview|compound)/i.test(id));
        const score = (id) => (/(instant|8b|mini|small)/i.test(id) ? 0 : /(llama|gpt-oss|qwen|gemma|mistral)/i.test(id) ? 1 : 2);
        ids.sort((x, y) => score(x) - score(y));
        console.log('hommiegpt groq models:', ids.slice(0, 6).join(', '));
        if (ids.length) groqCache = { at: Date.now(), ids };
        return ids;
    } catch (e) {
        console.log('hommiegpt groq models list failed:', e && e.message);
        return groqCache.ids;
    }
}

async function askAI(messages) {
    const key = process.env.AI_API_KEY;
    const provider = (process.env.AI_PROVIDER || 'anthropic').toLowerCase();
    if (provider === 'groq') {
        const base = 'https://api.groq.com/openai/v1';
        const list = await groqModels(base, key);
        const models = [process.env.AI_MODEL, ...list].filter((m, i, arr) => m && arr.indexOf(m) === i).slice(0, 4);
        if (!models.length) throw new Error('no Groq model available for this key');
        let lastErr;
        for (const model of models) {
            try { return await openaiStyle(base, key, model, messages, 15000); } catch (e) {
                lastErr = e;
                console.log(`hommiegpt [groq ${model}] ${e.message}`);
                if (e.status && [401, 403].includes(e.status)) throw e; // bad key: switching model will not help
            }
        }
        throw lastErr;
    }
    if (provider === 'gemini') return askGemini(key, messages);
    if (provider === 'openai') {
        const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
        return openaiStyle(base, key, process.env.AI_MODEL || 'gpt-4o-mini', messages);
    }
    const data = await postJson('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, {
        model: process.env.AI_MODEL || 'claude-haiku-5-5',
        max_tokens: 700,
        system: SYSTEM(),
        messages,
    });
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}

add({
    name: 'hommiegpt',
    aliases: ['hommie-gpt', 'hommie', 'gpt', 'ai', 'ia'],
    run: async (ctx) => {
        let q = ctx.text.trim();
        if (!q) {
            return ctx.reply(L(ctx,
                `🤖 *Hommie GPT* — poze m nenpòt kesyon.\nEgzanp : ${ctx.prefix}hommiegpt Kisa ki kapital Kanada ?`,
                `🤖 *Hommie GPT* — ask me anything.\nExample: ${ctx.prefix}hommiegpt What is the capital of Canada?`));
        }
        if (!process.env.AI_API_KEY) {
            return ctx.reply(L(ctx,
                '⚠️ Hommie GPT poko aktive : pwopriyetè a dwe mete varyab AI_API_KEY sou sèvè a.',
                '⚠️ Hommie GPT is not active yet: the owner must set the AI_API_KEY variable on the server.'));
        }
        if (q.length > 2000) q = q.slice(0, 2000);
        const key = ctx.number + ':' + ctx.jid + ':' + (ctx.sender || '');
        const past = history.get(key) || [];
        const messages = [...past, { role: 'user', content: q }];
        try {
            const answer = await askAI(messages);
            if (!answer) throw new Error('empty answer');
            history.set(key, [...messages, { role: 'assistant', content: answer }].slice(-MAX_TURNS * 2));
            if (history.size > 500) history.delete(history.keys().next().value);
            // a reply must never start with the command prefix
            const safe = answer.startsWith(site.bot.prefix) ? '\u200B' + answer : answer;
            await ctx.reply(safe.slice(0, 3800));
        } catch (e) {
            console.log('hommiegpt error:', e && e.message);
            await ctx.reply(L(ctx, '❌ Hommie GPT pa disponib kounye a. Eseye ankò talè.', '❌ Hommie GPT is unavailable right now. Please try again later.'));
        }
    },
});

add({
    name: 'aimodels',
    category: 'owner',
    ownerOnly: true,
    run: async (ctx) => {
        if (!process.env.AI_API_KEY) return ctx.reply('AI_API_KEY missing.');
        const provider = (process.env.AI_PROVIDER || 'anthropic').toLowerCase();
        if (provider === 'groq') {
            const ids = await groqModels('https://api.groq.com/openai/v1', process.env.AI_API_KEY);
            return ctx.reply('Groq models (' + ids.length + '):\n' + ids.slice(0, 40).join('\n') + '\n\nCurrent: ' + (process.env.AI_MODEL || 'auto'));
        }
        if (provider !== 'gemini') return ctx.reply('Provider: ' + provider + ' / model: ' + (process.env.AI_MODEL || 'default'));
        try {
            const res = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/models', { headers: { Authorization: 'Bearer ' + process.env.AI_API_KEY }, signal: AbortSignal.timeout(10000) });
            const j = await res.json();
            if (!res.ok) return ctx.reply('HTTP ' + res.status + ' ' + JSON.stringify(j).slice(0, 300));
            const ids = (j.data || []).map((m) => String(m.id).replace(/^models\//, '')).filter((x) => /gemini/i.test(x));
            await ctx.reply('Gemini models (' + ids.length + '):\n' + ids.slice(0, 40).join('\n') + '\n\nCurrent: ' + (process.env.AI_MODEL || 'gemini-flash-latest'));
        } catch (e) {
            await ctx.reply('Error: ' + (e && e.message));
        }
    },
});

module.exports = { findCountries, flagOf };
