import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useAuth } from "../auth/useAuth";

function formatCountdown(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function Login() {
  const { login, register, notice } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lockSeconds, setLockSeconds] = useState(0);

  // Count down the server-side lockout so the user knows when to try again.
  useEffect(() => {
    if (lockSeconds <= 0) return undefined;
    const timer = setTimeout(() => setLockSeconds((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [lockSeconds]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!email || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setLoading(true);
    try {
      if (isLogin) await login(email, password);
      else await register(email, password);
      toast.success(isLogin ? "Signed in." : "Account created.");
    } catch (err) {
      if (err.status === 423) {
        setLockSeconds(Math.ceil(err.data?.retryAfterSeconds || 120));
      } else if (err.status === 401 && typeof err.data?.attemptsRemaining === "number") {
        const left = err.data.attemptsRemaining;
        setError(
          `${err.message}. ${left} ${left === 1 ? "attempt" : "attempts"} left before a temporary lock.`
        );
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const locked = lockSeconds > 0;

  return (
    <div className="auth-container">
      <form className="auth-card" onSubmit={handleSubmit} noValidate>
        <h1>OpsFlow</h1>
        <p>{isLogin ? "Sign in to your account" : "Create your account"}</p>

        {notice && <div className="auth-notice">{notice}</div>}

        <input
          type="email"
          placeholder="Email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <input
          type="password"
          placeholder="Password"
          autoComplete={isLogin ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {!isLogin && <span className="auth-hint">Use at least 8 characters.</span>}

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
        {locked && (
          <div className="auth-error" role="status">
            Too many failed attempts. Try again in {formatCountdown(lockSeconds)}.
          </div>
        )}

        <div className="auth-buttons">
          <button type="submit" disabled={loading || locked}>
            {loading ? "Please wait..." : isLogin ? "Sign in" : "Sign up"}
          </button>

          <button
            type="button"
            className="secondary-btn"
            onClick={() => {
              setIsLogin(!isLogin);
              setError("");
            }}
          >
            {isLogin ? "Need an account? Sign up" : "Have an account? Sign in"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default Login;
