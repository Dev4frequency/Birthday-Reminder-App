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

/**
 * Confirms an email address from the link we sent.
 *
 * Public: the token in the path *is* the proof, because the person following
 * it is reading the inbox we posted it to — which is the whole thing being
 * established.
 */
export const verifyEmail = async (token) => {
  try {
    const res = await API.post(`/users/verify-email/${token}`);
    return res.data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.message ??
        "We couldn't confirm that link. Please try again."
    );
  }
};

/** Asks for a fresh confirmation link. Requires a signed-in session. */
export const resendVerification = async () => {
  try {
    const res = await API.post("/users/resend-verification");
    return res.data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.message ??
        "We couldn't send that just now. Please try again shortly."
    );
  }
};
