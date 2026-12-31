import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { User, Bell, Download, Trash2, Save, Loader2 } from "lucide-react";

import { useAuth } from "../context/useAuth.js";
import { resendVerification } from "../services/authService.js";
import {
  deleteAccount,
  updateDob,
  updateSettings,
} from "../services/userService.js";
import { getBirthdays } from "../services/birthdayService.js";
import { downloadCsv, toCsv } from "../utils/csv.js";
import { handleError, handleSuccess } from "../utils/toast.js";
import Loading from "../components/Loading.jsx";

/**
 * Columns are declared rather than written inline so the header row and the
 * value row cannot drift apart — the bug where a column is added to one and
 * forgotten in the other silently shifts every field after it.
 */
const CSV_COLUMNS = [
  { header: "Name", value: (b) => b.name },
  // Sliced from the ISO string rather than formatted: the birth date is stored
  // at UTC midnight, and toLocaleDateString() would shift it back a day for
  // anyone west of Greenwich.
  { header: "Birth date", value: (b) => b.birthdate?.slice(0, 10) ?? "" },
  { header: "Relationship", value: (b) => b.relation ?? "" },
  { header: "Days of notice", value: (b) => b.notifyBeforeDays ?? "" },
  { header: "Note", value: (b) => b.note ?? "" },
];

const Settings = () => {
  const { user, loadingUser, refreshUser, logout } = useAuth();
  const navigate = useNavigate();

  // Seeded from the signed-in user, not from invented placeholders. The page
  // used to open on a hardcoded "John Doe" with reminders shown as on, which
  // told every user their preferences were something other than what was
  // actually stored.
  const [form, setForm] = useState({
    notificationsEnabled: true,
    defaultNotifyBeforeDays: 1,
  });

  // Kept apart from the preference form: it saves through its own endpoint, so
  // sharing a dirty flag would have one button claim the other's changes.
  const storedDob = user?.dob ? user.dob.slice(0, 10) : "";
  const [dob, setDob] = useState(storedDob);
  const [savingDob, setSavingDob] = useState(false);

  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  // Re-authentication, required by the server before it will destroy anything.
  // A Google-only account has no password, so it confirms with its address.
  const [deletePassword, setDeletePassword] = useState("");
  // Reported by the server: a Google-linked account may or may not have a
  // password, and the client has no way to tell on its own.
  const hasPassword = Boolean(user?.hasPassword);
  const [resending, setResending] = useState(false);

  /**
   * Someone who never saw the confirmation email, or whose link expired, had
   * no way back: the server would not mail them, and nothing in the app said
   * why or offered a second link. Reminders simply never arrived and the page
   * stayed silent about it.
   */
  const handleResend = async () => {
    try {
      setResending(true);
      const result = await resendVerification();
      handleSuccess(result.message ?? "Confirmation link sent.");
    } catch (error) {
      handleError(error.message);
    } finally {
      setResending(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    setForm({
      notificationsEnabled: user.notificationsEnabled ?? true,
      defaultNotifyBeforeDays: user.defaultNotifyBeforeDays ?? 1,
    });
    setDob(user.dob ? user.dob.slice(0, 10) : "");
  }, [user]);

  const handleSaveDob = async () => {
    try {
      setSavingDob(true);
      await updateDob(dob);
      await refreshUser();
      handleSuccess("Your date of birth has been saved.");
    } catch (error) {
      handleError(error?.message || "Couldn't save your date of birth.");
    } finally {
      setSavingDob(false);
    }
  };

  // Drives whether Save is offered at all, so the button can't claim there is
  // something to save when the form matches what the server already holds.
  const isDirty = useMemo(() => {
    if (!user) return false;
    return (
      form.notificationsEnabled !== (user.notificationsEnabled ?? true) ||
      Number(form.defaultNotifyBeforeDays) !==
        (user.defaultNotifyBeforeDays ?? 1)
    );
  }, [form, user]);

  const handleSave = async () => {
    const days = Number(form.defaultNotifyBeforeDays);

    // Checked here as well as on the server, because an empty field reaching
    // the API as 0 would silently mean "no notice at all".
    if (
      form.defaultNotifyBeforeDays === "" ||
      !Number.isInteger(days) ||
      days < 0 ||
      days > 365
    ) {
      handleError("Days of notice must be a whole number between 0 and 365.");
      return;
    }

    try {
      setSaving(true);
      await updateSettings({
        notificationsEnabled: form.notificationsEnabled,
        defaultNotifyBeforeDays: days,
      });
      // Re-read rather than trusting the local copy, so what is shown next is
      // what the server actually stored.
      await refreshUser();
      handleSuccess("Your settings have been saved.");
    } catch (error) {
      handleError(error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    try {
      setExporting(true);
      const { data } = await getBirthdays();

      if (!data?.length) {
        handleError("There are no birthdays to export yet.");
        return;
      }

      downloadCsv(
        `frequency-birthdays-${new Date().toISOString().slice(0, 10)}.csv`,
        toCsv(data, CSV_COLUMNS)
      );
      handleSuccess(`Exported ${data.length} birthdays.`);
    } catch (error) {
      handleError(error?.message || "Couldn't export your birthdays.");
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async () => {
    try {
      setDeleting(true);
      await deleteAccount(
        hasPassword ? { password: deletePassword } : { confirmEmail: user.email }
      );
      // Clear the session before navigating: the token now refers to an account
      // that no longer exists, and leaving it in place sends the next request
      // into a 401 and an "expired session" message that blames the user.
      logout();
      navigate("/", { replace: true });
    } catch (error) {
      handleError(error.message);
      setDeleting(false);
    }
  };

  // Nothing is rendered until the profile has arrived.
  //
  // The form's initial state has to be *something*, and for a moment that
  // something was on screen: reminders shown as on and a one-day default,
  // regardless of what the account actually held. For a page whose entire
  // purpose is to show real settings, a flash of invented ones is the same
  // failure as the hardcoded "John Doe" it replaced — just briefer.
  if (loadingUser || !user) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 transition-colors duration-200">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        {/* Page Header */}
        <div className="mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white mb-1">
            Settings
          </h1>
          <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400">
            Manage your account and notification preferences
          </p>
        </div>

        <div className="space-y-8">
          {/* Account Section */}
          <SectionCard
            icon={<User className="icon text-gray-600 dark:text-gray-200" />}
            title="Account Information"
            subtitle="Your sign-in details"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <LabeledInput
                id="account-name"
                label="Full Name"
                value={user?.name ?? ""}
              />
              <LabeledInput
                id="account-email"
                label="Email Address"
                value={user?.email ?? ""}
                type="email"
              />
            </div>
            {/*
              The only way to set a date of birth used to be a modal that
              appeared two seconds after the dashboard loaded. Dismiss it — or
              never see it, because you added your birthdays first — and there
              was no route back to it anywhere in the app.
            */}
            <div className="mt-6 pt-6 border-t border-gray-200 dark:border-surface-700">
              <label
                htmlFor="account-dob"
                className="block text-sm sm:text-base font-medium text-gray-700 dark:text-gray-300 mb-2"
              >
                Your Date of Birth
              </label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <input
                  id="account-dob"
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  value={dob}
                  onChange={(event) => setDob(event.target.value)}
                  className="w-full sm:w-56 px-4 py-2 sm:py-3 text-sm sm:text-base bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white border border-gray-400 dark:border-gray-500 rounded-md focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                <button
                  type="button"
                  onClick={handleSaveDob}
                  disabled={!dob || dob === storedDob || savingDob}
                  className="inline-flex items-center justify-center space-x-2 px-4 py-2 sm:py-3 text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white rounded-md transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {savingDob && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{savingDob ? "Saving…" : "Save date of birth"}</span>
                </button>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-3">
                Used only to show you a note on your own birthday. Reminders go
                to the address above.
              </p>
            </div>
          </SectionCard>

          {/* The reminder job only mails confirmed addresses, so an
              unconfirmed one means no reminders at all — which the user has
              no way of discovering unless the page says so. */}
          {user && !user.emailVerified && (
            <div
              role="status"
              className="bg-warning-50 dark:bg-warning-900/20 border border-warning-300 dark:border-warning-700 rounded-lg p-5"
            >
              <h3 className="text-base font-semibold text-yellow-900 dark:text-warning-200 mb-1">
                Confirm your email to start getting reminders
              </h3>
              <p className="text-sm text-warning-800 dark:text-warning-300 mb-4">
                We sent a link to <strong>{user.email}</strong>. Until it's
                confirmed we won't send birthday reminders there — your
                birthdays are saved and safe either way.
              </p>
              <button
                type="button"
                onClick={handleResend}
                disabled={resending}
                className="inline-flex items-center gap-2 px-4 py-2 bg-warning-600 hover:bg-warning-700 disabled:bg-warning-400 text-white text-sm rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning-500 focus-visible:ring-offset-2"
              >
                {resending && (
                  <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                )}
                <span>{resending ? "Sending…" : "Send the link again"}</span>
              </button>
            </div>
          )}

          {/* Notifications */}
          <SectionCard
            icon={<Bell className="icon text-green-600 dark:text-green-400" />}
            title="Notification Settings"
            subtitle="Control how and when you receive reminders"
          >
            <ToggleSetting
              id="toggle-reminders"
              title="Birthday Reminder Emails"
              description="Turn this off to stop all reminder emails. Your saved birthdays are kept."
              enabled={form.notificationsEnabled}
              onToggle={() =>
                setForm((previous) => ({
                  ...previous,
                  notificationsEnabled: !previous.notificationsEnabled,
                }))
              }
            />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg mt-4">
              <div className="flex-1 mb-4 sm:mb-0 sm:pr-6">
                <label
                  htmlFor="default-days"
                  className="block font-medium text-gray-900 dark:text-white mb-1"
                >
                  Default notice for new birthdays
                </label>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  New birthdays start with this much notice. You can still
                  change it per person, and birthdays you've already saved stay
                  as they are.
                </p>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                <input
                  id="default-days"
                  type="number"
                  min="0"
                  max="365"
                  value={form.defaultNotifyBeforeDays}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      defaultNotifyBeforeDays: event.target.value,
                    }))
                  }
                  className="w-20 px-3 py-2 text-sm text-center bg-white dark:bg-surface-800 text-gray-900 dark:text-white border border-gray-400 dark:border-gray-500 rounded-md focus:ring-2 focus:ring-primary-500 focus:outline-none"
                />
                <span className="text-sm text-gray-700 dark:text-gray-300">
                  days before
                </span>
              </div>
            </div>
          </SectionCard>

          {/* Data Management */}
          <SectionCard
            icon={
              <Download className="icon text-orange-600 dark:text-orange-400" />
            }
            title="Data Management"
            subtitle="Take a copy of your birthday data"
          >
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="w-full sm:w-auto flex items-center justify-center space-x-2 px-5 py-3 text-sm font-medium border border-gray-400 dark:border-gray-500 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 transition disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {exporting ? "Preparing…" : "Export Birthday Data (CSV)"}
              </span>
            </button>
          </SectionCard>

          {/* Danger Zone */}
          <div className="bg-white dark:bg-surface-800 rounded-lg border border-red-200 dark:border-red-800 p-6">
            <div className="flex items-center space-x-3 mb-6">
              <div className="icon-wrapper bg-red-100 dark:bg-red-900/30">
                <Trash2 className="icon text-red-600 dark:text-red-400" />
              </div>
              <div>
                <h2 className="text-xl font-semibold text-red-700 dark:text-red-400">
                  Danger Zone
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Irreversible actions — proceed with caution
                </p>
              </div>
            </div>
            <div className="bg-red-50 dark:bg-red-900/20 p-4 border border-red-200 dark:border-red-800 rounded-lg">
              <h3 className="font-medium text-red-800 dark:text-red-300 mb-2">
                Delete Account
              </h3>
              <p className="text-sm text-red-700 dark:text-red-400 mb-4">
                This permanently deletes your account, every birthday you've
                saved and every photo you've uploaded. It cannot be undone.
              </p>

              {confirmingDelete ? (
                <div className="space-y-3">
                  <label
                    htmlFor="delete-confirm"
                    className="block text-sm font-medium text-red-800 dark:text-red-300"
                  >
                    Type <span className="font-mono font-bold">DELETE</span> to
                    confirm
                  </label>
                  <input
                    id="delete-confirm"
                    type="text"
                    autoComplete="off"
                    value={deleteConfirmation}
                    onChange={(event) =>
                      setDeleteConfirmation(event.target.value)
                    }
                    className="w-full sm:w-56 px-3 py-2 text-sm bg-white dark:bg-surface-800 text-gray-900 dark:text-white border border-red-400 dark:border-red-600 rounded-md focus:ring-2 focus:ring-red-500 focus:outline-none"
                  />

                  {/* Typing DELETE proves intent; the password proves identity.
                      They are not the same thing, and only the second one stops
                      a stolen token. */}
                  {hasPassword && (
                    <>
                      <label
                        htmlFor="delete-password"
                        className="block text-sm font-medium text-red-800 dark:text-red-300"
                      >
                        Enter your password
                      </label>
                      <input
                        id="delete-password"
                        type="password"
                        autoComplete="current-password"
                        value={deletePassword}
                        onChange={(event) =>
                          setDeletePassword(event.target.value)
                        }
                        className="w-full sm:w-56 px-3 py-2 text-sm bg-white dark:bg-surface-800 text-gray-900 dark:text-white border border-red-400 dark:border-red-600 rounded-md focus:ring-2 focus:ring-red-500 focus:outline-none"
                      />
                    </>
                  )}
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={
                        deleteConfirmation !== "DELETE" ||
                        (hasPassword && !deletePassword) ||
                        deleting
                      }
                      className="flex items-center space-x-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm rounded-md font-medium transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {deleting && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )}
                      <span>
                        {deleting ? "Deleting…" : "Permanently delete"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingDelete(false);
                        setDeleteConfirmation("");
                      }}
                      disabled={deleting}
                      className="px-4 py-2 border border-gray-400 dark:border-gray-500 text-gray-700 dark:text-gray-300 text-sm rounded-md font-medium hover:bg-gray-100 dark:hover:bg-gray-700 transition disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm rounded-md font-medium transition"
                >
                  Delete My Account
                </button>
              )}
            </div>
          </div>

          {/* Save Button */}
          <div className="flex items-center justify-end gap-4">
            {isDirty && !saving && (
              <span className="text-sm text-gray-500 dark:text-gray-400">
                You have unsaved changes
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={!isDirty || saving}
              className="flex items-center space-x-2 px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-md transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saving ? "Saving…" : "Save Changes"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Settings;

//
// Reusable components below
//

/**
 * A read-only field. Both values it shows — name and email — are fixed after
 * sign-up, and the email one previously looked fully editable: you could type a
 * new address into it, and nothing anywhere saved it.
 */
const LabeledInput = ({ id, label, value, type = "text" }) => (
  <div>
    <label
      htmlFor={id}
      className="block text-sm sm:text-base font-medium text-gray-700 dark:text-gray-300 mb-2"
    >
      {label}
    </label>
    {/* `readOnly` rather than `disabled`, so the value can still be selected
        and copied — but it kept a focus ring, which told a keyboard user this
        was something they could edit. `aria-readonly` states it outright, and
        the hint says so in words rather than leaving it to be inferred from a
        grey background. */}
    <input
      id={id}
      type={type}
      value={value}
      readOnly
      aria-readonly="true"
      aria-describedby={`${id}-hint`}
      className="w-full px-4 py-2 sm:py-3 text-sm sm:text-base bg-gray-100 dark:bg-gray-900 text-gray-600 dark:text-gray-400 border border-gray-400 dark:border-gray-500 rounded-md cursor-default focus:outline-none focus:ring-2 focus:ring-primary-500"
    />
    <p id={`${id}-hint`} className="text-xs text-gray-500 dark:text-gray-400 mt-1">
      Can't be changed here.
    </p>
  </div>
);

const SectionCard = ({ icon, title, subtitle, children }) => (
  <div className="bg-white dark:bg-surface-800 rounded-lg border border-gray-200 dark:border-surface-700 p-6">
    <div className="flex items-center space-x-3 mb-4">
      <div className="icon-wrapper">{icon}</div>
      <div>
        <h2 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">
          {title}
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>
      </div>
    </div>
    {children}
  </div>
);

const ToggleSetting = ({
  id,
  title,
  description,
  enabled,
  onToggle,
  className = "",
}) => (
  <div
    className={`flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg ${className}`}
  >
    <div className="pr-6">
      {/* A span, not an h3. This is the label of a form control, and putting it
          in the document outline made the heading structure claim a subsection
          that does not exist — a screen-reader user navigating by heading
          landed on a switch label expecting a section. Styling is unchanged. */}
      <span
        id={`${id}-label`}
        className="block font-medium text-gray-900 dark:text-white"
      >
        {title}
      </span>
      <p id={`${id}-description`} className="text-sm text-gray-500 dark:text-gray-400">
        {description}
      </p>
    </div>
    {/*
      role="switch" with aria-checked is what makes this announce as "Birthday
      Reminder Emails, switch, on" rather than as an unlabelled button whose
      state is carried purely in background colour — which a screen reader
      cannot see and a colour-blind user cannot distinguish.
    */}
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={enabled}
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-description`}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 dark:focus:ring-offset-gray-800 ${
        enabled ? "bg-primary-600" : "bg-gray-400 dark:bg-gray-600"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          enabled ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  </div>
);
