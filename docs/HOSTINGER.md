# Nafaro on Hostinger, step by step

The app runs on Hostinger, the data is in Supabase, pictures are in Cloudflare R2, and GitHub puts every new version online by itself. You set this up once. Nothing here needs a terminal.

Keep the values from steps 1 and 2 in a private note. Never put them in this repository, a chat or an email: the repository is public.

**Going straight to nafaro.app?** Follow the steps as they are, and wherever they say *your address*, use `https://nafaro.app`. Step 3 says how to choose the domain. **Want to try it quietly first?** Use Hostinger's temporary address, and move later with step 6. Search engines are asked to stay away from every address except nafaro.app, and Google Analytics counts only there.

## 1. Supabase: the database

1. **New project.** Region: **Mumbai (ap-south-1)**. Choose a long password made only of letters and numbers, and note it.
2. Press **Connect** at the top, choose **Transaction pooler** and copy the address.
3. In it, replace `[YOUR-PASSWORD]` (brackets too) with the password, and add `?sslmode=require` at the very end. This is your `DATABASE_URL`:
   `postgresql://postgres.abcd:PASSWORD@….pooler.supabase.com:6543/postgres?sslmode=require`

There are no tables to make: the first deployment makes them.

## 2. Cloudflare R2: receipts and photos

1. In Cloudflare open **Storage & databases → R2**. Make a bucket called `nafaro-files` and leave public access off.
2. On the R2 overview, beside **API Tokens**, press **Manage** and create a token: permission **Object Read & Write**, only for the bucket `nafaro-files`.
3. Note the **Access Key ID** and the **Secret Access Key** (shown once), and the **Account ID**: the part before `.r2.cloudflarestorage.com` in the address on the same page.

## 3. Hostinger: make the app once

1. Get the zip. On GitHub: **Actions → Hostinger →** the newest run **→ Artifacts → nafaro-for-hostinger**.
2. In hPanel: **Websites → Add website → I need a new site → Web app**. Choose the address:
   - **nafaro.app:** pick it from the list of your domains. If Hostinger says the domain is already connected to a site, an empty or older website holds it. Look at what is in that website and download anything you need, then remove the website in **Websites** and leave **Delete email service** *unticked*, so mailboxes stay. Then add the web app again.
   - **Trying it first:** press **Continue with temporary domain**.

   Then press **Upload your files** and choose the zip.
3. Build settings: framework **Next.js**, Node **22**, package manager **npm**, output folder `.next`, build script `build` or `build:hostinger`: on Hostinger both do the same, which is set up the database, build the site and check it.
4. Environment variables: fill in these eight. Remove any other name that Hostinger adds by itself.

| Name | Value |
| --- | --- |
| `DATABASE_URL` | From step 1 |
| `APP_URL` | `https://nafaro.app`, or the temporary address with `https://`. Nothing after the name, not even a slash |
| `APP_SECRET` | A new random text of 48 letters and numbers, from any password maker. **Note it and never change it** |
| `GATEWAY_SECRET` | Another random text of 48 letters and numbers |
| `R2_ACCOUNT_ID` | From step 2 |
| `R2_BUCKET` | `nafaro-files` |
| `R2_ACCESS_KEY_ID` | From step 2 |
| `R2_SECRET_ACCESS_KEY` | From step 2 |

5. Press **Deploy**. Then open `https://your-address/api/health`. `{"ok":true}` means the app runs and reaches its database.
6. On nafaro.app only: a domain that was just connected can take up to 24 hours to work everywhere. Browsers open `.app` addresses only over https, so the page stays closed until Hostinger has put the SSL certificate on. It does that by itself; see **Security → SSL** if it takes long.

If the build stops, its log says why in plain words, for example which setting is missing.

## 4. GitHub: updates by themselves

1. In hPanel open the app's website, then **Files → FTP Accounts**. Note the FTP IP and the FTP username, and set an FTP password.
2. On GitHub: **Settings → Secrets and variables → Actions → New repository secret**, five times:

| Secret | Value |
| --- | --- |
| `FTP_SERVER` | The FTP IP |
| `FTP_USERNAME` | The FTP username |
| `FTP_PASSWORD` | The FTP password |
| `APP_URL` | The same as in Hostinger |
| `DATABASE_URL` | The same as in Hostinger |

3. **Actions → Hostinger → Run workflow** on `main`. The first run uploads about 3,000 files and takes longest; later ones send only what changed. A green tick means the new version really answered.

From then on every change on `main` goes online after its tests pass. Until all five secrets are there, the workflow changes nothing online and says which are missing.

## 5. Your admin login

1. Open `https://your-address/signup` and sign up with your own mobile number. This also makes your first gym to try things in.
2. In Supabase open **SQL Editor**, paste this with your number, and press **Run**. It should show your name.

```sql
update gymdost.users set is_platform_admin = true where phone = '+923001234567' returning name;
```

3. Open `https://your-address/admin` and turn on 2-step login when it asks.
4. Open **Sign-ups** there and press **Activate** on your own gym. Every new gym waits on that list until you do this.

## 6. Moving from the temporary address to nafaro.app

Skip 1 and 2 if you chose nafaro.app in step 3.

1. In hPanel: **Websites**, the **⋮** beside the app, **Connect domain**, nafaro.app.
2. Change `APP_URL` to `https://nafaro.app` in Hostinger **and** in the GitHub secret.
3. Saving settings in Hostinger builds the zip you uploaded by hand again. So **after every change of settings there, press Run workflow on GitHub** to bring the newest version back.
4. The address, phone and tax number of the company are empty in `src/lib/company.ts` and show nowhere. Fill them in there when you have them. A build for nafaro.app stops if a note in [square brackets] is left on a public page.
5. Optional settings, each explained in `.env.example`: `RESEND_API_KEY` and `EMAIL_FROM` (emails; the sender's domain has to be verified at Resend), `ANTHROPIC_API_KEY` (AI chat and receipt reading; the account needs credit), `BILLING_…` (where gyms pay). `/admin/health` shows whether they work.
6. Google: count visitors and get found, in [GOOGLE.md](GOOGLE.md).

The rest of the launch list is at the end of [DEPLOY.md](DEPLOY.md).

## When something is wrong

| What you see | What to do |
| --- | --- |
| "Couldn't find the running app over FTP" | Do step 3 first. If the app is there, use the main FTP account, not one limited to `public_html`. Or add a repository **variable** `HOSTINGER_APP_DIR` with the folder that holds `server.js` |
| "The old version still answers" | In hPanel open the menu next to Redeploy and press **Restart** |
| The new version is broken | In hPanel press **Redeploy** with the previous files. It builds the version you uploaded by hand |
| FTP doesn't work at all | Download the zip as in step 3 and upload it in hPanel: **Deployments → Redeploy → Upload new files** |
| The build failed | Read the last lines of its log. For a new zip: **Deployments → Redeploy** (or **Deployment settings**) **→ Upload new files → Save and redeploy**. *Use previous files* builds the old zip again. The settings stay |
| "could not connect to Turbopack" in the log | That zip is from before 30 December 2026, 3 AM. Take the newest one |
| 403 on every page | The output folder isn't `.next`, or the build script is neither `build` nor `build:hostinger`. Change it and deploy again |

## What to know about FTP here

Hostinger keeps a Node.js app outside `public_html` and says it doesn't support changing those files by FTP. It has no reason to stop working, but Hostinger may change how it stores apps. That is why the workflow first looks for the running app, stops without changing anything if it isn't there, and checks at the end that the new version answers. The official ways are Hostinger's own GitHub connection and its API token. Both need the owner of the Hostinger account.

The FTP address is a bare number, so the connection is encrypted but the server's name can't be checked.

## The clock

Reminders, evening summaries and invoices need something that calls the app every 5 minutes. The first deployment asks Supabase to do it. If the build log says "THE CLOCK IS NOT RUNNING", open **Database → Extensions** in Supabase, switch on `pg_cron` and `pg_net`, and deploy again in hPanel. `/admin` warns when the clock hasn't run for 30 minutes. It also keeps Supabase's free plan awake, which otherwise pauses a project after about a week without use.
