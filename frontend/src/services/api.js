import axios from "axios";

import { handleError } from "../utils/toast.js";

const API = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api",
  headers: {
    "Content-Type": "application/json",
  },
});

// ✅ Attach token to every request
API.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

/**
 * Ending the session, once.
 *
 * Several requests can be in flight when a token expires, and each one would
 * otherwise redirect — so the last to land wins and the first message is lost.
 */
let endingSession = false;

const endSession = (message) => {
  if (endingSession) return;
  endingSession = true;

  localStorage.removeItem("token");
  handleError(message);

  // Long enough for the message to be read, and `replace` rather than `href`
  // so the expired page isn't left in the back history to return to.
  setTimeout(() => {
    window.location.replace("/login");
  }, 1500);
};

// ✅ Handle expired/invalid token responses globally
API.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const signedIn = Boolean(localStorage.getItem("token"));

    // 401 is the only status that means "this token is no longer any good".
    //
    // 403 used to be treated identically, which was wrong in a way that was
    // easy to miss: it means authenticated but not permitted, so the token is
    // fine. Google sign-in to an address already held by another account
    // answers 403, and that answer logged the user out of the session they were
    // in rather than telling them what had happened.
    if (status === 401 && signedIn) {
      endSession("Your session has expired. Please sign in again.");
    }

    // A rate limit was invisible: the request failed, nothing was shown, and
    // the user pressed the button again — which is the one thing guaranteed to
    // keep it failing. Surfaced here because every caller would otherwise need
    // to special-case it.
    if (status === 429) {
      handleError(
        error.response?.data?.message ||
          "Too many requests. Please wait a moment and try again."
      );
    }

    return Promise.reject(error);
  }
);

export default API;
