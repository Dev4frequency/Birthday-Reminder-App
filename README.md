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
# localhost:5173 is always allowed.
CLIENT_URL=https://your-app.vercel.app

# Protects the reminder trigger endpoint. Required — the endpoint
# refuses to run if this is unset.
CRON_SECRET=replace_with_a_long_random_string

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

Signup, login and Google sign-in are rate limited to 20 attempts per IP per 15 minutes.

## 📬 Email Reminders

The reminder job groups each user's due birthdays into a single email and sends it `notifyBeforeDays` days ahead (set per birthday, default 1).

Trigger it with an authenticated request:

```bash
curl -X POST https://your-api/api/cron/trigger -H "x-cron-secret: $CRON_SECRET"
```

Point a scheduler (Vercel Cron, cron-job.org, GitHub Actions) at that endpoint once a day.

## 📜 License

[MIT](LICENSE) © 2026 Yash Bisht
