# Putting Nafaro online

Nothing here has been deployed yet. Do a first run with made-up data before any real gym uses it.

**If the repository is already connected to Vercel projects** (this one is, to two): decide which one stays and disconnect the other first. An older deployment that is live there gets new settings too when somebody presses Redeploy, and it would then run old code on the real database. So save the settings, but don't redeploy anything until the finished version is on the project's production branch.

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

## 6. Backups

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
- [ ] Backup restored once
