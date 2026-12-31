// src/hooks/useTheme.js
import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "theme";

/**
 * What the operating system says the user prefers.
 *
 * Consulted only when they have never chosen for themselves. The hook used to
 * default to `"light"` unconditionally, so somebody whose whole machine is in
 * dark mode was shown a white page on first visit and had to go and find the
 * toggle — on a route that, until now, did not have one.
 */
const systemPreference = () =>
  window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";

/**
 * The user's own choice, or null if they have never made one.
 *
 * Storage holds *only* explicit choices. Writing the derived value here too
 * would be the obvious thing to do and would quietly break the next function
 * down: after one render every visitor would look like they had chosen, so the
 * app would stop following their system theme forever.
 */
const storedPreference = () => {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored === "dark" || stored === "light" ? stored : null;
};

export const useTheme = () => {
  const [theme, setTheme] = useState(
    () => storedPreference() ?? systemPreference()
  );

  // Apply only. Persistence belongs to `toggleTheme`, for the reason above.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  /**
   * Follow the system while the user has not overridden it.
   *
   * Someone whose machine flips to dark at sunset expects apps to follow. Once
   * they press the toggle themselves their choice is stored, and from then on
   * it outranks the system.
   */
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!query) return undefined;

    const onChange = (event) => {
      if (storedPreference()) return;
      setTheme(event.matches ? "dark" : "light");
    };

    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((previous) => {
      const next = previous === "light" ? "dark" : "light";
      localStorage.setItem(STORAGE_KEY, next);
      return next;
    });
  }, []);

  return { theme, toggleTheme };
};
