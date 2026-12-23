import { useEffect, useState } from "react";
import { Bell, ChevronDown, Cpu, MemoryStick, Microchip } from "lucide-react";
import { api } from "../api";

type Telemetry = {
  runningModels?: Array<{ size_vram?: number }>;
  resources?: {
    cpuPercent: number | null;
    ramPercent: number | null;
    gpu?: { vramMb: number | null; vramUsedMb: number | null } | null;
  };
  ollamaConnected?: boolean;
};

export default function GlobalHeader() {
  const [telemetry, setTelemetry] = useState<Telemetry>({});
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    const load = () => api<Telemetry>("/dashboard").then(setTelemetry).catch(() => {});
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const runningVramMb = (telemetry.runningModels || []).reduce((total, model) => total + (model.size_vram || 0), 0) / 1024 / 1024;
  const reportedVramMb = telemetry.resources?.gpu?.vramMb;
  const usedVramMb = telemetry.resources?.gpu?.vramUsedMb ?? (runningVramMb > 0 ? runningVramMb : null);

  return (
    <header className="global-header">
      <div className="header-status">
        <div className="header-stat"><Cpu size={15}/><span>CPU</span><b>{telemetry.resources?.cpuPercent == null ? "—" : `${telemetry.resources.cpuPercent.toFixed(0)}%`}</b></div>
        <div className="header-stat"><MemoryStick size={15}/><span>RAM</span><b>{telemetry.resources?.ramPercent == null ? "—" : `${telemetry.resources.ramPercent.toFixed(0)}%`}</b></div>
        {reportedVramMb || usedVramMb ? <div className="header-stat"><Microchip size={15}/><span>VRAM</span><b>{reportedVramMb && usedVramMb != null ? `${(usedVramMb / 1024).toFixed(1)} / ${(reportedVramMb / 1024).toFixed(1)} GB` : reportedVramMb ? `${(reportedVramMb / 1024).toFixed(0)} GB` : `${(usedVramMb as number / 1024).toFixed(1)} GB in use`}</b></div> : null}
        <div className={`ollama-pill ${telemetry.ollamaConnected ? "connected" : ""}`}><i /> Ollama {telemetry.ollamaConnected ? "online" : "checking"}</div>
      </div>
      <div className="header-actions">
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
