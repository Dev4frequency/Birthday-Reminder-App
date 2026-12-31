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
  verifyEmail,
  resendVerification,
} from "../controllers/authController.js";

import authMiddleware from "../middlewares/authMiddleware.js";
import {
  deleteAccount,
  updateSettings,
  unsubscribe,
  signOutEverywhere,
  changePassword,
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

/**
 * Confirming an address is public, because the token in the path *is* the
 * proof — the person following it is reading the inbox we sent it to, which is
 * exactly the thing being established. Rate-limited like the other token
 * endpoints so the hash space cannot be swept.
 */
router.post("/verify-email/:token", authLimiter, verifyEmail);

// Asking for another link emails an address, so it is capped as tightly as
// forgot-password: otherwise it is a way to post mail to someone repeatedly.
router.post(
  "/resend-verification",
  authMiddleware,
  forgotPasswordLimiter,
  resendVerification
);

/**
 * Public, because the token in the path is the authorisation — nobody signs in
 * to stop being emailed, and if the only way out is a forgotten password they
 * press "Report spam" instead.
 *
 * POST as well as GET: the `List-Unsubscribe-Post` header we send advertises
 * RFC 8058 one-click, and Gmail and Outlook honour that by sending a **POST**.
 * With only GET registered, their native Unsubscribe button hit the catch-all
 * 404 — so the button failed, the mail kept coming, and the reader reached for
 * the spam button after all.
 */
const unsubscribeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many requests." },
});

router.get("/unsubscribe/:token", unsubscribeLimiter, unsubscribe);
router.post("/unsubscribe/:token", unsubscribeLimiter, unsubscribe);

// Authenticated, but still worth a ceiling: each one is an unbounded write,
// and deleting an account walks every photo the user ever uploaded.
const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many requests." },
});

router.get("/me", authMiddleware, accountLimiter, getMe);
router.delete("/me", authMiddleware, accountLimiter, deleteAccount);
router.put("/settings", authMiddleware, accountLimiter, updateSettings);
router.put("/dob", authMiddleware, accountLimiter, updateDob);

// Ending every session is cheap and idempotent, so it sits under the ordinary
// account limiter rather than the tighter auth one.
router.post("/sign-out-all", authMiddleware, accountLimiter, signOutEverywhere);

// `authLimiter` rather than `accountLimiter`: this verifies a password, so it
// is a brute-force target in the same way sign-in is, even behind a token.
router.put("/password", authMiddleware, authLimiter, changePassword);

export default router;
