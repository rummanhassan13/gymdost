# Putting Nafaro online

**Nafaro runs on Hostinger with Supabase and Cloudflare R2. The steps, click by click, are in [HOSTINGER.md](HOSTINGER.md).** This page is the longer reference: other hosting, the door gateway, the chat, backups, emails, and the list before the first real gym.

Do a first run with made-up data before any real gym uses it.

Automatic Vercel builds are switched off in `vercel.json`, because two old Vercel projects are still connected to this repository.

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
2. In **Connect**, copy the "Transaction pooler" address (port 6543) and add `?sslmode=require`. The scripts find Supabase's address for set-up work (port 5432) from it by themselves.
3. On your computer (the Hostinger build does this by itself):
   ```
   npm ci
   DATABASE_URL="…6543…" npm run db:migrate
   ```
   Run this again after every update, before the new version starts.

Nafaro keeps its tables in their own `gymdost` schema. Don't add that schema to Supabase's "Exposed schemas". Nafaro doesn't use Supabase's Data API at all, so switching it off is safer still.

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

**Vercel:** import the repository and add the settings, **for Production only**: a preview build with the live `DATABASE_URL` would work on the real data. `vercel.json` picks Mumbai and one run a day a little after 10 in the morning in Pakistan, which needs `CRON_SECRET`. That run is only a safety net: gyms that chose a later time get no reminders from it, there is no evening summary, and receipts that failed to read wait a day. So also switch on a clock that runs every 5 minutes: `CLOCK_IN_DATABASE=1` with Supabase, or the gateway below.

**What stands in front of it.** Limits on password tries count per internet address. The app takes that address from the web server in front of it (the last one in `X-Forwarded-For`), so there has to be one, and the app's own port must not be reachable from outside. On Vercel leave a Cloudflare address on "DNS only", without the proxy. On your own server, if you put Cloudflare's proxy or another CDN in front, set `CLIENT_IP_HEADER` (`cf-connecting-ip` for Cloudflare) and let only the CDN reach the server.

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

It works with nothing set: it picks from our own written answers in English, Roman Urdu and Urdu (`src/server/chat/ready.ts` and `problems.ts`). That costs nothing and sends nothing to anyone. To have Claude answer in its own words, make a key at platform.claude.com, set it here and restart:

| Setting | What to enter |
| --- | --- |
| `ANTHROPIC_API_KEY` | The key. It switches on two things: AI answers in this chat, and AI receipt reading in the app |
| `CHAT_API_KEY` | Leave empty. Only for a separate key for the chat, or for AI in the chat without AI receipt reading |
| `CHAT_MODEL` | Leave empty: `claude-haiku-5-5` |
| `CHAT_DAILY_LIMIT` | Leave empty: 300 answers a day. `0` switches the AI off |

`https://your-address/api/chat` says which it is: `{"mode":"ai"}` or `{"mode":"ready"}`.

**One key, two things.** With `ANTHROPIC_API_KEY` set, visitors' questions and members' receipt pictures both go to Anthropic, and both cost a little. A second key in `CHAT_API_KEY` shows in Anthropic's console what each part costs. Without `ANTHROPIC_API_KEY` receipts are read by the free text reader on our own server, so have it set before the website's words "AI reads the receipts" go out to customers.

- **What it knows.** All notes go with every question: `src/server/chat/facts.ts` (rules, prices, the short facts) and `knowledge.ts` (every screen, each role, a gym owner's troubles, questions before buying). There is no search and no database. When the product changes, change its line there, and the written answer in `ready.ts` or `problems.ts` in all three languages.
- **What it costs.** The notes are about 32,000 letters, by estimate 10,000 tokens; `usage` in Anthropic's console shows the real number. They are kept warm for an hour, so most questions pay a tenth for them. At the prices of Claude Haiku 5.5 ($0.10 per million tokens in, $0.50 out) that is roughly $0.0005 an answer, 50 cents for 1,000 answers, and at most about $1.50 for the worst possible day at 300. Above 100,000 tokens a question costs five times as much, so keep the notes far below that.
- **Limits.** One internet address can send 12 messages in 10 minutes and 60 a day; many phones on one mobile network can share an address, so raise these in `src/server/chat/index.ts` if real visitors get stopped. `CHAT_DAILY_LIMIT` is the most AI answers a day for the whole site, counted before each call, failed ones too. After that, and whenever the AI fails or takes over 15 seconds, visitors get a written answer.
- **A spending limit at Anthropic too.** The daily limit counts answers, not money. Put a monthly limit on the workspace in the console, or use prepaid credit without automatic top-up.
- **Privacy.** What visitors type goes to Anthropic. By its own pages it doesn't train on API messages unless the customer agrees or sends them in as feedback, and deletes them within 30 days, except where the law or a check for misuse needs longer ([retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), [training](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training)). `/privacy` says so. We save no conversations, so you can't read them back either. The log only says what went wrong.
- **What is checked.** An answer with a price, discount or free period that isn't in `src/lib/pricing.ts`, a date, or part of its instructions is thrown away; web addresses, emails and phone numbers that aren't ours are taken out. It can still word something badly: try twenty questions yourself, in Roman Urdu too, before you leave it on.
- **Switching it off.** Set `CHAT_DAILY_LIMIT=0` and restart. Receipt reading goes on.
- **When something changes.** Prices, questions, the company's details and the automatic-messages switch are read from `src/lib`. `PRICES_ARE_DRAFT` in `ready.ts` makes the chat add that prices may still change; it is off.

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

## 8. Emails and demo requests

Every "Book a demo" request is saved and shown at `/admin/leads`, whatever happens to the email. To also get an email for each one:

1. **A mailbox for info@nafaro.app.** The website shows this address, and Resend only sends mail, it doesn't receive any. Make the mailbox with the company where the domain or hosting is (or Google Workspace, Zoho Mail), or forward the address to a mailbox you already read, for example with Cloudflare's Email Routing. Send it a mail from your phone to check.
2. **A Resend account** at resend.com. Under Domains add `nafaro.app` and copy the DNS records it shows (SPF, DKIM, and DMARC if offered) to where the domain's DNS is kept. Leave the existing MX records of the mailbox alone; Resend's own MX record belongs to a name of its own, such as `send`. Wait until Resend says "Verified".
3. **An API key** in Resend that may only send.
4. **Settings**, then restart (on Vercel: deploy again):
   ```
   RESEND_API_KEY=re_…
   EMAIL_FROM=Nafaro <hello@nafaro.app>
   LEADS_EMAIL=info@nafaro.app
   ```
   `LEADS_EMAIL` can be left out; it is then the email in `src/lib/company.ts`.
5. **Try it:** fill in the form on the homepage. The email has every field, and where the visitor came from. Replying to it writes to the visitor if they gave an email. No mail? Look in spam, then in Resend's log, then at `/admin/health`, which says whether the last email and the last AI answer worked and why not.

**Ads.** Give each ad its own address, and the request says which one worked: `https://nafaro.app/?utm_source=instagram&utm_medium=paid&utm_campaign=launch&utm_content=video-1`. Nothing about visitors is stored for this until they send the form.

## 9. Search engines and AI assistants

The public pages, `/sitemap.xml`, `/robots.txt` and `/llms.txt` are made when the site is built, with `APP_URL` in every address. Set it before building, or leave it empty for `https://nafaro.app`; a build made with another address would tell Google to look there. After going live:

1. Google Search Console, Analytics and Tag Manager: the steps are in [GOOGLE.md](GOOGLE.md). Bing Webmaster Tools can copy the site from Search Console.
2. Check the homepage in Google's Rich Results Test, and send a link to yourself on WhatsApp and Facebook to see the preview picture.
3. Titles, descriptions and the date of each page's last change are in `src/lib/seo.ts`. Change the date when you change a page. Prices can also go into `src/components/JsonLd.tsx`.

## Before the first real gym

- [ ] Address, phone and tax number in `src/lib/company.ts` (empty ones aren't shown), and a lawyer's look at `/privacy` and `/terms`
- [ ] `BILLING_*` settings, so owners know where to pay
- [ ] `RESEND_API_KEY` and `EMAIL_FROM`, or accept that owners without email get password links from you and that somebody looks at `/admin/leads` every day
- [ ] A test request through "Book a demo" arrived in the mailbox, and a reply to it reached the visitor
- [ ] One real door machine tested, and 30 to 50 real receipts tried in the inbox
- [ ] One WhatsApp reminder sent from an Android phone and an iPhone
- [ ] Chat: an Urdu speaker has read the answers in `src/server/chat/ready.ts` and `problems.ts`; if AI answers are on, a spending limit is set
- [ ] Backup restored once
