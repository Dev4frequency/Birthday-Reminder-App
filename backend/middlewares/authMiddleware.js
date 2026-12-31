import jwt from "jsonwebtoken";
import User from "../models/User.js"; // adjust path as needed

// A JWT's `iat` is whole seconds, floored, while passwordChangedAt is recorded
// with millisecond precision a moment later in the same save. Without a little
// slack, the token handed back by signup or by a password reset would look
// older than the change it was issued for and be rejected immediately.
const ISSUED_AT_SKEW_MS = 1000;

const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: No token provided",
      });
    }

    const token = authHeader.split(" ")[1];

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Check if user still exists in the database.
    //
    // Projected, because this runs on every authenticated request and only
    // three fields are read from it. Unprojected it pulled the whole document
    // — including `unsubscribeToken`, a credential — into memory on every call
    // to every endpoint, to use an id, an email and a name.
    const user = await User.findById(decoded.userId).select(
      "email name passwordChangedAt"
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: User not found",
      });
    }

    // Resetting a password has to end sessions on every other device,
    // otherwise a stolen token keeps working after the victim locks the
    // attacker out.
    if (
      user.passwordChangedAt &&
      decoded.iat * 1000 + ISSUED_AT_SKEW_MS < user.passwordChangedAt.getTime()
    ) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Password was changed. Please sign in again.",
      });
    }

    // Attach full user data to request if needed
    req.user = {
      id: user._id,
      email: user.email,
      name: user.name,
    };

    next();
  } catch (error) {
    console.error("JWT verification failed:", error);
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Invalid or expired token",
    });
  }
};

export default authMiddleware;
