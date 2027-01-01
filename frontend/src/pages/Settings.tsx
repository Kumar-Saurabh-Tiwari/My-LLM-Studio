import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Cpu, FolderOpen, Mic, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { getJarvisFloatingLauncherEnabled, getJarvisWakeWordEnabled, setJarvisFloatingLauncherEnabled, setJarvisWakeWordEnabled } from "../jarvisSettings";

type ModelProfile = {
  name: string;
  sizeGb: number;
  parameters: string;
  quantization: string;
  estimatedRamGb: number;
  ramFit: boolean;
  estimatedTokensPerSecondCpu: number;
  useCase: string;
  capabilities: string[];
};
type SettingsData = {
  defaultModel: string;
  availableModels: string[];
  modelProfiles?: ModelProfile[];
  hardware?: {
    totalRamGb: number;
    availableRamGb: number;
    cpuModel: string;
    logicalCpuCount: number;
    gpu: { name: string; vramMb: number | null; vramUsedMb: number | null; vramType: "dedicated" | "shared"; utilizationPercent: number | null; temperatureC: number | null } | null;
    cpuPercent: number | null;
  };
};

export default function Settings() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [selected, setSelected] = useState("");
  const [status, setStatus] = useState("");
  const [wakeWordEnabled, setWakeWordEnabled] = useState(getJarvisWakeWordEnabled);
  const [launcherVisible, setLauncherVisible] = useState(getJarvisFloatingLauncherEnabled);

  useEffect(() => {
    let firstLoad = true;
    const load = () => api<SettingsData>("/settings").then((data) => {
      setSettings(data);
      if (firstLoad) { setSelected(data.defaultModel); firstLoad = false; }
    }).catch((error) => setStatus(error.message));
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const save = async () => {
    setStatus("Saving...");
    try {
      const data = await api<{ defaultModel: string }>("/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ defaultModel: selected }) });
      setSettings((current) => current ? { ...current, defaultModel: data.defaultModel } : current); setStatus("Default model updated");
    } catch (error) { setStatus((error as Error).message); }
  };

  const profile = settings?.modelProfiles?.find((model) => model.name === selected);
  const hardware = settings?.hardware;

  return <section>
    <div className="page-heading"><div><p>Studio preferences</p><h1>Settings</h1></div></div>
    <div className="settings-grid">
      <article className="card jarvis-settings-card">
        <div className="setting-icon jarvis-setting-icon"><Sparkles /></div>
        <div className="jarvis-setting-copy"><h2>Always-on Jarvis</h2><p className="muted">Say “Hey Jarvis” from any page in LocalAI Studio to start a voice request.</p></div>
        <div className="jarvis-setting-controls">
          <label className="jarvis-setting-toggle">
            <input type="checkbox" checked={wakeWordEnabled} onChange={(event) => {
              const enabled = event.target.checked;
              setWakeWordEnabled(enabled);
              setJarvisWakeWordEnabled(enabled);
            }}/>
            <span className="jarvis-toggle-track"><i/></span>
            <b>Always listen</b>
          </label>
          <label className="jarvis-setting-toggle">
            <input type="checkbox" checked={launcherVisible} onChange={(event) => {
              const visible = event.target.checked;
              setLauncherVisible(visible);
              setJarvisFloatingLauncherEnabled(visible);
            }}/>
            <span className="jarvis-toggle-track"><i/></span>
            <b>Show floating button</b>
          </label>
        </div>
        <p className="jarvis-setting-note"><Mic size={14}/><span>Wake-word listening runs only while this app is open and visible, and pauses while Chat's voice mode is active. Browser recognition may send audio to its speech service. Chat has its own voice controls; the separate floating button can be hidden here.</span></p>
      </article>
      <article className="card settings-model">
        <div className="setting-icon"><Cpu /></div>
        <div><h2>Default AI model</h2><p className="muted">Choose the model used by AI workspaces and as the initial chat model.</p></div>
        <label>Installed model
          <select value={selected} onChange={(e) => setSelected(e.target.value)}>
            {settings?.availableModels.map((model) => <option key={model}>{model}</option>)}
          </select>
        </label>
        <button onClick={save} disabled={!selected || selected === settings?.defaultModel}><Check size={16}/>Save model</button>
        {status && <p className="status">{status}</p>}
      </article>
      <article className="card"><h2>Current hardware</h2>{hardware && <dl className="settings-list">
        <div><dt>System RAM</dt><dd>{hardware.totalRamGb} GB total · {hardware.availableRamGb} GB available</dd></div>
        <div><dt>CPU</dt><dd>{hardware.cpuModel}</dd></div>
        <div><dt>Live CPU</dt><dd>{hardware.cpuPercent == null ? "Unavailable" : `${hardware.cpuPercent.toFixed(1)}%`}</dd></div>
        <div><dt>Logical cores</dt><dd>{hardware.logicalCpuCount}</dd></div>
        {hardware.gpu && <>
          <div><dt>GPU</dt><dd>{hardware.gpu.name}</dd></div>
          <div><dt>GPU load</dt><dd>{hardware.gpu.utilizationPercent == null ? "Unavailable" : `${hardware.gpu.utilizationPercent.toFixed(1)}%`}</dd></div>
          <div><dt>{hardware.gpu.vramType === "dedicated" ? "Dedicated VRAM" : "Shared GPU memory"}</dt><dd>{hardware.gpu.vramUsedMb == null ? "Usage unavailable" : `${(hardware.gpu.vramUsedMb / 1024).toFixed(1)} GB used${hardware.gpu.vramMb ? ` / ${(hardware.gpu.vramMb / 1024).toFixed(1)} GB` : ""}`}</dd></div>
          {hardware.gpu.temperatureC != null && <div><dt>GPU temperature</dt><dd>{hardware.gpu.temperatureC.toFixed(1)}°C</dd></div>}
        </>}
      </dl>}</article>
    </div>
    <article className="card remote-ollama-guidance">
      <h2>Use this PC on your local network</h2>
      <p className="muted">For the best performance, run this app and Ollama on your NVIDIA GPU PC. Models then use that PC's GPU and hardware, while phones and other computers access the app over your local network.</p>
      <p className="estimate-note">Response generation speed mostly depends on the model and the host PC's CPU, GPU, and memory. Your network quality also matters: Wi-Fi signal, congestion, and LAN speed can affect response delay and how smoothly generated text streams to other devices.</p>
      <ol>
        <li>On the NVIDIA PC, start the app from the project folder with <code>npm run dev</code>. This starts the frontend and backend and configures Ollama for LAN use.</li>
        <li>Find the PC's local IP address with <code>ipconfig</code>, then open <code>https://&lt;PC-IP&gt;:5173</code> on devices connected to the same Wi-Fi/network. Allow the app through Windows Firewall on a private network if prompted.</li>
      </ol>
      <p className="estimate-note">Keep Ollama on this PC at <code>http://localhost:11434</code>; the app's backend talks to it locally, so other devices do not need direct access to Ollama. If Vite reports <code>ECONNREFUSED 127.0.0.1:3001</code>, the backend is not running—start the app with <code>npm run dev</code> from the project folder, not the frontend alone. Keep access limited to your trusted local network and do not expose ports directly to the internet.</p>
      <details>
        <summary>Use Ollama on a different computer instead</summary>
        <p>Set <code>OLLAMA_URL=http://&lt;OLLAMA-PC-IP&gt;:11434</code> in <code>backend/.env</code> and restart the backend. Ollama must listen on the local network and its private-network firewall must allow port <code>11434</code>.</p>
      </details>
    </article>
    <article className="card storage-access-card">
      <div className="storage-access-heading"><div className="setting-icon"><FolderOpen /></div><div><h2>Shared storage &amp; media files</h2><p className="muted">Browse files on this computer's C: drive and other accessible drives, including from another device on your local network.</p></div></div>
      <ol>
        <li>On another device connected to the same trusted Wi-Fi/network, open <code>https://&lt;PC-IP&gt;:5173/storage</code>, replacing <code>&lt;PC-IP&gt;</code> with this computer's local IP address.</li>
        <li>Browse folders, preview supported images, audio/video, and text files, and download files. The browser does not modify or delete your files.</li>
      </ol>
      <Link className="storage-access-link" to="/storage">Open Storage Explorer <ArrowUpRight size={16} /></Link>
      <p className="estimate-note">Anyone who can reach this app on your network can browse and download files your Windows account can access. Keep access limited to trusted devices; do not expose the app directly to the internet.</p>
    </article>
    {profile && <article className="card model-guidance">
      <div className="guidance-heading"><div><p>Selected model profile</p><h2>{profile.name}</h2></div><span className={profile.ramFit ? "fit good" : "fit caution"}>{profile.ramFit ? "Fits estimated RAM" : "May exceed comfortable RAM"}</span></div>
      <div className="guidance-grid">
        <div><span>Parameters</span><b>{profile.parameters}</b></div>
        <div><span>Download size</span><b>{profile.sizeGb} GB</b></div>
        <div><span>Estimated RAM need</span><b>{profile.estimatedRamGb} GB</b></div>
        <div><span>CPU-only speed estimate</span><b>~{profile.estimatedTokensPerSecondCpu} tokens/sec</b></div>
      </div>
      <div className="guidance-use"><h3>What it is good for</h3><p>{profile.useCase}</p></div>
      {profile.capabilities.length > 0 && <div className="capabilities">{profile.capabilities.map((capability) => <span key={capability}>{capability}</span>)}</div>}
      <p className="estimate-note">Performance is an indicative CPU-only estimate, not a benchmark. Real speed depends heavily on quantization, context length, CPU/GPU acceleration, available VRAM, and Ollama's memory loading. GPU acceleration can be substantially faster than this CPU estimate.</p>
    </article>}
  </section>;
}
