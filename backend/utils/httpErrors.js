import mongoose from "mongoose";

/**
 * Turns a thrown error into the status code it actually deserves.
 *
 * Every controller used to end in `res.status(500).json({ message: "Server
 * error", error: error.message })`, which made the server look broken for
 * mistakes the client made. Posting `relation: "Boss"` returned a 500 carrying
 * "Birthday validation failed: relation: `Boss` is not a valid enum value for
 * path `relation`" — the wrong status, a leaked schema, and a false 5xx in
 * whatever is counting errors.
 */
export const respondToError = (res, error, fallbackMessage) => {
  // A field failed its schema rules: the client's fault, and worth naming so
  // the client can fix it.
  if (error instanceof mongoose.Error.ValidationError) {
    const fields = Object.fromEntries(
      Object.entries(error.errors).map(([path, detail]) => [
        path,
        // A cast failure nested inside a validation error still carries
        // Mongoose's raw wording — 'Cast to date failed for value "x" (type
        // string) at path "birthdate"' — which is both unreadable and a
        // description of our schema. Every other message here is one we wrote.
        detail instanceof mongoose.Error.CastError
          ? `"${path}" isn't in a format we can read.`
          : detail.message,
      ])
    );
    return res.status(400).json({
      success: false,
      message: Object.values(fields)[0] || "Some of those details aren't valid.",
      fields,
    });
  }

  // A value couldn't be read as the type the schema expects — "not-a-date" for
  // a Date, or a malformed id.
  if (error instanceof mongoose.Error.CastError) {
    if (error.path === "_id") {
      return res.status(404).json({ success: false, message: "Not found." });
    }
    return res.status(400).json({
      success: false,
      message: `"${error.path}" isn't in a format we can read.`,
    });
  }

  // Unique index violation.
  if (error?.code === 11000) {
    return res
      .status(409)
      .json({ success: false, message: "That already exists." });
  }

  // Genuinely ours. Log the detail, tell the client nothing about our internals.
  console.error(`${fallbackMessage}:`, error);
  return res.status(500).json({ success: false, message: fallbackMessage });
};

/**
 * Mongo ids are 24-character hex. Anything else can't match a document, so it
 * is a 404 rather than something to hand to the driver — `/api/birthdays/foo`
 * used to produce a CastError and a 500.
 */
export const isValidId = (id) => mongoose.isValidObjectId(id);
