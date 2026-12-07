// Google OAuth is optional.
// When VITE_GOOGLE_CLIENT_ID is not configured we hide the "Continue with
// Google" option entirely, rather than rendering a button that sends the user
// to Google and fails with "Missing required parameter: client_id".
export const GOOGLE_CLIENT_ID = (
  import.meta.env.VITE_GOOGLE_CLIENT_ID || ""
).trim();

export const isGoogleAuthEnabled = Boolean(GOOGLE_CLIENT_ID);
