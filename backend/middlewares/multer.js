// middlewares/multer.js
import multer from "multer";

// Memory storage, because the file goes straight on to Cloudinary and never
// needs to touch this machine's disk — which also keeps it working on a
// read-only serverless filesystem.
const storage = multer.memoryStorage();

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * What the file actually is, read from its first bytes.
 *
 * `file.mimetype` is the `Content-Type` the *client* wrote on the multipart
 * part. It is a claim, not a fact, and the type filter below believed it — so
 * anything at all could be uploaded by labelling it `image/png`.
 *
 * The practical risk here was bounded (nothing is written to disk, nothing is
 * executed, and `image/svg+xml` is not allowed, which closes the usual stored
 * XSS route), but the check cost almost nothing to make real, and the bytes
 * cannot lie the way a header can.
 */
const MAGIC_NUMBERS = [
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] }, // GIF8
];

export const sniffImageType = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  for (const { mime, bytes } of MAGIC_NUMBERS) {
    if (bytes.every((byte, i) => buffer[i] === byte)) return mime;
  }

  // WebP is a RIFF container: "RIFF" .... "WEBP". The four length bytes in
  // between are why this one cannot be a simple prefix match.
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
};

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

/**
 * Multer's defaults are `fileSize: Infinity` and no type filter, and with
 * memory storage the whole body is accumulated in the heap *before* any
 * controller code runs. One signed-in account posting a 4 GB "avatar" was
 * therefore enough to exhaust memory and take the process down, repeatably.
 *
 * The 10 MB and image-type checks the browser performs are advisory — they
 * live in the form and are absent from curl. These are the real ones.
 */
const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
    fields: 20,
    fieldSize: 100 * 1024, // text fields; the schema bounds them again
  },
  fileFilter: (req, file, callback) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) return callback(null, true);

    const error = new multer.MulterError("LIMIT_UNEXPECTED_FILE", file.fieldname);
    error.message = "Only JPEG, PNG, WebP and GIF images can be uploaded.";
    return callback(error);
  },
});

/**
 * Turns multer's errors into JSON the client can act on. Without this they
 * reach Express's default handler, which answers an HTML page — and, whenever
 * NODE_ENV isn't "production", one containing a full stack trace.
 */
export const handleUploadErrors = (error, req, res, next) => {
  if (!(error instanceof multer.MulterError)) return next(error);

  if (error.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      message: `That image is too large (${MAX_UPLOAD_BYTES / (1024 * 1024)} MB maximum).`,
    });
  }

  if (error.code === "LIMIT_UNEXPECTED_FILE") {
    return res.status(415).json({
      message:
        error.message ||
        `Unexpected file field "${error.field}". Attach the image as "avatar".`,
    });
  }

  return res.status(400).json({ message: "That upload couldn't be read." });
};

export default upload;
