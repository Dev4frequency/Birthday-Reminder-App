// routes/birthdayRoutes.js
import express from "express";
import rateLimit from "express-rate-limit";
import {
  addBirthday,
  getBirthdays,
  updateBirthday,
  deleteBirthday,
} from "../controllers/birthdayController.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import upload, { handleUploadErrors } from "../middlewares/multer.js";

const router = express.Router();

/**
 * Writes cost real money — a Cloudinary upload and a document each. Nothing
 * stopped one account looping `POST /api/birthdays` with 5 MB images, which is
 * unbounded storage and bandwidth on our bill. Reads are left alone; the list
 * is scoped to one user and cheap.
 *
 * The ceiling is far above anything a person does by hand: adding a birthday
 * every two seconds for a quarter of an hour.
 */
const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "That's a lot of changes at once. Please try again shortly.",
  },
});

// Protected routes → must be logged in
router.get("/", authMiddleware, getBirthdays);
router.post(
  "/",
  authMiddleware,
  writeLimiter,
  upload.single("avatar"),
  handleUploadErrors,
  addBirthday
);
router.put(
  "/:id",
  authMiddleware,
  writeLimiter,
  upload.single("avatar"),
  handleUploadErrors,
  updateBirthday
);
router.delete("/:id", authMiddleware, writeLimiter, deleteBirthday);

export default router;
