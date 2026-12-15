// controllers/birthdayController.js
import Birthday from "../models/Birthday.js";
import cloudinary, { isCloudinaryConfigured } from "../utils/cloudinary.js";
import { isValidId, respondToError } from "../utils/httpErrors.js";

/** So a name containing regex metacharacters matches itself, not a pattern. */
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Same rule the schema applies, so the lookup and the stored value agree. */
const toUTCMidnight = (date) =>
  new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );

/**
 * Is this the same person, already saved?
 *
 * Checked in the controller rather than enforced by a unique index, because
 * accounts created before this check may already hold duplicates and building
 * a unique index over them would fail at deploy time. Two simultaneous
 * identical requests could still slip through; the cost of that is one
 * duplicate row, which the user can delete.
 */
const findDuplicate = async (userId, name, birthdate, excludeId) => {
  // Anything that isn't a plain string can't be a name we stored, and must not
  // crash on the way to finding that out: `String({toString:"x"})` throws
  // "Cannot convert object to primitive value", which turned a malformed
  // request body into a 500.
  if (typeof name !== "string" || !name.trim() || !birthdate) return null;

  const parsed = birthdate instanceof Date ? birthdate : new Date(birthdate);
  if (Number.isNaN(parsed.getTime())) return null;

  // Matched case-insensitively and with internal whitespace collapsed, because
  // "mum", "MUM" and "Mum  Smith" are the same person to the user — and two
  // rows for one person means their name appears twice in the reminder email.
  const pattern = new RegExp(
    `^${escapeRegExp(name.trim().replace(/\s+/g, " "))}$`.replace(/ /g, "\\s+"),
    "i"
  );

  return Birthday.findOne({
    userId,
    name: pattern,
    birthdate: toUTCMidnight(parsed),
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).lean();
};

/**
 * Upload image to Cloudinary (helper)
 */
const uploadToCloudinary = (fileBuffer) => {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream({ folder: "frequency_birthdays" }, (error, result) => {
        if (error) reject(error);
        else resolve(result);
      })
      .end(fileBuffer);
  });
};

/**
 * Tries to store an uploaded photo and never throws.
 *
 * The photo is optional, so a failed or unconfigured upload must not discard
 * the birthday the user just filled in — previously it returned a 500 and the
 * name, date and note were all lost.
 */
const tryUploadPhoto = async (file) => {
  if (!file) return { uploaded: false };

  if (!isCloudinaryConfigured()) {
    console.warn(
      "⚠️ Cloudinary is not configured; saving the birthday without its photo."
    );
    return {
      uploaded: false,
      warning: "Photo uploads aren't configured on this server yet.",
    };
  }

  try {
    const result = await uploadToCloudinary(file.buffer);
    return {
      uploaded: true,
      imageUrl: result.secure_url,
      cloudinaryId: result.public_id,
    };
  } catch (error) {
    console.error("❌ Cloudinary upload failed:", error.message);
    return {
      uploaded: false,
      warning: "We couldn't upload that photo, so it wasn't attached.",
    };
  }
};

/**
 * @desc Add a new birthday
 * @route POST /api/birthdays
 */
export const addBirthday = async (req, res) => {
  try {
    const { name, birthdate, relation, note, notifyBeforeDays } = req.body;

    if (!name || !birthdate) {
      return res
        .status(400)
        .json({ message: "Name and birthdate are required" });
    }

    // Validate first, then look for a duplicate, then upload.
    //
    // The duplicate lookup builds a regular expression from the name and hands
    // it to MongoDB, so an unvalidated name took the driver with it: a NUL byte
    // made BSON refuse to serialise the query, and what should have been a 400
    // surfaced as a 500 from inside the driver. Validating first also means a
    // rejected birthday never pushes a photo to Cloudinary and orphans it.
    const draft = new Birthday({
      userId: req.user.id,
      name,
      birthdate,
      relation,
      note,
      // An empty string arrives when the form field is cleared, and `?? 1`
      // doesn't catch it — `"" ?? 1` is `""`, which casts to 0.
      notifyBeforeDays:
        notifyBeforeDays === "" || notifyBeforeDays === undefined
          ? 1
          : notifyBeforeDays,
    });
    await draft.validate();

    // Uses the validated, trimmed, UTC-normalised values rather than the raw
    // body, so the lookup and the stored document agree on what they compare.
    const duplicate = await findDuplicate(
      req.user.id,
      draft.name,
      draft.birthdate
    );
    if (duplicate) {
      return res.status(409).json({
        message: `${duplicate.name} is already saved with that birth date.`,
      });
    }

    const photo = await tryUploadPhoto(req.file);
    draft.imageUrl = photo.imageUrl ?? null;
    draft.cloudinaryId = photo.cloudinaryId ?? null;

    const birthday = await draft.save();

    res.status(201).json({
      message: "Birthday added successfully",
      birthday,
      ...(photo.warning ? { photoWarning: photo.warning } : {}),
    });
  } catch (error) {
    respondToError(res, error, "Couldn't save that birthday.");
  }
};

/**
 * @desc Get all birthdays for logged‑in user
 * @route GET /api/birthdays
 */
export const getBirthdays = async (req, res) => {
  try {
    const birthdays = await Birthday.find({ userId: req.user.id }).sort({
      birthdate: 1,
    });
    res.status(200).json(birthdays);
  } catch (error) {
    respondToError(res, error, "Couldn't load your birthdays.");
  }
};

/**
 * @desc Update a birthday
 * @route PUT /api/birthdays/:id
 */
export const updateBirthday = async (req, res) => {
  try {
    if (!isValidId(req.params.id))
      return res.status(404).json({ message: "Birthday not found" });

    const birthday = await Birthday.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });
    if (!birthday)
      return res.status(404).json({ message: "Birthday not found" });

    const { name, birthdate, relation, note, notifyBeforeDays } = req.body;

    // Apply the text fields first and validate, so an invalid edit is rejected
    // before a photo is pushed to Cloudinary and orphaned there.
    //
    // `!== undefined` rather than a truthy check: `if (name)` silently dropped
    // an empty name and still answered "updated successfully", so the user was
    // told their change had saved when nothing had happened.
    if (name !== undefined) birthday.name = name;
    if (birthdate !== undefined) birthday.birthdate = birthdate;
    if (relation !== undefined && relation !== null)
      birthday.relation = relation;
    if (note !== undefined) birthday.note = note;
    if (notifyBeforeDays !== undefined && notifyBeforeDays !== "")
      birthday.notifyBeforeDays = notifyBeforeDays;

    await birthday.validate();

    const duplicate = await findDuplicate(
      req.user.id,
      birthday.name,
      birthday.birthdate,
      birthday._id
    );
    if (duplicate) {
      return res.status(409).json({
        message: `${duplicate.name} is already saved with that birth date.`,
      });
    }

    // Replace the photo only once the new one is safely stored. The old order
    // destroyed the existing image first, so a failed upload left the birthday
    // with no photo at all.
    const photo = await tryUploadPhoto(req.file);

    if (photo.uploaded) {
      const previousId = birthday.cloudinaryId;
      birthday.imageUrl = photo.imageUrl;
      birthday.cloudinaryId = photo.cloudinaryId;

      if (previousId) {
        try {
          await cloudinary.uploader.destroy(previousId);
        } catch (error) {
          // The new photo is already saved, so a failed cleanup of the old one
          // is not worth failing the request over.
          console.error("⚠️ Could not delete the replaced photo:", error.message);
        }
      }
    }

    // Removing the photo without replacing it.
    //
    // The form's "remove" control used to clear only its own preview and send
    // nothing at all, so the server kept the image and it reappeared on the
    // next load — the control looked as though it had worked. Honoured only
    // when no replacement was uploaded, so a request doing both can't delete
    // the image it just stored.
    if (!photo.uploaded && req.body.removeImage === "true") {
      const removedId = birthday.cloudinaryId;
      birthday.imageUrl = null;
      birthday.cloudinaryId = null;

      if (removedId && isCloudinaryConfigured()) {
        try {
          await cloudinary.uploader.destroy(removedId);
        } catch (error) {
          // The record is what the user sees. A stranded file costs less than
          // refusing to remove a photo they asked to be rid of.
          console.error("⚠️ Could not delete the removed photo:", error.message);
        }
      }
    }

    await birthday.save();
    res.status(200).json({
      message: "Birthday updated successfully",
      birthday,
      ...(photo.warning ? { photoWarning: photo.warning } : {}),
    });
  } catch (error) {
    respondToError(res, error, "Couldn't update that birthday.");
  }
};

/**
 * @desc Delete a birthday
 * @route DELETE /api/birthdays/:id
 */
export const deleteBirthday = async (req, res) => {
  try {
    if (!isValidId(req.params.id))
      return res.status(404).json({ message: "Birthday not found" });

    const birthday = await Birthday.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });
    if (!birthday)
      return res.status(404).json({ message: "Birthday not found" });

    // Tidy up the stored image, but never let that stop the delete. Throwing
    // here meant a birthday with a photo couldn't be removed at all whenever
    // Cloudinary was unreachable or unconfigured.
    if (birthday.cloudinaryId && isCloudinaryConfigured()) {
      try {
        await cloudinary.uploader.destroy(birthday.cloudinaryId);
      } catch (error) {
        console.error("⚠️ Could not delete the stored photo:", error.message);
      }
    }

    await birthday.deleteOne();
    res.status(200).json({ message: "Birthday deleted successfully" });
  } catch (error) {
    respondToError(res, error, "Couldn't delete that birthday.");
  }
};
