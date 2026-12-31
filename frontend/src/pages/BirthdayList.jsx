import { useState, useEffect } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import {
  Plus,
  Edit2,
  Trash2,
  Search,
  XCircle,
  Calendar,
  User,
  Gift,
  Cake,
  PartyPopper,
  Sparkles,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import BirthdayModal from "../components/BirthdayModal";
import {
  getBirthdays,
  addBirthday,
  updateBirthday,
  deleteBirthday,
} from "../services/birthdayService.js";
import Loading from "../components/Loading.jsx";
import { handleError, handleSuccess, handleWarning } from "../utils/toast.js";
import {
  birthdayMonth,
  currentAge,
  daysUntilBirthday,
  formatBirthday,
} from "../utils/dates.js";

function BirthdayList() {
  const [birthdays, setBirthdays] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editingBirthday, setEditingBirthday] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  // Separate from `birthdays`, because an empty array has to be able to mean
  // "you haven't added any yet" and nothing else.
  const [loadError, setLoadError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [birthdayToDelete, setBirthdayToDelete] = useState(null);

  // Filters
  const [filterMonth, setFilterMonth] = useState("");
  const [filterRelation, setFilterRelation] = useState("");

  useEffect(() => {
    fetchBirthdays();
  }, []);

  /**
   * A failed load is not an empty list.
   *
   * This used to answer a failure with `setBirthdays([])`, which rendered
   * "(0 total)" and "Start adding birthdays to build your celebration list!" —
   * telling someone with forty saved birthdays that they had none, at the exact
   * moment the app was least able to prove otherwise. The existing data is kept
   * on screen and the failure is reported as a failure.
   */
  const fetchBirthdays = async () => {
    try {
      setLoadError("");
      const res = await getBirthdays();
      setBirthdays(res?.data || []);
    } catch (err) {
      setLoadError(
        err.isNetworkError
          ? "We couldn't reach the server. Your birthdays are safe — this page just couldn't load them."
          : err.message
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAddBirthday = () => {
    setEditingBirthday(null);
    setShowModal(true);
  };

  const handleEditBirthday = (birthday) => {
    setEditingBirthday(birthday);
    setShowModal(true);
  };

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
      handleError(err.message || "Failed to delete birthday");
    } finally {
      setDeletingId(null);
      setShowDeleteConfirm(false);
      setBirthdayToDelete(null);
    }
  };

  /**
   * Deliberately does not catch.
   *
   * The modal needs to know the save failed so it can stay open with the user's
   * input intact and point at the field the server rejected. This used to catch
   * here and then close unconditionally, so a 400 on the last field threw away
   * the name, date, note and photo along with it.
   */
  const handleSaveBirthday = async (birthdayData) => {
    const res = editingBirthday
      ? await updateBirthday(editingBirthday._id, birthdayData)
      : await addBirthday(birthdayData);

    handleSuccess(
      editingBirthday
        ? "🎉 Birthday updated successfully"
        : "🎉 Birthday added successfully"
    );

    // The birthday saves even when its optional photo couldn't be stored.
    if (res?.data?.photoWarning) handleWarning(res.data.photoWarning);

    await fetchBirthdays();
    setShowModal(false);
    setEditingBirthday(null);
  };

  const clearFilters = () => {
    setSearchTerm("");
    setFilterMonth("");
    setFilterRelation("");
  };

  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  const getRelationConfig = (relation) => {
    const configs = {
      Friend: {
        bg: "from-blue-400/10 to-cyan-400/10 dark:from-blue-600/20 dark:to-cyan-600/20",
        text: "text-blue-700 dark:text-blue-300",
        border: "border-blue-200 dark:border-blue-600/30",
        icon: "👥",
      },
      Family: {
        bg: "from-green-400/10 to-emerald-400/10 dark:from-green-600/20 dark:to-emerald-600/20",
        text: "text-green-700 dark:text-green-300",
        border: "border-green-200 dark:border-green-600/30",
        icon: "👨‍👩‍👧‍👦",
      },
      Colleague: {
        bg: "from-yellow-400/10 to-orange-400/10 dark:from-yellow-600/20 dark:to-orange-600/20",
        text: "text-yellow-700 dark:text-yellow-300",
        border: "border-yellow-200 dark:border-yellow-600/30",
        icon: "💼",
      },
      // Relative has always been a valid relation in the schema, but had no
      // entry here, so one fell through to Other's grey badge and 🤝 icon while
      // the label still read "Relative".
      Relative: {
        bg: "from-teal-400/10 to-cyan-400/10 dark:from-teal-600/20 dark:to-cyan-600/20",
        text: "text-teal-700 dark:text-teal-300",
        border: "border-teal-200 dark:border-teal-600/30",
        icon: "👪",
      },
      Partner: {
        bg: "from-pink-400/10 to-rose-400/10 dark:from-pink-600/20 dark:to-rose-600/20",
        text: "text-pink-700 dark:text-pink-300",
        border: "border-pink-200 dark:border-pink-600/30",
        icon: "💕",
      },
      Other: {
        bg: "from-gray-400/10 to-surface-400/10 dark:from-gray-600/20 dark:to-surface-600/20",
        text: "text-gray-700 dark:text-gray-300",
        border: "border-gray-200 dark:border-gray-600/30",
        icon: "🤝",
      },
    };
    return configs[relation] || configs.Other;
  };

  const filteredBirthdays = birthdays
    .filter((b) => {
      const matchesSearch =
        b.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        b.note?.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesMonth =
        !filterMonth || String(birthdayMonth(b.birthdate)) === filterMonth;

      const matchesRelation = !filterRelation || b.relation === filterRelation;

      return matchesSearch && matchesMonth && matchesRelation;
    })
    .sort(
      (a, b) => daysUntilBirthday(a.birthdate) - daysUntilBirthday(b.birthdate)
    );

  // Whether the delete the confirm dialog is describing is already running.
  // Escape and the backdrop have to be dead while it is, so a destructive
  // request can't be abandoned halfway by a stray key.
  const isDeleting = deletingId === birthdayToDelete?._id;

  if (loading) return <Loading />;

  return (
    <>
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
          <DialogPanel className="bg-white dark:bg-gray-900 rounded-xl p-6 max-w-md w-full shadow-xl border border-gray-200 dark:border-surface-700">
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
                className="flex-1 px-4 py-2 text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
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
          {/* Header */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between mb-6">
            <div className="mb-4 lg:mb-0">
              <div className="flex items-center space-x-3 mb-2">
                <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/20 rounded-lg flex items-center justify-center">
                  <Calendar className="w-6 h-6 text-primary-600 dark:text-primary-400" />
                </div>
                <div>
                  <h1 className="text-2xl lg:text-3xl font-semibold text-gray-900 dark:text-white">
                    All Birthdays
                  </h1>
                  <p className="text-gray-600 dark:text-gray-400">
                    {loadError && birthdays.length === 0
                      ? "Couldn't load your birthdays"
                      : `Manage all your saved birthdays (${birthdays.length} total)`}
                  </p>
                </div>
              </div>
            </div>
            <button
              onClick={handleAddBirthday}
              className="flex items-center space-x-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
            >
              <Plus className="w-5 h-5" />
              <span className="font-medium">Add Birthday</span>
            </button>
          </div>

          {/* Search + Filters */}
          <div className="bg-white dark:bg-surface-800 rounded-lg p-5 mb-6 border border-gray-200 dark:border-surface-700 shadow-sm">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              {/* Search
               *
               * The three controls in this row were named only by the
               * decorative icon sitting next to them: the selects had no
               * accessible name at all, and this input had a placeholder,
               * which is not one — it disappears the moment you type and is
               * not exposed as a label. Each now has a real `<label>` tied to
               * it by `htmlFor`, kept `sr-only` so nothing moves on screen.
               * A label rather than `aria-label` because it is also a click
               * target and a speech-control handle for sighted users. */}
              <div className="relative lg:col-span-2">
                <label htmlFor="birthday-search" className="sr-only">
                  Search birthdays by name or note
                </label>
                <Search className="absolute left-3 top-1/2 transform -transurface-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="birthday-search"
                  type="text"
                  placeholder="Search by name or notes..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-colors text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400"
                />
              </div>

              {/* Month Filter */}
              <div className="relative">
                <label htmlFor="birthday-month-filter" className="sr-only">
                  Filter by birth month
                </label>
                <Calendar className="absolute left-3 top-1/2 transform -transurface-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                <select
                  id="birthday-month-filter"
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 text-gray-900 dark:text-white appearance-none cursor-pointer"
                >
                  <option value="">All Months</option>
                  {monthNames.map((month, index) => (
                    <option key={index} value={index}>
                      {month}
                    </option>
                  ))}
                </select>
              </div>

              {/* Relation Filter */}
              <div className="relative">
                <label htmlFor="birthday-relation-filter" className="sr-only">
                  Filter by relation
                </label>
                <User className="absolute left-3 top-1/2 transform -transurface-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                <select
                  id="birthday-relation-filter"
                  value={filterRelation}
                  onChange={(e) => setFilterRelation(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 text-gray-900 dark:text-white appearance-none cursor-pointer"
                >
                  <option value="">All Relations</option>
                  <option value="Friend">👥 Friend</option>
                  <option value="Family">👨‍👩‍👧‍👦 Family</option>
                  <option value="Colleague">💼 Colleague</option>
                  <option value="Relative">👪 Relative</option>
                  <option value="Partner">💕 Partner</option>
                  <option value="Other">🤝 Other</option>
                </select>
              </div>

              {/* Clear Filters */}
              <button
                onClick={clearFilters}
                className="flex items-center justify-center space-x-2 px-4 py-2 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 rounded-lg transition-colors"
              >
                <XCircle className="w-4 h-4" />
                <span className="font-medium">Clear</span>
              </button>
            </div>
          </div>

          {/* Why the list couldn't be loaded, and a way to try again. */}
          {loadError && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 mb-6 bg-red-50 dark:bg-red-900/20 border border-red-300 dark:border-red-800 rounded-lg"
            >
              <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
              <p className="flex-1 text-sm text-red-800 dark:text-red-200">
                {loadError}
              </p>
              <button
                onClick={fetchBirthdays}
                className="inline-flex items-center justify-center space-x-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg transition-colors shrink-0"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Try again</span>
              </button>
            </div>
          )}

          {/* Birthday List */}
          <div className="space-y-4">
            {/* The empty state is suppressed while a load has failed: "Start
                adding birthdays" is encouraging when the list is genuinely
                empty and a lie when the request simply didn't arrive. */}
            {loadError && birthdays.length === 0 ? null : filteredBirthdays.length ===
              0 ? (
              <div className="text-center py-12 bg-white dark:bg-surface-800 rounded-lg border border-gray-200 dark:border-surface-700">
                <div className="w-16 h-16 bg-primary-100 dark:bg-primary-900/20 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Calendar className="w-8 h-8 text-primary-600 dark:text-primary-400" />
                </div>
                <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-2">
                  No birthdays found
                </h3>
                <p className="text-gray-600 dark:text-gray-400 mb-6">
                  {searchTerm || filterMonth || filterRelation
                    ? "Try adjusting your filters or search terms."
                    : "Start adding birthdays to build your celebration list!"}
                </p>
                {!searchTerm && !filterMonth && !filterRelation && (
                  <button
                    onClick={handleAddBirthday}
                    className="inline-flex items-center space-x-2 px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
                  >
                    <Plus className="w-5 h-5" />
                    <span className="font-medium">Add Your First Birthday</span>
                  </button>
                )}
              </div>
            ) : (
              filteredBirthdays.map((birthday) => {
                const daysUntil = daysUntilBirthday(birthday.birthdate);
                const isToday = daysUntil === 0;
                const relationConfig = getRelationConfig(birthday.relation);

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

                    <div className="p-5">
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
                                <PartyPopper className="w-2 h-2 text-yellow-900" />
                              </div>
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center space-x-2 mb-1">
                              <h3 className="text-lg font-medium text-gray-900 dark:text-white truncate">
                                {birthday.name}
                              </h3>
                              {isToday && (
                                <Cake className="w-4 h-4 text-yellow-500" />
                              )}
                            </div>

                            <div className="flex items-center space-x-3 text-sm text-gray-600 dark:text-gray-400 mb-2">
                              <div className="flex items-center space-x-1">
                                <Calendar className="w-4 h-4" />
                                <span>
                                  {formatBirthday(birthday.birthdate)}
                                </span>
                              </div>
                              <span>•</span>
                              <span>Age {currentAge(birthday.birthdate)}</span>
                            </div>

                            <div className="flex items-center space-x-3">
                              <div
                                className={`inline-flex items-center space-x-1 px-2 py-1 rounded-full text-xs font-medium ${relationConfig.bg} ${relationConfig.text} border ${relationConfig.border}`}
                              >
                                <span>{relationConfig.icon}</span>
                                <span>{birthday.relation}</span>
                              </div>

                              <div
                                className={`px-2 py-1 rounded-full text-xs font-medium ${
                                  isToday
                                    ? "bg-yellow-400 text-yellow-900"
                                    : daysUntil <= 7
                                    ? "bg-orange-100 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400"
                                    : "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300"
                                }`}
                              >
                                {isToday ? "🎉 Today!" : `${daysUntil} days`}
                              </div>
                            </div>

                            {birthday.note && (
                              <p className="text-sm text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-700 px-3 py-2 rounded-md mt-2 line-clamp-2">
                                <Gift className="w-3 h-3 inline mr-2 text-primary-500" />
                                {birthday.note}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* `focus-within` as well as `group-hover`: from sm up
                            these buttons are `opacity-0` but still in the tab
                            order, so a keyboard user landed on invisible
                            controls. They now appear on focus too, each with a
                            ring of its own. `title` alone was not an
                            accessible name — it is unreliable for screen
                            readers and invisible to touch — so both carry an
                            `aria-label` naming the person they act on.

                            Every reveal is `sm:`-scoped, exactly like the
                            `sm:opacity-0` it has to override. Tailwind emits
                            breakpoint utilities in a trailing `@media` block,
                            so an unprefixed `focus-within:opacity-100` lands
                            in the stylesheet *before* `.sm\:opacity-0` and is
                            left winning on specificity alone. Keeping all of
                            them in the same block means the reveal cannot
                            lose on either axis.

                            `sm:focus-within:duration-0` so the keyboard
                            reveal is instant. The 150ms fade is fine for a
                            mouse, which is already over the row, but it
                            leaves a keyboard user looking at a control that
                            is still `opacity: 0` at the moment it takes
                            focus. Hover keeps its fade. */}
                        <div className="flex items-center space-x-1 ml-4 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity sm:focus-within:duration-0">
                          <button
                            onClick={() => handleEditBirthday(birthday)}
                            className="p-2 text-gray-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800"
                            title="Edit Birthday"
                            aria-label={`Edit ${birthday.name}'s birthday`}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteClick(birthday)}
                            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800"
                            title="Delete Birthday"
                            aria-label={`Delete ${birthday.name}'s birthday`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Floating Add Button */}
          <button
            onClick={handleAddBirthday}
            className="lg:hidden fixed bottom-6 right-6 w-14 h-14 bg-primary-600 hover:bg-primary-700 text-white rounded-full shadow-lg flex items-center justify-center z-40 transition-colors"
            /* Icon-only, so without this it announced as just "button". */
            aria-label="Add birthday"
            title="Add birthday"
          >
            <Plus className="w-6 h-6" />
          </button>

          {/* Modal */}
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
}

export default BirthdayList;
