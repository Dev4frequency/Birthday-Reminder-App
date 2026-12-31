import { useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Loader2, Gift } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { verifyEmail } from "../services/authService.js";
import { useAuth } from "../context/useAuth.js";

/**
 * Where the link in the confirmation email lands.
 *
 * Without this page that link went nowhere: the catch-all route redirected it
 * to `/signup`, so nobody could confirm an address — and since the reminder
 * job only mails confirmed addresses, nobody could receive a reminder either.
 * A feature that is only half-built on the server is not half-working, it is
 * broken.
 *
 * Deliberately **not** wrapped in `PublicRoute`, for the same reason
 * `/reset-password` isn't: the link is usually opened on whichever device has
 * the inbox, which may well be one that is already signed in, and bouncing it
 * to `/home` would silently throw the token away.
 */
const VerifyEmailPage = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();

  const [state, setState] = useState("working");
  const [message, setMessage] = useState("");

  /**
   * The token is single use, so this must fire exactly once.
   *
   * React 18's StrictMode mounts, unmounts and remounts in development, so a
   * plain effect sends the request twice and the second attempt reports
   * "invalid or expired" over a success that already happened. This ref
   * survives that remount and is what makes the call idempotent.
   *
   * There is deliberately **no** `cancelled` flag paired with it, and the
   * combination is why: the first run's cleanup would set `cancelled`, its own
   * result would then discard itself, and the second run would return early on
   * the ref — so the request succeeded, the account was verified, and the page
   * sat on "Confirming your email…" forever. Setting state after unmount is a
   * no-op in React 18, which is a far smaller problem than never setting it.
   */
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    (async () => {
      try {
        const result = await verifyEmail(token);
        setState("done");
        setMessage(result.message ?? "Your email address is confirmed.");
        // The signed-in profile still says unverified; refresh it so the
        // prompt in Settings disappears immediately.
        await refreshUser();
      } catch (error) {
        setState("failed");
        setMessage(error.message);
      }
    })();
  }, [token, refreshUser]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 px-4">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2 mb-6">
          <div className="w-9 h-9 bg-primary-600 rounded-lg flex items-center justify-center">
            <Gift aria-hidden="true" className="w-5 h-5 text-white" />
          </div>
          <span className="text-xl font-semibold text-gray-900 dark:text-white">
            Frequency
          </span>
        </div>

        <div className="bg-white dark:bg-surface-800 p-8 rounded-xl shadow-lg border border-gray-200 dark:border-surface-700 text-center">
          {state === "working" && (
            <div role="status">
              <Loader2
                aria-hidden="true"
                className="w-8 h-8 text-primary-600 animate-spin mx-auto mb-4 motion-reduce:animate-none"
              />
              <h1 className="text-lg font-semibold text-gray-900 dark:text-white">
                Confirming your email…
              </h1>
            </div>
          )}

          {state === "done" && (
            <div role="status">
              <CheckCircle2
                aria-hidden="true"
                className="w-10 h-10 text-green-600 dark:text-green-400 mx-auto mb-4"
              />
              <h1 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                You're all set
              </h1>
              <p className="text-gray-600 dark:text-gray-400 mb-6">{message}</p>
              <button
                type="button"
                onClick={() => navigate("/home", { replace: true })}
                className="w-full px-4 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
              >
                Go to my birthdays
              </button>
            </div>
          )}

          {state === "failed" && (
            <div role="alert">
              <AlertCircle
                aria-hidden="true"
                className="w-10 h-10 text-danger-600 dark:text-danger-400 mx-auto mb-4"
              />
              <h1 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                That link didn't work
              </h1>
              <p className="text-gray-600 dark:text-gray-400 mb-6">{message}</p>
              {/* The way out is to sign in and ask for a new one — which is
                  the only thing that can issue a fresh token. Saying so beats
                  a dead end. */}
              <Link
                to="/login"
                className="block w-full px-4 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium transition-colors text-center"
              >
                Sign in to get a new link
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default VerifyEmailPage;
