/**
 * The relationship a saved birthday has to the person who saved it.
 *
 * This list lived in three places — the filter on the list page, the form in
 * the modal, and the badge styling map — and the backend schema was a fourth.
 * Adding a value meant editing three files and getting it silently wrong in
 * any you forgot.
 *
 * Which is exactly what happened: `Relative` was a valid value in the schema
 * and offered in both dropdowns, but had no entry in the styling map, so
 * picking it rendered the grey "Other" badge with a handshake icon while the
 * label still said Relative. That bug is only possible when the same list is
 * written down more than once.
 *
 * **These `value`s must stay in step with the `enum` on `backend/models/
 * Birthday.js`.** The server rejects anything else, so a value added here and
 * not there fails on save with a message the user cannot act on.
 *
 * The order here is the order shown everywhere. The two dropdowns previously
 * disagreed — the list page led with Friend, the modal with Family — which is
 * the kind of difference nobody reports and everybody feels.
 */
export const RELATIONS = [
  {
    value: "Friend",
    label: "Friend",
    icon: "👥",
    badge: {
      bg: "from-blue-400/10 to-cyan-400/10 dark:from-blue-600/20 dark:to-cyan-600/20",
      text: "text-blue-700 dark:text-blue-300",
      border: "border-blue-200 dark:border-blue-600/30",
    },
  },
  {
    value: "Family",
    label: "Family",
    icon: "👨‍👩‍👧‍👦",
    badge: {
      bg: "from-green-400/10 to-emerald-400/10 dark:from-green-600/20 dark:to-emerald-600/20",
      text: "text-green-700 dark:text-green-300",
      border: "border-green-200 dark:border-green-600/30",
    },
  },
  {
    value: "Relative",
    label: "Relative",
    icon: "👪",
    badge: {
      bg: "from-teal-400/10 to-cyan-400/10 dark:from-teal-600/20 dark:to-cyan-600/20",
      text: "text-teal-700 dark:text-teal-300",
      border: "border-teal-200 dark:border-teal-600/30",
    },
  },
  {
    value: "Partner",
    label: "Partner",
    icon: "💕",
    badge: {
      bg: "from-pink-400/10 to-rose-400/10 dark:from-pink-600/20 dark:to-rose-600/20",
      text: "text-pink-700 dark:text-pink-300",
      border: "border-pink-200 dark:border-pink-600/30",
    },
  },
  {
    value: "Colleague",
    label: "Colleague",
    icon: "💼",
    badge: {
      bg: "from-yellow-400/10 to-orange-400/10 dark:from-yellow-600/20 dark:to-orange-600/20",
      text: "text-yellow-700 dark:text-yellow-300",
      border: "border-yellow-200 dark:border-yellow-600/30",
    },
  },
  {
    value: "Other",
    label: "Other",
    icon: "🤝",
    badge: {
      bg: "from-gray-400/10 to-surface-400/10 dark:from-gray-600/20 dark:to-surface-600/20",
      text: "text-gray-700 dark:text-gray-300",
      border: "border-gray-200 dark:border-gray-600/30",
    },
  },
];

/** The fallback, used when a record carries a value this build doesn't know. */
export const DEFAULT_RELATION = RELATIONS[RELATIONS.length - 1];

/**
 * Styling and icon for a stored relation.
 *
 * Falls back to "Other" rather than throwing, because a record written by a
 * newer build — or by hand — must still render.
 */
export const relationConfig = (value) =>
  RELATIONS.find((relation) => relation.value === value) ?? DEFAULT_RELATION;

/** `"👥 Friend"` — the label as both dropdowns show it. */
export const relationOptionLabel = (relation) =>
  `${relation.icon} ${relation.label}`;
