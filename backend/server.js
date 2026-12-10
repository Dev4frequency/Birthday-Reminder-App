// server.js
import dotenv from "dotenv";
dotenv.config();
import express from "express";
import cors from "cors";
import helmet from "helmet";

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

// --- NEW SECURE CRON TRIGGER ENDPOINT ---
app.post("/api/cron/trigger", async (req, res) => {
  try {
    // Secure the endpoint with a secret key from environment variables.
    // Guard the env var first: without this, an unset CRON_SECRET would make
    // `undefined !== undefined` false and leave the endpoint wide open.
    if (!process.env.CRON_SECRET) {
      console.error("❌ CRON_SECRET is not configured; refusing to run.");
      return res.status(503).json({ message: "Cron is not configured." });
    }

    const cronSecret = req.headers["x-cron-secret"];
    if (cronSecret !== process.env.CRON_SECRET) {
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
});

app.use("/api/users", authRoutes);
app.use("/api/birthdays", birthdayRoutes);

app.listen(PORT, () => {
  console.log(`Server is running on ${PORT}`);
});
