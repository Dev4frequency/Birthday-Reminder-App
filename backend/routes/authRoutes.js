import express from "express";
import rateLimit from "express-rate-limit";
import {
  login,
  signup,
  googleLogin,
  getMe,
  updateDob,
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

router.post("/signup", authLimiter, signup);
router.post("/login", authLimiter, login);
router.post("/google-login", authLimiter, googleLogin);

router.get("/me", authMiddleware, getMe);
router.put("/dob", authMiddleware, updateDob);

export default router;
