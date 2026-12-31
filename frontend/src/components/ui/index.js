/**
 * The app's shared interface pieces.
 *
 * There were none. Every page hand-rolled its own buttons, cards and empty
 * states, which is why the product shipped two primary colours, two card
 * surfaces, three spinners and a Save button that behaved differently
 * depending on which page you were standing on.
 *
 * Import from here, not from the files directly, so the set stays visible as
 * a set.
 */
export { default as Button } from "./Button.jsx";
export { default as Card } from "./Card.jsx";
export { default as Spinner } from "./Spinner.jsx";
export { default as StateCard } from "./StateCard.jsx";
