# Community Giving Platform

A full-stack membership, fund/project management, and online-giving platform for
community organizations - **temples, churches, mosques, synagogues, NGOs, and general
community centers**. One deployment serves one organization; everything about its name,
type, and vocabulary is configurable from the admin console, not hardcoded.

Built with **React + TypeScript** (frontend), **Node.js + Express + TypeScript** (backend),
a **MySQL-compatible database** (TiDB Cloud in production), and **Stripe**.

> **Deploying?** Follow [DEPLOY-RENDER-TIDB.md](DEPLOY-RENDER-TIDB.md) - a click-by-click guide
> for Render (website + API) and TiDB Cloud (free database).

## Who this is for

The domain model is intentionally denomination- and mission-neutral:

| Generic concept | Temple | Church | Mosque | NGO |
|---|---|---|---|---|
| Household | Family membership | Family membership | Family membership | Household/family served |
| Program participant | Sunday school student | Sunday school / confirmation student | Youth Islamic studies student | Program beneficiary / trainee |
| Fund | Renovation fund, seva fund | Building fund, missions fund | Zakat fund, masjid fund | Program fund, relief fund |
| Project | Multi-year renovation | Capital campaign | Community center expansion | Disaster relief campaign |
| Event | Festival, puja | Worship service, potluck | Eid celebration, iftar | Fundraiser gala, workshop |

None of these labels are hardcoded strings scattered through the code — the **Organization
Settings** admin tab lets you set the org's name, type, tagline, contact info, logo, and
what to call its enrollment-based offering (defaults to "Programs & Classes", but you
can rename it to "Sunday School," "Youth Halaqa," "Job Training Cohort," or anything
else, or turn that feature off entirely if it doesn't apply).

## Architecture

```
┌─────────────┐   HTTPS   ┌──────────────────────┐   TLS    ┌──────────────────────┐
│   Browser   │──────────▶│  Render static site  │          │   TiDB Cloud (MySQL) │
│  React SPA  │           │  (React build)       │          │   free "Starter"     │
└──────┬──────┘           └──────────────────────┘          └──────────▲───────────┘
       │ HTTPS (JSON API)                                              │ mysql2 (TLS, port 4000)
       ▼                                                               │
┌────────────────────────────────────────────────────────────────────┴───┐
│  Render web service: Node.js + Express API  (backend/)                  │──▶ Stripe (payments + webhook)
│  JWT auth, roles, rate limiting, PDF receipts/invoices, email, SMS      │──▶ SMTP email, Twilio SMS
└─────────────────────────────────────────────────────────────────────────┘
```

- **Client Portal** (`/portal`, requires login): a member sees their household, program
  enrollment (if the org has one), and their own donation history.
- **Admin Console** (`/admin`): dashboard analytics, projects, funds, households/members,
  contacts, donation ledger, invoices, finance, meetings, notifications, Sunday School /
  program setup, registrations, **enrolment forms**, reports, and **organization settings**.
- **Public Donate page** (`/`, no login required): anyone can pick a fund and pay by card
  via Stripe. If logged in, the donation is linked to their member record.
- **Events** (`/events`): free or ticketed events, open to members and/or the public.

## Project layout

```
backend/      Node.js API (TypeScript)
  src/          routes/, services/ (email, SMS, Stripe, PDF), db.ts, schema.ts, auth.ts ...
  seed/         dhamma-sarana-temple-seed.sql  (optional sample data)
  test/         smoke.ts  (end-to-end test against a real MySQL)
frontend/     React + Vite website
render.yaml   Render Blueprint (API + website)
```

## Data model

**How the schema gets created:** every time the API starts it runs `CREATE TABLE IF NOT EXISTS`
for every table (see `backend/src/schema.ts`), so a brand-new empty database becomes ready
with no manual step, and restarting never harms existing data. The schema deliberately uses
**no foreign-key constraints** (TiDB's support for them depends on the version); the API checks
references and removes child rows itself. To add a column later, add an `ALTER TABLE` to
`ensureSchema()` guarded so it only runs once.

Tables: `organization_settings`, `households`, `members`, `contacts`, `program_participants`,
`projects`, `funds`, `donations`, `invoices` / `invoice_line_items`, `receipts`, `expenses`,
`income_entries`, `notification_groups` / `notification_group_recipients` / `notifications` /
`notification_deliveries`, `meetings` / `meeting_attendees`, `events` / `event_projects` /
`event_registrations`, `program_terms` / `program_levels` / `sibling_discount_tiers` /
`program_registration_batches` / `program_registration_children`, the enrolment-form tables
(`program_enrolments`, `program_enrolment_children`, `enrolment_fee_schedules`, `program_classes`),
and the security tables (`users`, `user_roles`, `refresh_tokens`, `password_reset_tokens`, `audit_logs`).

## Feature summary

- **Member & non-member records**: full membership via Household/Member, or lightweight
  Contact records for anyone else the org wants to invoice or message.
- **Invoicing & receipts**: create invoices with line items for members or non-members,
  optionally attach a Stripe payment link, email as a PDF. Receipts are generated and
  emailed automatically on every successful payment — no manual step.
- **Payment links by email/SMS**: send a one-off Stripe payment link directly to someone's
  email (and phone, via SMS) without them needing to find the donate page themselves.
- **Notifications**: categorized (General/Payments/Events/Meetings/Finance/Urgent),
  sent by email, SMS, or both, to saved groups, specific members/contacts, and/or
  ad-hoc recipients, with delivery tracking per recipient.
- **Meeting minutes & schedules**: one place to schedule upcoming meetings and record
  minutes/attendance for past ones.
- **Project-based expense & income management**: track costs and manually-recorded
  income (cash/check/grant) against a Project, alongside Stripe donations, to see a full
  income-vs-expense picture per initiative.

## Sunday school attendance and refreshment roster

**Attendance by barcode.** Every enrolled child gets a permanent student code (`S-2001`, `S-2002`, ...). In Admin > Attendance, click *Print barcode cards* to get a PDF of Code 128 cards, then scan them at the door:

- phone, tablet or iPad: *Start camera scanner* (the page must be HTTPS; Render provides this);
- computer with a USB/Bluetooth handheld scanner: click the scan box and scan;
- or tick the child manually in the class list.

The screen shows name, class and any medical alert and flags duplicate scans. Switch the toggle to *Pick-up (check out)* and scan again at the end of class to record the time out (a child who was not checked in is refused; *Mark out / Undo out* corrects a missed scan). The class list shows In and Out times, and the CSV shows `time in - time out` for each day. Roles allowed: Admin, ProgramCoordinator, Secretary. A returning student keeps the same code every year: when a child's name and date of birth match an earlier year's enrolment, the form shows "Returning student: Student ID S-2004" and the code is kept on save. *Renew for another year* on an enrolment copies the family and children into the new year with the same membership number and student IDs (fees, agreement and classes are reset). If a name or date of birth is typed differently from last year, the child is treated as new and gets a new code, so check the hint before saving.

**Refreshment roster.** Admin > Refreshment Roster generates a fair weekly rotation of enrolled families (fewest turns first, never the same family two weeks running, skip dates for holidays, 1-4 families a week). Staff can edit, swap, add notes, and send reminders by email or SMS. Parents see their own duty dates in the member portal.

**Lost cards.** *Reprint card* beside any child in the Attendance class list (or *Print barcode cards* on a family in Enrolment Forms) prints a replacement with the same student code. The old card keeps working too.

**Class-wise reports.** Attendance > *Class attendance report* gives one block per class for the selected year, with every class day, days present and attendance %. Download CSV or PDF, or *Copy for Google Sheets* and paste into a new sheet (a CSV also imports with File > Import). Filter by class and date range. The class list can also be filtered by class.

**Parents enrol themselves.** Enrolment Forms > *Print QR poster* makes a poster whose QR code opens `/enrol` on your site. A parent scans it, signs in or creates an account, and fills in the form for their children (up to four). It arrives as *Submitted* for the office to confirm; classes, fees and student IDs stay with the office. Later they can add a child, or *Renew* for a new year, which keeps their membership number and the children's student IDs. A parent only ever sees forms where their sign-in email is Guardian 1 or Guardian 2, and a student ID can only be re-used by the family it belongs to.

**Door self check-in (kiosk).** Attendance > *Kiosk mode (parents scan)* turns a signed-in staff tablet into a full-screen scanner: parents scan their child's card and see "Welcome, <first name>!" (no class, family or medical details are shown). Staff use *Staff: exit kiosk* to leave it. Choose Arrival or Pick-up before starting the kiosk.

API: `/api/attendance/*`, `/api/refreshments/*`, `/api/my-enrolments/*` (parents). Tables: `attendance_sessions`, `attendance_records`, `refreshment_roster`, `membership_counter`.

## Database SQL file

`database/schema.sql` holds all 40 tables (structure only). The app creates and upgrades them itself on start, so this is optional: use it to set up a database by hand (`mysql -h HOST -u USER -p DATABASE < database/schema.sql`) or to review the structure. It can be run more than once safely.

## Why this stack

| Concern | Choice | Why |
|---|---|---|
| Backend | Node.js 22 + Express 5 + TypeScript | One language across frontend and backend, runs on Render without Docker |
| Frontend | React + TypeScript + Vite + Tailwind | Fast dev loop, small production bundle |
| Database | MySQL-compatible (TiDB Cloud Starter, free) via `mysql2` | Free tier, standard MySQL SQL, encrypted connection |
| Auth | bcrypt + JWT + rotating refresh tokens | Lockout, roles, short-lived access tokens backed by revocable refresh tokens |
| Payments | Stripe (Payment Intents, Elements, Payment Links) | Card data never touches your server |
| Email | Nodemailer over SMTP | Works with any provider (SendGrid, Postmark, SES, Google Workspace) |
| SMS | Twilio | Industry-standard SMS API |
| PDF | PDFKit | Receipts, invoices and enrolment forms are generated on the server |

## Security measures included

- Passwords hashed with bcrypt, never stored in plain text; rules: 10+ characters with a digit, an uppercase letter and a symbol
- Account lockout after 5 failed logins (15 minutes)
- **JWT access tokens (8h) + rotating refresh tokens (30d, stored hashed, revocable)**; all refresh tokens are revoked on password reset
- **Role-based access control**: `Admin`, `Treasurer`, `Secretary`, `ProgramCoordinator`, `Member`; roles can only be granted by an existing Admin
- **Password reset** that doesn't reveal whether an email is registered (one-hour, single-use token)
- **Audit log** of sensitive actions (expense approvals, invoice sends, notification blasts, enrolment changes)
- HTTPS enforced by Render, HSTS header sent; CORS locked to your own website address(es)
- Rate limiting on login, registration, password reset, token refresh, payment, invoice and notification endpoints
- Stripe handles all card data; the webhook signature is verified, so payment status is only trusted from Stripe
- Security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, ...)
- Receipts can be opened only by finance staff or by the member who made the donation
- Database errors are never shown to callers (they are logged on the server)
- Secrets live in environment variables, never in the code

**Before going live**, also: rotate any key or password that was ever pasted into a chat/email, turn on
two-step verification for Render, TiDB Cloud, Stripe and GitHub, and periodically review the `audit_logs` table.

## Local development

You need Node.js 20+ and a MySQL 8 (or TiDB) database.

```bash
# 1. Backend
cd backend
cp .env.example .env          # then edit .env (DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD)
npm install
npm run dev                   # starts on http://localhost:8080 and creates the tables

# 2. Optional sample data (Dhamma Sarana Temple demo)
npm run build && npm run seed

# 3. Frontend (new terminal)
cd frontend
npm install
echo "VITE_API_URL=http://localhost:8080" > .env
echo "VITE_STRIPE_PUBLISHABLE_KEY=pk_test_..." >> .env
npm run dev
```

The backend reads `backend/.env` automatically. Run the automated end-to-end test with a *throwaway* database
(it is wiped!):

```bash
TEST_DATABASE_URL=mysql://user:pass@localhost:3306/cgp_test npm test
```

## Setting up your organization

After first deploy, sign in as an Admin and go to **Admin Console → Organization
Settings** to set:
- Name, type (Temple/Church/Mosque/Synagogue/NGO/Community Center/Other), and tagline
- Contact email, phone, and address (shown in receipts and footers as you extend them)
- Logo URL (shown in the navbar)
- Currency
- What to call your enrollment-based offering, and whether to show it at all

Then use **Projects** and **Funds** to set up your giving campaigns, and **Members &
Households** to start recording your congregation/community.

## First administrator

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the API's environment. At every start-up that account is created
(or promoted to Admin if it already exists). From then on, use **Users & Roles** in the Admin Console to
promote other people. (Linking a login to a member record - needed for the member portal and for registering
children - is done by setting `users.memberId`; see the deployment guide, section "Linking a login to a member".)

## What's included vs. what to extend next

**Included (working end-to-end):** registration/login with refresh-token rotation, role-based access,
configurable organization branding/vocabulary, fund CRUD, projects that group funds, Stripe payment
intents and payment links, webhook-confirmed payments with **automatic PDF receipts**, invoicing, categorized
email/SMS notifications with delivery tracking, meetings and minutes, project-based expense approval and income
recording, audit log, admin dashboard, member portal, Sunday School terms/levels/sibling discounts/online
registration, **student enrolment forms (master data, fees, classes, print/email/notify, notification-group sync)**,
and CSV reports.

**Good next additions:** an admin UI for linking logins to members, a password-reset screen in the website,
recurring donations (Stripe Subscriptions), file upload for expense receipt images, two-factor authentication,
and multi-language support.

## Home page, names and look

- `/` is the temple home page. Other public pages: `/about`, `/programs`, `/sunday-school`, `/events`, `/news` and `/contact`. The donation form is at `/donate`.
- **News and notices** are edited in Admin > News & Notices (Admin or Secretary). `backend/seed/dhamma-sarana-news-seed.sql` loads the current posts. The committee list, milestones, program times and contact details are in `frontend/src/siteConfig.ts` and the page files in `frontend/src/pages/`.
- Header shows the **short name**; receipts, emails, reports and the footer show the **full name**. Set them in Admin > Settings, or with `ORG_NAME` and `ORG_SHORT_NAME` (applied once, while the stored name is still the default "Our Community").
- Links to the main temple website, social pages and wording of the home page are in `frontend/src/siteConfig.ts` and `frontend/src/pages/Home.tsx`.
- Colours (temple yellow, white and deep amber-brown) are in `frontend/tailwind.config.js` (`accent` for yellow, `brand` for the dark brown). The yellow is an approximation: change its hex value there to match the temple's exact colour. The public menu is Home, Programs (with Sunday School), Events, News, About (with contact), Donate and Sign in; everything else is managed in the Admin Console. The pages work on phones, tablets and desktops in current Chrome, Edge, Firefox and Safari (iOS 13+).
