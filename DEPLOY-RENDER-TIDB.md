# Deploying to Render + TiDB Cloud (step by step)

This guide takes the app from "files on my computer" to "live on the internet", using:

- **TiDB Cloud** - the database (MySQL-compatible, free "Starter" tier)
- **Render** - runs the Node.js API and serves the website
- **Stripe** - takes card payments (you probably already have an account)

You do **not** need to use a terminal for any of this. Everything is clicking and pasting in web pages.
Set aside about 45 minutes. Do the parts in order.

> **Screens change.** TiDB Cloud, Render and Stripe redesign their dashboards from time to time, so a button
> may be named slightly differently from what is written here. The idea of each step stays the same.
> TiDB Cloud's free tier has usage limits and its terms can change, so check its pricing page before relying on it.

> **Golden rule about secrets.** Passwords, API keys and database addresses are typed **only into the Render
> or TiDB/Stripe web pages** - never into emails, chats or documents. If one ever leaks, replace it (the steps
> are in "If a secret leaks" at the end).

---

## Part 1 - Put the new code on GitHub

Render deploys from GitHub. Replace what is in your repository with the contents of this new folder:

1. Open your repository on github.com.
2. Remove the old backend and Docker files: delete the `backend` folder (it contains the old C# code),
   `docker-compose.yml`, `docker-compose.small-footprint.yml` and the `nginx` folder. (GitHub web: open a file/folder,
   click the three dots **...** then **Delete**. For a whole folder, open it and use "Delete directory".)
3. Upload the new files: click **Add file -> Upload files** and drag in everything from the new folder
   (`backend`, `frontend`, `branding`, `render.yaml`, `README.md`, `DEPLOY-RENDER-TIDB.md`, `.gitignore`).
   Click **Commit changes**.

   If the upload page complains about too many files, upload one folder at a time, or use the free
   **GitHub Desktop** app (drag the folder into your local copy of the repository, then press **Commit** and **Push**).

Check on GitHub that `backend/package.json` exists and `render.yaml` is at the top level.

---

## Part 2 - Create the database on TiDB Cloud

1. Go to **tidbcloud.com** and sign up (or sign in). Turn on two-step verification in your account settings.
2. Create a new **TiDB Cloud Starter** cluster (the free one).
   - **Region:** pick **AWS - Singapore** (`ap-southeast-1`) if your users are in Australia. It is the closest to Render's
     Singapore region, which this guide uses for the API.
   - Name it something like `community-giving`.
3. When the cluster is ready, open it and click **Connect** (top right).
4. In the dialog:
   - **Endpoint type:** Public.
   - **Connect with:** General (or "Node.js"/"mysql2" if listed).
   - Click **Generate password** (or **Reset password**). Keep this window open - you will need the values.
5. You will see these values. Write each on a scrap of paper or in a private note:
   - **Host** - looks like `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`
   - **Port** - `4000`
   - **User** - looks like `2abcDEFgh.root` (it has a prefix, a dot, then `root`)
   - **Password** - the one you just generated
   - **Database** - `test` (this already exists; the app is happy to use it)

### Build your DATABASE_URL

Join the values like this (no spaces):

```
mysql://USER:PASSWORD@HOST:4000/test
```

Example (made up): `mysql://2abcDEFgh.root:S3cretPass@gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000/test`

**If the password has symbols**, swap each symbol for its code, otherwise the address breaks:

| Symbol | `@` | `:` | `/` | `#` | `?` | `%` | `&` | `+` | `=` | space |
|---|---|---|---|---|---|---|---|---|---|---|
| Write | `%40` | `%3A` | `%2F` | `%23` | `%3F` | `%25` | `%26` | `%2B` | `%3D` | `%20` |

Letters and numbers never need changing. (Easiest: if the password has symbols, click **Reset password**
a few times until you get one with only letters and numbers.)

You will paste this finished address into Render in Part 4. Do not share it with anyone.

---

## Part 3 - Clear out the old Render services

You said there is no live data to keep, so the old PostgreSQL setup can go. This avoids name clashes with the new setup.

1. Open **dashboard.render.com**.
2. Open the old **API** service (the Docker one, probably `community-giving-api`) -> **Settings** -> scroll to the bottom ->
   **Delete Web Service**.
3. Open the old **PostgreSQL** database -> **Settings** -> **Delete Database**. (This stops the monthly charge for it.)
4. Open the old **website** (static site, probably `community-giving-app`) -> **Settings** -> **Delete**.

> The new services get the **same names**, so their web addresses stay the same
> (`https://community-giving-api.onrender.com` and `https://community-giving-app.onrender.com`).
> If Render says a name is taken, wait a minute and try again, or choose different names in `render.yaml`
> and update the three addresses inside it to match.

---

## Part 4 - Deploy on Render

1. In Render click **New +** -> **Blueprint**.
2. Connect your GitHub account if asked, choose your repository, click **Connect**.
3. Render reads `render.yaml` and lists two services: `community-giving-api` and `community-giving-app`.
   It asks for the values marked secret. Fill them in:

   | Field | What to enter |
   |---|---|
   | `DATABASE_URL` | the address you built in Part 2 |
   | `ADMIN_EMAIL` | the email you will sign in with as the main administrator |
   | `ADMIN_PASSWORD` | a strong password: 10+ characters, with a number, a capital letter and a symbol |
   | `STRIPE_SECRET_KEY` | your Stripe **secret** key (`sk_test_...` for testing, `sk_live_...` for real money) |
   | `STRIPE_WEBHOOK_SECRET` | leave blank for now (Part 5) |
   | `EMAIL_SMTP_HOST` etc. | your email provider's details, or leave blank (emails are then skipped) |
   | `SMS_TWILIO_...` | your Twilio details, or leave blank (texts are then skipped) |
   | `VITE_STRIPE_PUBLISHABLE_KEY` | your Stripe **publishable** key (`pk_test_...` / `pk_live_...`) |

   **Important:** the secret key and publishable key must both be *test* or both be *live*. A mixed pair makes card
   payments fail.

4. Click **Apply** / **Create**. Render builds both services (several minutes the first time).
5. When the API shows **Live**, open `https://community-giving-api.onrender.com/health`. You should see:
   `{"status":"healthy"}`
6. Open `https://community-giving-app.onrender.com` - the website appears.
7. Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. You are now an administrator.
8. (Recommended) In Render open the API -> **Environment** -> delete the `ADMIN_PASSWORD` value and save. The account
   keeps working; the password is no longer sitting in a settings page.

The API creates all database tables by itself the first time it starts. Nothing to run.

---

## Part 5 - Connect Stripe

Stripe needs to tell your API when a payment succeeds.

1. In the Stripe dashboard go to **Developers -> Webhooks -> Add endpoint** (make sure the Test/Live switch matches your keys).
2. **Endpoint URL:** `https://community-giving-api.onrender.com/api/payments/webhook`
3. **Events to send:** `payment_intent.succeeded` and `payment_intent.payment_failed`.
4. Save, then open the new endpoint and **Reveal** the **Signing secret** (starts `whsec_`).
5. In Render -> API service -> **Environment** -> set `STRIPE_WEBHOOK_SECRET` to that value -> **Save**. Render restarts the API.
6. Test: make a small donation with Stripe's test card `4242 4242 4242 4242` (any future expiry, any CVC). The donation
   should turn to **Succeeded** and a receipt should appear under **Receipts**.

---

## Part 6 (optional) - Load the sample temple data

Only do this on a **fresh** database: it clears the sample tables first, so it would erase real records in them.
Your login accounts are never touched.

**Option A - Render Shell** (needs a paid Render plan): open the API service -> **Shell** tab, type
`npm run seed` and press Enter. It prints `Sample data loaded.`

**Option B - TiDB Cloud SQL Editor:** open your cluster -> **SQL Editor**, open the file
`backend/seed/dhamma-sarana-temple-seed.sql` in any text editor, copy everything, paste it into the editor and **Run all**.

Then refresh the Admin Console: projects, funds, members, events, Sunday School terms, enrolment forms and so on appear.

---

## Linking a login to a member record

The member portal ("My household", "Register my children") works when a login account is linked to a member record.
After someone registers on the website, link them in TiDB Cloud's **SQL Editor** (replace the email twice):

```sql
UPDATE users
SET memberId = (SELECT id FROM members WHERE email = 'parent@example.com' LIMIT 1)
WHERE email = 'parent@example.com';
```

(Emails are stored in lower-case; use lower-case in the `users` part.) The person signs out and in again to pick it up.
This is not automatic on purpose: the website does not verify email addresses at sign-up, so linking automatically
would let a stranger claim someone else's family record.

---

## Troubleshooting

| What you see | Likely cause and fix |
|---|---|
| API deploy fails: `DATABASE_URL is not set` / `JWT_SECRET must be set...` | A required value is empty. Render -> API -> Environment -> fill it in. |
| API logs: `Access denied for user` | Wrong user or password in `DATABASE_URL`. The user must include the prefix (`2abc.root`). Reset the password in TiDB Cloud and rebuild the address. |
| API logs: `getaddrinfo ENOTFOUND` / `ETIMEDOUT` | Host typed wrongly, or the cluster is still starting/paused. Check the host and that the cluster shows Available. |
| API logs: `ECONNRESET` after a quiet period | Normal for serverless databases; the app reconnects. If it persists, restart the API. |
| Website loads but "network error" / blocked by CORS | `ALLOWED_ORIGINS` must be exactly the website address, with `https://` and **no trailing slash**. Change it and let the API restart. |
| Website calls the wrong server | `VITE_API_URL` (on the website service) must be the API address. After changing it, press **Manual Deploy -> Clear build cache & deploy**. |
| Cannot sign in as admin | The password did not meet the rules (10+ chars, digit, capital, symbol): see the API logs for "ADMIN_PASSWORD is too weak". Fix and redeploy. |
| "Too many requests" | Built-in protection: sign-in allows 10 tries per 5 minutes per person/network; wait a few minutes. |
| Payments never turn "Succeeded" | The webhook secret is missing/wrong, or test/live keys are mixed. Re-check Part 5. |
| First page load is slow (free Render plan) | Free web services sleep after 15 minutes idle; the paid plan stays awake. |

## If a secret leaks

- **Database password:** TiDB Cloud -> cluster -> Connect -> **Reset password**, rebuild `DATABASE_URL`, update it in Render.
- **JWT_SECRET:** Render -> API -> Environment -> replace with a new long random value. Everyone is signed out (that is the point).
- **Stripe keys:** Stripe -> Developers -> API keys -> roll the key; update Render. Roll the webhook signing secret too if it leaked.
- **Email/SMS keys:** create new ones in your provider's dashboard and update Render.

## Updating the app later

Change the files on GitHub (or push from GitHub Desktop). Render redeploys automatically. New database tables
are added on their own at start-up; existing data is never removed.
