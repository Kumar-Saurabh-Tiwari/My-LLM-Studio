import { useEffect, useState } from "react";
import { Bell, ChevronDown, Cpu, MemoryStick, Microchip, Moon, Sun } from "lucide-react";
import { useLiveTelemetry } from "../telemetry";
import { api } from "../api";
import type { AuthUser } from "../pages/Auth";

export default function GlobalHeader({ user }: { user?: AuthUser | null }) {
  const telemetry = useLiveTelemetry();
  const [profileOpen, setProfileOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem("localai-theme") as "dark" | "light") || "dark");
  const [profileModal, setProfileModal] = useState(false);
  const [displayName, setDisplayName] = useState(user?.name || "");
  const [profileEmail, setProfileEmail] = useState(user?.email || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("localai-theme", theme);
  }, [theme]);

  const gpu = telemetry.resources?.gpu;
  const gpuVram = gpu?.vramUsedMb == null
    ? "VRAM usage unavailable"
    : `${(gpu.vramUsedMb / 1024).toFixed(1)} GB ${gpu.vramType === "dedicated" ? "dedicated VRAM" : "shared GPU memory"} used`;

  const saveProfile = async () => {
    await api<{ user: AuthUser }>("/auth/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: displayName, email: profileEmail, currentPassword, newPassword })
    });
    setProfileModal(false);
    window.location.reload();
  };
  const logout = async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/login";
  };

  return (
    <>
    <header className="global-header">
      <div className="header-status">
        <div className="header-stat"><Cpu size={15}/><span>CPU</span><b>{telemetry.resources?.cpuPercent == null ? "—" : `${telemetry.resources.cpuPercent.toFixed(0)}%`}</b></div>
        <div className="header-stat"><MemoryStick size={15}/><span>RAM</span><b>{telemetry.resources?.ramPercent == null ? "—" : `${telemetry.resources.ramPercent.toFixed(0)}%`}</b></div>
        {gpu ? <div className="header-stat" title={`${gpu.name} · ${gpuVram}`}><Microchip size={15}/><span>GPU</span><b>{gpu.utilizationPercent == null ? "—" : `${Math.round(gpu.utilizationPercent)}%`}</b></div> : null}
        <div className={`ollama-pill ${telemetry.ollamaConnected ? "connected" : ""}`}><i /> Ollama {telemetry.ollamaConnected ? "online" : "checking"}</div>
      </div>
      <div className="header-actions">
        <button className="header-icon-button" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={18}/> : <Moon size={18}/>}</button>
        <button className="header-icon-button" aria-label="Notifications"><Bell size={18}/><span className="notification-dot"/></button>
        <div className="profile-wrap">
          <button className="profile-button" onClick={() => setProfileOpen((open) => !open)} aria-expanded={profileOpen}>
            <span className="avatar">{(user?.name || "LU").slice(0, 2).toUpperCase()}</span><div><b>{user?.name || "Local User"}</b><small>Workspace</small></div><ChevronDown size={15}/>
          </button>
          {profileOpen && <div className="profile-menu"><button onClick={() => { setProfileOpen(false); setProfileModal(true); }}>Profile</button><button onClick={() => setProfileOpen(false)}>Preferences</button><button onClick={() => void logout()}>Sign out</button></div>}
        </div>
      </div>
    </header>
    {profileModal && <div className="profile-modal-overlay" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) setProfileModal(false); }}>
      <form className="profile-modal" onSubmit={(event) => { event.preventDefault(); void saveProfile(); }}>
        <h2>User profile</h2>
        <label>Display name<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
        <label>Email<input type="email" value={profileEmail} onChange={(event) => setProfileEmail(event.target.value)} /></label>
        <label>Current password<input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
        <label>New password<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
        <div className="profile-modal-actions"><button type="button" onClick={() => setProfileModal(false)}>Cancel</button><button type="submit">Save profile</button></div>
      </form>
    </div>}
    </>
  );
}
