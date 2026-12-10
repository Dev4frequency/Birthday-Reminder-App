// controllers/birthdayController.js
import Birthday from "../models/Birthday.js";
import cloudinary, { isCloudinaryConfigured } from "../utils/cloudinary.js";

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

    const photo = await tryUploadPhoto(req.file);

    // Save birthday
    const birthday = await Birthday.create({
      userId: req.user.id,
      name,
      birthdate,
      relation,
      note,
      imageUrl: photo.imageUrl ?? null,
      cloudinaryId: photo.cloudinaryId ?? null,
      notifyBeforeDays: notifyBeforeDays ?? 1, // default to 1 day before
    });

    res.status(201).json({
      message: "Birthday added successfully",
      birthday,
      ...(photo.warning ? { photoWarning: photo.warning } : {}),
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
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
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

/**
 * @desc Update a birthday
 * @route PUT /api/birthdays/:id
 */
export const updateBirthday = async (req, res) => {
  try {
    const birthday = await Birthday.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });
    if (!birthday)
      return res.status(404).json({ message: "Birthday not found" });

    const { name, birthdate, relation, note, notifyBeforeDays } = req.body;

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

    // Update other fields
    if (name) birthday.name = name;
    if (birthdate) birthday.birthdate = birthdate;
    if (relation) birthday.relation = relation;
    if (note !== undefined) birthday.note = note;
    if (notifyBeforeDays !== undefined)
      birthday.notifyBeforeDays = notifyBeforeDays;

    await birthday.save();
    res.status(200).json({
      message: "Birthday updated successfully",
      birthday,
      ...(photo.warning ? { photoWarning: photo.warning } : {}),
    });
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

/**
 * @desc Delete a birthday
 * @route DELETE /api/birthdays/:id
 */
export const deleteBirthday = async (req, res) => {
  try {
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
    res.status(500).json({ message: "Server error", error: error.message });
  }
};
