/**
 * The inline "working on it" spinner.
 *
 * Written out by hand in three places, each with its own size and its own
 * border colour, and none of them hidden from assistive tech — so a screen
 * reader met a decorative div with no name in the middle of a button whose
 * label had just changed to "Saving...".
 */
const SIZES = {
  sm: "w-4 h-4 border-2",
  md: "w-5 h-5 border-2",
  lg: "w-8 h-8 border-[3px]",
};

const Spinner = ({ size = "sm", className = "" }) => (
  <span
    aria-hidden="true"
    className={`${SIZES[size] ?? SIZES.sm} border-current border-t-transparent rounded-full animate-spin ${className}`}
  />
);

export default Spinner;
