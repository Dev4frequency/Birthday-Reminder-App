// server.js
import dotenv from "dotenv";
dotenv.config();
import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cron from "node-cron";

import connectDB, { closeDatabase, isDatabaseConnected } from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import birthdayRoutes from "./routes/birthdayRoutes.js";
import { runBirthdayReminders } from "./jobs/cronJob.js"; // Import the function

const PORT = process.env.PORT || 3000;
// Production origins come from CLIENT_URL (comma-separated for more than one),
// so deploying to a new domain is a config change, not a code change.
const IS_PRODUCTION = process.env.NODE_ENV === "production";

const allowedOrigins = [
  ...(process.env.CLIENT_URL || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  // Only outside production. Leaving the dev server permanently on a live
  // allow-list lets any page served from a developer's own machine — or any
  // other local process listening on 5173 — talk to the production API.
  ...(IS_PRODUCTION ? [] : ["http://localhost:5173"]),
];

const app = express();

/**
 * How many proxies sit in front of this process.
 *
 * Behind Vercel the client IP arrives in X-Forwarded-For and one hop is right.
 * Anywhere else — a VPS, a container, a local run — nothing rewrites that
 * header, so trusting it lets a client pick their own `req.ip` and therefore
 * their own rate-limit bucket, one fresh bucket per request. Defaults to 0 so
 * an unconfigured deploy fails closed (bucketing by socket address) instead of
 * silently disabling every limiter.
 */
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 0));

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
app.use(express.json({ limit: "100kb" }));

/**
 * Refuse to start on a configuration that is quietly insecure.
 *
 * `JWT_SECRET` had no check of any kind. A short or guessable value is not a
 * degraded mode — every token in the system can be forged offline from one
 * signed-up account, and `userId` is the only claim that matters. The same
 * applies to `CRON_SECRET`, which gates an endpoint that can mail every user.
 */
const requireStrongSecret = (name, minimumLength = 32) => {
  const value = process.env[name];
  if (!value || value.length < minimumLength) {
    console.error(
      `❌ ${name} must be set and at least ${minimumLength} characters. ` +
        `Generate one with: openssl rand -hex 32`
    );
    process.exit(1);
  }
};

requireStrongSecret("JWT_SECRET");
requireStrongSecret("CRON_SECRET");

// Startup is the one place where giving up is the right answer: with no
// database the process can serve nothing. Everywhere else connectDB throws and
// the caller decides.
connectDB().catch((error) => {
  console.error("❌ Could not connect to MongoDB at startup:", error.message);
  process.exit(1);
});

// --- ROUTES ---
app.get("/api/ping", (req, res) => {
  res.status(200).send("pong");
});

/**
 * Health check that actually checks something.
 *
 * `/api/ping` answers "pong" unconditionally, so an uptime monitor pointed at
 * it reports green while Mongo is unreachable and every real endpoint is
 * failing.
 */
app.get("/api/health", (req, res) => {
  const databaseUp = isDatabaseConnected();
  res.status(databaseUp ? 200 : 503).json({
    status: databaseUp ? "ok" : "degraded",
    database: databaseUp ? "connected" : "unavailable",
    uptimeSeconds: Math.round(process.uptime()),
  });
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

// Unknown path. Without this, Express answers its own HTML page, which a
// JSON-only client can't parse into an error message.
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Endpoint not found." });
});

/**
 * The last stop for anything thrown and not caught — a rejected CORS origin,
 * a malformed body, a bug.
 *
 * Express's built-in handler renders an HTML page that includes the **full
 * stack trace** whenever NODE_ENV is anything other than "production", and
 * NODE_ENV is an environment variable nobody validates. One misconfigured
 * deploy was all it took to publish our internals to every visitor.
 */
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error?.message === "Not allowed by CORS") {
    return res
      .status(403)
      .json({ success: false, message: "Origin not allowed." });
  }

  if (error?.type === "entity.too.large") {
    return res
      .status(413)
      .json({ success: false, message: "That request is too large." });
  }

  if (error instanceof SyntaxError && "body" in error) {
    return res
      .status(400)
      .json({ success: false, message: "That request body isn't valid JSON." });
  }

  console.error("Unhandled error:", error);
  return res
    .status(500)
    .json({ success: false, message: "Something went wrong on our side." });
});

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

const server = app.listen(PORT, () => {
  console.log(`Server is running on ${PORT}`);
  startInternalScheduler();
});

/**
 * Stop taking new requests, let the ones in flight finish, then close the
 * database. Only SIGINT used to be handled — and as an import side effect of
 * db.js, which was a surprising place for it. Docker, Railway, Render and
 * Kubernetes all send **SIGTERM**, which had no handler at all, so deploys cut
 * live requests off mid-flight.
 */
const shutdown = (signal) => {
  console.log(`${signal} received — shutting down.`);

  const forced = setTimeout(() => {
    console.error("Shutdown took too long; exiting anyway.");
    process.exit(1);
  }, 10_000);
  forced.unref();

  server.close(async () => {
    try {
      await closeDatabase();
      console.log("Closed the database connection.");
    } catch (error) {
      console.error("Error closing the database:", error.message);
    }
    process.exit(0);
  });
};

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => shutdown(signal));
}

// A rejected promise nobody handled would otherwise terminate the process on
// newer Node versions with no explanation in the logs.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});
