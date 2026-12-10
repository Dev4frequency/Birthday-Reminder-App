import { createContext } from "react";

// The context object lives in its own module, apart from the provider component
// and the useAuth hook. React Fast Refresh can only reload a file that exports
// nothing but components, so mixing the three together broke hot reloading
// during development.
export const AuthContext = createContext(null);
