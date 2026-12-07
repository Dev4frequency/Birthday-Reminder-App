import {
  createContext,
  useState,
  useEffect,
  useContext,
  useCallback,
} from "react";
import API from "../services/api.js"; // axios instance

const AuthContext = createContext();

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
      console.error("Failed to fetch user:", err);
      setUser(null);
      // Only remove token if it's an auth error
      if (err.response?.status === 401) {
        localStorage.removeItem("token");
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

export const useAuth = () => useContext(AuthContext);
