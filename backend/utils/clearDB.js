import dotenv from "dotenv";
dotenv.config();
import mongoose from "mongoose";

const clearDB = async () => {
  try {
    const mongoURL = process.env.MONGO_URL || "mongodb://127.0.0.1:27017/frequency";
    console.log(`Connecting to: ${mongoURL}`);
    await mongoose.connect(mongoURL);
    console.log("Connected to MongoDB. Dropping database...");
    await mongoose.connection.db.dropDatabase();
    console.log("Database dropped/cleared successfully!");
    process.exit(0);
  } catch (error) {
    console.error("Failed to clear database:", error);
    process.exit(1);
  }
};

clearDB();
