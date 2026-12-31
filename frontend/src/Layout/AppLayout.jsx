import { Outlet, useLocation, matchPath } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import ScrollToTop from "../components/Common/ScrollToTop";
import ThemeToggle from "../components/ThemeToggle.jsx";

const AppLayout = () => {
  const location = useLocation();

  // Routes where Header and Footer should be hidden
  const hiddenLayoutRoutes = [
    "/login",
    "/signup",
    "/404",
    "/",
    "/forgot-password",
    "/reset-password/:token",
  ];

  // Check if current path matches any hidden route pattern
  const hideLayout = hiddenLayoutRoutes.some((pattern) =>
    matchPath({ path: pattern, end: true }, location.pathname)
  );


  /**
   * The skip link has to *move focus*, not only scroll. A bare `href="#id"`
   * jump leaves focus on the link in several browsers, so the next Tab lands
   * back in the header — the exact thing the link exists to avoid. Focusing
   * the `<main>` (which is why it carries `tabIndex={-1}`) scrolls it into
   * view as a side effect, so nothing else is needed.
   */
  const focusMainContent = (event) => {
    const main = document.getElementById("main-content");
    if (!main) return;
    event.preventDefault();
    main.focus();
  };

  return (
    <>
      <ScrollToTop />
      {/* First focusable element on every page: off-screen until focused. */}
      <a href="#main-content" className="skip-link" onClick={focusMainContent}>
        Skip to main content
      </a>
      {!hideLayout && <Header />}
      {/* The toggle lives in the header, which these routes hide — so the five
          pages a visitor sees before they have an account had no way to change
          the theme at all.

          `/` was excluded for one commit, because the landing page had a fixed
          cosmic palette and not one `dark:` class, so a toggle there did
          nothing on the page you were standing on. It has both themes now, so
          it gets the control back. */}
      {hideLayout && <ThemeToggle floating />}
      {/* The app had no landmark at all, so assistive tech had nothing to jump
          to and keyboard users tabbed the whole header on every page. */}
      <main id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
      {!hideLayout && <Footer />}
    </>
  );
};

export default AppLayout;
