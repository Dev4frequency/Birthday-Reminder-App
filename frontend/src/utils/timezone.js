/**
 * The IANA timezone this browser is in — "Asia/Kolkata", "America/New_York".
 *
 * Sent with every sign-up and sign-in so the server knows when the user's
 * morning actually is. Reminders are worthless at the wrong time of day, and
 * the server has no other way to find out: it only sees an IP, and the request
 * may well have come through a proxy in another country.
 *
 * Returns null rather than guessing when the browser won't say, in which case
 * the server keeps whatever it already had.
 */
export const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
};
