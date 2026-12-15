# 🎉 Frequency — Birthday Reminder App

**Frequency** is a MERN stack birthday reminder application. Save the birthdays that matter, see who's coming up next, and get an automated email reminder a few days before — so you never miss a special day.

## ✨ Features

- 🔐 **Email + password accounts** — bcrypt hashed, JWT sessions, optional Google sign-in
- 📅 **Add, edit and delete birthdays** with relation, note and photo
- 🔍 **Search** by name and **filter** by month or relation
- 🎯 **Upcoming birthdays** at a glance, with a per-person reminder lead time
- 📧 **Automated email reminders** via a scheduled job
- 🌗 **Dark / light theme**
- 📱 **Responsive** across mobile and desktop

## 🛠️ Tech Stack

**Frontend** — React 19 (Vite), React Router 7, Tailwind CSS, Axios, Lucide Icons
**Backend** — Node.js, Express 5, MongoDB (Mongoose), JWT, bcryptjs, Nodemailer, Cloudinary
**Security** — Helmet, CORS allow-list, per-IP rate limiting on auth routes

## 📂 Project Structure

```
.
├── backend/
│   ├── config/          # database connection
│   ├── controllers/     # auth and birthday logic
│   ├── jobs/            # birthday reminder job
│   ├── middlewares/     # JWT auth, file upload
│   ├── models/          # User, Birthday
│   ├── routes/
│   ├── utils/
│   └── server.js
│
├── frontend/
│   ├── public/
│   └── src/
│       ├── components/
│       ├── config/
│       ├── context/
│       ├── hooks/
│       ├── Layout/
│       ├── pages/
│       ├── routes/
│       ├── services/
│       └── utils/
│
└── README.md
```

## ⚙️ Getting Started

### 1. Clone

```bash
git clone https://github.com/Dev4frequency/Birthday-Reminder-App.git
cd Birthday-Reminder-App
```

### 2. Backend

```bash
cd backend
npm install
```

Create `backend/.env`:

```env
PORT=3000
MONGO_URL=mongodb://127.0.0.1:27017/frequency
JWT_SECRET=replace_with_a_long_random_string
NODE_ENV=development

# Comma-separated list of allowed frontend origins in production.
# localhost:5173 is allowed automatically outside production.
CLIENT_URL=https://your-app.vercel.app

# Where this API answers from. Used for links that are clicked out of an
# email by someone who isn't signed in — the unsubscribe link above all.
API_BASE_URL=https://your-api.vercel.app

# Protects the reminder trigger endpoint. Required — the endpoint
# refuses to run if this is unset.
CRON_SECRET=replace_with_a_long_random_string

# Run the reminder job from inside this process. Leave off on Vercel,
# where the platform's own cron calls the endpoint instead. See
# "Email Reminders" below.
ENABLE_INTERNAL_CRON=false
REMINDER_CRON=0 * * * *

# Reminder emails. EMAIL_PASS must be a Google App Password (16 characters),
# not your account password — Gmail rejects account passwords over SMTP.
# https://myaccount.google.com/apppasswords
EMAIL_USER=you@gmail.com
EMAIL_PASS=

# Birthday photo uploads (optional)
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# Google sign-in (optional — the button is hidden when unset)
GOOGLE_CLIENT_ID=
```

```bash
npm run dev
```

### 3. Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:3000/api

# Must match the backend's GOOGLE_CLIENT_ID.
# Leave blank to hide the "Continue with Google" button.
VITE_GOOGLE_CLIENT_ID=
```

```bash
npm run dev
```

The app runs at **http://localhost:5173**.

## 🔐 Authentication

Accounts use **email and password**. Passwords are hashed with bcrypt (10 rounds) and the hash is never returned by the API. Sessions are JWTs valid for 7 days.

Google sign-in is optional. When `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID` are not set, the Google button is hidden rather than shown in a broken state. Signing in with Google using an email that already has a password account links the two instead of creating a duplicate.

Login and Google sign-in are rate limited to 20 attempts per IP per 15 minutes, counting only failures. Sign-up has its own, tighter limit of 10 per IP per hour that counts successes too — there, creating accounts *is* the abuse. Birthday writes are capped at 100 per 15 minutes.

Google sign-in requires `email_verified` on the token. Without that check, linking a Google identity to an existing account by matching email alone is an account-takeover path.

## 🩺 Health

`GET /api/health` reports whether the database is actually reachable and answers `503` when it isn't — point uptime monitoring at this rather than `/api/ping`, which always answers.

```json
{ "status": "ok", "database": "connected", "uptimeSeconds": 1042 }
```

Photo uploads are capped at 5 MB and limited to JPEG, PNG, WebP and GIF; request bodies are capped at 100 kB. Unknown routes and unhandled errors return JSON, never an HTML stack trace.

## 📬 Email Reminders

The reminder job groups each user's due birthdays into a single email and sends it `notifyBeforeDays` days ahead (set per birthday, default 1). A 29 February birthday is reminded on 1 March in common years.

### Timing

Reminders are sent **in each user's own morning**, not at one hour for the whole world.

Every account stores an IANA `timeZone` (captured from the browser on sign-up and sign-in) and a `reminderHour`, which defaults to 9am local. The job runs every hour and emails only the users whose local clock has just reached their hour — so each account matches exactly one run per day. "Today" is then that user's local calendar date, which is why a reminder can be for 13 December in Los Angeles while it is already the 14th in Auckland.

A single daily run cannot be correct for more than one zone: 06:00 UTC reaches Los Angeles at 22:00 the *previous* day, and moving it to 20:00 UTC to fix that reaches Auckland the day *after* the birthday.

### Scheduling

The job needs something to call it — pick whichever matches your host.

**On Vercel** the schedule ships in `backend/vercel.json` and runs hourly. Set `CRON_SECRET` as a project environment variable; Vercel sends it automatically as `Authorization: Bearer`.

**On a long-running host** (VPS, Railway, Render, Docker) the process can schedule itself:

```bash
ENABLE_INTERNAL_CRON=true      # off by default
REMINDER_CRON="0 * * * *"      # optional, this is the default (hourly)
```

**Any external scheduler** (cron-job.org, GitHub Actions) can call the endpoint directly. Both `GET` and `POST` work, and the secret may be sent either way:

```bash
curl -X POST https://your-api/api/cron/trigger -H "x-cron-secret: $CRON_SECRET"
curl        https://your-api/api/cron/trigger -H "Authorization: Bearer $CRON_SECRET"
```

Use exactly one of the three — the job skips users it has already emailed today, but running two schedulers is still pointless work.

### Consent

Every reminder email carries an unsubscribe link and the `List-Unsubscribe`
headers that make mail clients show a native one-click Unsubscribe button.
That link works without signing in, because nobody signs in to stop being
emailed — and if the only way out is a forgotten password, people press
"Report spam" instead, which damages the sending reputation of the one account
this product mails through.

Unsubscribed accounts are excluded by the query itself, not filtered later.
Re-subscribing (`PUT /api/users/settings`) rotates the token, so an old email
in the archive can't silently switch reminders off again months later. The
token is never returned by `GET /api/users/me` — it authorises an action on its
own, so it lives only in the link inside an email.

`DELETE /api/users/me` removes the account, its birthdays and its uploaded
photos together. Without it, erasure requests were not implementable: deleting
the user row by hand left birthdays nothing joined back to and images public
on Cloudinary at guessable URLs.

### Knowing it worked

The endpoint returns a summary and **fails loudly**: if any email fails to send, the response is a `500` with `success: false`, so an uptime monitor pointed at it will go red rather than silently reporting green while reminders stop.

```json
{ "success": true, "message": "Job finished.", "sent": 3, "failed": 0, "skipped": 1 }
```

## 🧪 Tests

```bash
cd backend
npm test
```

Covers the reminder date logic (year boundaries, leap years, lead times, bad input), the per-birthday delivery ledger, and timezone handling — using Node's built-in test runner, so there is nothing extra to install.

## 📜 License

[MIT](LICENSE) © 2026 Yash Bisht
