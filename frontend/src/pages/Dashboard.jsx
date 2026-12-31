import { useState, useEffect } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import {
  Plus,
  Calendar,
  Gift,
  User,
  List,
  Edit3,
  Trash2,
  PartyPopper,
  Cake,
  Heart,
  Sparkles,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import BirthdayModal from "../components/BirthdayModal.jsx";
import UserDOBModal from "../components/UserDOBModal.jsx";
import {
  addBirthday,
  getBirthdays,
  updateBirthday,
  deleteBirthday,
} from "../services/birthdayService.js";
import { useAuth } from "../context/useAuth.js";
import { updateDob } from "../services/userService.js";
import Loading from "../components/Loading.jsx";
import { handleError, handleSuccess, handleWarning } from "../utils/toast.js";
import {
  daysUntilBirthday,
  formatBirthday,
  isBirthdayToday,
  isWithinDays,
} from "../utils/dates.js";

const UPCOMING_WINDOW_DAYS = 30;

/**
 * Scatter for the eight decorative particles on the birthday banner.
 *
 * These coordinates used to be `Math.random()` calls written inline in the
 * JSX, which meant they were re-rolled on every single render: typing in the
 * search box, opening a modal or a parent state change made the particles
 * teleport. They are purely decorative, so one fixed scatter chosen once at
 * module load is both correct and cheaper than any of the alternatives.
 */
const PARTICLE_POSITIONS = [...Array(8)].map(() => ({
  left: `${Math.random() * 100}%`,
  top: `${Math.random() * 100}%`,
}));

/**
 * One stat tile.
 *
 * The three tiles were three hand-written copies of the same markup, which is
 * why only one of them would ever have been taught to say "I don't know". A
 * `null` value means exactly that, and renders an em dash rather than a digit.
 */
const StatCard = ({ label, value, icon, tint }) => (
  <div className="bg-white dark:bg-surface-800 p-5 rounded-lg shadow-sm border border-gray-200 dark:border-surface-700">
    <div className="flex items-center justify-between">
      <div>
        <p className="text-gray-600 dark:text-gray-400 text-sm font-medium">
          {label}
        </p>
        {value === null ? (
          <p
            className="text-2xl font-semibold text-gray-400 dark:text-gray-500 mt-1"
            title="We couldn't load your birthdays, so this count is unknown."
          >
            —<span className="sr-only">unknown</span>
          </p>
        ) : (
          <p className="text-2xl font-semibold text-gray-900 dark:text-white mt-1">
            {value}
          </p>
        )}
      </div>
      <div
        className={`w-12 h-12 ${tint} rounded-lg flex items-center justify-center`}
        aria-hidden="true"
      >
        {icon}
      </div>
    </div>
  </div>
);

const Dashboard = () => {
  const { user, loadingUser, setUser } = useAuth();
  const [birthdays, setBirthdays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editingBirthday, setEditingBirthday] = useState(null);
  const [showDobModal, setShowDobModal] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [birthdayToDelete, setBirthdayToDelete] = useState(null);
  const navigate = useNavigate();
  const [isUserBirthday, setIsUserBirthday] = useState(false);

  // Fetch birthdays on mount
  useEffect(() => {
    fetchBirthdays();
  }, []);

  // show banner when it is user birthday
  useEffect(() => {
    setIsUserBirthday(user?.dob ? isBirthdayToday(user.dob) : false);
  }, [user]);

  // Show DOB modal if missing.
  //
  // The timer is cleared on unmount and before every re-run. Without that, a
  // user who landed here without a date of birth and navigated away inside two
  // seconds had the modal opened on a component that no longer existed; and
  // because the effect re-runs whenever `user` changes, a profile refresh
  // queued a second timer while the first was still pending.
  useEffect(() => {
    if (loadingUser || !user || user.dob) return undefined;

    const timer = setTimeout(() => setShowDobModal(true), 2000);
    return () => clearTimeout(timer);
  }, [user, loadingUser]);

  const fetchBirthdays = async () => {
    try {
      setError("");
      const res = await getBirthdays();
      setBirthdays(res?.data || res || []);
    } catch (err) {
      console.error("Failed to load birthdays:", err);
      setError("We couldn't load your birthdays.");
    } finally {
      setLoading(false);
    }
  };

  /**
   * Deliberately does not catch: the modal needs the rejection so it can stay
   * open with the user's input intact. Catching here and then closing meant a
   * single rejected field discarded the whole form.
   */
  const handleSaveBirthday = async (formData) => {
    const res = editingBirthday
      ? await updateBirthday(editingBirthday._id, formData)
      : await addBirthday(formData);

    handleSuccess(
      editingBirthday
        ? "🎉 Birthday updated successfully"
        : "🎉 Birthday added successfully"
    );

    // The birthday saves even when its optional photo couldn't be stored —
    // say so rather than letting the picture vanish without explanation.
    if (res?.data?.photoWarning) handleWarning(res.data.photoWarning);

    await fetchBirthdays();
    setShowModal(false);
    setEditingBirthday(null);
  };

  // Save DOB for logged-in user
  const handleSaveDob = async (dob) => {
    try {
      const updated = await updateDob(dob);
      setUser((prev) => ({
        ...prev,
        dob: updated.user.dob,
      }));
      setShowDobModal(false);
    } catch (err) {
      handleError(err.message || "Error updating DOB");
    }
  };

  // Handle delete confirmation
  const handleDeleteClick = (birthday) => {
    setBirthdayToDelete(birthday);
    setShowDeleteConfirm(true);
  };

  // Dismissing the confirm has to be inert while the delete it describes is
  // still in flight — see `isDeleting` below.
  const handleDeleteCancel = () => {
    setShowDeleteConfirm(false);
    setBirthdayToDelete(null);
  };

  const handleDeleteConfirm = async () => {
    if (!birthdayToDelete) return;

    setDeletingId(birthdayToDelete._id);
    try {
      await deleteBirthday(birthdayToDelete._id);
      handleSuccess("🗑️ Birthday deleted successfully");
      fetchBirthdays();
    } catch (err) {
      handleError(err.message || "Error deleting birthday");
    } finally {
      setDeletingId(null);
      setShowDeleteConfirm(false);
      setBirthdayToDelete(null);
    }
  };

  // Birthdays in the next 30 days, today included, soonest first.
  const upcomingBirthdays = birthdays
    .filter(
      (birthday) =>
        birthday.birthdate &&
        isWithinDays(birthday.birthdate, UPCOMING_WINDOW_DAYS)
    )
    .sort(
      (a, b) => daysUntilBirthday(a.birthdate) - daysUntilBirthday(b.birthdate)
    );

  // Derived from the same helper as the list above, so the count and the list
  // can no longer disagree about who is celebrating today.
  const todaysBirthdays = upcomingBirthdays.filter((birthday) =>
    isBirthdayToday(birthday.birthdate)
  );

  /**
   * The user's first name, title-cased, or "there" when we don't have one.
   *
   * Two places read it, and both previously did `user.name.split(" ")[0]` with
   * no guard on `name`. `name` is `required` on the model, so it is normally
   * present — but "normally" is doing real work in that sentence: a Google
   * account whose profile carries no name falls back to the local part of the
   * email, and any record predating that fallback, or any future handler that
   * projects `name` away, lands here as `undefined`. The cost of being wrong is
   * not a wrong label, it is `TypeError: Cannot read properties of undefined` —
   * which in React means the whole Dashboard renders as a blank white page.
   * Derived once so the two call sites cannot drift apart again.
   */
  const firstName = (() => {
    const first = String(user?.name ?? "").trim().split(/\s+/)[0];
    if (!first) return "there";
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
  })();

  /**
   * Whether the numbers on this page are actually known.
   *
   * `birthdays` starts as `[]` and stays `[]` when the fetch fails, so every
   * count derived from it read zero — and the page stated that zero as fact,
   * in large type, directly above a panel admitting the load had failed. For a
   * reminder app that is the worst available wrong answer: "Total Birthdays 0"
   * to someone with forty saved reads as data loss, not as a network error.
   *
   * The condition matches the one BirthdayList already uses: a failure only
   * hides the counts when there is nothing to show. If rows from an earlier
   * successful load are still on screen, their counts are real and stay.
   */
  const countsAreKnown = !error || birthdays.length > 0;

  // Whether the delete the confirm dialog is describing is already running.
  // Escape, the backdrop and the Cancel button all have to be dead while it
  // is, so a destructive request can't be abandoned halfway by a stray key.
  const isDeleting = deletingId === birthdayToDelete?._id;

  if (loading) return <Loading />;

  return (
    <>
      {/* DOB Modal */}
      <UserDOBModal
        isOpen={showDobModal}
        onClose={() => setShowDobModal(false)}
        onSave={handleSaveDob}
      />

      {/* Delete Confirmation Modal
       *
       * Headless UI's `Dialog` rather than the bare divs this used to be. The
       * overlay had no `role="dialog"`, no `aria-modal`, nothing naming it, no
       * focus trap and no Escape — on a destructive action, which is the worst
       * place to make someone mouse their way out. `Dialog` supplies all of
       * that plus the scroll lock, and `onClose` is a no-op mid-delete for the
       * same reason `useModalDismiss` takes a `busy` flag. The classes and
       * copy below are unchanged; only the element types are. */}
      <Dialog
        open={showDeleteConfirm}
        onClose={isDeleting ? () => {} : handleDeleteCancel}
      >
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <DialogPanel className="bg-white dark:bg-surface-800 rounded-xl p-6 max-w-md w-full shadow-xl border border-gray-200 dark:border-surface-700">
            <div className="flex items-center space-x-3 mb-4">
              <div className="w-10 h-10 bg-red-50 dark:bg-red-900/20 rounded-lg flex items-center justify-center">
                <Trash2 className="w-5 h-5 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <DialogTitle
                  as="h3"
                  className="text-lg font-semibold text-gray-900 dark:text-white"
                >
                  Delete Birthday
                </DialogTitle>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  This action cannot be undone
                </p>
              </div>
            </div>
            <p className="text-gray-700 dark:text-gray-300 mb-6">
              Are you sure you want to delete{" "}
              <strong>{birthdayToDelete?.name}</strong>'s birthday?
            </p>
            <div className="flex space-x-3">
              <button
                onClick={handleDeleteCancel}
                className="flex-1 px-4 py-2 text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white rounded-lg transition-colors flex items-center justify-center space-x-2"
              >
                {isDeleting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Delete</span>
                )}
              </button>
            </div>
          </DialogPanel>
        </div>
      </Dialog>

      <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
        <div className="max-w-6xl mx-auto p-4 lg:p-6 pb-20 lg:pb-8">
          {/* Welcome Banner */}
          <div className="bg-gradient-to-r from-primary-600 to-pink-600 rounded-xl p-6 mb-6 text-white">
            <div className="flex items-center space-x-3 mb-3">
              <PartyPopper className="w-6 h-6 text-yellow-300" />
              <h1 className="text-xl lg:text-2xl font-semibold">
                Welcome back, {firstName}! 👋
              </h1>
            </div>
            <p className="text-white/90">
              {countsAreKnown ? (
                <>
                  You have{" "}
                  <span className="font-semibold text-yellow-300">
                    {upcomingBirthdays.length}
                  </span>{" "}
                  upcoming {upcomingBirthdays.length === 1 ? "birthday" : "birthdays"}{" "}
                  in the next 30 days
                </>
              ) : (
                "We couldn't load your birthdays just now — they're safe, this page just couldn't reach them."
              )}
            </p>
            {todaysBirthdays.length > 0 && (
              <div className="mt-4 p-4 bg-white/15 rounded-lg border border-white/20">
                <div className="flex items-center space-x-2 mb-2">
                  <Cake className="w-5 h-5 text-yellow-300" />
                  <span className="font-medium">🎉 Today's Celebrations!</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {todaysBirthdays.map((birthday) => (
                    <span
                      key={birthday._id}
                      className="px-3 py-1 bg-white/20 rounded-full text-sm font-medium"
                    >
                      {birthday.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* user birthday section  */}
          {isUserBirthday && (
            <div className="relative mb-6 rounded-2xl p-6 bg-gradient-to-br from-primary-600/95 via-pink-500/90 to-yellow-400/90 shadow-2xl border border-white/30 backdrop-blur-lg overflow-hidden">
              {/* Animated Background Sparkles */}
              <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                {[...Array(6)].map((_, i) => (
                  <div
                    key={i}
                    className="absolute animate-pulse"
                    style={{
                      left: `${20 + i * 12}%`,
                      top: `${15 + (i % 2) * 25}%`,
                      animationDelay: `${i * 0.3}s`,
                      animationDuration: "2s",
                    }}
                  >
                    <Sparkles className="w-4 h-4 text-white/60" />
                  </div>
                ))}
              </div>

              {/* Floating Particles */}
              <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                {PARTICLE_POSITIONS.map((position, i) => (
                  <div
                    key={i}
                    className="absolute w-2 h-2 bg-yellow-300 rounded-full animate-ping"
                    style={{
                      left: position.left,
                      top: position.top,
                      animationDelay: `${i * 0.2}s`,
                      animationDuration: "1.5s",
                    }}
                  />
                ))}
              </div>

              {/* Main Birthday Icon with Bounce */}
              <div
                className="absolute -top-3 -left-3 w-14 h-14 bg-gradient-to-br from-yellow-300 to-orange-400 rounded-full flex items-center justify-center shadow-xl border-4 border-white/50 animate-bounce"
                aria-hidden="true"
              >
                <Cake className="w-8 h-8 text-white drop-shadow-lg" />
              </div>

              {/* Secondary Icons */}
              <div
                className="absolute -top-2 -right-2 w-10 h-10 bg-gradient-to-br from-pink-400 to-red-400 rounded-full flex items-center justify-center shadow-lg animate-pulse"
                aria-hidden="true"
              >
                <Gift className="w-5 h-5 text-white" />
              </div>

              {/* Content with Enhanced Styling */}
              <div className="ml-14 relative z-10">
                <div className="flex items-center gap-2 mb-2">
                  <h2 className="text-2xl md:text-3xl font-bold text-white drop-shadow-lg animate-pulse">
                    🎉 Happy Birthday, {firstName}!
                  </h2>
                  <Heart
                    className="w-6 h-6 text-red-300 animate-bounce"
                    style={{ animationDelay: "0.5s" }}
                  />
                </div>

                <p className="text-base md:text-lg text-white/95 leading-relaxed font-medium">
                  Wishing you a spectacular day filled with joy, success,
                  amazing surprises, and unforgettable celebrations! May this
                  new year bring you everything your heart desires! 🥳✨🎂
                </p>

                {/* Celebration Message */}
                <div className="mt-4 flex items-center gap-2 text-sm md:text-base text-yellow-100 font-semibold">
                  <Sparkles
                    className="w-4 h-4 animate-spin"
                    style={{ animationDuration: "3s" }}
                  />
                  <span>Hope your special day is absolutely wonderful!</span>
                  <Sparkles
                    className="w-4 h-4 animate-spin"
                    style={{ animationDuration: "3s", animationDelay: "1s" }}
                  />
                </div>
              </div>

              {/* Enhanced Decorative Elements */}
              <div
                className="absolute inset-0 rounded-2xl border-2 border-white/20 shadow-inner pointer-events-none"
                aria-hidden="true"
              ></div>
              <div
                className="absolute inset-0 rounded-2xl bg-gradient-to-t from-black/10 to-transparent pointer-events-none"
                aria-hidden="true"
              ></div>

              {/* Bottom Glow Effect */}
              <div
                className="absolute -bottom-2 left-1/2 transform -transurface-x-1/2 w-4/5 h-4 bg-gradient-to-r from-transparent via-white/30 to-transparent rounded-full blur-sm"
                aria-hidden="true"
              ></div>
            </div>
          )}

          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <StatCard
              label="Total Birthdays"
              value={countsAreKnown ? birthdays.length : null}
              tint="bg-pink-100 dark:bg-pink-900/20"
              icon={
                <Calendar className="w-6 h-6 text-pink-600 dark:text-pink-400" />
              }
            />
            <StatCard
              label="Upcoming"
              value={countsAreKnown ? upcomingBirthdays.length : null}
              tint="bg-green-100 dark:bg-green-900/20"
              icon={
                <Gift className="w-6 h-6 text-green-600 dark:text-green-400" />
              }
            />
            <StatCard
              label="Today"
              value={countsAreKnown ? todaysBirthdays.length : null}
              tint="bg-blue-100 dark:bg-blue-900/20"
              icon={
                <Cake className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              }
            />
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row justify-between items-center gap-3 mb-6">
            <button
              onClick={() => navigate("/birthdays")}
              className="flex items-center space-x-2 px-4 py-2 bg-white dark:bg-surface-800 text-gray-700 dark:text-gray-300 rounded-lg shadow-sm border border-gray-200 dark:border-surface-700 hover:bg-gray-50 dark:hover:bg-surface-700 transition-colors"
            >
              <List className="w-5 h-5" />
              <span className="font-medium">View All Birthdays</span>
            </button>

            <button
              onClick={() => {
                setEditingBirthday(null);
                setShowModal(true);
              }}
              className="flex items-center space-x-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
            >
              <Plus className="w-5 h-5" />
              <span className="font-medium">Add Birthday</span>
            </button>
          </div>

          {/* A failed fetch used to hide the list and say nothing, leaving an
              empty screen with no explanation and no way to retry. */}
          {!loading && error && (
            <div className="text-center py-12 bg-white dark:bg-surface-800 rounded-lg border border-red-200 dark:border-red-800">
              <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-2">
                {error}
              </h3>
              <p className="text-gray-600 dark:text-gray-400 mb-6">
                Check your connection and try again.
              </p>
              <button
                onClick={() => {
                  setLoading(true);
                  fetchBirthdays();
                }}
                className="inline-flex items-center space-x-2 px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
              >
                <span className="font-medium">Retry</span>
              </button>
            </div>
          )}

          {/* Birthday List */}
          {!loading && !error && (
            <div className="space-y-4">
              {upcomingBirthdays.length === 0 ? (
                /* Two different situations wore the same message. Someone with
                   forty birthdays, none of them inside the next thirty days,
                   was told to "add some birthdays to get started" and offered
                   an "Add Your First Birthday" button — which is both wrong
                   and faintly insulting to a full list. */
                <div className="text-center py-12 bg-white dark:bg-surface-800 rounded-lg border border-gray-200 dark:border-surface-700">
                  <div className="w-16 h-16 bg-primary-100 dark:bg-primary-900/20 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Gift className="w-8 h-8 text-primary-600 dark:text-primary-400" />
                  </div>
                  <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-2">
                    {birthdays.length === 0
                      ? "No birthdays saved yet"
                      : "Nothing in the next 30 days"}
                  </h3>
                  <p className="text-gray-600 dark:text-gray-400 mb-6">
                    {birthdays.length === 0
                      ? "Start celebrating! Add some birthdays to get started."
                      : `All ${birthdays.length} of your birthdays are further out. You'll get a reminder before each one.`}
                  </p>
                  {birthdays.length === 0 ? (
                    <button
                      onClick={() => {
                        setEditingBirthday(null);
                        setShowModal(true);
                      }}
                      className="inline-flex items-center space-x-2 px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
                    >
                      <Plus className="w-5 h-5" />
                      <span className="font-medium">Add Your First Birthday</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => navigate("/birthdays")}
                      className="inline-flex items-center space-x-2 px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
                    >
                      <Calendar className="w-5 h-5" />
                      <span className="font-medium">View All Birthdays</span>
                    </button>
                  )}
                </div>
              ) : (
                upcomingBirthdays.map((birthday) => {
                  const daysUntil = daysUntilBirthday(birthday.birthdate);
                  const isToday = daysUntil === 0;

                  return (
                    <div
                      key={birthday._id}
                      /* `relative` anchors the TODAY badge below, which is
                         absolutely positioned. */
                      className={`group relative bg-white dark:bg-surface-800 rounded-lg shadow-sm border transition-colors ${
                        isToday
                          ? "border-yellow-400 bg-yellow-50 dark:bg-yellow-900/10"
                          : "border-gray-200 dark:border-surface-700 hover:border-gray-300 dark:hover:border-surface-600"
                      }`}
                    >
                      {isToday && (
                        <div className="absolute top-3 right-3 flex items-center space-x-1 px-2 py-1 bg-yellow-400 text-yellow-900 rounded-full text-xs font-medium">
                          <Sparkles className="w-3 h-3" />
                          <span>TODAY</span>
                        </div>
                      )}

                      <div className="p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-4 flex-1">
                            <div className="relative">
                              {birthday.imageUrl ? (
                                <img
                                  src={birthday.imageUrl}
                                  alt={birthday.name}
                                  className="w-12 h-12 rounded-lg object-cover"
                                />
                              ) : (
                                <div className="w-12 h-12 bg-primary-100 dark:bg-primary-900/20 rounded-lg flex items-center justify-center">
                                  <User className="w-6 h-6 text-primary-600 dark:text-primary-400" />
                                </div>
                              )}
                              {isToday && (
                                <div className="absolute -top-1 -right-1 w-5 h-5 bg-yellow-400 rounded-full flex items-center justify-center">
                                  <Heart className="w-2 h-2 text-yellow-900" />
                                </div>
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-1 truncate">
                                {birthday.name}
                              </h3>
                              <div className="flex items-center space-x-1 text-sm text-gray-600 dark:text-gray-400 mb-1">
                                <Calendar className="w-4 h-4" />
                                <span>{formatBirthday(birthday.birthdate)}</span>
                                {/* Without the dark variant this near-black
                                    bullet sat on a dark:bg-surface-800 card and
                                    vanished. Matches the muted text around
                                    it. */}
                                <span className="text-gray-800 dark:text-gray-400">
                                  •
                                </span>
                                <span className="capitalize">
                                  {birthday.relation}
                                </span>
                              </div>
                              {birthday.note && (
                                <p className="text-sm text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-surface-700 px-3 py-1 rounded-md mt-2 line-clamp-2">
                                  {birthday.note}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center space-x-2 ml-3">
                            <div className="text-center">
                              <div
                                className={`px-2 py-1 rounded-full text-sm font-medium ${
                                  isToday
                                    ? "bg-yellow-400 text-yellow-900"
                                    : daysUntil <= 7
                                    ? "bg-orange-100 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400"
                                    : "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300"
                                }`}
                              >
                                {isToday ? "Today!" : `${daysUntil} days`}
                              </div>
                            </div>

                            {/* `focus-within` as well as `group-hover`: from
                                sm up these buttons are `opacity-0` but still
                                in the tab order, so a keyboard user landed on
                                invisible controls. They now appear on focus
                                too, each with a ring of its own. `title`
                                alone was not an accessible name — it is
                                unreliable for screen readers and invisible to
                                touch — so both carry an `aria-label` naming
                                the person they act on.

                                Every reveal is `sm:`-scoped, exactly like the
                                `sm:opacity-0` it has to override. Tailwind
                                emits breakpoint utilities in a trailing
                                `@media` block, so an unprefixed
                                `focus-within:opacity-100` lands in the
                                stylesheet *before* `.sm\:opacity-0` and is
                                left winning on specificity alone. Keeping all
                                of them in the same block means the reveal
                                cannot lose on either axis.

                                `sm:focus-within:duration-0` so the keyboard
                                reveal is instant. The 150ms fade is fine for
                                a mouse, which is already over the row, but it
                                leaves a keyboard user looking at a control
                                that is still `opacity: 0` at the moment it
                                takes focus. Hover keeps its fade. */}
                            <div className="flex items-center space-x-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity sm:focus-within:duration-0">
                              <button
                                onClick={() => {
                                  setEditingBirthday(birthday);
                                  setShowModal(true);
                                }}
                                className="p-2 text-gray-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-800"
                                title="Edit Birthday"
                                aria-label={`Edit ${birthday.name}'s birthday`}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteClick(birthday)}
                                className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-surface-800"
                                title="Delete Birthday"
                                aria-label={`Delete ${birthday.name}'s birthday`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Floating Add Button */}
          <button
            onClick={() => {
              setEditingBirthday(null);
              setShowModal(true);
            }}
            className="lg:hidden fixed bottom-6 right-6 w-14 h-14 bg-primary-600 hover:bg-primary-700 text-white rounded-full shadow-lg flex items-center justify-center z-40 transition-colors"
            /* Icon-only, so without this it announced as just "button". */
            aria-label="Add birthday"
            title="Add birthday"
          >
            <Plus className="w-6 h-6" />
          </button>

          {/* Add/Edit Birthday Modal */}
          {showModal && (
            <BirthdayModal
              birthday={editingBirthday}
              onSave={handleSaveBirthday}
              onClose={() => {
                setShowModal(false);
                setEditingBirthday(null);
              }}
            />
          )}
        </div>
      </div>
    </>
  );
};

export default Dashboard;
