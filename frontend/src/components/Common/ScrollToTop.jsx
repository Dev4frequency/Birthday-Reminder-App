// src/components/ScrollToTop.jsx
import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    /**
     * A smooth scroll fired on every route change is exactly the movement the
     * OS "reduce motion" setting asks us to drop, and CSS cannot override a
     * `behavior` passed in JS — so the check has to happen here. `matchMedia`
     * is guarded because jsdom and other non-browser hosts do not define it.
     */
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    window.scrollTo({
      top: 0,
      left: 0,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }, [pathname]);

  return null;
};

export default ScrollToTop;
