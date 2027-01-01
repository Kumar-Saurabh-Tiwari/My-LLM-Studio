import { FormEvent, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { api, setApiTransportKey } from "../api";
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";

export type AuthUser = { id: string; name: string; email: string; avatar?: string };

export default function Auth({ mode, onAuthenticated }: { mode: "login" | "register"; onAuthenticated: (user: AuthUser) => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await api<{ user: AuthUser; transportKey: string }>(`/auth/${mode === "login" ? "login" : "register"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "login" ? { email, password } : { name, email, password })
      });
      if (result.transportKey) setApiTransportKey(result.transportKey);
      onAuthenticated(result.user);
      const intended = (location.state as { from?: string } | null)?.from || "/chat";
      navigate(intended, { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-mark">LA</div>
        <p>LocalAI Studio</p>
        <h1>{mode === "login" ? "Welcome back" : "Create your workspace"}</h1>
        {mode === "register" && <label><UserRound size={16}/><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display name" required /></label>}
        <label><Mail size={16}/><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required /></label>
        <label><LockKeyhole size={16}/><input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" minLength={8} required /><button type="button" className="password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={loading}>{loading ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}</button>
        <button type="button" className="auth-switch" onClick={() => navigate(mode === "login" ? "/register" : "/login")}>{mode === "login" ? "Create an account" : "Already have an account?"}</button>
      </form>
    </main>
  );
}
