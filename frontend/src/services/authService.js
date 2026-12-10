import API from "./api.js";

const messageFrom = (error, fallback) =>
  error?.response?.data?.message || fallback;

/** Ask the server to email a reset link. */
export const requestPasswordReset = async (email) => {
  try {
    const res = await API.post("/users/forgot-password", { email });
    return res.data;
  } catch (error) {
    throw new Error(
      messageFrom(error, "Couldn't send the reset email. Please try again.")
    );
  }
};

/** Set a new password using the token from the emailed link. */
export const resetPassword = async (token, password) => {
  try {
    const res = await API.post(`/users/reset-password/${token}`, { password });
    return res.data;
  } catch (error) {
    throw new Error(
      messageFrom(error, "Couldn't reset your password. Please try again.")
    );
  }
};
