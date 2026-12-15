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
export const deleteAccount = async () => {
  try {
    const res = await API.delete("/users/me");
    return res.data;
  } catch (error) {
    throw new Error(
      messageFrom(error, "Couldn't delete your account. Please try again.")
    );
  }
};
