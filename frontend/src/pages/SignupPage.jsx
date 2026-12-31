import { useState } from "react";
import {
  User,
  Mail,
  Calendar,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  UserPlus,
} from "lucide-react";
import { GoogleLogin } from "@react-oauth/google";
import { isGoogleAuthEnabled } from "../config/auth";
import { useAuth } from "../context/useAuth.js";
import API from "../services/api";
import Loading from "../components/Loading";
import { browserTimeZone } from "../utils/timezone.js";
import { Link, useNavigate } from "react-router-dom";

const MIN_PASSWORD_LENGTH = 8;

const SignupPage = () => {
  const navigate = useNavigate();
  const { refreshUser } = useAuth();

  const [formData, setFormData] = useState({
    name: "",
    dob: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");

  // Today, so the date input can't offer a future birthday.
  const today = new Date().toISOString().split("T")[0];

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (error) setError("");
  };

  const completeLogin = async (token) => {
    localStorage.setItem("token", token);
    await refreshUser();
    navigate("/home", { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (formData.password.length < MIN_PASSWORD_LENGTH) {
      return setError(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
      );
    }

    if (formData.password !== formData.confirmPassword) {
      return setError("Passwords do not match.");
    }

    try {
      setSubmitting(true);
      const res = await API.post("/users/signup", {
        name: formData.name,
        dob: formData.dob,
        email: formData.email,
        password: formData.password,
        timeZone: browserTimeZone(),
      });
      await completeLogin(res.data.token);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          "Could not create your account. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSuccess = async (response) => {
    setError("");
    try {
      setGoogleLoading(true);
      const res = await API.post("/users/google-login", {
        credential: response.credential,
        timeZone: browserTimeZone(),
      });
      await completeLogin(res.data.token);
    } catch (err) {
      setError(
        err?.response?.data?.message || "Google sign-in failed. Please try again."
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  if (googleLoading) return <Loading />;

  const inputClass =
    "w-full pl-10 pr-4 py-3 border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 rounded-lg focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 transition-colors text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400";

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gray-50 dark:bg-gray-900">
      <div className="max-w-md w-full space-y-6">
        <div className="bg-white dark:bg-surface-800 p-8 rounded-xl shadow-lg border border-gray-200 dark:border-surface-700 space-y-6">
          {/* Heading */}
          <div className="text-center space-y-2">
            <h1 className="text-3xl font-bold text-primary-600 dark:text-primary-400">
              Frequency
            </h1>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
              Create your account 🎂
            </h2>
            <p className="text-gray-600 dark:text-gray-400">
              Start tracking the birthdays that matter
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleSubmit}>
            {/* Name */}
            <div className="space-y-2">
              <label
                htmlFor="name"
                className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                <User className="w-4 h-4 text-primary-500" />
                <span>Full Name</span>
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 transform -transurface-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="name"
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="Enter your full name"
                  autoComplete="name"
                  className={inputClass}
                  required
                />
              </div>
            </div>

            {/* Date of Birth */}
            <div className="space-y-2">
              <label
                htmlFor="dob"
                className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                <Calendar className="w-4 h-4 text-primary-500" />
                <span>Date of Birth</span>
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 transform -transurface-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="dob"
                  type="date"
                  name="dob"
                  value={formData.dob}
                  onChange={handleChange}
                  max={today}
                  className={inputClass}
                  required
                />
              </div>
            </div>

            {/* Email */}
            <div className="space-y-2">
              <label
                htmlFor="email"
                className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                <Mail className="w-4 h-4 text-primary-500" />
                <span>Email Address</span>
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 transform -transurface-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="email"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className={inputClass}
                  required
                />
              </div>
            </div>

            {/* Password */}
            <div className="space-y-2">
              <label
                htmlFor="password"
                className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                <Lock className="w-4 h-4 text-primary-500" />
                <span>Password</span>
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
                  minLength={MIN_PASSWORD_LENGTH}
                  className={`${inputClass} pr-10`}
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

            {/* Confirm Password */}
            <div className="space-y-2">
              <label
                htmlFor="confirmPassword"
                className="flex items-center space-x-2 text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                <Lock className="w-4 h-4 text-primary-500" />
                <span>Confirm Password</span>
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -transurface-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  className={inputClass}
                  required
                />
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div
                role="alert"
                className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 flex items-start gap-3"
              >
                <AlertCircle className="w-5 h-5 text-red-500 dark:text-red-400 mt-0.5 flex-shrink-0" />
                <p className="text-red-800 dark:text-red-200 font-medium">
                  {error}
                </p>
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 bg-primary-600 hover:bg-primary-700 disabled:bg-gray-400 text-white font-medium rounded-lg shadow-sm hover:shadow-md disabled:shadow-sm transition-all disabled:cursor-not-allowed flex items-center justify-center space-x-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating Account...</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>Create Account</span>
                </>
              )}
            </button>
          </form>

          {isGoogleAuthEnabled && (
            <>
              {/* Divider */}
              <div className="my-6 relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-200 dark:border-gray-600"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-3 bg-white dark:bg-surface-800 text-gray-500 dark:text-gray-400">
                    or continue with
                  </span>
                </div>
              </div>

              {/* Google */}
              <div className="flex justify-center">
                <GoogleLogin
                  onSuccess={handleGoogleSuccess}
                  onError={() =>
                    setError("Google sign-in failed. Please try again.")
                  }
                  theme="outline"
                  size="large"
                  width="300"
                  logo_alignment="left"
                />
              </div>
            </>
          )}

          {/* Switch to Login */}
          <div className="text-center pt-4 border-t border-gray-100 dark:border-gray-700">
            <span className="text-gray-600 dark:text-gray-400">
              Already have an account?{" "}
            </span>
            <Link
              to="/login"
              className="text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 font-medium transition-colors hover:underline"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SignupPage;
