// server.js
import dotenv from "dotenv";
dotenv.config();
import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cron from "node-cron";

import connectDB from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import birthdayRoutes from "./routes/birthdayRoutes.js";
import { runBirthdayReminders } from "./jobs/cronJob.js"; // Import the function

const PORT = process.env.PORT || 3000;
// Production origins come from CLIENT_URL (comma-separated for more than one),
// so deploying to a new domain is a config change, not a code change.
const allowedOrigins = [
  ...(process.env.CLIENT_URL || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  "http://localhost:5173",
];

const app = express();

// Behind Vercel / any reverse proxy the client IP arrives in X-Forwarded-For.
// Without this the rate limiter would bucket every request under the proxy IP.
app.set("trust proxy", 1);

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  })
);
app.use(helmet());
app.use(express.json());

// This connects to the DB when the server starts
connectDB();

// --- ROUTES ---
app.get("/api/ping", (req, res) => {
  res.status(200).send("pong");
});

/**
 * The scheduler's secret can arrive two ways: `x-cron-secret` for anything we
 * call by hand, and `Authorization: Bearer` because that is the only header
 * Vercel Cron sends — it reads CRON_SECRET from the environment itself and
 * does not let you add custom headers.
 */
const presentedCronSecret = (req) => {
  const bearer = req.headers.authorization;
  if (bearer?.startsWith("Bearer ")) return bearer.slice("Bearer ".length);
  return req.headers["x-cron-secret"];
};

const cronSecretMatches = (presented) => {
  if (typeof presented !== "string") return false;
  const expected = Buffer.from(process.env.CRON_SECRET);
  const actual = Buffer.from(presented);
  // Compared byte-by-byte in constant time so the endpoint can't be used to
  // guess the secret one character at a time. Lengths must match first,
  // because timingSafeEqual throws on differing lengths.
  return (
    expected.length === actual.length && crypto.timingSafeEqual(expected, actual)
  );
};

const handleCronTrigger = async (req, res) => {
  try {
    // Secure the endpoint with a secret key from environment variables.
    // Guard the env var first: without this, an unset CRON_SECRET would make
    // `undefined !== undefined` false and leave the endpoint wide open.
    if (!process.env.CRON_SECRET) {
      console.error("❌ CRON_SECRET is not configured; refusing to run.");
      return res.status(503).json({ message: "Cron is not configured." });
    }

    if (!cronSecretMatches(presentedCronSecret(req))) {
      console.warn("⚠️ Unauthorized cron attempt detected.");
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Run the job and wait for its result. `force` re-sends to users already
    // emailed today, which is only useful when testing.
    console.log("✅ Authorized cron request received.");
    const result = await runBirthdayReminders({
      force: req.body?.force === true,
    });

    // Send a response based on the job's outcome
    if (result.success) {
      res
        .status(200)
        .json({ message: "Cron job executed successfully.", details: result });
    } else {
      res.status(500).json({
        message: "Cron job failed during execution.",
        details: result,
      });
    }
  } catch (error) {
    console.error("❌ Fatal error in cron trigger endpoint:", error);
    res
      .status(500)
      .json({ message: "An unexpected error occurred on the server." });
  }
};

// GET as well as POST: Vercel Cron only issues GET requests.
app.post("/api/cron/trigger", handleCronTrigger);
app.get("/api/cron/trigger", handleCronTrigger);

app.use("/api/users", authRoutes);
app.use("/api/birthdays", birthdayRoutes);

/**
 * On a long-running host (a VPS, Railway, Render, a container) nothing external
 * calls the trigger, so the process schedules itself. On Vercel this stays off
 * — the platform's own cron calls the endpoint instead, and a serverless
 * function isn't alive between requests to run a timer anyway.
 *
 * Without one of the two, the reminder job never runs at all: `node-cron` was a
 * dependency of this project for months without ever being imported.
 */
const startInternalScheduler = () => {
  if (process.env.ENABLE_INTERNAL_CRON !== "true") return;

  // Hourly by default: the job sends to each user in their own morning, so it
  // has to wake up every hour and ask who has just reached theirs. A daily run
  // can only ever be correct for one timezone. REMINDER_CRON overrides it.
  const expression = process.env.REMINDER_CRON || "0 * * * *";
  if (!cron.validate(expression)) {
    console.error(`❌ REMINDER_CRON "${expression}" is not a valid schedule.`);
    return;
  }

  cron.schedule(expression, async () => {
    console.log("⏰ Internal scheduler firing the birthday reminder job.");
    try {
      const result = await runBirthdayReminders();
      if (!result.success) {
        console.error("❌ Scheduled reminder run reported failure:", result);
      }
    } catch (error) {
      console.error("❌ Scheduled reminder run threw:", error);
    }
  });

  console.log(`🗓️  Internal reminder schedule active: "${expression}" (UTC).`);
};

app.listen(PORT, () => {
  console.log(`Server is running on ${PORT}`);
  startInternalScheduler();
});
