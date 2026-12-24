import { useEffect, useState } from "react";
import { Bell, ChevronDown, Cpu, MemoryStick, Microchip, Moon, Sun } from "lucide-react";
import { useLiveTelemetry } from "../telemetry";

export default function GlobalHeader() {
  const telemetry = useLiveTelemetry();
  const [profileOpen, setProfileOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => (localStorage.getItem("localai-theme") as "dark" | "light") || "dark");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("localai-theme", theme);
  }, [theme]);

  const runningVramMb = (telemetry.runningModels || []).reduce((total, model) => total + (model.size_vram || 0), 0) / 1024 / 1024;
  const reportedVramMb = telemetry.resources?.gpu?.vramMb;
  const usedVramMb = telemetry.resources?.gpu?.vramUsedMb ?? (runningVramMb > 0 ? runningVramMb : null);

  return (
    <header className="global-header">
      <div className="header-status">
        <div className="header-stat"><Cpu size={15}/><span>CPU</span><b>{telemetry.resources?.cpuPercent == null ? "—" : `${telemetry.resources.cpuPercent.toFixed(0)}%`}</b></div>
        <div className="header-stat"><MemoryStick size={15}/><span>RAM</span><b>{telemetry.resources?.ramPercent == null ? "—" : `${telemetry.resources.ramPercent.toFixed(0)}%`}</b></div>
        {telemetry.resources?.gpu ? <div className="header-stat"><Microchip size={15}/><span>GPU</span><b>{reportedVramMb && usedVramMb != null ? `${(usedVramMb / 1024).toFixed(1)} / ${(reportedVramMb / 1024).toFixed(1)} GB` : reportedVramMb ? `${(reportedVramMb / 1024).toFixed(0)} GB${telemetry.resources.gpu.vramType === "shared" ? " shared" : ""}` : telemetry.resources.gpu.name || "Available"}</b></div> : null}
        <div className={`ollama-pill ${telemetry.ollamaConnected ? "connected" : ""}`}><i /> Ollama {telemetry.ollamaConnected ? "online" : "checking"}</div>
      </div>
      <div className="header-actions">
        <button className="header-icon-button" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={18}/> : <Moon size={18}/>}</button>
        <button className="header-icon-button" aria-label="Notifications"><Bell size={18}/><span className="notification-dot"/></button>
        <div className="profile-wrap">
          <button className="profile-button" onClick={() => setProfileOpen((open) => !open)} aria-expanded={profileOpen}>
            <span className="avatar">LU</span><div><b>Local User</b><small>Workspace</small></div><ChevronDown size={15}/>
          </button>
          {profileOpen && <div className="profile-menu"><button>Profile</button><button>Preferences</button><button>Sign out</button></div>}
        </div>
      </div>
    </header>
  );
}
