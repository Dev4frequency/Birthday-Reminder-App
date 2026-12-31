import API from "./api.js";

/** The server's own wording where there is one, so validation messages and
 *  rate-limit notices reach the user instead of being flattened into
 *  "Failed to ...". */
const messageFrom = (error, fallback) =>
  error?.response?.data?.message || fallback;

// Update logged-in user's Date of Birth
export const updateDob = async (dob) => {
  try {
    const res = await API.put("/users/dob", { dob });
    return res.data;
  } catch (error) {
    console.error("Error updating DOB:", error);
    throw error.response?.data || { message: "Failed to update DOB" };
  }
};

/**
 * Save reminder preferences.
 *
 * Send only what changed — the endpoint applies each field independently, so
 * passing the whole object back would overwrite a field this tab never saw.
 */
export const updateSettings = async (settings) => {
  try {
    const res = await API.put("/users/settings", settings);
    return res.data;
  } catch (error) {
    throw new Error(
      messageFrom(error, "Couldn't save your settings. Please try again.")
    );
  }
};

/** Permanently delete the signed-in account, its birthdays and its photos. */
/**
 * Deleting an account now requires proof beyond the session token, because a
 * bearer token alone was enough to destroy everything irreversibly — and this
 * app's tokens last a week and sit in `localStorage`.
 *
 * `credentials` is `{ password }` for a password account, or `{ confirmEmail }`
 * for one that only signs in with Google and so has no password to re-enter.
 */
export const deleteAccount = async (credentials = {}) => {
  try {
    // DELETE with a body: axios needs it under `data`, which is the kind of
    // thing that silently sends nothing if you pass it like a POST.
    const res = await API.delete("/users/me", { data: credentials });
    return res.data;
  } catch (error) {
    throw new Error(
      messageFrom(error, "Couldn't delete your account. Please try again.")
    );
  }
};
