import express from "express";
import rateLimit from "express-rate-limit";
import {
  login,
  signup,
  googleLogin,
  getMe,
  updateDob,
  forgotPassword,
  resetPassword,
} from "../controllers/authController.js";

import authMiddleware from "../middlewares/authMiddleware.js";

const router = express.Router();

// Password endpoints are the obvious brute-force target, so cap attempts per IP.
// Successful sign-ins don't count against the limit.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many attempts. Please try again in a few minutes.",
  },
});

// Every request here emails an address the caller chose, so this is capped much
// tighter than sign-in — otherwise it's a way to spam someone else's inbox.
// Successful requests count against the limit too, unlike above.
const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many reset requests. Please try again later.",
  },
});

router.post("/signup", authLimiter, signup);
router.post("/login", authLimiter, login);
router.post("/google-login", authLimiter, googleLogin);
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password/:token", authLimiter, resetPassword);

router.get("/me", authMiddleware, getMe);
router.put("/dob", authMiddleware, updateDob);

export default router;
