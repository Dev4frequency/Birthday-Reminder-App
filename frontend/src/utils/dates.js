// Every birthday calculation in the app goes through this file.
//
// Two rules make the whole thing correct, and breaking either one caused a real
// bug before this module existed:
//
// 1. A birthdate is a calendar date, not a moment. It is stored as UTC midnight
//    (a `yyyy-mm-dd` input parses that way), so its month and day must be read
//    with the UTC getters. Local getters shift the date a day earlier for anyone
//    west of UTC, so a 1 May birthday displayed as 30 April.
//
// 2. "Today" must be local midnight. Comparing a midnight-normalised birthday
//    against `new Date()` — which carries the current clock time — made today's
//    birthday look like it had already passed, so it got pushed a year ahead and
//    disappeared from the upcoming list while still being counted elsewhere.

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * A usable Date, or null.
 *
 * The `Number.isNaN(getTime())` check below is the obvious guard and it is not
 * sufficient, because `Date` accepts things nobody means as a date:
 *
 *     new Date(null)   -> 1970-01-01T00:00:00.000Z   (valid!)
 *     new Date(false)  -> 1970-01-01T00:00:00.000Z   (valid!)
 *     new Date(true)   -> 1970-01-01T00:00:00.001Z   (valid!)
 *
 * So a record whose date was missing did not fall through to null — it became
 * 1 January 1970, and then behaved like a real birthday on 1 January: counted
 * in the upcoming window every late December, rendered as "January 1", and
 * given an age in the fifties. A silently wrong answer rather than a visibly
 * absent one.
 *
 * `""`, `{}`, `[]` and `NaN` already produce an Invalid Date and are caught
 * below; only the three above need refusing up front.
 */
const toDate = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return null;

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Month (0-11) and day-of-month of a stored birthdate, read in UTC. See rule 1. */
const monthDayOf = (value) => {
  const date = toDate(value);
  if (!date) return null;
  return { month: date.getUTCMonth(), day: date.getUTCDate() };
};

/** Local midnight today. See rule 2. */
export const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

/**
 * The next time this birthday comes around, as a local midnight.
 * Today counts as the next occurrence — that's the `<` rather than `<=` below.
 *
 * A 29 February birthday resolves to 1 March in common years, which is how
 * JavaScript rolls the overflow over and is the usual convention.
 */
export const nextBirthday = (value, from = startOfToday()) => {
  const monthDay = monthDayOf(value);
  if (!monthDay) return null;

  const thisYear = new Date(from.getFullYear(), monthDay.month, monthDay.day);
  if (thisYear < from) {
    return new Date(from.getFullYear() + 1, monthDay.month, monthDay.day);
  }
  return thisYear;
};

/** Whole days until the next occurrence. 0 means today. null if the date is unusable. */
export const daysUntilBirthday = (value) => {
  const today = startOfToday();
  const next = nextBirthday(value, today);
  if (!next) return null;

  // Both sides are local midnights, so this divides evenly. Math.round absorbs
  // the 23- or 25-hour day that a daylight-saving boundary produces.
  return Math.round((next - today) / MS_PER_DAY);
};

export const isBirthdayToday = (value) => daysUntilBirthday(value) === 0;

/** True when the birthday falls within the next `days` days, today included. */
export const isWithinDays = (value, days) => {
  const until = daysUntilBirthday(value);
  return until !== null && until <= days;
};

/**
 * Formatted for display. Pinned to UTC for the same reason as rule 1 — without
 * it, `toLocaleDateString` re-interprets the stored UTC midnight in local time
 * and prints the previous day.
 */
export const formatBirthday = (value, options) => {
  const date = toDate(value);
  if (!date) return "";
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
    ...options,
  });
};

/** Age right now. On the birthday itself this is the new age. */
export const currentAge = (value) => {
  const date = toDate(value);
  const next = nextBirthday(value);
  if (!date || !next) return null;

  const birthYear = date.getUTCFullYear();
  // On the day itself `next` is today, so the birthday has just happened rather
  // than being a year out — hence no subtraction.
  return isBirthdayToday(value)
    ? next.getFullYear() - birthYear
    : next.getFullYear() - birthYear - 1;
};

/** Month index (0-11) of a birthdate, for the month filter. */
export const birthdayMonth = (value) => monthDayOf(value)?.month ?? null;
