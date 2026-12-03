import { useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { API } from "../api";
import usePageTitle from "../usePageTitle";
import { LogoMark } from "./LandingPage";

export default function SignupPage({ onLogin }) {
  usePageTitle("Create an account");
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm]   = useState("");
  const [error, setError]       = useState(null);
  const [loading, setLoading]   = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await axios.post(`${API}/api/v1/auth/signup`, { email, password });
      onLogin(res.data.access_token, res.data.user, res.data.refresh_token);
    } catch (err) {
      if (err.response?.status === 409) {
        setError("An account with that email already exists.");
      } else if (err.response?.status === 400) {
        setError(err.response.data?.detail ?? "Invalid request.");
      } else {
        setError("Could not reach the server. Is the backend running?");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-backdrop">
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="login-logo">
          <LogoMark />
          <span className="logo-text">VIGIL</span>
        </div>
        <p className="login-sub">Create your analyst account</p>

        <div className="login-field">
          <label className="login-label" htmlFor="signup-email">Email</label>
          <input
            id="signup-email"
          className="login-input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
          />
        </div>

        <div className="login-field">
          <label className="login-label" htmlFor="signup-password">Password</label>
          <input
            id="signup-password"
          className="login-input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
          />
        </div>

        <div className="login-field">
          <label className="login-label" htmlFor="signup-confirm">Confirm Password</label>
          <input
            id="signup-confirm"
          className="login-input"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
            required
          />
        </div>

        {error && <div className="login-error">{error}</div>}

        <button className="login-btn" type="submit" disabled={loading}>
          {loading ? "Creating account…" : "Create account"}
        </button>

        <p style={{ textAlign: "center", fontSize: "var(--fs-sm)", color: "var(--muted)", marginTop: "var(--space-4)" }}>
          Already have an account?{" "}
          <Link to="/login" style={{ color: "var(--accent)", textDecoration: "none" }}>
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
