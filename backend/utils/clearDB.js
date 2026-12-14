import dotenv from "dotenv";
dotenv.config();
import mongoose from "mongoose";

/**
 * Wipes the local development database.
 *
 * This script used to read `.env`, connect to whatever `MONGO_URL` pointed at,
 * and drop it — no prompt, no environment check, no refusal on a remote host.
 * A `.env` holding the production URI and one up-arrow in the shell was all it
 * took to delete every user and every birthday, with no backup step and no way
 * back. The guards below exist so that cannot happen by accident.
 */
const LOCAL_HOSTS = ["127.0.0.1", "localhost", "[::1]"];

const isLocal = (url) => {
  try {
    // `mongodb:` isn't a scheme URL knows, but the host parses the same way
    // once it's swapped for one that is.
    const { hostname } = new URL(url.replace(/^mongodb(\+srv)?:/, "http:"));
    return LOCAL_HOSTS.includes(hostname);
  } catch {
    return false;
  }
};

const redact = (url) => url.replace(/\/\/[^@]*@/, "//<credentials>@");

const refuse = (reason) => {
  console.error(`Refusing to drop the database: ${reason}`);
  process.exit(1);
};

const clearDB = async () => {
  const mongoURL = process.env.MONGO_URL;

  if (!mongoURL) refuse("MONGO_URL is not set.");
  if (process.env.NODE_ENV === "production") refuse("NODE_ENV is production.");
  if (!isLocal(mongoURL)) refuse(`"${redact(mongoURL)}" is not a local database.`);
  if (!process.argv.includes("--yes-i-mean-it")) {
    refuse(
      "this is irreversible. Re-run with --yes-i-mean-it if you are certain."
    );
  }

  try {
    console.log(`Connecting to: ${redact(mongoURL)}`);
    await mongoose.connect(mongoURL);
    console.log("Connected. Dropping database...");
    await mongoose.connection.db.dropDatabase();
    console.log("Database dropped.");
    process.exit(0);
  } catch (error) {
    console.error("Failed to clear database:", error.message);
    process.exit(1);
  }
};

clearDB();
