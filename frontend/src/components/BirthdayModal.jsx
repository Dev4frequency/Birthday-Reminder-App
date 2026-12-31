import { useState, useEffect } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import {
  X,
  User,
  Upload,
  Bell,
  Calendar,
  Heart,
  Gift,
  Camera,
  AlertCircle,
} from "lucide-react";

import { useAuth } from "../context/useAuth.js";
import {
  RELATIONS,
  relationOptionLabel,
} from "../constants/relations.js";

/**
 * One labelled field, with its error wired to its input.
 *
 * Every field here used to be written out by hand, and every one of them had
 * the same two faults. The `<label>` carried no `htmlFor` and the input no
 * `id`, so the two were never associated — clicking the label did nothing, and
 * a screen reader announced an unlabelled text box. And the error was a bare
 * `<p>` with no `aria-describedby` and no `aria-invalid`, so the field read as
 * valid and the reason it had been refused was never announced at all.
 *
 * Fixing five copies independently is how four of them end up fixed. The
 * wiring lives here once, and `inputProps` hands each input exactly the
 * attributes it needs.
 */
const Field = ({ id, label, icon, error, required, children }) => (
  <div className="space-y-2">
    <label
      htmlFor={id}
      className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300"
    >
      {icon}
      <span>
        {label}
        {required && " *"}
      </span>
    </label>
    {children}
    {error && (
      <p
        id={`${id}-error`}
        // Announced the moment it appears, rather than only being found by
        // someone who happens to navigate back over the field.
        role="alert"
        // text-red-500 on white is about 3.8:1 — under the 4.5:1 that body
        // text needs. 600 clears it; 400 clears it against the dark surface.
        className="text-red-600 dark:text-red-400 text-sm flex items-center space-x-1"
      >
        <span aria-hidden="true">⚠️</span>
        <span>{error}</span>
      </p>
    )}
  </div>
);

/** The attributes an input needs to be associated with its label and error. */
const inputProps = (id, error) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-error` : undefined,
});

// Mirrors backend/middlewares/multer.js. Kept in step by hand, which is why
// both ends now quote the same numbers in the same words.
const MAX_UPLOAD_MB = 5;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

const BirthdayModal = ({ birthday, onSave, onClose }) => {
  const { user } = useAuth();
  // Whatever the user chose in Settings. There were previously two different
  // hardcoded defaults in this one file — 2 here and 7 in the edit branch — so
  // the notice period a new birthday got depended on which code path set it.
  const defaultNotice = user?.defaultNotifyBeforeDays ?? 1;

  const [formData, setFormData] = useState({
    name: "",
    birthdate: "",
    relation: "",
    note: "",
    notifyBeforeDays: defaultNotice,
    avatar: null,
  });

  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Escape and the scroll lock used to come from a local hook, which handled
  // both and nothing else: focus stayed on the page behind, Tab walked
  // straight out of the dialog into content that was visually covered and
  // functionally inert, and closing never put focus back where it came from.
  // Headless UI's Dialog does all four, and `@headlessui/react` was already a
  // dependency — installed and never imported anywhere.
  const dismiss = () => {
    // Not while a save is in flight: a stray Escape must not abandon a request
    // half-way and discard a filled-in form.
    if (!isSubmitting) onClose();
  };

  // Load birthday data when editing; seed from the user's default when adding.
  useEffect(() => {
    if (birthday) {
      setFormData({
        name: birthday.name || "",
        birthdate: birthday.birthdate?.split("T")[0] || "",
        relation: birthday.relation || "",
        note: birthday.note || "",
        notifyBeforeDays: birthday.notifyBeforeDays ?? defaultNotice,
        avatar: birthday.imageUrl || null,
      });
      setPreviewUrl(birthday.imageUrl || null);
    } else {
      // Also runs when the profile loads a moment after the modal opens, which
      // is why the default is applied here rather than only in useState.
      setFormData((previous) => ({
        ...previous,
        notifyBeforeDays: defaultNotice,
      }));
    }
  }, [birthday, defaultNotice]);

  // Handle input changes
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: "",
      }));
    }
  };

  // Handle avatar upload
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      // These must agree with backend/middlewares/multer.js. They previously
      // did not — the form allowed any image up to 10 MB while the server
      // accepts four types up to 5 MB — so a 7 MB image, or a BMP, was accepted
      // here, uploaded in full, and only then rejected.
      if (file.size > MAX_UPLOAD_BYTES) {
        setErrors((prev) => ({
          ...prev,
          avatar: `That image is too large (${MAX_UPLOAD_MB} MB maximum).`,
        }));
        return;
      }

      if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
        setErrors((prev) => ({
          ...prev,
          avatar: "Only JPEG, PNG, WebP and GIF images can be uploaded.",
        }));
        return;
      }

      setPreviewUrl(URL.createObjectURL(file));
      setFormData((prev) => ({ ...prev, avatar: file }));
      if (errors.avatar) {
        setErrors((prev) => ({ ...prev, avatar: "" }));
      }
    }
  };

  /**
   * Clearing the photo locally only ever worked for one that hadn't been
   * uploaded yet. On an existing birthday it blanked the preview and nothing
   * else: no field was sent, so the server kept the image and it reappeared on
   * the next load — the control looked like it had worked and hadn't.
   *
   * `removeImage` is sent with the save so the server can actually drop it.
   */
  const removeAvatar = () => {
    setFormData((prev) => ({
      ...prev,
      avatar: null,
      removeImage: Boolean(birthday?.imageUrl),
    }));
    setPreviewUrl(null);
    // Revoking here rather than on unmount would break the <img> still showing
    // it; the browser reclaims object URLs when the document goes anyway.
    if (errors.avatar) {
      setErrors((prev) => ({ ...prev, avatar: "" }));
    }
  };

  // Validation
  const validateForm = () => {
    const newErrors = {};
    if (!formData.name.trim()) newErrors.name = "Name is required";
    if (!formData.birthdate) newErrors.birthdate = "Birth date is required";
    if (!formData.relation) newErrors.relation = "Relation is required";
    if (formData.notifyBeforeDays < 0)
      newErrors.notifyBeforeDays = "Invalid days";

    // Check if birth date is not in the future
    const selectedDate = new Date(formData.birthdate);
    const today = new Date();
    if (selectedDate > today) {
      newErrors.birthdate = "Birth date cannot be in the future";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Submit
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    setSubmitError("");

    try {
      const formDataToSend = new FormData();
      formDataToSend.append("name", formData.name);
      formDataToSend.append("birthdate", formData.birthdate);
      formDataToSend.append("relation", formData.relation);
      formDataToSend.append("note", formData.note);
      formDataToSend.append("notifyBeforeDays", formData.notifyBeforeDays);

      if (formData.avatar instanceof File) {
        formDataToSend.append("avatar", formData.avatar);
      }
      if (formData.removeImage) {
        formDataToSend.append("removeImage", "true");
      }

      await onSave(formDataToSend);
      // Closing is the caller's job and happens only on success, so a rejected
      // save no longer takes the filled-in form with it.
    } catch (error) {
      // The server names the field it rejected. Showing it next to that input
      // is the difference between "Couldn't save that birthday" and knowing
      // which of five fields to look at.
      if (error.fields) {
        setErrors((previous) => ({ ...previous, ...error.fields }));
      }
      setSubmitError(
        error.isNetworkError
          ? "We couldn't reach the server. Check your connection and try again."
          : error.message
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open
      onClose={dismiss}
      className="fixed inset-0 flex items-center justify-center p-4 z-50"
    >
      <div className="fixed inset-0 bg-black/60" aria-hidden="true" />
      <DialogPanel className="relative bg-white dark:bg-surface-800 rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-hidden border border-gray-200 dark:border-surface-700">
        {/* Header */}
        <div className="p-6 pb-4 bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-surface-700">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div
                className="w-10 h-10 bg-primary-100 dark:bg-primary-900/20 rounded-lg flex items-center justify-center"
                aria-hidden="true"
              >
                <Gift className="w-6 h-6 text-primary-600 dark:text-primary-400" />
              </div>
              <div>
                <DialogTitle
                  as="h2"
                  className="text-xl font-semibold text-gray-900 dark:text-white"
                >
                  {birthday ? "Edit Birthday" : "Add Birthday"}
                </DialogTitle>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {birthday
                    ? "Update celebration details"
                    : "Create a new memory"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              // Icon-only, so without this its accessible name was the empty
              // string and a screen reader announced only "button".
              aria-label="Close"
              className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              <X className="w-5 h-5 text-gray-600 dark:text-gray-400" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="p-6 space-y-5 max-h-[70vh] overflow-y-auto"
        >
          {/* Why the save was refused. The modal used to close on failure, so
              this had nowhere to appear and the typed-in form was discarded. */}
          {submitError && (
            <div
              role="alert"
              className="flex items-start space-x-3 p-4 bg-red-50 dark:bg-red-900/20 border border-red-300 dark:border-red-800 rounded-lg"
            >
              <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="text-sm font-medium text-red-800 dark:text-red-200">
                  {submitError}
                </p>
                <p className="text-xs text-red-700 dark:text-red-300 mt-1">
                  Nothing was lost — fix what's flagged and try again.
                </p>
              </div>
            </div>
          )}

          {/* Avatar Upload */}
          {/* A group rather than a single control — the file input has its own
              label further down — so this is a heading-free group label rather
              than a <label> pointing at nothing. */}
          <div className="space-y-3" role="group" aria-labelledby="birthday-photo-label">
            <p
              id="birthday-photo-label"
              className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300"
            >
              <Camera className="w-4 h-4 text-primary-500" aria-hidden="true" />
              <span>Profile Picture</span>
            </p>
            <div className="flex items-center space-x-4">
              <div className="relative">
                <div className="w-16 h-16 rounded-lg overflow-hidden bg-primary-100 dark:bg-primary-900/20 flex items-center justify-center border border-gray-200 dark:border-gray-600">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-8 h-8 text-primary-400" />
                  )}
                </div>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={removeAvatar}
                    aria-label="Remove photo"
                    className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 hover:bg-red-600 text-white rounded-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-red-500"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="flex-1">
                {/*
                  `hidden` removed it from the tab order entirely, so the photo
                  upload could not be reached by keyboard at all — the label was
                  the only way in, and a label isn't focusable. The input is now
                  visually hidden but still focusable, and `peer-focus-visible`
                  draws the focus ring on the label standing in for it.

                  `accept` lists the four types the server takes rather than
                  `image/*`, so the file picker stops offering ones it refuses.
                */}
                <input
                  id="avatar-upload"
                  type="file"
                  accept={ACCEPTED_IMAGE_TYPES.join(",")}
                  onChange={handleFileChange}
                  className="peer sr-only"
                />
                <label
                  htmlFor="avatar-upload"
                  className="inline-flex items-center space-x-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-primary-500 peer-focus-visible:ring-offset-2 dark:peer-focus-visible:ring-offset-gray-800"
                >
                  <Upload className="w-4 h-4" />
                  <span className="font-medium">Choose Photo</span>
                </label>
                {/* Quoted from the constants the validator actually uses, so
                    this can no longer drift away from them. It said "PNG, JPG
                    up to 10MB" while the client refused anything over 5 MB and
                    the server refused the same — telling the user a limit
                    twice the real one, which they only discovered by having an
                    upload rejected. */}
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {ACCEPTED_IMAGE_TYPES.map((t) =>
                    t.replace("image/", "").toUpperCase()
                  ).join(", ")}{" "}
                  up to {MAX_UPLOAD_MB}MB
                </p>
              </div>
            </div>
            {errors.avatar && (
              <p
                id="birthday-photo-error"
                role="alert"
                className="text-red-600 dark:text-red-400 text-sm flex items-center space-x-1"
              >
                <span aria-hidden="true">⚠️</span>
                <span>{errors.avatar}</span>
              </p>
            )}
          </div>

          {/* Name */}
          <Field
            id="birthday-name"
            label="Full Name"
            required
            error={errors.name}
            icon={<User className="w-4 h-4 text-primary-500" aria-hidden="true" />}
          >
            <input
              {...inputProps("birthday-name", errors.name)}
              name="name"
              type="text"
              /* Matches the server's limit, so the browser stops the user at
                 the boundary instead of letting them type a name that will
                 come back rejected. */
              maxLength={80}
              value={formData.name}
              onChange={handleChange}
              className="w-full px-4 py-3 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-colors text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400"
              placeholder="Enter full name"
            />
          </Field>

          {/* Relation */}
          <Field
            id="birthday-relation"
            label="Relationship"
            required
            error={errors.relation}
            icon={<Heart className="w-4 h-4 text-primary-500" aria-hidden="true" />}
          >
            <select
              {...inputProps("birthday-relation", errors.relation)}
              name="relation"
              value={formData.relation}
              onChange={handleChange}
              className="w-full px-4 py-3 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-colors text-gray-900 dark:text-white"
            >
              <option value="">Select Relationship</option>
              {/* One list, shared with the filter on the list page and with the
                  badge styling. It used to be written out here by hand, in a
                  different order from the filter, and missing Relative — so a
                  birthday already saved as one could not be edited without
                  silently changing its relationship to something else. */}
              {RELATIONS.map((relation) => (
                <option key={relation.value} value={relation.value}>
                  {relationOptionLabel(relation)}
                </option>
              ))}
            </select>
          </Field>

          {/* Birth Date */}
          <Field
            id="birthday-date"
            label="Birth Date"
            required
            error={errors.birthdate}
            icon={<Calendar className="w-4 h-4 text-primary-500" aria-hidden="true" />}
          >
            <input
              {...inputProps("birthday-date", errors.birthdate)}
              name="birthdate"
              type="date"
              value={formData.birthdate}
              onChange={handleChange}
              className="w-full px-4 py-3 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-colors text-gray-900 dark:text-white"
            />
          </Field>

          {/* Notify Before Days */}
          <Field
            id="birthday-notice"
            label="Reminder (days before)"
            error={errors.notifyBeforeDays}
            icon={<Bell className="w-4 h-4 text-primary-500" aria-hidden="true" />}
          >
            <div className="relative">
              <input
                {...inputProps("birthday-notice", errors.notifyBeforeDays)}
                name="notifyBeforeDays"
                type="number"
                min="0"
                max="365"
                value={formData.notifyBeforeDays}
                onChange={handleChange}
                className="w-full px-4 py-3 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-colors text-gray-900 dark:text-white"
              />
              {/* Decorative: the unit is already in the field's label, and a
                  screen reader reading "days" after the number would be
                  announcing it twice. */}
              <div
                className="absolute right-3 top-3 text-sm text-gray-500 dark:text-gray-400"
                aria-hidden="true"
              >
                days
              </div>
            </div>
          </Field>

          {/* Note */}
          <Field
            id="birthday-note"
            label="Special Notes"
            icon={<Gift className="w-4 h-4 text-primary-500" aria-hidden="true" />}
          >
            <textarea
              id="birthday-note"
              name="note"
              rows={3}
              maxLength={500}
              value={formData.note}
              onChange={handleChange}
              className="w-full px-4 py-3 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-colors text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 resize-none"
              placeholder="Gift ideas, favorite things, special memories..."
            ></textarea>
          </Field>

          {/* Actions */}
          <div className="flex space-x-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-3 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 rounded-lg transition-colors font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 px-4 py-3 bg-primary-600 hover:bg-primary-700 disabled:bg-primary-400 text-white rounded-lg transition-colors font-medium disabled:cursor-not-allowed flex items-center justify-center space-x-2"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>{birthday ? "Updating..." : "Adding..."}</span>
                </>
              ) : (
                <>
                  <Gift className="w-4 h-4" />
                  <span>{birthday ? "Update Birthday" : "Add Birthday"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </DialogPanel>
    </Dialog>
  );
};

export default BirthdayModal;
