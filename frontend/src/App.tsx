import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useEffect, useState, type ReactNode } from "react";
import type { CSSProperties } from "react";
import { Bot, BookOpen, Boxes, ChartNoAxesCombined, Code2, FileScan, HardDrive, LayoutDashboard, MessageSquareText, Settings as SettingsIcon, Sparkles, WandSparkles, Workflow } from "lucide-react";
import Dashboard from "./pages/Dashboard";
import Models from "./pages/Models";
import Chat from "./pages/Chat";
import Workspaces from "./pages/Workspaces";
import Help from "./pages/Help";
import Settings from "./pages/Settings";
import PromptGenerator from "./pages/PromptGenerator";
import Storage from "./pages/Storage";
import GlobalHeader from "./components/GlobalHeader";
import JarvisAssistant from "./components/JarvisAssistant";
import Auth, { type AuthUser } from "./pages/Auth";
import { api, setApiTransportKey } from "./api";

const links = [
  ["/", "Dashboard", LayoutDashboard],
  ["/models", "Model Manager", Boxes],
  ["/chat", "AI Chat", MessageSquareText],
  ["/ocr", "OCR Scanner", FileScan],
  ["/analyze", "AI Analyzer", ChartNoAxesCombined],
  ["/code", "Code Assistant", Code2],
  ["/documents", "Document Intelligence", Bot],
  ["/storage", "Storage Explorer", HardDrive],
  ["/tools", "AI Tools", Sparkles],
  ["/prompt-generator", "Prompt Generator", WandSparkles],
  ["/agents", "AI Agents", Workflow],
  ["/help", "Help & Docs", BookOpen],
  ["/settings", "Settings", SettingsIcon]
] as const;

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  useEffect(() => {
    api<{ user: AuthUser; transportKey: string }>("/auth/me")
      .then((result) => { if (result.transportKey) setApiTransportKey(result.transportKey); setUser(result.user); })
      .catch(() => setUser(null))
      .finally(() => setAuthLoading(false));
  }, []);

  if (authLoading) return <main className="auth-loading">Loading LocalAI Studio...</main>;

  const Protected = ({ children }: { children: ReactNode }) => {
    const location = useLocation();
    if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    return <>{children}</>;
  };

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Auth mode="login" onAuthenticated={setUser} />} />
        <Route path="/register" element={<Auth mode="register" onAuthenticated={setUser} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <div className="app-shell">
      <aside>
        <div className="brand"><span>LA</span><b>LocalAI Studio</b></div>
        <nav>{links.map(([to, label, Icon], index) => (
          <NavLink key={to} to={to} end={to === "/"} style={{ "--icon-delay": `${-(index * 0.37)}s` } as CSSProperties}>
            <span className="nav-icon"><Icon size={18} /></span><span>{label}</span>
          </NavLink>
        ))}</nav>
      </aside>
      <main>
        <GlobalHeader user={user} />
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/models" element={<Models />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/help" element={<Help />} />
          <Route path="/ocr" element={<Workspaces key="OCR Scanner" kind="OCR Scanner" />} />
          <Route path="/analyze" element={<Workspaces key="AI Analyzer" kind="AI Analyzer" />} />
          <Route path="/code" element={<Workspaces key="Code Assistant" kind="Code Assistant" />} />
          <Route path="/documents" element={<Workspaces key="Document Intelligence" kind="Document Intelligence" />} />
          <Route path="/storage" element={<Storage />} />
          <Route path="/tools" element={<Workspaces key="AI Tools" kind="AI Tools" />} />
          <Route path="/prompt-generator" element={<PromptGenerator />} />
          <Route path="/agents" element={<Workspaces key="AI Agents" kind="AI Agents" />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
        <JarvisAssistant />
      </main>
    </div>
  );
}
