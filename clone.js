/**
 * ======================================================
 *  clone.js  —  SÈL FICHYE OU BEZWEN EDITE POU PERSONALIZE
 * ======================================================
 *  Tout sa sit la ak bot la montre (non, logo, nimewo pwopriyetè,
 *  lyen gwoup, koulè, tèks ...) li soti isit la.
 *
 *  Ou ka itilize sa yo nan nenpòt tèks anba a:
 *    {name}         -> brand.name
 *    {botName}      -> brand.botName
 *    {owner}        -> brand.owner
 *    {developer}    -> brand.developer
 *    {ownerNumber}  -> nimewo pwopriyetè a (ak +)
 *    {group}        -> lyen gwoup WhatsApp la
 *    {prefix}       -> prefiks kòmand yo (egzanp .)
 *    {year}         -> ane an kou
 *
 *  Texts shown to users (menus, replies, website) are in i18n.js.
 */

module.exports = {

  // ------------------------------------------------------------
  //  BRANDING
  // ------------------------------------------------------------
  brand: {
    name: 'Hommie-MD pito',
    botName: '𝑯𝒐𝒎𝒎𝒊𝒆-𝑴𝑫 𝒑𝒊𝒕𝒐',
    owner: 'Family LFI 🎅',
    developer: 'DIMi-XHOMMIExTahyga',
    siteTitle: '{name}',          // tit nan ba anwo a (toujou an MAJIskil)
  },

  // ------------------------------------------------------------
  //  LOGO  (mete yon fichye logo.png nan rasin pwojè a, oswa itilize lyen an)
  // ------------------------------------------------------------
  logo: {
    url: 'https://files.catbox.moe/g0tpyh.jpg',
  },

  // ------------------------------------------------------------
  //  VIDEO  (voye ak repons .alive ak .ping — lyen dirèk yon fichye .mp4)
  //  Kite vid ('') pou voye sèlman tèks la. Pi piti videyo a ye, pi vit repons lan ye (< 5 MB).
  // ------------------------------------------------------------
  media: {
    video: 'https://files.catbox.moe/2ltftf.mp4',
  },

  // ------------------------------------------------------------
  //  PWOPRIYETÈ  (kòmand .owner + kòmand ki pou pwopriyetè sèlman)
  // ------------------------------------------------------------
  owner: {
    name: 'DIMi md-X HOMMIE',
    number: 'By Family LFI 🎅',
  },

  // ------------------------------------------------------------
  //  GWOUP WHATSAPP  (parèt anba kèk repons bot la voye)
  // ------------------------------------------------------------
  group: {
    link: 'https://chat.whatsapp.com/E8Bh0pL3q8NBn6WqDCDiaL?s=cl&p=a&iam=2',
    telegramLink: 'https://t.me/+ErkMoSrnqd41YTA5',   // Telegram group
    channelLink: 'https://whatsapp.com/channel/0029VbAxe8BFSAt3bdKOYO3c',   // WhatsApp channel
  },

  // ------------------------------------------------------------
  //  LANGUAGE  (default language of the bot AND the website)
  //  'en' = English (default) | 'ht' = Kreyòl
  //  Each chat can change it with the .lang command. All texts are in i18n.js.
  //  You can also set it with the BOT_LANGUAGE environment variable.
  // ------------------------------------------------------------
  language: 'en',

  // ------------------------------------------------------------
  //  BOT
  // ------------------------------------------------------------
  bot: {
    prefix: '.',

    // Maximum number of WhatsApp numbers connected on the same server.
    // Render free plan = 512 MB RAM, keep it low (8-10). You can also use the MAX_SESSIONS variable.
    maxSessions: 10,
  },

  // ------------------------------------------------------------
  //  TELEGRAM  (optional — the bot answers on Telegram too, same commands)
  //  1) Create a bot with @BotFather and copy its token.
  //  2) On Render add the variable TELEGRAM_BOT_TOKEN = <token>.
  //  That is all. The values below are optional:
  //    ownerIds       your Telegram numeric id(s), separated by commas (send .id to the bot to see yours)
  //                   (or use the TELEGRAM_OWNER_ID variable)
  //    ownerUsername  your Telegram username, without @
  //    username       the bot username, without @ (found automatically)
  // ------------------------------------------------------------
  telegram: {
    username: 'HommieMD_bot',
    ownerIds: '',
    ownerUsername: '',
  },

  // ------------------------------------------------------------
  //  TÈM  (koulè + layout + mode)
  // ------------------------------------------------------------
  theme: {
    color: 'green',      // green, blue, red, purple, orange, pink, cyan, gold ... oswa '#ff0055'
    layout: 'modern',    // modern | gradient | glass | minimal | cyber
    mode: 'dark',        // dark | light
  },
};
