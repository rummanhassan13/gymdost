# Putting Nafaro online

Nothing here has been deployed yet. Do a first run with made-up data before any real gym uses it.

## What you need

| What | Free plan is enough for | Limits to know (read on 22 December 2026) |
| --- | --- | --- |
| Supabase (Postgres) | Trying it out | Paused after about a week without use, 500 MB, **no backups** |
| A place for the app: your own Node 22 hosting, or Vercel | Trying it out | Vercel's free plan is for **non-commercial use only** and allows one scheduled run a day. Own hosting needs about 512 MB to 1 GB of memory |
| Cloudflare Worker (`gateway/`) | About 25 door machines | 100,000 calls a day for the whole account |
| Cloudflare R2 | 10 GB of receipt pictures | May ask for a card to switch on |

Before gyms pay you: move off Vercel's free plan (or use your own hosting), and turn on backups.

## 1. Database

1. Make a Supabase project. Mumbai (`ap-south-1`) is close to Pakistan. Keep the database password safe.
2. In **Connect**, copy two addresses: "Session pooler" (port 5432) for setting up, "Transaction pooler" (port 6543) for the app. Add `?sslmode=require` to both.
3. On your computer:
   ```
   npm ci
   MIGRATION_DATABASE_URL="…5432…" npm run db:migrate
   ```
   Run this again after every update, before the new version starts.

Nafaro keeps its tables in their own `gymdost` schema. Don't add that schema to Supabase's "Exposed schemas".

## 2. Files

Make an R2 bucket, private (no public address), and an API token that can read and write only that bucket. Fill in the four `R2_*` settings. On your own server you can leave them empty and set `FILES_DIR` to a folder that is backed up.

## 3. The app

Settings are listed in `.env.example`. These have to be set: `DATABASE_URL`, `APP_URL`, `APP_SECRET`, `GATEWAY_SECRET`. Make the last two with `openssl rand -base64 48`. **Never change `APP_SECRET` afterwards:** it protects 2-step login and the links already sent to members. Never set `ALLOW_TEST_CLOCK` or `ALLOW_DEV_DEFAULTS` online.

**Your own hosting (cPanel or hPanel with Node.js, or a server):**
```
scripts/package-server.sh          # makes gymdost-server.tar.gz
```
Build it on Linux with the same kind of processor as the server. Unpack it there, set the settings, and start `server.js` with Node 22. The host has to give it an https address and restart it when it stops. If your hosting builds from Git instead, the build command is `npm run build` and the start command `npm start`.

**Docker:** `docker build -t gymdost .`, then run it with the settings and a volume on `/data`.

**Vercel:** import the repository and add the settings. `vercel.json` picks Mumbai and a daily run, which needs `CRON_SECRET`. The gateway below has to run the clock, because once a day is too seldom for reminders.

**What stands in front of it.** Limits on password tries count per internet address. The app takes that address from the web server in front of it (the last one in `X-Forwarded-For`), so there has to be one, and the app's own port must not be reachable from outside. If you put Cloudflare's proxy or another CDN in front, set `CLIENT_IP_HEADER` (`cf-connecting-ip` for Cloudflare) and let only the CDN reach the server.

Check it: `https://your-address/api/health` answers `{"ok":true}`.

### All on Vercel and Supabase, with nothing on your computer

Good for showing Nafaro with made-up data. It needs no Cloudflare account, but door machines can't connect without the gateway, because they speak plain http.

1. **Files:** in Supabase's Storage make a private bucket called `receipts`, and under Storage → S3 make an access key. Set `R2_ENDPOINT` to the endpoint shown there (it ends in `/storage/v1/s3`), `R2_REGION` to the project's region, `R2_BUCKET` to `receipts`, and the two keys. The free plan holds 1 GB.
2. **Database and clock:** a production build on Vercel brings the database up to date by itself (`scripts/on-deploy.ts`). With `CLOCK_IN_DATABASE=1` it also has Supabase call the clock every 5 minutes.
3. **Demo gym:** set `DEMO_LINKS` to two different long random texts with a comma between. The next production build makes the demo gym (20 minutes or more, once), and `/link/<first>` and `/link/<second>` let its owner (`owner@example.com`) and front desk (`desk@example.com`) choose their passwords within 7 days.
4. **Check:** set `CHECK_LIVE=1` for one more deployment. The build log then says what worked. Remove it afterwards.

## 4. The clock and the door

Deploy `gateway/` (its README has the steps), then set `DOOR_URL` in the app. It starts the clock every 5 minutes, which also keeps the free database awake. Without Cloudflare, let any scheduler call this every 5 minutes:
```
curl -fsS -X POST -H "x-gateway-secret: $GATEWAY_SECRET" https://your-address/api/jobs/tick
```
The admin area warns when the clock hasn't run for 30 minutes. Before you sell door access, do the test in `docs/DOOR.md` on one real machine.

## 5. First admin

`npm run make-admin -- "0300 1234567" --name "Your Name"` with `DATABASE_URL` and `APP_URL` set. Open the link it prints, choose a password, and turn on 2-step login. If the script says there is already an account with that number, it changes nothing: anyone can sign up with a number that isn't theirs. Make sure the account is really this person's before you add `--existing`.

## 6. The website's chat

It works with nothing set: it picks from our own written answers in English, Roman Urdu and Urdu (`src/server/chat/ready.ts`). That costs nothing and sends nothing to anyone. To have an AI answer in its own words, set these and restart:

| Setting | `anthropic` | `gemini` | `openai` (Groq, OpenRouter, Cloudflare Workers AI, OpenAI …) |
| --- | --- | --- | --- |
| `CHAT_PROVIDER` | `anthropic` | `gemini` | `openai` |
| `CHAT_API_KEY` | a key made only for this | the same | the same |
| `CHAT_MODEL` | empty = `claude-haiku-5-5` | needed, from Google's current list | needed, from that company's list |
| `CHAT_BASE_URL` | leave empty | leave empty | needed: the https address before `/chat/completions` |

If one is missing, the written answers stay on. `https://your-address/api/chat` says which it is: `{"mode":"ai"}` or `{"mode":"ready"}`. `ANTHROPIC_API_KEY` is a different thing: it switches on receipt reading and never the chat.

- **Limits.** One internet address can send 12 messages in 10 minutes and 60 a day; many phones on one mobile network can share an address, so raise these in `src/server/chat/index.ts` if real visitors get stopped. `CHAT_DAILY_LIMIT` (300) is the most AI answers a day for the whole site, counted before each call, failed ones too. After that, and whenever the AI fails or takes over 15 seconds, visitors get a written answer.
- **A spending limit at the company too.** The daily limit counts answers, not money. Put a monthly limit on the key or account in the company's own console, or use prepaid credit without automatic top-up.
- **Privacy.** What visitors type goes to that company. Free plans often allow it to learn from it or have people read it, as Google's terms for unpaid Gemini use do; read the terms first, and prefer a paid plan. Then fill in the company's name in `src/app/privacy/page.tsx`. We save no conversations, so you can't read them back either. The log only says what went wrong.
- **What is checked.** An answer with a price, discount or free period that isn't in `src/lib/pricing.ts`, a date, or part of its instructions is thrown away; web addresses, emails and phone numbers that aren't ours are taken out. It can still word something badly: try twenty questions yourself, in Roman Urdu too, before you leave it on.
- **Switching it off.** Empty `CHAT_API_KEY`, or set `CHAT_DAILY_LIMIT=0`, and restart.
- **When something changes.** Prices, questions and the automatic-messages switch are read from `src/lib`. Set `PRICES_ARE_DRAFT` in `ready.ts` to false once the prices are final. The Roman Urdu and Urdu answers in that file need changing by hand.

## 7. Backups

Supabase's free plan makes none, so use the nightly GitHub job:

1. Make a second private R2 bucket and a token for that bucket only.
2. In the repository's Settings → Secrets and variables → Actions, add the secrets `BACKUP_DATABASE_URL` (the port 5432 address), `BACKUP_PASSPHRASE` (long and random), `R2_ACCOUNT_ID`, `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY`, `BACKUP_R2_BUCKET`, and the variable `BACKUPS_ON` = `true`.
3. Run it once by hand under Actions, then try a restore into an empty database:
   ```
   DATABASE_URL="…new empty database…" BACKUP_PASSPHRASE="…" scripts/restore.sh gymdost-….dump.enc
   ```
4. Give the `daily/` folder a rule that deletes files after 30 days. Set `backupsOn` in `src/lib/company.ts` to true once a restore has worked: the website mentions backups only then.

Keep the passphrase and `APP_SECRET` somewhere outside GitHub. Without them a backup can't be used. GitHub stops scheduled jobs in public repositories after 60 days without activity, so look at the Actions page now and then. The backup covers the database, not the receipt pictures.

## Before the first real gym

- [ ] Company details in `src/lib/company.ts`, and a lawyer's look at `/privacy` and `/terms`
- [ ] `BILLING_*` settings, so owners know where to pay
- [ ] `RESEND_API_KEY` and `EMAIL_FROM`, or accept that owners without email get password links from you
- [ ] One real door machine tested, and 30 to 50 real receipts tried in the inbox
- [ ] One WhatsApp reminder sent from an Android phone and an iPhone
- [ ] Chat: an Urdu speaker has read the answers in `src/server/chat/ready.ts`; if AI answers are on, a spending limit is set and the privacy policy names the company
- [ ] Backup restored once
