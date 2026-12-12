// models/Birthday.js
import mongoose from "mongoose";

const birthdaySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      // Every read of this collection filters by owner, so without an index
      // each one scanned the whole collection.
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    birthdate: {
      type: Date,
      required: true,
    },
    relation: {
      type: String,
      enum: ["Friend", "Family", "Colleague", "Relative", "Partner", "Other"],
      default: "Other",
    },
    note: {
      type: String,
      default: "",
      trim: true,
    },
    imageUrl: {
      type: String,
      default: null, // <-- if no image, defaults to null
    },
    cloudinaryId: {
      type: String, // <-- no `required: true`
    },
    notifyBeforeDays: {
      type: Number,
      default: 1,
      min: 0,
    },
    /**
     * The `yyyy-mm-dd` on which this particular birthday was last announced.
     *
     * The ledger has to live here rather than on the user. A single flag on the
     * user meant the first reminder sent on a given day marked that user as
     * "done", so every other birthday due the same day was skipped — and the
     * next day their reminder date had passed, so it was never sent at all.
     */
    lastNotifiedOn: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

const BirthdayModel = mongoose.model("Birthday", birthdaySchema);
export default BirthdayModel;
