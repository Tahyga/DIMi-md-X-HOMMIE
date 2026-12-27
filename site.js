/**
 * site.js
 *
 * Loads clone.js, fills in defaults for anything missing, and renders the
 * HTML pages in /views with the user's branding + theme, and exposes the
 * bot helpers (prefix, owner, group footer, logo). Edit clone.js, not this file.
 */
const fs = require('fs');
const path = require('path');
const i18n = require('./i18n');

// ---------- defaults (used for anything missing in clone.js) ----------
const DEFAULTS = {
    brand: {
        name: 'DIMi md-X HOMMIE',
        botName: 'DIMi md-X HOMMIE',
        owner: 'DIMi md-X HOMMIE',
        developer: 'DIMi md-X HOMMIE',
        siteTitle: '{name}',
    },
    logo: { url: '' },
    media: { video: '' },
    owner: { name: '', number: '' },
    group: { link: '', telegramLink: '', channelLink: '' },
    language: 'en',
    bot: {
        prefix: '.',
        maxSessions: 10,
    },
    telegram: { username: '', ownerIds: '', ownerUsername: '' },
    theme: { color: 'green', layout: 'modern', mode: 'dark' },
};

let user = {};
try {
    user = require('./clone');
} catch (e) {
    console.log('[site] clone.js could not be loaded, using defaults:', e.message);
}

// deep merge; a value the user set (even '') always wins, undefined/null fall back
function merge(base, extra) {
    const out = {};
    for (const k of Object.keys(base)) {
        const b = base[k];
        const x = extra && extra[k];
        if (b && typeof b === 'object') out[k] = merge(b, x && typeof x === 'object' ? x : {});
        else if (x === undefined) out[k] = b;
        else if (x === null) out[k] = '';
        else out[k] = x;
    }
    return out;
}
const config = merge(DEFAULTS, user);

// ---------- helpers ----------
const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ownerDigits = String(config.owner.number || '').replace(/[^0-9]/g, '');

const vars = {
    name: String(config.brand.name),
    botName: String(config.brand.botName),
    owner: String(config.brand.owner),
    developer: String(config.brand.developer),
    year: String(new Date().getFullYear()),
    prefix: String(config.bot.prefix || '.'),
    ownerNumber: ownerDigits ? '+' + ownerDigits : '',
    group: String(config.group.link || '').trim(),
    channel: String(config.group.channelLink || '').trim(),
    tgGroup: String(config.group.telegramLink || '').trim(),
    ownerTelegram: '',
};
// plain-text fill (WhatsApp messages)
const fill = (tpl) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
// html fill (values are escaped, the template itself may contain tags like <b>)
const fillHtml = (tpl) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? esc(vars[k]) : m));

// ---------- theme ----------
const LAYOUTS = ['modern', 'gradient', 'glass', 'minimal', 'cyber'];
const LAYOUT_ALIASES = { glassmorphism: 'glass', neon: 'cyber', cyberpunk: 'cyber', clean: 'minimal', default: 'modern' };

// friendly names -> nicer, brighter shades. Anything else is passed to CSS as-is
// (so every CSS colour name, hex, rgb() ... works too).
const COLOR_ALIASES = {
    green: '#00e676', blue: '#2979ff', red: '#ff1744', purple: '#aa5cff', orange: '#ff9100',
    pink: '#ff4081', cyan: '#00e5ff', yellow: '#ffea00', teal: '#1de9b6', gold: '#ffc400',
    lime: '#c6ff00', indigo: '#6c63ff', violet: '#b388ff', white: '#f5f5f5', black: '#2b2b2b',
    silver: '#cfd8dc', grey: '#90a4ae', gray: '#90a4ae', brown: '#c68642', maroon: '#e53950',
    navy: '#3d5afe', aqua: '#18ffff', magenta: '#ff2bd6', mint: '#69f0ae', sky: '#40c4ff',
    rose: '#ff5c8d', emerald: '#00e676', ruby: '#ff1744',
};

function pickTheme() {
    let layout = String(config.theme.layout || 'modern').trim().toLowerCase();
    layout = LAYOUT_ALIASES[layout] || layout;
    if (!LAYOUTS.includes(layout)) {
        console.log(`[site] Unknown layout "${config.theme.layout}". Use one of: ${LAYOUTS.join(', ')}. Using "modern".`);
        layout = 'modern';
    }
    const mode = String(config.theme.mode || 'dark').trim().toLowerCase() === 'light' ? 'light' : 'dark';
    const raw = String(config.theme.color || 'green').trim();
    let color = COLOR_ALIASES[raw.toLowerCase()] || raw;
    if (!/^[#a-zA-Z0-9(),.%\s/-]{1,60}$/.test(color)) color = COLOR_ALIASES.green; // sanitise
    return { layout, mode, color };
}

// ---------- logo ----------
function findLogo() {
    for (const ext of ['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'ico']) {
        const f = path.join(__dirname, 'logo.' + ext);
        if (fs.existsSync(f)) return f;
    }
    return null;
}
const logoFile = findLogo();
let logoSrc = '';
if (logoFile) logoSrc = '/brand-logo?v=' + Math.round(fs.statSync(logoFile).mtimeMs);
else if (config.logo.url && String(config.logo.url).trim()) logoSrc = String(config.logo.url).trim();

// ---------- language ----------
const DEFAULT_LANG = i18n.normalize(process.env.BOT_LANGUAGE || config.language) || 'en';

// ---------- telegram (filled in by telegram.js once the bot is running) ----------
const telegram = {
    token: String(process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    username: String(process.env.TELEGRAM_BOT_USERNAME || config.telegram.username || '').replace(/^@/, '').trim(),
    ownerIds: String(process.env.TELEGRAM_OWNER_ID || config.telegram.ownerIds || '')
        .split(/[\s,;]+/).filter((x) => /^\d+$/.test(x)),
    ownerUsername: String(process.env.TELEGRAM_OWNER_USERNAME || config.telegram.ownerUsername || '').replace(/^@/, '').trim().toLowerCase(),
};
telegram.enabled = !!telegram.token;
telegram.url = () => (telegram.username ? 'https://t.me/' + telegram.username : '');

// ---------- bot helpers (used by manager.js / handler.js / commands.js / guards.js) ----------
const bot = {
    prefix: vars.prefix,
    defaultLang: DEFAULT_LANG,
    maxSessions: Math.max(1, Number(process.env.MAX_SESSIONS || config.bot.maxSessions) || 10),
    ownerDigits,
    ownerNumber: vars.ownerNumber,
    ownerName: String(config.owner.name || config.brand.owner),
    groupLink: vars.group,
    name: vars.name,
    botName: vars.botName,
    fill,
    // translated text, with the usual placeholders ({name}, {botName}, {prefix}, {group} ...) pre-filled
    t: (lang, key, extra) => i18n.t(lang, key, Object.assign({}, vars, extra || {})),
    // the group link shown at the bottom of some replies ('' when none is configured)
    groupFor: (platform) => (platform === 'telegram' && config.group.telegramLink ? String(config.group.telegramLink).trim() : vars.group),
    footer: (lang, platform) => {
        const lines = [];
        if (vars.group) lines.push(i18n.t(lang, 'footer.group', { group: vars.group }));
        if (vars.channel) lines.push(i18n.t(lang, 'footer.channel', { link: vars.channel }));
        if (vars.tgGroup) lines.push(i18n.t(lang, 'footer.tgGroup', { link: vars.tgGroup }));
        return lines.join('\n\n');
    },
    // add the footer (group link) at the bottom of a reply
    withFooter: (text, lang, platform) => {
        const f = bot.footer(lang, platform);
        return f ? String(text).trimEnd() + '\n\n' + f : String(text);
    },
    welcome: (lang, platform) => bot.withFooter(bot.t(lang, 'welcome.connected'), lang, platform),
    // value usable as the `video` field of a WhatsApp message ({url}), or null
    videoSource: () => {
        const u = String(config.media.video || '').trim();
        return u ? { url: u } : null;
    },
    // value usable as the `image` field of a WhatsApp message (Buffer or {url}), or null
    logoSource: () => {
        if (logoFile) {
            try { return fs.readFileSync(logoFile); } catch (e) { /* fall through */ }
        }
        const u = String(config.logo.url || '').trim();
        return u ? { url: u } : null;
    },
};

// ---------- page rendering ----------
const headScript = `(function(){try{var d=document.documentElement,c=d.getAttribute('data-color');
if(!c||!window.CSS||!CSS.supports('color',c))return;d.style.setProperty('--accent',c);
var e=document.createElement('span');e.style.color=c;d.appendChild(e);var rgb=getComputedStyle(e).color;d.removeChild(e);
var m=rgb.match(/[\\d.]+/g);if(!m||m.length<3)return;var r=+m[0]/255,g=+m[1]/255,b=+m[2]/255;
var L=0.2126*r+0.7152*g+0.0722*b;d.style.setProperty('--on-accent',L>0.5?'#03130a':'#ffffff');
var mx=Math.max(r,g,b),mn=Math.min(r,g,b),h=0,s=0,l=(mx+mn)/2;
if(mx!==mn){var dl=mx-mn;s=l>.5?dl/(2-mx-mn):dl/(mx+mn);h=mx===r?(g-b)/dl+(g<b?6:0):mx===g?(b-r)/dl+2:(r-g)/dl+4;h*=60;}
h=s<.12?265:(h+50)%360;
d.style.setProperty('--accent-2','hsl('+Math.round(h)+','+Math.round(Math.max(s,.55)*100)+'%,'+Math.round(Math.min(Math.max(l,.45),.65)*100)+'%)');
}catch(x){}})();`;

// pages live in /views, but a flat upload (files next to site.js) works too
const viewFile = (name) => {
    const inFolder = path.join(__dirname, 'views', name);
    return fs.existsSync(inFolder) ? inFolder : path.join(__dirname, name);
};
const themeCss = fs.readFileSync(viewFile('theme.css'), 'utf8');
const cache = {};

/**
 * Render a page. Placeholders in /views:
 *   {{t:key}}  translated text (escaped)      {{h:key}}  translated text containing HTML (<b> ...)
 *   {{NAME}}   values built below              <!--TG--> ... <!--/TG-->  only kept when the Telegram bot is set up
 */
function render(view, lang) {
    lang = i18n.normalize(lang) || DEFAULT_LANG;
    const tgUrl = telegram.url();
    const key = view + ':' + lang + ':' + tgUrl;
    if (cache[key]) return cache[key];
    const th = pickTheme();
    let html = fs.readFileSync(viewFile(view + '.html'), 'utf8');

    const T = (k) => bot.t(lang, k);
    const logoImg = (alt) => (logoSrc ? `<img src="${esc(logoSrc)}" alt="${esc(alt)}" />` : '');
    const badgeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z"/></svg>';
    const footerHtml = i18n.t(lang, 'site.footer', {
        name: esc(vars.name), developer: esc(vars.developer), ownerNumber: esc(vars.ownerNumber),
    });
    const switcher = i18n.LANGS.length > 1
        ? '<div class="lang-switch">' + i18n.LANGS.map((l) =>
            `<a href="?lang=${l}" class="${l === lang ? 'active' : ''}" title="${esc(i18n.LANG_NAMES[l] || l)}">${esc(i18n.SWITCH_LABELS[l] || l.toUpperCase())}</a>`).join('') + '</div>'
        : '';
    // strings the pair page's JavaScript needs
    const jsKeys = ['js.invalid', 'js.generating', 'js.noCode', 'js.net', 'js.copied', 'js.copyManual',
        'st.idleTitle', 'st.idleMsg', 'st.waitTitle', 'st.waitMsg', 'st.okTitle', 'st.okMsg', 'st.failTitle', 'st.failMsg',
        'st.expTitle', 'st.expMsg', 'st.toTitle', 'st.toMsg', 'st.noCodeTitle', 'pair.btn'];
    const jsDict = {};
    for (const k of jsKeys) jsDict[k] = T(k);

    const map = {
        LANG: lang,
        HTML_ATTRS: `data-layout="${th.layout}" data-mode="${th.mode}" data-color="${esc(th.color)}"`,
        THEME_HEAD:
            (logoSrc ? `<link rel="icon" href="${esc(logoSrc)}" />\n` : '') +
            `<meta name="author" content="${esc(vars.owner)}" />\n` +
            `<style>\n${themeCss}\n</style>\n<script>${headScript}</script>`,
        BRAND: esc(vars.name),
        BOTNAME: esc(vars.botName),
        SITE_TITLE: esc(fill(config.brand.siteTitle)),
        NAV_LOGO: logoSrc
            ? `<a class="brand-logo" href="#home" aria-label="${esc(vars.name)}">${logoImg(vars.name + ' logo')}</a>`
            : '<span class="brand-logo brand-logo--empty"></span>',
        PAIR_LOGO: logoImg(vars.botName),
        LANG_SWITCH: switcher,
        HERO_BADGE: T('site.badge') ? `<div class="badge">${badgeIcon} ${esc(T('site.badge'))}</div>` : '',
        HERO_TITLE: T('site.title') ? `<h1><b>${esc(T('site.title'))}</b></h1>` : '',
        HERO_DESC: T('site.desc') ? `<p>${esc(T('site.desc'))}</p>` : '',
        FOOTER: footerHtml ? `<footer>\n  <p>${footerHtml}</p>\n</footer>` : '',
        GROUP_LINK: esc(vars.group),
        CHANNEL_LINK: esc(vars.channel),
        TG_GROUP_LINK: esc(vars.tgGroup),
        GROUP_LINK_JSON: JSON.stringify(vars.group).replace(/</g, '\\u003c'),
        TG_URL: esc(tgUrl),
        OWNER_NUMBER: esc(vars.ownerNumber),
        I18N_JSON: JSON.stringify(jsDict).replace(/</g, '\\u003c'),
    };

    // optional blocks (removed when the link is empty)
    if (!vars.channel) html = html.replace(/<!--CH-->[\s\S]*?<!--\/CH-->/g, '');
    if (!vars.tgGroup) html = html.replace(/<!--TGG-->[\s\S]*?<!--\/TGG-->/g, '');
    html = html.replace(/<!--\/?(CH|TGG)-->/g, '');

    // Telegram-only blocks
    html = tgUrl
        ? html.replace(/<!--\/?TG-->/g, '')
        : html.replace(/<!--TG-->[\s\S]*?<!--\/TG-->/g, '');
    html = html.replace(/\{\{t:([\w.]+)\}\}/g, (m, k) => esc(T(k)));
    html = html.replace(/\{\{h:([\w.]+)\}\}/g, (m, k) => T(k));
    html = html.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in map ? map[k] : m));
    cache[key] = html;
    return html;
}

module.exports = { config, render, bot, logoFile, telegram, i18n };
