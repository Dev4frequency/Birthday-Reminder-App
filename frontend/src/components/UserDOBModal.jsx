import { useCallback, useState } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { Calendar, Gift, X, Check, AlertCircle, Loader2 } from "lucide-react";

function UserDOBModal({ isOpen, onClose, onSave }) {
  const [dob, setDob] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    if (!dob) {
      setError("Please select your date of birth");
      return;
    }

    // Validate date is not in the future
    const selectedDate = new Date(dob);
    const today = new Date();
    if (selectedDate > today) {
      setError("Date of birth cannot be in the future");
      return;
    }

    try {
      setSaving(true);
      setError("");
      await onSave(dob);
      // onSave should handle closing the modal on success
    } catch {
      setError("Failed to save date of birth. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = useCallback(() => {
    if (!saving) {
      setDob("");
      setError("");
      onClose();
    }
  }, [saving, onClose]);

  const handleDateChange = (e) => {
    setDob(e.target.value);
    if (error) setError("");
  };

  return (
    /* Headless UI rather than the hand-rolled dialog that was here. The old
       one carried role="dialog" and aria-modal, which tell a screen reader
       what this is — but nothing moved focus into it, nothing kept Tab from
       walking out into the covered page behind, and nothing put focus back
       where it came from on close. Dialog does all three, plus Escape and the
       scroll lock the local hook used to provide. */
    <Dialog
      open={isOpen}
      onClose={handleClose}
      className="fixed inset-0 flex items-center justify-center p-4 z-50"
    >
      <div className="fixed inset-0 bg-black/50" aria-hidden="true" />
      <DialogPanel className="relative bg-white dark:bg-surface-800 rounded-lg shadow-xl w-full max-w-md border border-gray-200 dark:border-surface-700">
        {/* Header */}
        <div className="relative p-6 pb-4 border-b border-gray-100 dark:border-gray-700">
          <div className="flex items-center justify-center mb-3" aria-hidden="true">
            <div className="w-10 h-10 bg-primary-600 dark:bg-primary-500 rounded-lg flex items-center justify-center">
              <Gift className="w-5 h-5 text-white" />
            </div>
          </div>

          <DialogTitle
            as="h2"
            className="text-xl font-semibold text-center text-gray-900 dark:text-white"
          >
            Add Your Birthday
          </DialogTitle>

          <p className="text-center text-gray-600 dark:text-gray-400 text-sm mt-2">
            We'll remind you about upcoming birthdays. You can add it later from
            Settings.
          </p>

          {/* Close Button */}
          <button
            onClick={handleClose}
            disabled={saving}
            aria-label="Close"
            className="absolute top-4 right-4 p-2 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <X className="w-4 h-4 text-gray-500 dark:text-gray-400" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          {/* Date Input */}
          <div>
            {/* `htmlFor` and a matching `id`: without the pair, clicking the
                label did nothing and a screen reader announced an unlabelled
                date field. */}
            <label
              htmlFor="dob-modal-date"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Date of Birth
            </label>
            <div className="relative">
              <Calendar
                className="absolute left-3 top-1/2 transform -transurface-y-1/2 text-gray-400 w-4 h-4"
                aria-hidden="true"
              />
              <input
                id="dob-modal-date"
                type="date"
                value={dob}
                onChange={handleDateChange}
                disabled={saving}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "dob-modal-error" : undefined}
                max={new Date().toISOString().split("T")[0]}
                className="w-full pl-10 pr-4 py-3 bg-gray-50 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-gray-900 dark:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              />
            </div>
          </div>

          {/* Error Message — the only error block in the app that was not
              announced. Every auth page already had role="alert"; this one
              appeared silently. */}
          {error && (
            <div
              id="dob-modal-error"
              role="alert"
              className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md p-3 flex items-start gap-2"
            >
              <AlertCircle
                className="w-4 h-4 text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0"
                aria-hidden="true"
              />
              <p className="text-red-700 dark:text-red-300 text-sm">{error}</p>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex gap-3 pt-2">
            <button
              onClick={handleSave}
              disabled={saving || !dob}
              className="flex-1 py-2.5 px-4 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-400 text-white font-medium rounded-md shadow-sm transition-colors flex items-center justify-center gap-2 disabled:cursor-not-allowed"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Save Birthday</span>
                </>
              )}
            </button>

            <button
              onClick={handleClose}
              disabled={saving}
              className="py-2.5 px-4 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 font-medium rounded-md border border-gray-300 dark:border-gray-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
          </div>

          {/* Info Note */}
          <div className="bg-primary-50 dark:bg-primary-900/20 rounded-md p-3 border border-primary-200 dark:border-primary-800">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-base">ℹ️</span>
              <span className="text-sm font-medium text-primary-800 dark:text-primary-300">
                Privacy Note
              </span>
            </div>
            {/* This said "stored locally", which was simply untrue — it is
                saved to the account on the server. A privacy note that
                misdescribes where the data goes is worse than no note. */}
            <p className="text-sm text-primary-700 dark:text-primary-400">
              Saved to your account and used only to tell you when it's your
              birthday. It is never shared.
            </p>
          </div>
        </div>
      </DialogPanel>
    </Dialog>
  );
}

export default UserDOBModal;
