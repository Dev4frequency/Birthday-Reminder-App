import { Sparkles, Calendar, Bell, Shield, ArrowRight, Gift } from "lucide-react";
import { Link } from "react-router-dom";

/* Every call to action here was `<a href="/signup"><button>…</button></a>`: a
   button nested inside a link, which is invalid HTML and leaves assistive tech
   announcing two overlapping controls for one target. Each is now a single
   `Link` carrying the button's own classes, which also stops the full-page
   reload these plain `href`s caused on an internal route. */

/* This page carried **no** `dark:` class at all — a fixed cosmic palette that
   rendered the same in both themes, while the four auth pages a visitor sees
   next each carry 25–32 of them. That is why the theme toggle was deliberately
   kept off `/`: a switch that does nothing to the page you are standing on is
   worse than no switch.
 *
 * Every class below is written light-first with the **existing** dark value
 * moved behind `dark:`, so the night version is byte-for-byte what it was and
 * the light one is a design in its own right rather than an inversion: the
 * purple→blue gradients stay (they are the brand), but their stops step down
 * from the 300–400 range, which only reads on black, to the 600–700 range,
 * which carries 5:1 or better on a pale background. The one place that could
 * not simply be re-shaded is the closing CTA — a white pill on a white page is
 * invisible — so it flips to a solid primary fill, keeping the same "this is
 * the inverse of everything around it" role it plays in dark. */

const LandingPage = () => {
  return (
    <div className="space-container min-h-screen text-gray-900 dark:text-gray-100 font-sans relative overflow-hidden">
      {/* Background Star Fields & Grid */}
      <div className="stars-layer-1"></div>
      <div className="stars-layer-2"></div>
      <div className="cosmic-grid"></div>

      {/* Floating Nebula Elements.
          Light mode needs a lighter hue at a *higher* alpha than dark: 10% of
          `primary-700` disappears against cream, so each becomes a pastel of
          the same hue — the third turning amber, because the pink that warms a
          black page only muddies a white one. */}
      <div className="absolute top-[10%] left-[5%] w-[450px] h-[450px] bg-primary-300/40 dark:bg-primary-700/10 rounded-full filter blur-[120px] pointer-events-none animate-[float-nebula_20s_infinite_ease-in-out]"></div>
      <div className="absolute top-[35%] right-[10%] w-[550px] h-[550px] bg-sky-300/35 dark:bg-blue-600/10 rounded-full filter blur-[140px] pointer-events-none animate-[float-nebula_25s_infinite_ease-in-out_reverse]"></div>
      <div className="absolute bottom-[15%] left-[15%] w-[400px] h-[400px] bg-amber-200/45 dark:bg-pink-600/5 rounded-full filter blur-[110px] pointer-events-none animate-[float-nebula_18s_infinite_ease-in-out]"></div>

      {/* Navigation */}
      <nav className="bg-white/70 backdrop-blur-xl border-b border-primary-200 dark:bg-black/35 dark:border-white/10 sticky top-0 z-50 transition-all duration-300">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 bg-gradient-to-tr from-primary-600 to-blue-500 rounded-xl flex items-center justify-center shadow-[0_0_15px_rgba(139,92,246,0.5)]">
                <Gift className="w-5 h-5 text-white" />
              </div>
              {/* The wordmark is a gradient, so it has to be re-pitched rather
                  than recoloured: white→`primary-200`→`blue-300` is the same
                  sweep read on black, and `primary-700`→`blue-700` is that
                  sweep read on cream (6–8:1, against the 3:1 this large text
                  needs). */}
              <span className="text-xl font-bold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-primary-700 via-primary-600 to-blue-700 dark:from-white dark:via-primary-200 dark:to-blue-300 text-neon-glow">
                Frequency
              </span>
            </div>
            <div className="flex items-center space-x-4">
              <Link to="/login" className="text-sm font-medium text-gray-700 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white transition-colors duration-200">
                Sign In
              </Link>
              <Link to="/signup" className="px-4 py-2 text-sm bg-gradient-to-r from-primary-600 to-blue-600 hover:from-primary-500 hover:to-blue-500 text-white rounded-lg font-semibold shadow-[0_0_15px_rgba(124,58,237,0.3)] hover:shadow-[0_0_20px_rgba(124,58,237,0.5)] transition-all duration-200">
                Get Started
              </Link>
            </div>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="py-20 px-4 text-center relative z-10">
        <div className="max-w-4xl mx-auto">
          <div className="mb-6 inline-flex items-center space-x-2 px-3 py-1 bg-white/80 border border-primary-300 dark:bg-white/5 dark:border-white/10 rounded-full backdrop-blur-md">
            <Sparkles className="w-4 h-4 text-primary-600 dark:text-primary-400 animate-pulse" />
            {/* 12px uppercase is small text however bold it is, so this takes
                `primary-700` (7:1) rather than the 500 that would have looked
                closer to the dark version. */}
            <span className="text-xs font-semibold text-primary-700 dark:text-primary-300 tracking-wide uppercase">Introducing Frequency 2.0</span>
          </div>

          <h1 className="text-4xl md:text-7xl font-extrabold leading-tight text-gray-900 dark:text-white mb-6 tracking-tight">
            Celebrate Every
            <span className="block mt-2 text-transparent bg-clip-text bg-gradient-to-r from-primary-600 via-pink-600 to-blue-600 dark:from-primary-400 dark:via-pink-400 dark:to-blue-400 text-neon-glow">
              Birthday, Every Time
            </span>
          </h1>

          <p className="text-lg md:text-xl text-gray-600 dark:text-gray-400 mb-10 max-w-2xl mx-auto leading-relaxed">
            Never miss a special day again. Set instant email reminders, view upcoming celebrations, and keep track of everyone you love in a polished, cosmic dashboard.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
            <Link to="/signup" className="px-8 py-4 bg-gradient-to-r from-primary-600 via-violet-600 to-blue-600 text-white rounded-xl font-bold shadow-[0_0_25px_rgba(124,58,237,0.4)] hover:shadow-[0_0_35px_rgba(124,58,237,0.7)] transform hover:-transurface-y-0.5 transition-all duration-300 flex items-center space-x-2">
              <span>Start Tracking Birthdays</span>
              <ArrowRight aria-hidden="true" className="w-5 h-5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-24 px-4 relative z-10 border-t border-primary-100 bg-white/55 dark:border-white/5 dark:bg-black/20">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-extrabold text-gray-900 dark:text-white mb-4 tracking-tight">
              A Simple Way to Show You Care ❤️
            </h2>
            <p className="text-gray-600 dark:text-gray-400 max-w-xl mx-auto text-base md:text-lg">
              Frequency is packed with state-of-the-art features that make keeping up with important days effortless.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {/* Feature 1 */}
            <div className="space-card p-8 rounded-2xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-primary-500 to-transparent"></div>
              {/* A 10%-alpha tint reads as "lit from within" on black and as
                  nothing at all on white, so each icon tile takes the solid
                  100/200 pair the rest of the app uses for the same job. */}
              <div className="w-12 h-12 bg-primary-100 rounded-xl border border-primary-200 dark:bg-primary-500/10 dark:border-primary-500/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
                <Bell className="w-6 h-6 text-primary-600 dark:text-primary-400" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-3">
                Smart Email Alerts
              </h3>
              <p className="text-gray-600 dark:text-gray-400 text-sm leading-relaxed">
                Receive scheduled automated notifications directly in your inbox prior to the special day so you have time to prepare.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="space-card p-8 rounded-2xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-pink-500 to-transparent"></div>
              <div className="w-12 h-12 bg-pink-100 rounded-xl border border-pink-200 dark:bg-pink-500/10 dark:border-pink-500/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
                <Calendar className="w-6 h-6 text-pink-600 dark:text-pink-400" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-3">
                Cosmic Timeline
              </h3>
              <p className="text-gray-600 dark:text-gray-400 text-sm leading-relaxed">
                Sort, search, and categorize birthdays by month or upcoming order with clean modern layouts and responsive design.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="space-card p-8 rounded-2xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-blue-500 to-transparent"></div>
              <div className="w-12 h-12 bg-blue-100 rounded-xl border border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
                <Shield className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-3">
                Encrypted & Secure
              </h3>
              <p className="text-gray-600 dark:text-gray-400 text-sm leading-relaxed">
                Your data is strictly yours. Secure JWT-based authentications and top-level privacy ensure your list remains fully private.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 px-4 text-center relative z-10 border-t border-primary-100 bg-gradient-to-b from-transparent to-primary-100/70 dark:border-white/5 dark:to-primary-950/20">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl md:text-5xl font-extrabold text-gray-900 dark:text-white mb-4 tracking-tight">
            Ready to Celebrate in the Cosmos?
          </h2>
          <p className="text-primary-800 dark:text-primary-200/70 mb-10 text-base md:text-lg max-w-lg mx-auto leading-relaxed">
            Join now and set up your list of upcoming birthdays in under two minutes.
          </p>
          {/* `inline-block` only because an `<a>` is inline by default and a
              `<button>` is not: without it the vertical padding would stop
              affecting the line box and the pill would collapse.

              The one element that could not be re-shaded: its whole point in
              dark is to be the only white thing on the page, which on a pale
              page makes it disappear. It inverts instead — solid `primary-700`
              with white text (7:1) — and the halo inverts with it, since a
              white glow is as invisible as the pill was. */}
          <Link to="/signup" className="inline-block px-8 py-4 bg-primary-700 text-white hover:bg-primary-800 dark:bg-white dark:text-primary-950 dark:hover:bg-primary-50 rounded-xl font-bold shadow-[0_0_30px_rgba(124,58,237,0.25)] hover:shadow-[0_0_40px_rgba(124,58,237,0.4)] dark:shadow-[0_0_30px_rgba(255,255,255,0.15)] dark:hover:shadow-[0_0_40px_rgba(255,255,255,0.25)] hover:scale-[1.02] transform transition-all duration-300">
            Get Started for Free
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-4 border-t border-primary-200 bg-white/70 dark:border-white/10 dark:bg-black/45 backdrop-blur-xl relative z-10">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-center space-y-6 md:space-y-0">
          <div className="flex items-center space-x-3">
            <div className="w-7 h-7 bg-primary-600 rounded-lg flex items-center justify-center">
              <span className="text-white text-xs">🎂</span>
            </div>
            <span className="font-semibold text-gray-900 dark:text-white tracking-wider">
              Frequency
            </span>
          </div>
          <div className="text-sm text-gray-600 dark:text-gray-400 text-center md:text-right">
            © 2026 Frequency. All Rights Reserved to <a href="mailto:y.yashbisht2020@gmail.com" className="text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300 font-medium transition-colors">y.yashbisht2020@gmail.com</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
