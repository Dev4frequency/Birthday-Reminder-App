import { useState } from "react";
import {
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  Gift,
  Cake,
  ArrowLeft,
  KeyRound,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { resetPassword } from "../services/authService.js";
import { useAuth } from "../context/useAuth.js";

const MIN_PASSWORD_LENGTH = 8;

const ResetPasswordPage = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const { refreshUser } = useAuth();

  const [formData, setFormData] = useState({ password: "", confirm: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (error) setError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (formData.password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    if (formData.password !== formData.confirm) {
      setError("Those passwords don't match.");
      return;
    }

    try {
      setSubmitting(true);
      const data = await resetPassword(token, formData.password);

      // The server signs the user in as part of a successful reset, so there's
      // no need to send them back through the login form.
      localStorage.setItem("token", data.token);
      await refreshUser();
      navigate("/home", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gray-50 dark:bg-gray-900">
      <div className="max-w-md w-full space-y-6">
        <div className="bg-white dark:bg-surface-800 p-8 rounded-xl shadow-lg border border-gray-200 dark:border-surface-700">
          {/* Logo Section */}
          <div className="text-center mb-8">
            <div className="relative mx-auto mb-6">
              <div className="w-16 h-16 bg-primary-600 rounded-xl flex items-center justify-center shadow-md mx-auto">
                <Gift className="w-8 h-8 text-white" />
              </div>
              <div className="absolute -top-1 -right-1 w-6 h-6 bg-yellow-400 rounded-full flex items-center justify-center shadow-sm">
                <Cake className="w-3 h-3 text-white" />
              </div>
            </div>

            <div className="space-y-2">
              <h1 className="text-3xl font-bold text-primary-600 dark:text-primary-400">
                Frequency
              </h1>
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                Choose a new password
              </h2>
              <p className="text-gray-600 dark:text-gray-400">
                You'll be signed in straight away
              </p>
            </div>
          </div>

          <form className="space-y-5" onSubmit={handleSubmit}>
            {/* New password */}
            <div className="space-y-2">
              <label
                htmlFor="password"
                className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                <Lock className="w-4 h-4 text-primary-500" />
                <span>New Password</span>
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -transurface-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                  autoComplete="new-password"
                  className="w-full pl-10 pr-10 py-3 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-colors text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 transform -transurface-y-1/2 p-1 hover:bg-gray-100 dark:hover:bg-gray-600 rounded transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4 text-gray-400" />
                  ) : (
                    <Eye className="w-4 h-4 text-gray-400" />
                  )}
                </button>
              </div>
            </div>

            {/* Confirm password */}
            <div className="space-y-2">
              <label
                htmlFor="confirm"
                className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                <Lock className="w-4 h-4 text-primary-500" />
                <span>Confirm New Password</span>
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -transurface-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="confirm"
                  type={showPassword ? "text" : "password"}
                  name="confirm"
                  value={formData.confirm}
                  onChange={handleChange}
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-colors text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400"
                  required
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4"
              >
                <div className="flex items-start space-x-3">
                  <div className="w-6 h-6 bg-red-100 dark:bg-red-800 rounded-full flex items-center justify-center flex-shrink-0">
                    <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
                  </div>
                  <p className="text-red-800 dark:text-red-200 font-medium flex-1">
                    {error}
                  </p>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-400 text-white font-medium rounded-lg shadow-sm hover:shadow-md disabled:shadow-sm transition-all disabled:cursor-not-allowed flex items-center justify-center space-x-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>Set New Password</span>
                </>
              )}
            </button>
          </form>

          <div className="text-center mt-6 p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
            <Link
              to="/forgot-password"
              className="inline-flex items-center space-x-2 text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 font-medium transition-colors hover:underline"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Request a new link</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
