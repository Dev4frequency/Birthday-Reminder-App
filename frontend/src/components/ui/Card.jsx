/**
 * A raised surface.
 *
 * The same six classes were written out on every card in the app, and the two
 * list pages disagreed about one of them — Dashboard's cards were slate in
 * dark mode and BirthdayList's were gray, so every card changed colour when
 * you moved between the two. One component means that cannot recur.
 *
 * Deliberately not polymorphic. An `as` prop would be the usual flourish, but
 * nothing here needs one, and the lint config has no React plugin — so a
 * capitalised component variable read from a prop is reported as unused. A
 * plain `div` is what every call site actually wants.
 */
const Card = ({ padded = true, className = "", children, ...rest }) => (
  <div
    className={[
      "bg-white dark:bg-surface-800",
      "rounded-lg border border-gray-200 dark:border-surface-700",
      "shadow-sm",
      padded ? "p-5" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ")}
    {...rest}
  >
    {children}
  </div>
);

export default Card;
