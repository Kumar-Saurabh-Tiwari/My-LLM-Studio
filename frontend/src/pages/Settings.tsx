import { useEffect, useState } from "react";
import { Check, Cpu } from "lucide-react";
import { api } from "../api";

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
  hardware?: { totalRamGb: number; availableRamGb: number; cpuModel: string; logicalCpuCount: number; gpu: string | null; cpuPercent: number | null };
};

export default function Settings() {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [selected, setSelected] = useState("");
  const [status, setStatus] = useState("");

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
      <article className="card"><h2>Current hardware</h2>{hardware && <dl className="settings-list"><div><dt>System RAM</dt><dd>{hardware.totalRamGb} GB total · {hardware.availableRamGb} GB available</dd></div><div><dt>CPU</dt><dd>{hardware.cpuModel}</dd></div><div><dt>Live CPU</dt><dd>{hardware.cpuPercent == null ? "Unavailable" : `${hardware.cpuPercent.toFixed(1)}%`}</dd></div><div><dt>Logical cores</dt><dd>{hardware.logicalCpuCount}</dd></div></dl>} {hardware?.gpu && <p className="gpu-note">{hardware.gpu}</p>}</article>
    </div>
    <article className="card remote-ollama-guidance">
      <h2>Use Ollama on another computer</h2>
      <p className="muted">You can run Ollama on another computer on your local network and have this app use it. Both computers must be on the same trusted network.</p>
      <ol>
        <li>On the computer running Ollama, configure it to listen on the network interface (for example, <code>OLLAMA_HOST=0.0.0.0:11434</code>) and allow inbound port <code>11434</code> through its private-network firewall.</li>
        <li>Find that computer's local network IP address, such as <code>192.168.1.25</code>.</li>
        <li>Set <code>OLLAMA_URL=http://192.168.1.25:11434</code> in this app's <code>backend/.env</code>, replacing the example IP with the Ollama computer's address, then restart the backend.</li>
      </ol>
      <p className="estimate-note">Ollama does not provide authentication by default. Keep access limited to a trusted local network; do not expose port 11434 directly to the internet.</p>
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
