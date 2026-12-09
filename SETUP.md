# Putting Daily Breaker online (free)

Everything here uses free plans. It takes about 30 minutes. You never need to paste a secret key into a chat:
keys only go into Supabase and Vercel's own settings pages.

You will end up with a web address like `daily-breaker.vercel.app`.

---

## Step 1. Put the site online with Vercel (about 5 minutes)

The site works straight away in **test mode**: real live prices, the chart with drawing tools, the
Daily Break drawings and signals worked out from live candles. Accounts, chat and the owner console
switch on in step 2.

1. Go to **vercel.com** and click **Sign Up**. Choose **Hobby** (free) and **Continue with GitHub**,
   using the same GitHub account that owns the `Daily-Breaker-` repository.
2. On the Vercel dashboard click **Add New… → Project**.
3. Find **Daily-Breaker-** in the list and click **Import**. If it is not listed, click
   **Adjust GitHub App Permissions** and give Vercel access to that repository.
4. Leave every setting as it is (Vercel sees it is a Next.js app) and click **Deploy**.
5. Wait 1–2 minutes. Click the picture of your site, or **Visit**. That is your web address.

Try the **Live chart** page. You should see real prices moving.

---

## Step 2. Accounts, chat and the owner console with Supabase (about 15 minutes)

### 2a. Make the database

1. Go to **supabase.com**, click **Start your project** and sign in with GitHub.
2. Click **New project**. Name it `daily-breaker`. Make up a database password and keep it
   somewhere safe (a password manager). Pick the region **Sydney** (or the one closest to you).
   Click **Create new project** and wait a minute.
3. In the left menu click **SQL Editor**, then **New query**.
4. Open the file [`supabase/schema.sql`](supabase/schema.sql) in this repository on GitHub, click the
   **copy** button at the top right of the file, paste it into the Supabase SQL box and click **Run**.
   You should see “Success. No rows returned”.

### 2b. Make sign-up instant (for testing)

1. In Supabase click **Authentication** in the left menu, then **Sign In / Providers**
   (on some screens it is under **Configuration → Providers**).
2. Open **Email** and turn **off** “Confirm email”. Click **Save**.

   (Supabase's free email sending only allows a few emails an hour, so with this off people can sign up
   and start the 1-day trial straight away. You can turn it back on later with your own email service.)
3. Still in **Authentication**, open **URL Configuration**. Set **Site URL** to your Vercel address
   from step 1 (for example `https://daily-breaker.vercel.app`) and click **Save**.

### 2c. Give Vercel the keys (copy from one website, paste into the other)

1. In Supabase click **Project Settings** (the gear) → **API Keys** (or the **Connect** button at the top).
   You will see:
   - the **Project URL** (looks like `https://abcd.supabase.co`, under **Data API** or **Connect**)
   - a **Publishable key** (starts with `sb_publishable_`, or an older “anon public” key)
   - a **Secret key** (starts with `sb_secret_`, or an older “service_role” key). Click the eye
     or **Reveal** to copy it. This one is secret: it only ever goes into Vercel.
2. In another tab open Vercel → your project → **Settings** → **Environment Variables**.
   Add these one by one (Name on the left, Value on the right, then **Save**):

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | the Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the Publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | the Secret key |
   | `CRON_SECRET` | make up a long password, for example 30 random letters and numbers |

3. Go to **Deployments**, click the **⋯** next to the newest one and choose **Redeploy**.
   (Vercel only reads new keys when it builds the site again.)

### 2d. Become the owner

Open your site and sign up on the home page **yourself, first**. The very first account becomes the
**owner**: you will see **Owner console** in the menu. Everyone after you gets a 1-day free trial.

---

## Step 3. Check for signals every 5 minutes (about 5 minutes)

Vercel's free plan only runs its own timer once a day, so we use a free timer service to call the
scanner every 5 minutes.

1. Go to **cron-job.org** and create a free account.
2. Click **Create cronjob**.
3. **Title**: `Daily Breaker scan`.
   **URL**: `https://YOUR-SITE.vercel.app/api/scan?key=YOUR_CRON_SECRET`
   (your Vercel address, and the `CRON_SECRET` you made up in step 2c).
4. **Execution schedule**: every **5 minutes**. Click **Create**.
5. Open the job and click **Test run**. The answer should start with `{"ok":true`.

Each run looks at 12 coins on Daily → 1H, 4H → 1H and Daily → 15m. New signals go to the signal log,
the #signals chat channel and everyone's notification bell. By default each new signal waits for your
approval (Owner console → Signals). You can switch that to “Send automatically”.

The first run only remembers the time. Trades found before that moment are never added, so your
signal log is a true forward test from day one.

---

## Optional: post signals to a Telegram channel (free)

1. In Telegram, message **@BotFather**, send `/newbot` and follow the steps. It gives you a bot token.
2. Make a Telegram channel and add your bot to it as an admin.
3. In Vercel add `TELEGRAM_BOT_TOKEN` (the token) and `TELEGRAM_CHAT_ID` (your channel's
   `@username`, for example `@dailybreaker_signals`), then **Redeploy**.

## Optional: choose which coins are scanned

Add `SCAN_COINS` in Vercel, for example `BTC,ETH,SOL,XRP,DOGE,LINK`, then **Redeploy**.
Keep it to about 15 coins so each scan finishes in time on the free plan.

---

## What is not switched on yet

- **Payments** (Stripe). Pricing shows example prices. Until then you can mark someone as paid in
  Owner console → Members → **Activate**.
- **Email alerts**. Alerts reach the in-app bell, phone/desktop notifications and (optionally) Telegram.
- **Your own domain name**. You can add one later in Vercel → Settings → Domains.

## If something does not work

- **Chart says it could not load prices**: refresh. The app tries MEXC futures, then Binance futures, then
  Bybit, then Binance spot data.
- **Sign-up says “Email not confirmed”**: turn off “Confirm email” (step 2b).
- **Scanner says “Not allowed”**: the `key=` in the cron URL must match `CRON_SECRET` exactly.
- **Scanner says Supabase is not set up**: check the three Supabase keys in Vercel, then Redeploy.

## Updating after the December redesign (Pine Editor and indicator switches)

The redesign adds one table (`scripts`, for your own Pine-style indicators) and two settings
(`indicator_access`, `mode_access`). Run the database file once more so they exist:

1. Supabase → SQL Editor → New query.
2. Paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. Running it again is safe; nothing you already have is deleted.

Until you do this, the chart still works, but saving a script in the Pine Editor shows "The scripts table is missing".
