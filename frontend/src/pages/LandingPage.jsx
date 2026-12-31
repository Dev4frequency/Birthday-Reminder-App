import { Sparkles, Calendar, Bell, Shield, ArrowRight, Gift } from "lucide-react";
import { Link } from "react-router-dom";

/* Every call to action here was `<a href="/signup"><button>…</button></a>`: a
   button nested inside a link, which is invalid HTML and leaves assistive tech
   announcing two overlapping controls for one target. Each is now a single
   `Link` carrying the button's own classes, which also stops the full-page
   reload these plain `href`s caused on an internal route. */

const LandingPage = () => {
  return (
    <div className="space-container min-h-screen text-gray-100 font-sans relative overflow-hidden">
      {/* Background Star Fields & Grid */}
      <div className="stars-layer-1"></div>
      <div className="stars-layer-2"></div>
      <div className="cosmic-grid"></div>

      {/* Floating Nebula Elements */}
      <div className="absolute top-[10%] left-[5%] w-[450px] h-[450px] bg-primary-700/10 rounded-full filter blur-[120px] pointer-events-none animate-[float-nebula_20s_infinite_ease-in-out]"></div>
      <div className="absolute top-[35%] right-[10%] w-[550px] h-[550px] bg-blue-600/10 rounded-full filter blur-[140px] pointer-events-none animate-[float-nebula_25s_infinite_ease-in-out_reverse]"></div>
      <div className="absolute bottom-[15%] left-[15%] w-[400px] h-[400px] bg-pink-600/5 rounded-full filter blur-[110px] pointer-events-none animate-[float-nebula_18s_infinite_ease-in-out]"></div>

      {/* Navigation */}
      <nav className="bg-black/35 backdrop-blur-xl border-b border-white/10 sticky top-0 z-50 transition-all duration-300">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 bg-gradient-to-tr from-primary-600 to-blue-500 rounded-xl flex items-center justify-center shadow-[0_0_15px_rgba(139,92,246,0.5)]">
                <Gift className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-bold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-white via-primary-200 to-blue-300 text-neon-glow">
                Frequency
              </span>
            </div>
            <div className="flex items-center space-x-4">
              <Link to="/login" className="text-sm font-medium text-gray-300 hover:text-white transition-colors duration-200">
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
          <div className="mb-6 inline-flex items-center space-x-2 px-3 py-1 bg-white/5 border border-white/10 rounded-full backdrop-blur-md">
            <Sparkles className="w-4 h-4 text-primary-400 animate-pulse" />
            <span className="text-xs font-semibold text-primary-300 tracking-wide uppercase">Introducing Frequency 2.0</span>
          </div>

          <h1 className="text-4xl md:text-7xl font-extrabold leading-tight text-white mb-6 tracking-tight">
            Celebrate Every
            <span className="block mt-2 text-transparent bg-clip-text bg-gradient-to-r from-primary-400 via-pink-400 to-blue-400 text-neon-glow">
              Birthday, Every Time
            </span>
          </h1>

          <p className="text-lg md:text-xl text-gray-400 mb-10 max-w-2xl mx-auto leading-relaxed">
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
      <section className="py-24 px-4 relative z-10 border-t border-white/5 bg-black/20">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-extrabold text-white mb-4 tracking-tight">
              A Simple Way to Show You Care ❤️
            </h2>
            <p className="text-gray-400 max-w-xl mx-auto text-base md:text-lg">
              Frequency is packed with state-of-the-art features that make keeping up with important days effortless.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {/* Feature 1 */}
            <div className="space-card p-8 rounded-2xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-primary-500 to-transparent"></div>
              <div className="w-12 h-12 bg-primary-500/10 rounded-xl border border-primary-500/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
                <Bell className="w-6 h-6 text-primary-400" />
              </div>
              <h3 className="text-xl font-bold text-white mb-3">
                Smart Email Alerts
              </h3>
              <p className="text-gray-400 text-sm leading-relaxed">
                Receive scheduled automated notifications directly in your inbox prior to the special day so you have time to prepare.
              </p>
            </div>

            {/* Feature 2 */}
            <div className="space-card p-8 rounded-2xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-pink-500 to-transparent"></div>
              <div className="w-12 h-12 bg-pink-500/10 rounded-xl border border-pink-500/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
                <Calendar className="w-6 h-6 text-pink-400" />
              </div>
              <h3 className="text-xl font-bold text-white mb-3">
                Cosmic Timeline
              </h3>
              <p className="text-gray-400 text-sm leading-relaxed">
                Sort, search, and categorize birthdays by month or upcoming order with clean modern layouts and responsive design.
              </p>
            </div>

            {/* Feature 3 */}
            <div className="space-card p-8 rounded-2xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-blue-500 to-transparent"></div>
              <div className="w-12 h-12 bg-blue-500/10 rounded-xl border border-blue-500/20 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
                <Shield className="w-6 h-6 text-blue-400" />
              </div>
              <h3 className="text-xl font-bold text-white mb-3">
                Encrypted & Secure
              </h3>
              <p className="text-gray-400 text-sm leading-relaxed">
                Your data is strictly yours. Secure JWT-based authentications and top-level privacy ensure your list remains fully private.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 px-4 text-center relative z-10 border-t border-white/5 bg-gradient-to-b from-transparent to-primary-950/20">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl md:text-5xl font-extrabold text-white mb-4 tracking-tight">
            Ready to Celebrate in the Cosmos?
          </h2>
          <p className="text-primary-200/70 mb-10 text-base md:text-lg max-w-lg mx-auto leading-relaxed">
            Join now and set up your list of upcoming birthdays in under two minutes.
          </p>
          {/* `inline-block` only because an `<a>` is inline by default and a
              `<button>` is not: without it the vertical padding would stop
              affecting the line box and the pill would collapse. */}
          <Link to="/signup" className="inline-block px-8 py-4 bg-white text-primary-950 hover:bg-primary-50 rounded-xl font-bold shadow-[0_0_30px_rgba(255,255,255,0.15)] hover:shadow-[0_0_40px_rgba(255,255,255,0.25)] hover:scale-[1.02] transform transition-all duration-300">
            Get Started for Free
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-4 border-t border-white/10 bg-black/45 backdrop-blur-xl relative z-10">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-center space-y-6 md:space-y-0">
          <div className="flex items-center space-x-3">
            <div className="w-7 h-7 bg-primary-600 rounded-lg flex items-center justify-center">
              <span className="text-white text-xs">🎂</span>
            </div>
            <span className="font-semibold text-white tracking-wider">
              Frequency
            </span>
          </div>
          <div className="text-sm text-gray-400 text-center md:text-right">
            © 2026 Frequency. All Rights Reserved to <a href="mailto:y.yashbisht2020@gmail.com" className="text-primary-400 hover:text-primary-300 font-medium transition-colors">y.yashbisht2020@gmail.com</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
