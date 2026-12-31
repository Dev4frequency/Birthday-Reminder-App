import colors from "tailwindcss/colors";

/**
 * Design tokens.
 *
 * `theme.extend` was `{}`, so every colour, radius and shadow in this app was
 * typed by hand at the point of use — 78 distinct palette shades across 14
 * hues. Two consequences, both visible in the product rather than merely
 * annoying to maintain:
 *
 *   - The app shipped **two primary colours**. Purple on the landing page, the
 *     auth pages, the Dashboard and the list; blue on Settings, the header, the
 *     loading screen and the date-of-birth dialog. Two "primary" buttons, in
 *     one product.
 *   - It shipped **two card surfaces**. Dashboard's cards were `slate-800` in
 *     dark mode, BirthdayList's visually identical cards were `gray-800`, so
 *     moving between the two pages shifted the background of every card.
 *
 * Semantic names rather than colour names, so "the primary colour" can change
 * without a find-and-replace across fifty files — and so a reader can tell from
 * `bg-primary-600` that something is an action, which `bg-purple-600` never
 * said.
 *
 * `gray` is deliberately left alone. It carries body text everywhere and is not
 * a surface decision; renaming it would be churn with no meaning behind it.
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Actions, links, focus rings, brand.
        primary: colors.purple,
        // Raised surfaces in dark mode: cards, dialogs, menus.
        surface: colors.slate,
        // Destructive actions and error states.
        danger: colors.red,
        // Confirmations.
        success: colors.green,
        // Something needs attention but nothing is broken — the "confirm your
        // email" prompt, for one. It was a bare `yellow-600` until a check
        // that walks the rendered pixels found a fourth colour outside the
        // set, which is exactly what that check is for.
        warning: colors.yellow,
      },
      fontFamily: {
        // Was applied through a `*` selector in index.css, which meant it could
        // not be overridden anywhere and did not exist as a token.
        sans: ["Poppins", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      transitionDuration: {
        // One duration for interface motion, so a hover on one page and a hover
        // on another feel like the same product.
        DEFAULT: "200ms",
      },
    },
  },
  plugins: [],
};
