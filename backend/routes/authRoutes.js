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
import {
  deleteAccount,
  setNotifications,
  unsubscribe,
} from "../controllers/accountController.js";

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

/**
 * Sign-up needs its own, far tighter limit.
 *
 * `authLimiter` sets `skipSuccessfulRequests`, which is right for sign-in —
 * don't punish someone who got their password right — and exactly wrong here,
 * where **success is the abuse**. Every successful signup was skipped, so the
 * 20-per-15-minutes ceiling never applied and a loop could create unlimited
 * accounts from one IP, each costing a bcrypt hash and an upload entitlement.
 */
const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 10,
  skipSuccessfulRequests: false,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many accounts created from here. Please try again later.",
  },
});

router.post("/signup", signupLimiter, signup);
router.post("/login", authLimiter, login);
router.post("/google-login", authLimiter, googleLogin);
router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);
router.post("/reset-password/:token", authLimiter, resetPassword);

// Public: opened from an email client by someone who is not signed in. The
// token in the path is the authorisation.
router.get("/unsubscribe/:token", unsubscribe);

router.get("/me", authMiddleware, getMe);
router.delete("/me", authMiddleware, deleteAccount);
router.post("/notifications", authMiddleware, setNotifications);
router.put("/dob", authMiddleware, updateDob);

export default router;
