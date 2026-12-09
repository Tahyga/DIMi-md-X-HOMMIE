# DIMi md-X HOMMIE

Bot WhatsApp + Telegram ak yon paj koneksyon : moun nan antre nimewo li, pran yon **kòd 8 chif**, epi antre l nan
WhatsApp > Aparèy konekte. Pa gen Session ID. Sesyon yo sere sou sèvè a (dosye `sessions/`) epi yo rekonekte otomatikman lè sèvè a rdemare.

## Fichye ki enpòtan

| Fichye | Wòl |
|---|---|
| `clone.js` | **Konfigirasyon** : non, logo, videyo (`.alive`/`.ping`), nimewo pwopriyetè, lyen gwoup, prefiks, **lang pa defo**, Telegram, koulè |
| `i18n.js` | **Tout tèks** bot la ak sit la, an anglè (pa defo) ak kreyòl. Se la ou ajoute yon lòt lang |
| `commands.js` | Kòmand jeneral — ajoute pa w yo isit la (gade egzanp anndan fichye a) |
| `groupcmds.js` | **Kòmand gwoup** (promote, kick, tagall, antilink...) |
| `guards.js` | Anti-lyen, anti-mansyon ak mesaj byenveni (otomatik) |
| `telegram.js` | **Bot Telegram** (API ofisyèl) : menm kòmand yo ak WhatsApp |
| `handler.js` | Resevwa mesaj yo (WhatsApp ak Telegram), verifye pèmisyon yo epi lanse kòmand yo |
| `manager.js` | Kenbe chak nimewo WhatsApp konekte, jere kòd koneksyon an ak rekonèksyon |
| `pair.js` / `index.js` | Sèvè web (paj koneksyon + `/health`) |
| `views/` | Paj HTML yo |

## Lang (anglè pa defo)

- Lang pa defo bot la **ak sit la** se **anglè** (`language: 'en'` nan `clone.js`, oswa varyab `BOT_LANGUAGE`).
- Sit la gen yon bouton **EN | KR** anwo. Lang moun nan chwazi sou sit la vin lang bot la sou nimewo li.
- Nan nenpòt chat : `.lang ht` (kreyòl) oswa `.lang en` (anglè). Nan yon gwoup, se admin yo sèlman. Mèt kont WhatsApp la ka chanje lang tout bot la.
- Pou ajoute yon lang (egzanp fransè) : kopye blòk `en` nan `i18n.js`, tradui l, epi ajoute l nan `dict`, `LANG_NAMES` ak `SWITCH_LABELS`.

## Kòmand yo

`.menu` montre **sèlman non kòmand yo** (pa gen deskripsyon). `.menu group` montre sèlman kòmand gwoup yo.

**Jeneral** : `.menu` `.ping` `.alive` `.runtime` `.owner` `.group` `.lang` `.id` `.logout` (WhatsApp, mèt kont lan sèlman) `.users` (pwopriyetè a sèlman)

**Gwoup** (admin gwoup yo sèlman, e bot la dwe admin tou — gade anba) :

| Kòmand | Sa l fè |
|---|---|
| `.promote @moun` / `.demote @moun` | Fè yon moun admin / retire estati admin |
| `.kick @moun` | Retire yon moun (kreyatè gwoup la ak bot la pwoteje) |
| `.kickall` → `.kickall confirm` | Retire tout manm òdinè (admin yo rete), pa pakèt 5, maksimòm 200 pa fwa |
| `.mute [minit]` / `.unmute` | Fèmen gwoup la (sèlman admin ekri) / louvri l. `.mute 30` louvri l ankò apre 30 min |
| `.tag mesaj` | Mesaj ki make tout moun san lis (oswa reponn yon mesaj ak `.tag`) |
| `.tagall mesaj` | Make tout moun ak yon lis |
| `.tagadmins` / `.admins` | Make admin yo / lis admin yo (tout moun ka wè lis la) |
| `.antilink on` / `kick` / `off` (+ `wa`) | Efase lyen (sèlman lyen envitasyon si `wa`), ak retire moun nan si `kick` |
| `.antimention on` / `kick` / `off` [n] | Efase mesaj ki make `n` moun oswa plis (default 5), @tout moun, ak mansyon gwoup nan yon estati |
| `.welcome on` / `off` | Mesaj byenveni ak orevwa |
| `.link` / `.revoke` | Lyen envitasyon / chanje lyen an |
| `.setname` / `.setdesc` | Chanje non / deskripsyon gwoup la |
| `.del` | Efase yon mesaj (reponn li ak `.del`) |
| `.groupinfo` | Enfòmasyon sou gwoup la |

Remak enpòtan :
- Sou **WhatsApp**, bot la se kont moun ki konekte a. Pou `.promote`, `.kick`, `.mute`, `.antilink`... mache, **kont sa a dwe admin nan gwoup la**.
- Sou **Telegram**, bot la se pwòp kont li (`@NonBot`) : ajoute l nan gwoup la epi fè l admin.
- Anti-lyen ak anti-mansyon pa janm touche admin yo, epi yo pa fè anyen si bot la pa admin.
- Paramèt gwoup yo (antilink, antimention, welcome, lang) sere nan `sessions/<nimewo>/settings.json` (Telegram : `sessions/telegram/`).

Lyen gwoup la parèt anba : mesaj bienvini an, `.menu`, `.alive`, `.owner` ak `.group`.

Pou ajoute kòmand ou : `commands.js` (jeneral) oswa `groupcmds.js` (gwoup). Gade egzanp ak lis opsyon (`group`, `admin`, `botAdmin`, `ownerOnly`, `platforms`...) anlè `commands.js`. Tèks yo mete nan `i18n.js` epi yo itilize ak `ctx.t('kle')`.

## Telegram

Pa gen anyen pou "konekte" sou Telegram : moun yo louvri bot la epi voye `/start`. Menm kòmand yo mache (`/menu`, `/promote`, `/tagall`... oswa ak `.`).

1. Sou Telegram, louvri **@BotFather** → `/newbot` → chwazi yon non → kopye **token** la.
2. Sou Render → sèvis la → **Environment** → ajoute `TELEGRAM_BOT_TOKEN` = token la → Save. (Pa mete token an nan GitHub.)
3. Opsyonèl : ajoute `TELEGRAM_OWNER_ID` = nimewo Telegram ou (voye `/id` bay bot la pou wè l) pou ou ka itilize `/users`.
4. Pou itilize l nan yon gwoup : ajoute bot la, **fè l admin** (efase mesaj, retire moun, fè admin). Si ou pa vle fè l admin, al nan @BotFather → `/setprivacy` → Disable.
5. Sit la montre otomatikman yon bouton "Open on Telegram" lè bot la mache.

Limit Telegram (se Telegram ki mete yo, pa bot la) :
- Yon bot pa ka wè lis tout manm yon gwoup. `.tagall`, `.tag` ak `.kickall` travay sou admin yo + manm bot la deja wè (ki ekri oswa antre depi bot la nan gwoup la).
- Pa gen "mansyon kache" ofisyèl : `.tag` itilize mansyon envizib, epi anti-mansyon bloke mansyon an mas sèlman.
- Bot Telegram pa gen pwoblèm entèdiksyon nimewo, e li kontinye mache apre yon redeploy (token an rete nan varyab yo).

## Deplwaye sou Render

1. Mete pwojè a sou GitHub (`git add . && git commit -m "DIMi md-X HOMMIE" && git push`).
2. Sou Render : **New + → Blueprint** (li li `render.yaml`) oswa **New + → Web Service** :
   - Build Command : `npm install --omit=dev`
   - Start Command : `npm start`
   - Health Check Path : `/health`
   - Varyab : `NODE_VERSION=22`
3. Louvri URL Render la → **Konekte nimewo ou**.

### Varyab opsyonèl

| Varyab | Sa l fè | Default |
|---|---|---|
| `MAX_SESSIONS` | Kantite nimewo maksimòm konekte an menm tan | `10` |
| `BOT_LANGUAGE` | Lang pa defo : `en` ou `ht` | `en` |
| `TELEGRAM_BOT_TOKEN` | Token bot Telegram (aktive Telegram) | — |
| `TELEGRAM_OWNER_ID` | ID Telegram pwopriyetè a (`/users`) | — |
| `TELEGRAM_OWNER_USERNAME` | Oswa non itilizatè Telegram li (san @) | — |
| `SESSIONS_DIR` | Kote sesyon yo sere (itilize `/var/data/sessions` ak yon disk Render) | `./sessions` |
| `KEEP_ALIVE` | `0` pou fèmen ping otomatik la | aktif sou Render |
| `LOG_LEVEL` | `info` / `debug` pou wè plis log | `silent` |

### Bagay pou konnen sou Render

- **Plan gratis pa gen disk pèsistan** : chak redeploy/restart efase dosye `sessions/`, donk moun yo dwe konekte ankò. Pou kenbe sesyon yo : plan peye + disk (gade liy ki an komantè nan `render.yaml`).
- **Plan gratis dòmi** apre ~15 min san vizit. Bot la voye yon ping bay pwòp URL li chak 10 min (`RENDER_EXTERNAL_URL`) pou l rete reveye.
- Plan gratis gen 512 MB RAM : kenbe `MAX_SESSIONS` ba (8-10).

## Sekirite

- Dosye `sessions/` gen aksè konplè ak kont WhatsApp moun ki konekte yo. **Pa janm mete l sou GitHub** (li nan `.gitignore`) epi pa pataje l.
- Kòd koneksyon an limite a 5 demann pa IP chak 10 minit.
- Bot la pa sere kontni mesaj yo.
