import { useState, useEffect, useCallback } from "react";
import API from "../services/api.js"; // axios instance
import { AuthContext } from "./AuthContext.js";

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loadingUser, setLoadingUser] = useState(true);

  // Exposed so the login/signup pages can load the user as soon as a token
  // exists. Without this the provider would only ever fetch once, at app
  // boot — i.e. before the user has logged in — leaving `user` null until a
  // manual page reload.
  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem("token");

    if (!token) {
      setUser(null);
      setLoadingUser(false);
      return null;
    }

    setLoadingUser(true);
    try {
      const res = await API.get("/users/me");
      setUser(res.data.user);
      return res.data.user;
    } catch (err) {
      setUser(null);

      if (err.response?.status === 401) {
        // Expected, and so not logged as a failure. A 401 here is the correct
        // answer every time a session ends on purpose — a password change, an
        // account deletion, a token that simply expired. Shouting about it in
        // the console teaches people that the console is noise, which is how
        // a real error ends up unread.
        localStorage.removeItem("token");
      } else {
        // Anything else genuinely is unexpected: unreachable server, or an
        // answer we cannot use. The token is deliberately kept — a network
        // blip must not sign anyone out.
        console.error("Couldn't load the signed-in user:", err);
      }

      return null;
    } finally {
      setLoadingUser(false);
    }
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    setUser(null);
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  return (
    <AuthContext.Provider
      value={{ user, setUser, loadingUser, refreshUser, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};
