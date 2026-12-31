import { Moon, Sun } from "lucide-react";
import { useTheme } from "../hooks/useTheme.js";

/**
 * The light/dark switch.
 *
 * Extracted from `Header` because `AppLayout` hides the header on `/`,
 * `/login`, `/signup`, `/forgot-password` and `/reset-password` — five of the
 * nine routes, and every one a visitor sees *before* they have an account. So
 * the control for the app's appearance was unreachable precisely when someone
 * was forming their first impression of it.
 *
 * `floating` positions it for those header-less pages; the header passes
 * nothing and gets the inline version it already had.
 */
const ThemeToggle = ({ floating = false }) => {
  const { theme, toggleTheme } = useTheme();

  // `title` alone is not an accessible name — it is a tooltip, and a screen
  // reader announced this as just "button". The label also says what pressing
  // it will do from where you currently are, rather than naming a state.
  const label = theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={
        floating
          ? // Bottom-right, not top-right. The landing page has its own sticky
            // nav with Sign In and Get Started in the top-right corner, and a
            // floating control there both covered those buttons and lost the
            // click to them — same `z-50`, nav later in the DOM, so the nav
            // won and the toggle did nothing. Found by a click timing out in
            // a browser, which reading the class names would never have shown.
            "fixed bottom-4 right-4 z-50 p-2 rounded-lg bg-white/90 dark:bg-surface-800/90 border border-gray-200 dark:border-surface-700 backdrop-blur shadow-md hover:bg-white dark:hover:bg-surface-700 transition-colors duration-200"
          : "p-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors duration-200"
      }
    >
      <div className="relative w-4 h-4">
        <Sun
          aria-hidden="true"
          className="w-4 h-4 text-yellow-600 transition-all duration-300 transform rotate-0 scale-100 dark:-rotate-90 dark:scale-0 absolute inset-0"
        />
        <Moon
          aria-hidden="true"
          className="w-4 h-4 text-primary-600 dark:text-primary-400 transition-all duration-300 transform rotate-90 scale-0 dark:rotate-0 dark:scale-100 absolute inset-0"
        />
      </div>
    </button>
  );
};

export default ThemeToggle;
