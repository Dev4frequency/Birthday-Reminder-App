import mongoose from "mongoose";

/**
 * Connects, or throws.
 *
 * This used to call `process.exit(1)` in its catch block — which was tolerable
 * at startup and a disaster anywhere else, because the reminder job awaits it
 * inside an HTTP request handler. A thirty-second Atlas failover during a cron
 * trigger therefore killed the whole API mid-request, and on any host without
 * a supervisor it stayed down until someone noticed. Deciding to end the
 * process belongs to the caller that knows what the failure means.
 */
const connectDB = async () => {
  const mongoURL = process.env.MONGO_URL;
  if (!mongoURL) throw new Error("MONGO_URL is not configured.");

  await mongoose.connect(mongoURL);
  console.log("MongoDB connected");
};

/** True when the connection is usable, for the health check. */
export const isDatabaseConnected = () =>
  mongoose.connection.readyState === 1;

export const closeDatabase = () => mongoose.connection.close();

mongoose.connection.on("disconnected", () => {
  console.log("MongoDB disconnected");
});

export default connectDB;
