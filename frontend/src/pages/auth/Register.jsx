import { useState } from "react";
import { Link } from "react-router-dom";

import { registerUser } from "../../services/authService";
import { useAuth } from "../../context/AuthContext";

import {
  Leaf,
  ArrowLeft,
  ArrowRight,
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Sprout,
  ShoppingBasket,
  CheckCircle2,
} from "lucide-react";

import "../../styles/auth.css";

export default function Register() {
  const { refreshProfile } = useAuth();

  const [role, setRole] = useState("grower");

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] =
    useState(false);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData((previous) => ({
      ...previous,
      [e.target.name]: e.target.value,
    }));

    setError("");
    setMessage("");
  };

  const handleSubmit = async (e) => {

    e.preventDefault();

    if (loading) return;

    setError("");
    setMessage("");

    const {
        name,
        email,
        password,
        confirmPassword
    } = formData;
    

    // 1. Required fields validation

    if (
        !name.trim() ||
        !email.trim() ||
        !password ||
        !confirmPassword
    ) {
        setError("Please complete all fields.");
        return;
    }


    // 2. Password length validation

    if (password.length < 8) {
        setError(
            "Password must contain at least 8 characters."
        );
        return;
    }


    // 3. Confirm password validation

    if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
    }


    // 4. Role validation

    if (!["grower", "consumer"].includes(role)) {
        setError("Please select a valid account type.");
        return;
    }


    // 5. Start registration

    try {

        setLoading(true);

        const response = await registerUser(
            name.trim(),
            email.trim(),
            password,
            role
        );
        await refreshProfile();
        setMessage(response.message);

    } catch (err) {

        const detail = err.response?.data?.detail;

        if (err.code === "auth/email-already-in-use") {

            setError(
                "This email is already registered. Please sign in."
            );

        } else if (err.code === "auth/invalid-email") {

            setError("Please enter a valid email address.");

        } else if (err.code === "auth/weak-password") {

            setError("Please choose a stronger password.");

        } else if (err.code === "auth/network-request-failed") {

            setError("Network error. Please try again.");

        } else if (typeof detail === "string") {

            setError(detail);

        } else if (err.response?.status === 422) {

            setError("Please check your registration details.");

        } else {

            setError(
                "Registration failed. Please try again."
            );

        }

    } finally {

        setLoading(false);

    }

};

  return (
    <main className="auth-page register-page">

      {/* LEFT IMAGE PANEL */}

      <section className="auth-visual">

        <div className="auth-visual-overlay" />

        <Link to="/" className="auth-brand">
          <Leaf size={32} strokeWidth={1.5} />
          <span>GREENNOVA</span>
        </Link>

        <div className="auth-visual-content">

          <span className="auth-eyebrow">
            A NEW BEGINNING
          </span>

          <h1>
            A greener tomorrow
            <br />
            starts with you.
          </h1>

          <p>
            Grow something meaningful. Discover fresh
            possibilities and become part of a more
            sustainable community.
          </p>

        </div>

        <div className="auth-visual-footer">
          SMALL SPACES. GREENER LIVING.
        </div>

      </section>

      {/* RIGHT REGISTRATION PANEL */}

      <section className="auth-form-section">

        <Link to="/" className="auth-back">
          <ArrowLeft size={18} />
          Back to home
        </Link>

        <div className="auth-form-wrapper">

          <span className="auth-form-eyebrow">
            BECOME PART OF THE CHANGE
          </span>

          <h2>Let's grow together.</h2>

          <p className="auth-description">
            Create your account and begin your journey.
          </p>

          <form
            className="auth-form"
            onSubmit={handleSubmit}
          >

            {/* ROLE SELECTION */}

            <fieldset className="role-selection">

              <legend>I want to join as</legend>

              <div className="role-grid">

                {/* GROWER */}

                <button
                  type="button"
                  className={`role-card ${
                    role === "grower" ? "selected" : ""
                  }`}
                  aria-pressed={role === "grower"}
                  onClick={() => {
                    setRole("grower");
                    setMessage("");
                  }}
                >

                  {role === "grower" && (
                    <CheckCircle2
                      size={18}
                      className="role-check"
                    />
                  )}

                  <Sprout size={30} strokeWidth={1.5} />

                  <h3>Grower</h3>

                  <p>Grow my own food</p>

                </button>

                {/* CONSUMER */}

                <button
                  type="button"
                  className={`role-card ${
                    role === "consumer" ? "selected" : ""
                  }`}
                  aria-pressed={role === "consumer"}
                  onClick={() => {
                    setRole("consumer");
                    setMessage("");
                  }}
                >

                  {role === "consumer" && (
                    <CheckCircle2
                      size={18}
                      className="role-check"
                    />
                  )}

                  <ShoppingBasket
                    size={30}
                    strokeWidth={1.5}
                  />

                  <h3>Consumer</h3>

                  <p>Discover local produce</p>

                </button>

              </div>

            </fieldset>

            {/* FULL NAME */}

            <div className="auth-field">

              <label htmlFor="name">Full name</label>

              <div className="auth-input-wrapper">

                <User size={19} />

                <input
                  id="name"
                  name="name"
                  type="text"
                  placeholder="Enter your full name"
                  value={formData.name}
                  onChange={handleChange}
                  autoComplete="name"
                  required
                />

              </div>

            </div>

            {/* EMAIL */}

            <div className="auth-field">

              <label htmlFor="email">
                Email address
              </label>

              <div className="auth-input-wrapper">

                <Mail size={19} />

                <input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="you@example.com"
                  value={formData.email}
                  onChange={handleChange}
                  autoComplete="email"
                  required
                />

              </div>

            </div>

            {/* PASSWORD */}

            <div className="auth-field">

              <label htmlFor="password">Password</label>

              <div className="auth-input-wrapper">

                <Lock size={19} />

                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Create a password"
                  value={formData.password}
                  onChange={handleChange}
                  autoComplete="new-password"
                  minLength={8}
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

              <small className="password-hint">
                Use at least 8 characters.
              </small>

            </div>

            {/* CONFIRM PASSWORD */}

            <div className="auth-field">

              <label htmlFor="confirmPassword">
                Confirm password
              </label>

              <div className="auth-input-wrapper">

                <Lock size={19} />

                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={
                    showConfirmPassword
                      ? "text"
                      : "password"
                  }
                  placeholder="Repeat your password"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  autoComplete="new-password"
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirmation password"
                      : "Show confirmation password"
                  }
                  onClick={() =>
                    setShowConfirmPassword(
                      !showConfirmPassword
                    )
                  }
                >
                  {showConfirmPassword ? (
                    <EyeOff size={19} />
                  ) : (
                    <Eye size={19} />
                  )}
                </button>

              </div>

            </div>

            {/* FORM MESSAGES */}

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

            {/* REGISTER BUTTON */}

            <button
    type="submit"
    className="auth-submit"
    disabled={loading}
>
    {loading ? "Creating account..." : "Create my account"}

    {!loading && <ArrowRight size={19} />}
</button>

          </form>

          <div className="auth-switch">

            Already have an account?

            <Link to="/login">Sign in</Link>

          </div>

        </div>

        <footer className="auth-footer">
          © {new Date().getFullYear()} GreenNova.
          All rights reserved.
        </footer>

      </section>

    </main>
  );
}