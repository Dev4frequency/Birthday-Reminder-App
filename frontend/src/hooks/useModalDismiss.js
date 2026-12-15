import { useEffect } from "react";

/**
 * The two things every dialog in this app was missing.
 *
 * **Escape.** None of the modals closed on Escape, which is the first thing
 * most people try and the only thing available to someone navigating by
 * keyboard — the close button sits at the end of the tab order, behind every
 * field in the form.
 *
 * **Scroll lock.** The page behind a modal stayed scrollable, so on a phone a
 * flick aimed at the dialog scrolled the list underneath it instead, and
 * closing the dialog left you somewhere you hadn't chosen to be.
 *
 * `onDismiss` is skipped while `busy`, so a request in flight isn't abandoned
 * halfway by a stray keypress.
 */
export const useModalDismiss = (isOpen, onDismiss, busy = false) => {
  useEffect(() => {
    if (!isOpen) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Escape" && !busy) onDismiss();
    };

    document.addEventListener("keydown", onKeyDown);

    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      // Restored rather than cleared, so a modal opened from inside another
      // doesn't unlock the page when only the inner one closes.
      document.body.style.overflow = overflow;
    };
  }, [isOpen, onDismiss, busy]);
};
