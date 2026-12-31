import { useState } from "react";
import {
  Menu,
  MenuButton,
  MenuItem,
  MenuItems,
  MenuSeparator,
} from "@headlessui/react";
import { useAuth } from "../context/useAuth.js";
import { useTheme } from "../hooks/useTheme.js";
import { LogOut, Moon, Sun, Gift } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

const Header = () => {
  const { user, loadingUser, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const navigate = useNavigate();

  /* The profile dropdown is now a Headless UI `Menu`. It replaces the hand
     rolled version that had no `aria-expanded`, no `aria-haspopup`, no
     `role="menu"` and no Escape handler, and that closed only on an outside
     `mousedown` — so a keyboard user could open it and then never close it,
     and a screen reader was never told it had opened. `Menu` also owns the
     open state, the outside-click close and arrow-key roving focus, which is
     why the old `profileOpen` state, `profileRef` and click-outside effect
     are gone rather than kept alongside it. */

  /**
   * Logout
   *
   * Two things were wrong. It cleared the token directly and never called the
   * context's `logout()`, so React still held the signed-out user — their name
   * and avatar stayed in this header until something forced a remount. And it
   * waited a second before navigating, for nothing: there is no request to
   * await here, so the delay was a second of a spinner over a session that had
   * already ended.
   */
  const handleLogout = () => {
    setIsLoggingOut(true);
    logout();
    // `replace` so Back doesn't return to a page this session can no longer see.
    navigate("/login", { replace: true });
  };

  /**
   * Both derived once, because the avatar guarded `name` and the dropdown did
   * not: `user?.name.charAt(0)` is optional on `user` but not on `name`, so an
   * account without a name crashed the moment the menu opened — an unhandled
   * TypeError, which in React blanks the page rather than hiding one letter.
   */
  const displayName = String(user?.name ?? "").trim();
  const initial = displayName ? displayName.charAt(0).toUpperCase() : "?";

  return (
    <nav className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-50 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Logo Section — `Link` rather than `<a href>`, which threw away the
              whole SPA and reloaded the app from the server on every click. */}
          {/* No `aria-label`: it read "Frequency home", which does not contain
              the link's visible text ("Frequency", "Birthday Reminders"), so
              speech-control users saying "click Frequency" matched nothing —
              WCAG 2.5.3 Label in Name. The visible text already names it. */}
          <Link to="/home">
            <div className="flex items-center space-x-3 cursor-pointer">
              <div className="w-8 h-8 bg-blue-600 dark:bg-blue-500 rounded-lg flex items-center justify-center">
                <Gift aria-hidden="true" className="w-4 h-4 text-white" />
              </div>
              <div className="flex flex-col">
                {/* A `<span>`, not an `<h1>`: this sits in the header of every
                    signed-in page, so it gave each one a second `h1` (and a
                    heading nested inside a link). Both are flex items here, so
                    the rendered result is unchanged. */}
                <span className="text-xl font-semibold text-gray-900 dark:text-white">
                  Frequency
                </span>
                <span className="text-xs text-gray-500 dark:text-gray-400 -mt-1">
                  Birthday Reminders
                </span>
              </div>
            </div>
          </Link>

          {/* Actions Section */}
          <div className="flex items-center space-x-3">
            {/* Theme Toggle Button */}
            {/* `title` alone is not an accessible name — it is a tooltip, and
                screen readers announced this button as just "button". The
                `aria-label` mirrors the tooltip so it also states what pressing
                it will do from the current theme. */}
            <button
              onClick={toggleTheme}
              className="p-2 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors duration-200"
              aria-label={
                theme === "light"
                  ? "Switch to Dark Mode"
                  : "Switch to Light Mode"
              }
              title={
                theme === "light"
                  ? "Switch to Dark Mode"
                  : "Switch to Light Mode"
              }
            >
              <div className="relative w-4 h-4">
                <Sun
                  aria-hidden="true"
                  className="w-4 h-4 text-yellow-600 transition-all duration-300 transform rotate-0 scale-100 dark:-rotate-90 dark:scale-0 absolute inset-0"
                />
                <Moon
                  aria-hidden="true"
                  className="w-4 h-4 text-blue-600 dark:text-blue-400 transition-all duration-300 transform rotate-90 scale-0 dark:rotate-0 dark:scale-100 absolute inset-0"
                />
              </div>
            </button>

            {/* Profile Section */}
            <Menu as="div" className="relative">
              {/* User Avatar Button — `MenuButton` supplies `aria-haspopup`,
                  `aria-expanded` and `aria-controls` itself. The `aria-label`
                  is the fix for the name: the only text in here is a single
                  initial, and `title` is a tooltip, not an accessible name. */}
              <MenuButton
                className="w-8 h-8 bg-blue-600 dark:bg-blue-500 hover:bg-blue-700 dark:hover:bg-blue-400 rounded-lg flex items-center justify-center transition-colors duration-200"
                aria-label="Open Profile Menu"
                title="Open Profile Menu"
              >
                {/* `aria-hidden` so the button counts as icon-only and its name
                    is just the label. Otherwise its visible text is one letter
                    that the label does not contain — the same Label in Name
                    mismatch as the logo link — and a bare "Y" read out ahead of
                    the label told a screen reader user nothing anyway. */}
                <span aria-hidden="true" className="text-white text-sm font-medium">
                  {loadingUser ? "…" : initial}
                </span>
              </MenuButton>

              {/* Profile Dropdown Menu — `role="menu"`, Escape-to-close with
                  focus returned to the button, arrow-key navigation and
                  outside-click close all come from `MenuItems`.
                  `modal={false}` because the default locks body scroll and pads
                  for the scrollbar, which would visibly shift the page every
                  time this menu opened; outside-click and Escape work without
                  it. Rendered inline (no `portal`/`anchor`) so the existing
                  absolute positioning is untouched. */}
              <MenuItems
                modal={false}
                className="absolute top-full right-0 mt-2 w-56 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 overflow-hidden"
              >
                {/* Profile Header */}
                <div className="p-4 bg-gray-50 dark:bg-gray-700 border-b border-gray-200 dark:border-gray-600">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 bg-blue-600 dark:bg-blue-500 rounded-lg flex items-center justify-center">
                      <span className="text-white font-medium">{initial}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900 dark:text-white truncate">
                        {displayName || "Your account"}
                      </p>
                      <p className="text-sm text-gray-500 dark:text-gray-400 truncate">
                        {user?.email || "No email provided"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Profile Actions */}
                <div className="p-2 space-y-1">
                  {/* Also `Link`: these reloaded the entire application just
                      to move between two routes it already had loaded.
                      The `onClick` that closed the dropdown is gone because
                      `MenuItem` closes it on activation.
                      `data-[focus]:` mirrors every `hover:` rule: the menu
                      tracks its active item with `aria-activedescendant`, so
                      arrow-keying through it moves no native focus ring and
                      without these the keyboard user saw nothing move. */}
                  <MenuItem>
                    <Link
                      to="/birthdays"
                      className="block w-full text-start px-3 ps-6 py-2 text-sm font-normal text-gray-700 dark:text-gray-300 hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-700 data-[focus]:bg-gray-100 data-[focus]:text-blue-600 dark:data-[focus]:bg-gray-700 rounded-md transition-colors"
                    >
                      All Birthdays
                    </Link>
                  </MenuItem>
                  <MenuItem>
                    <Link
                      to="/settings"
                      className="block w-full text-start  px-3 py-2 ps-6 text-sm font-normal text-gray-700 dark:text-gray-300 hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-gray-700 data-[focus]:bg-gray-100 data-[focus]:text-blue-600 dark:data-[focus]:bg-gray-700 rounded-md transition-colors"
                    >
                      Settings
                    </Link>
                  </MenuItem>
                  {/* Same `<hr>`, now carrying `role="separator"` so it reads
                      as a divider inside the menu instead of as stray markup. */}
                  <MenuSeparator
                    as="hr"
                    className="border-t border-gray-300 dark:border-gray-700"
                  />
                  <MenuItem disabled={isLoggingOut}>
                    <button
                      onClick={handleLogout}
                      disabled={isLoggingOut}
                      className="w-full flex items-center justify-start space-x-2 px-3 py-3 ps-6 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 data-[focus]:bg-red-50 dark:data-[focus]:bg-red-900/20 rounded-md transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isLoggingOut ? (
                        <>
                          <div
                            aria-hidden="true"
                            className="w-4 h-4 border-2 border-red-400 border-t-transparent rounded-full animate-spin"
                          ></div>
                          <span>Signing out...</span>
                        </>
                      ) : (
                        <>
                          <LogOut aria-hidden="true" className="w-4 h-4" />
                          <span>Sign Out</span>
                        </>
                      )}
                    </button>
                  </MenuItem>
                </div>
              </MenuItems>
            </Menu>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Header;
