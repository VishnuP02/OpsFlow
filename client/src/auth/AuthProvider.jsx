import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, getToken, setToken, setUnauthorizedHandler } from "../api";
import { AuthContext } from "./authContext";
import SessionTimeoutModal from "../components/SessionTimeoutModal";

// Inactivity policy. The env overrides exist so the timeout can be demonstrated
// without waiting ten minutes.
const IDLE_TIMEOUT_MS = Number(import.meta.env.VITE_IDLE_TIMEOUT_MS) || 10 * 60 * 1000;
const WARNING_MS = Number(import.meta.env.VITE_IDLE_WARNING_MS) || 60 * 1000;
const REFRESH_MS = 10 * 60 * 1000;
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [notice, setNotice] = useState("");

  // Set to "now" whenever a session starts; 0 until then.
  const lastActivity = useRef(0);
  const warningShown = useRef(false);

  const clearSession = useCallback((message = "") => {
    setToken(null);
    setUser(null);
    setSecondsLeft(null);
    warningShown.current = false;
    setNotice(message);
  }, []);

  // Restore the session after a page reload.
  useEffect(() => {
    if (!getToken()) return undefined;

    let cancelled = false;
    api
      .me()
      .then(({ user: current }) => {
        if (!cancelled) setUser(current);
      })
      .catch(() => {
        if (!cancelled) clearSession();
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  // If the server rejects our token (expired, or an admin disabled the account),
  // drop back to the sign-in screen.
  useEffect(() => {
    setUnauthorizedHandler(() => clearSession("Your session has ended. Please sign in again."));
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  const login = useCallback(async (email, password) => {
    const data = await api.login(email, password);
    setToken(data.token);
    lastActivity.current = Date.now();
    warningShown.current = false;
    setNotice("");
    setUser(data.user);
  }, []);

  const register = useCallback(async (email, password) => {
    const data = await api.register(email, password);
    setToken(data.token);
    lastActivity.current = Date.now();
    warningShown.current = false;
    setNotice("");
    setUser(data.user);
  }, []);

  const logout = useCallback(
    async (message = "") => {
      try {
        if (getToken()) await api.logout();
      } catch {
        // Signing out locally must work even if the server call fails.
      }
      clearSession(typeof message === "string" ? message : "");
    },
    [clearSession]
  );

  const staySignedIn = useCallback(async () => {
    lastActivity.current = Date.now();
    warningShown.current = false;
    setSecondsLeft(null);
    try {
      const data = await api.refresh();
      setToken(data.token);
    } catch {
      // A 401 here is handled by the unauthorized handler.
    }
  }, []);

  // Idle timer: warn shortly before the limit, then sign out. Activity is ignored
  // while the warning is showing, so the user has to click "Stay signed in".
  useEffect(() => {
    if (!user) return undefined;

    lastActivity.current = Date.now();

    const onActivity = () => {
      if (!warningShown.current) lastActivity.current = Date.now();
    };
    ACTIVITY_EVENTS.forEach((name) =>
      window.addEventListener(name, onActivity, { passive: true })
    );

    const timer = setInterval(() => {
      const idle = Date.now() - lastActivity.current;

      if (idle >= IDLE_TIMEOUT_MS) {
        logout("You were signed out after a period of inactivity.");
      } else if (idle >= IDLE_TIMEOUT_MS - WARNING_MS) {
        warningShown.current = true;
        setSecondsLeft(Math.ceil((IDLE_TIMEOUT_MS - idle) / 1000));
      }
    }, 1000);

    return () => {
      clearInterval(timer);
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, onActivity));
    };
  }, [user, logout]);

  // Keep the JWT fresh while the user is active (it expires after 30 minutes).
  useEffect(() => {
    if (!user) return undefined;

    const timer = setInterval(async () => {
      try {
        const data = await api.refresh();
        setToken(data.token);
      } catch {
        // Handled by the unauthorized handler.
      }
    }, REFRESH_MS);

    return () => clearInterval(timer);
  }, [user]);

  const value = useMemo(
    () => ({ user, loading, notice, login, register, logout }),
    [user, loading, notice, login, register, logout]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {user && secondsLeft !== null && (
        <SessionTimeoutModal
          secondsLeft={secondsLeft}
          onStaySignedIn={staySignedIn}
          onLogout={() => logout()}
        />
      )}
    </AuthContext.Provider>
  );
}
