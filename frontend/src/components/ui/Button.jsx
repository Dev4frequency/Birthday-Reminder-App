import Spinner from "./Spinner.jsx";

/**
 * The app's button.
 *
 * `bg-primary-600 hover:bg-primary-700` appears seventeen times in this
 * codebase, each copy carrying its own padding, its own radius, its own focus
 * ring or none at all, and its own hand-written loading spinner. That is why
 * the Save button on one page did not look or behave like the Save button on
 * the next.
 *
 * Three things are the component's job rather than the caller's, because
 * forgetting any of them is invisible until someone is harmed by it:
 *
 *   - **A busy button is disabled.** Every copy that showed a spinner without
 *     also setting `disabled` could be clicked again mid-request.
 *   - **The label still reads.** `aria-busy` says it is working; the text does
 *     not vanish, so a screen reader is not left with an unnamed button.
 *   - **There is always a visible focus ring**, which several of the copies
 *     dropped entirely.
 */
const VARIANTS = {
  primary:
    "bg-primary-600 hover:bg-primary-700 disabled:bg-primary-400 text-white shadow-sm",
  secondary:
    "bg-gray-100 dark:bg-surface-700 hover:bg-gray-200 dark:hover:bg-surface-600 disabled:opacity-60 text-gray-700 dark:text-gray-200",
  danger:
    "bg-danger-600 hover:bg-danger-700 disabled:bg-danger-400 text-white shadow-sm",
  ghost:
    "bg-transparent hover:bg-gray-100 dark:hover:bg-surface-700 disabled:opacity-60 text-gray-700 dark:text-gray-300",
};

const SIZES = {
  sm: "px-3 py-1.5 text-sm",
  md: "px-4 py-2 text-sm",
  lg: "px-6 py-3 text-base",
};

const Button = ({
  variant = "primary",
  size = "md",
  loading = false,
  loadingText,
  disabled = false,
  icon,
  className = "",
  children,
  type = "button",
  ...rest
}) => (
  <button
    type={type}
    // A button that is working must not be pressable again. Several of the
    // hand-written copies showed a spinner and stayed live, so a slow save
    // could be fired twice by an impatient second click.
    disabled={disabled || loading}
    aria-busy={loading || undefined}
    className={[
      "inline-flex items-center justify-center gap-2 rounded-lg font-medium",
      "transition-colors duration-200",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2",
      "dark:focus-visible:ring-offset-surface-800",
      "disabled:cursor-not-allowed",
      VARIANTS[variant] ?? VARIANTS.primary,
      SIZES[size] ?? SIZES.md,
      className,
    ].join(" ")}
    {...rest}
  >
    {loading ? <Spinner size={size === "lg" ? "md" : "sm"} /> : icon}
    {/* The label is kept while loading rather than replaced by a bare spinner,
        so the button never becomes nameless to assistive tech mid-request. */}
    <span>{loading && loadingText ? loadingText : children}</span>
  </button>
);

export default Button;
