import { useEffect, useState } from "react";
import AuthProvider from "./auth/AuthProvider";
import { useAuth } from "./auth/useAuth";
import Login from "./components/Login";
import Dashboard from "./components/Dashboard";

function Shell() {
  const { user, loading, logout } = useAuth();
  const [darkMode, setDarkMode] = useState(localStorage.getItem("opsflow-theme") === "dark");

  useEffect(() => {
    document.body.classList.toggle("dark", darkMode);
    localStorage.setItem("opsflow-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  if (loading) return <div className="loading-screen">Loading OpsFlow...</div>;
  if (!user) return <Login />;

  return (
    <Dashboard
      user={user}
      onLogout={logout}
      darkMode={darkMode}
      onToggleTheme={() => setDarkMode((value) => !value)}
    />
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
