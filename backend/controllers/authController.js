import UserModel from "../models/User.js";
import jwt from "jsonwebtoken";

import { OAuth2Client } from "google-auth-library";
const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const TOKEN_TTL = "7d";
const MIN_PASSWORD_LENGTH = 8;

// Normalise so "Yash@Gmail.com " and "yash@gmail.com" are the same account.
const normaliseEmail = (email) => String(email || "").trim().toLowerCase();

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const signToken = (user) =>
  jwt.sign(
    { userId: user._id, name: user.name, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: TOKEN_TTL }
  );

// The single shape every successful auth response uses.
const authPayload = (user) => ({
  success: true,
  token: signToken(user),
  user: {
    id: user._id,
    name: user.name,
    email: user.email,
    dob: user.dob,
    hasGoogleAuth: Boolean(user.googleId),
  },
});

/**
 * @desc   Create an account with email + password
 * @route  POST /api/users/signup
 * @access Public
 */
export const signup = async (req, res) => {
  const { name, dob, password } = req.body;
  const email = normaliseEmail(req.body.email);

  try {
    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email and password are required.",
      });
    }

    if (!isValidEmail(email)) {
      return res
        .status(400)
        .json({ success: false, message: "Please enter a valid email address." });
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      });
    }

    const existing = await UserModel.findOne({ email });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists. Please sign in.",
      });
    }

    // The pre-save hook hashes the password.
    const user = await UserModel.create({
      name: String(name).trim(),
      dob: dob || null,
      email,
      password,
    });

    return res.status(201).json(authPayload(user));
  } catch (error) {
    // Unique index race: two signups for the same email at once.
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists. Please sign in.",
      });
    }

    console.error("Signup error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/**
 * @desc   Sign in with email + password
 * @route  POST /api/users/login
 * @access Public
 */
export const login = async (req, res) => {
  const { password } = req.body;
  const email = normaliseEmail(req.body.email);

  try {
    if (!email || !password) {
      return res
        .status(400)
        .json({ success: false, message: "Email and password are required." });
    }

    // `password` is select:false on the schema, so ask for it explicitly.
    const user = await UserModel.findOne({ email }).select("+password");

    // Deliberately identical message for "no such user" and "wrong password"
    // so the endpoint can't be used to discover which emails are registered.
    const invalid = () =>
      res
        .status(401)
        .json({ success: false, message: "Incorrect email or password." });

    if (!user) return invalid();

    if (!user.password) {
      return res.status(409).json({
        success: false,
        message:
          "This account was created with Google. Please continue with Google.",
      });
    }

    const matches = await user.comparePassword(password);
    if (!matches) return invalid();

    return res.status(200).json(authPayload(user));
  } catch (error) {
    console.error("Login error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};

/**
 * @desc   Sign in / sign up with a Google account
 * @route  POST /api/users/google-login
 * @access Public
 */
export const googleLogin = async (req, res) => {
  const { credential } = req.body;

  try {
    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        success: false,
        message: "Google sign-in is not configured on this server.",
      });
    }

    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    const { email, name, sub } = payload || {};

    if (!email || !sub) {
      return res
        .status(400)
        .json({ success: false, message: "Incomplete Google credentials" });
    }

    let user = await UserModel.findOne({ email: normaliseEmail(email) });

    if (!user) {
      user = await UserModel.create({
        name: name || email.split("@")[0],
        email: normaliseEmail(email),
        dob: null,
        googleId: sub,
      });
    } else if (!user.googleId) {
      // Existing password account signing in with the same Google email —
      // link the two rather than creating a duplicate.
      user.googleId = sub;
      await user.save();
    }

    return res.status(200).json(authPayload(user));
  } catch (error) {
    console.error("Google login error:", error.message);
    return res.status(401).json({
      success: false,
      message: "Google login failed",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

/**
 * @desc   Current signed-in user
 * @route  GET /api/users/me
 * @access Private
 */
export const getMe = async (req, res) => {
  try {
    // password is select:false; googleId is an internal identifier.
    const user = await UserModel.findById(req.user.id).select("-googleId -__v");

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    res.status(200).json({ success: true, user });
  } catch (error) {
    console.error("Error fetching profile:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

/**
 * @desc   Update the signed-in user's date of birth
 * @route  PUT /api/users/dob
 * @access Private
 */
export const updateDob = async (req, res) => {
  try {
    const { dob } = req.body;

    if (!dob) {
      return res.status(400).json({ message: "Date of birth is required" });
    }

    const parsedDob = new Date(dob);
    if (isNaN(parsedDob.getTime())) {
      return res.status(400).json({ message: "Invalid date format" });
    }

    if (parsedDob > new Date()) {
      return res.status(400).json({ message: "DOB cannot be in the future" });
    }

    const updatedUser = await UserModel.findByIdAndUpdate(
      req.user.id,
      { dob: parsedDob },
      { new: true, select: "-googleId -__v" }
    );

    if (!updatedUser) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.json({
      message: "Date of birth updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    console.error("Error updating DOB:", error);
    return res.status(500).json({ message: "Server error" });
  }
};
