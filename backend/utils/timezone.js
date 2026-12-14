/**
 * Everything the reminder job needs to know about what time it is for a
 * particular user.
 *
 * The job used to work entirely in UTC, which meant one run hour had to serve
 * the whole planet — and no hour can. Sending at 06:00 UTC reaches Los Angeles
 * at 22:00 the *previous* local day; moving it to 20:00 UTC to fix that reaches
 * Auckland at 09:00 the day *after* the birthday. The only correct answer is to
 * ask what day and hour it is where the user actually lives.
 *
 * No dependency is needed for this: `Intl` ships with Node and already knows
 * every IANA zone, including each one's daylight-saving history.
 */

export const DEFAULT_TIME_ZONE = "UTC";
export const DEFAULT_REMINDER_HOUR = 9; // 9am, in the user's own morning.

/**
 * Is this a zone Node actually recognises? Used to reject junk before it is
 * stored, because an invalid zone would throw inside the job later — where the
 * failure is far from its cause.
 */
export const isValidTimeZone = (timeZone) => {
  if (typeof timeZone !== "string" || !timeZone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone });
    return true;
  } catch {
    return false;
  }
};

/** Falls back to UTC rather than throwing, so one bad record can't stop a run. */
export const normaliseTimeZone = (timeZone) =>
  isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;

export const normaliseReminderHour = (hour) => {
  const value = Number(hour);
  if (!Number.isInteger(value) || value < 0 || value > 23) {
    return DEFAULT_REMINDER_HOUR;
  }
  return value;
};

/**
 * The calendar date and hour at `instant`, as experienced in `timeZone`.
 *
 * `en-CA` is used purely because it formats dates as `yyyy-mm-dd`, and
 * `hourCycle: "h23"` avoids the "24" that `hour12: false` produces at midnight
 * in some environments.
 */
export const zonedDateAndHour = (instant, timeZone) => {
  const zone = normaliseTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);

  const value = (type) => parts.find((part) => part.type === type)?.value;

  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    hour: Number(value("hour")),
  };
};

/**
 * The user's local calendar date, expressed as a UTC-midnight `Date`.
 *
 * Birthdates are stored as UTC midnight, so representing "today, where the user
 * is" the same way lets every existing comparison in the job stay exactly as it
 * was — only the definition of "today" moves.
 */
export const startOfZonedDayUTC = (instant, timeZone) => {
  const { date } = zonedDateAndHour(instant, timeZone);
  return new Date(`${date}T00:00:00.000Z`);
};

/** Is it the user's chosen reminder hour right now, where they are? */
export const isReminderHourNow = (instant, timeZone, reminderHour) =>
  zonedDateAndHour(instant, timeZone).hour ===
  normaliseReminderHour(reminderHour);
