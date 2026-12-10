import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const SALT_ROUNDS = 10;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    dob: {
      type: Date,
      required: false,
      default: null,
    },
    email: {
      type: String,
      required: true,
      // `unique` already builds the index; adding `index: true` as well made
      // Mongoose warn about a duplicate index on the same field.
      unique: true,
      lowercase: true,
      trim: true,
    },
    // Not required: accounts created through Google sign-in have no password.
    // `select: false` keeps the hash out of every query unless asked for.
    password: {
      type: String,
      required: false,
      select: false,
    },
    googleId: {
      type: String,
      default: null,
    },
    // `yyyy-mm-dd` of the last reminder email, so re-running the reminder job
    // on the same day doesn't email the user twice.
    reminderSentOn: {
      type: String,
      default: null,
    },
    // When the password last changed. Tokens issued before this moment are
    // refused, so resetting a password signs out every other device.
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    // Password reset stores only a SHA-256 hash of the token. The raw token
    // exists solely in the emailed link, so a dump of this collection can't be
    // used to take over accounts.
    resetTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    resetTokenExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

// Hash on save, but only when the password actually changed — otherwise an
// unrelated profile update would re-hash the existing hash and lock the user out.
//
// Note the lack of a `next` callback: Mongoose 9 stopped passing one to async
// hooks, so returning resolves the hook and throwing rejects the save.
userSchema.pre("save", async function hashPassword() {
  if (!this.isModified("password") || !this.password) return;

  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
  this.passwordChangedAt = new Date();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  if (!this.password) return Promise.resolve(false);
  return bcrypt.compare(candidate, this.password);
};

const UserModel = mongoose.model("User", userSchema);
export default UserModel;
