import { useState } from "react";
import { Link,useNavigate } from "react-router-dom";
import {
  Leaf,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  Lock,
} from "lucide-react";
import { getDashboardRoute } from "../../utils/roleRoutes";
import { useAuth } from "../../context/AuthContext";
import { loginUser } from "../../services/authService";

import "../../styles/auth.css";

export default function Login() {
  const { refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  

  const handleSubmit = async (e) => {
  e.preventDefault();

  if (loading) return;

  setError("");
  setMessage("");

  if (!email.trim() || !password) {
    setError("Please fill in all fields.");
    return;
  }

  setLoading(true);

  try {

    const response = await loginUser(
      email.trim(),
      password
    );
    await refreshProfile();

    setMessage(response.message || "Login successful!");
    const role = response.user.role;
    const dashboardRoute = getDashboardRoute(role);
    navigate(dashboardRoute, { replace: true });


  } catch (err) {

    if (
      err.code === "auth/invalid-credential" ||
      err.code === "auth/wrong-password" ||
      err.code === "auth/user-not-found"
    ) {
      setError("Invalid email or password.");

    } else if (err.code === "auth/invalid-email") {
      setError("Please enter a valid email address.");

    } else if (err.code === "auth/too-many-requests") {
      setError("Too many attempts. Please try again later.");

    } else if (err.code === "auth/network-request-failed") {
      setError("Network error. Check your internet connection.");

    } else if (typeof err.response?.data?.detail === "string") {
      setError(err.response.data.detail);

    } else {
      setError("Login failed. Please try again.");
    }

  } finally {

    setLoading(false);

  }
};

  return (
    <main className="auth-page">

      {/* LEFT SIDE - IMAGE */}

      <section className="auth-visual">

        <div className="auth-visual-overlay" />

        <Link to="/" className="auth-brand">
          <Leaf size={32} strokeWidth={1.5} />
          <span>GREENNOVA</span>
        </Link>

        <div className="auth-visual-content">

          <span className="auth-eyebrow">
            GROW WITH PURPOSE
          </span>

          <h1>
            Good things grow
            <br />
            close to home.
          </h1>

          <p>
            A greener lifestyle begins with the space
            you already have.
          </p>

        </div>

        <div className="auth-visual-footer">
          SMALL SPACES. GREENER LIVING.
        </div>

      </section>

      {/* RIGHT SIDE - LOGIN FORM */}

      <section className="auth-form-section">

        <Link to="/" className="auth-back">
          <ArrowLeft size={18} />
          Back to home
        </Link>

        <div className="auth-form-wrapper">

          <span className="auth-form-eyebrow">
            YOUR GROWING JOURNEY
          </span>

          <h2>Welcome back.</h2>

          <p className="auth-description">
            Sign in to continue your growing journey.
          </p>

          <form
            className="auth-form"
            onSubmit={handleSubmit}
          >

            {/* EMAIL */}

            <div className="auth-field">

              <label htmlFor="email">
                Email address
              </label>

              <div className="auth-input-wrapper">

                <Mail size={19} />

                <input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />

              </div>

            </div>

            {/* PASSWORD */}

            <div className="auth-field">

              <label htmlFor="password">
                Password
              </label>

              <div className="auth-input-wrapper">

                <Lock size={19} />

                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) =>
                    setPassword(e.target.value)
                  }
                  autoComplete="current-password"
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                  onClick={() =>
                    setShowPassword(!showPassword)
                  }
                >
                  {showPassword ? (
                    <EyeOff size={19} />
                  ) : (
                    <Eye size={19} />
                  )}
                </button>

              </div>

            </div>

            {/* FORGOT PASSWORD */}

            <div className="auth-options">

              <Link to="/forgot-password">
                Forgot password?
              </Link>

            </div>

            {/* ERROR MESSAGE */}

            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}

            {message && (
              <div className="auth-message" role="status">
                {message}
              </div>
            )}

            {/* SUBMIT BUTTON */}

            <button
  type="submit"
  className="auth-submit"
  disabled={loading}
>
  {loading ? "Signing in..." : "Sign in"}

  {!loading && <ArrowRight size={19} />}
</button>

          </form>

          <div className="auth-divider">
            <span />
            <p>New to GreenNova?</p>
            <span />
          </div>

          <Link
            to="/register"
            className="auth-register-button"
          >
            Create an account
          </Link>

        </div>

        <footer className="auth-footer">
          © {new Date().getFullYear()} GreenNova.
          All rights reserved.
        </footer>

      </section>

    </main>
  );
}