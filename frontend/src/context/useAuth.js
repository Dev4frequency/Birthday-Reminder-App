import { useContext } from "react";
import { AuthContext } from "./AuthContext.js";

export const useAuth = () => {
  const context = useContext(AuthContext);

  // Without this, forgetting the provider surfaces later as a confusing
  // "cannot destructure property of null" somewhere deep in a page.
  if (context === null) {
    throw new Error("useAuth must be used inside an <AuthProvider>.");
  }

  return context;
};
