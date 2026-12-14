const REPLACEMENTS = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Makes a value safe to drop into an HTML email body.
 *
 * Account names and birthday names were interpolated raw into outbound mail.
 * Since nothing verifies that a signup owns the address it claims, an attacker
 * could register as `victim@example.com` with their *name* set to a block of
 * HTML, trigger a password-reset email to that address, and have us deliver
 * attacker-written markup and links from our own DKIM-signed sender. That is
 * phishing, sent with our reputation and paid for by our domain.
 *
 * React escapes this for us in the browser. Email templates are plain string
 * concatenation, so nothing does it here unless we do.
 */
export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => REPLACEMENTS[character]);
