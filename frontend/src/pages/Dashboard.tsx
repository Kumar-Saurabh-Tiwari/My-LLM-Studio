import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Activity, Cpu, Gauge, HardDrive, Layers3, MemoryStick, MonitorCog, Network, Server, Thermometer, Zap } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api";
import { NavLink } from "react-router-dom";
import { useLiveTelemetry } from "../telemetry";

type DashboardData = {
  defaultModel: string;
  ollamaConnected: boolean;
  installedModels: Array<{ name: string; size: number; details?: { parameter_size?: string; quantization_level?: string } }>;
  runningModels: Array<{ name: string }>;
  conversations: Array<{ title: string; updatedAt?: string }>;
  resources: {
    cpuPercent: number | null;
    ramPercent: number | null;
    ramUsedGb: number | null;
    ramTotalGb: number | null;
    ramAvailableGb: number | null;
    cpuTemperatureC: number | null;
    fanRpm: number | null;
    powerWatts: number | null;
    gpu: { name: string; vramMb: number | null; vramType?: "dedicated" | "shared"; vramUsedMb: number | null; utilizationPercent?: number | null; temperatureC: number | null } | null;
    disk: { totalGb: number; usedGb: number; percent: number } | null;
    network: { rxSecKb: number; txSecKb: number } | null;
    batteryPercent?: number | null;
    host?: { manufacturer: string | null; model: string | null; hostname: string | null } | null;
    cpuInfo?: { manufacturer: string | null; brand: string | null; cores: number | null; physicalCores: number | null; speedGHz: number | null } | null;
    operatingSystem?: { platform: string | null; distro: string | null; release: string | null; arch: string | null; kernel: string | null } | null;
    uptimeSeconds?: number | null;
    processSummary?: { all: number | null; running: number | null; sleeping: number | null; blocked: number | null } | null;
  };
  metrics: { totalRequests: number; successfulRequests: number; failedRequests: number; averageResponseMs: number | null; aiBandwidthKbs: number; todayRequests: number; responseBytes: number; mostUsedModel: string; peakDayRequests: number };
  hourlyUsage: Array<{ hour: string; requests: number }>;
  dailyUsage: Array<{ date: string; requests: number }>;
  modelUsage: Array<{ model: string; requests: number }>;
};

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(() => {
    try {
      const cached = localStorage.getItem("localai-dashboard-cache");
      return cached ? JSON.parse(cached) as DashboardData : null;
    } catch {
      return null;
    }
  });
  const [error, setError] = useState("");
  const liveTelemetry = useLiveTelemetry();
  const [liveHistory, setLiveHistory] = useState<Array<{ time: string; cpu: number; ram: number; gpu: number | null }>>([]);
  const cpuHistoryRef = useRef<number | null>(null);
  const ramHistoryRef = useRef<number | null>(null);
  const gpuHistoryRef = useRef<number | null>(null);

  const smoothCpu = useSmoothNumber(data?.resources.cpuPercent ?? null);
  const smoothRam = useSmoothNumber(data?.resources.ramPercent ?? null);
  const smoothRamUsed = useSmoothNumber(data?.resources.ramUsedGb ?? null);
  const smoothRamAvailable = useSmoothNumber(data?.resources.ramAvailableGb ?? null);
  const smoothRamTotal = useSmoothNumber(data?.resources.ramTotalGb ?? null);
  const smoothResponse = useSmoothNumber(data?.metrics.averageResponseMs ?? null);
  const smoothCpuTemperature = useSmoothNumber(data?.resources.cpuTemperatureC ?? null);
  const smoothPower = useSmoothNumber(data?.resources.powerWatts ?? null);
  const smoothDisk = useSmoothNumber(data?.resources.disk?.percent ?? null);
  const smoothDiskUsed = useSmoothNumber(data?.resources.disk?.usedGb ?? null);
  const smoothDiskTotal = useSmoothNumber(data?.resources.disk?.totalGb ?? null);
  const smoothRx = useSmoothNumber(data?.resources.network?.rxSecKb ?? null);
  const smoothTx = useSmoothNumber(data?.resources.network?.txSecKb ?? null);
  const smoothBandwidth = useSmoothNumber(data?.metrics.aiBandwidthKbs ?? null);
  const smoothGpuUsed = useSmoothNumber(data?.resources.gpu?.vramUsedMb ?? null);
  const smoothGpuLoad = useSmoothNumber(data?.resources.gpu?.utilizationPercent ?? null);

  useEffect(() => {
    const load = () => api<DashboardData>("/dashboard").then((next) => {
      setData(next);
      try { localStorage.setItem("localai-dashboard-cache", JSON.stringify(next)); } catch {}
      setError("");
      const cpu = next.resources.cpuPercent;
      const ram = next.resources.ramPercent;
      const gpu = next.resources.gpu?.vramType === "dedicated" ? next.resources.gpu.utilizationPercent ?? null : null;
      if (cpu != null) cpuHistoryRef.current = cpuHistoryRef.current == null ? cpu : cpuHistoryRef.current * 0.65 + cpu * 0.35;
      if (ram != null) ramHistoryRef.current = ramHistoryRef.current == null ? ram : ramHistoryRef.current * 0.65 + ram * 0.35;
      gpuHistoryRef.current = gpu == null ? null : gpuHistoryRef.current == null ? gpu : gpuHistoryRef.current * 0.65 + gpu * 0.35;
      setLiveHistory((history) => [...history, {
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        cpu: cpuHistoryRef.current ?? 0,
        ram: ramHistoryRef.current ?? 0,
        gpu: gpuHistoryRef.current,
      }].slice(-36));
    }).catch((e) => {
      if (!data) setError(e.message);
    });
    void load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, []);
  if (error && !data) return <section><h1>Dashboard</h1><div className="error">{error}</div></section>;
  if (!data) return <section><h1>Dashboard</h1><div className="skeleton" /></section>;
  const canonicalCpu = liveTelemetry.resources?.cpuPercent ?? data.resources.cpuPercent;
  const canonicalRam = liveTelemetry.resources?.ramPercent ?? data.resources.ramPercent;
  const canonicalGpu = liveTelemetry.resources?.gpu?.utilizationPercent ?? data.resources.gpu?.utilizationPercent ?? null;
  const hasDedicatedGpu = data.resources.gpu?.vramType === "dedicated";
  const cards = [
    ["Active model", data.defaultModel, BotIcon],
    ["Ollama", data.ollamaConnected ? "Connected" : "Disconnected", Server],
    ["AI requests", String(data.metrics.totalRequests), Activity],
    ["Success rate", data.metrics.totalRequests ? `${Math.round(data.metrics.successfulRequests / data.metrics.totalRequests * 100)}%` : "—", Layers3]
  ] as const;
  return (
    <section className="dashboard-page">
      <div className="page-heading"><div><p>Overview</p><h1>System Dashboard</h1></div><div className="heading-actions"><NavLink className="secondary-button" to="/storage">Saved Records</NavLink><span className="live"><i /> Live · 5s refresh</span></div></div>
      <div className="stat-grid">{cards.map(([label, value, Icon], index) => <article className="card stat animated-card" style={{ "--glow-delay": `${index * -1.37}s`, "--glow-duration": `${5.8 + (index % 3) * 1.1}s` } as CSSProperties} key={label}><div className="card-edge-light" aria-hidden="true"/><div className="stat-icon"><Icon size={20}/></div><div><span>{label}</span><b>{value}</b></div></article>)}</div>
      <div className="system-pulse-strip">
        <div><span>HOST</span><b>{data.resources.host?.hostname || data.resources.host?.model || "Local system"}</b></div>
        <div><span>PLATFORM</span><b>{data.resources.operatingSystem?.distro || data.resources.operatingSystem?.platform || "—"} {data.resources.operatingSystem?.arch || ""}</b></div>
        <div><span>CPU</span><b>{data.resources.cpuInfo?.brand || "—"} · {data.resources.cpuInfo?.cores || "—"} cores</b></div>
        <div><span>UPTIME</span><b>{formatUptime(data.resources.uptimeSeconds)}</b></div>
        <div><span>PROCESSES</span><b>{data.resources.processSummary?.all ?? "—"} total · {data.resources.processSummary?.running ?? "—"} active</b></div>
      </div>
      <div className="dashboard-hero-grid">
        <article className="card live-chart-card animated-card" style={{ "--glow-delay": "-2.1s", "--glow-duration": "7.2s" } as CSSProperties}>
          <div className="card-edge-light" aria-hidden="true"/>
          <div className="card-title"><div><p>Live telemetry</p><h2>System performance</h2></div><div className="chart-current"><span>CPU <b>{canonicalCpu == null ? "—" : `${canonicalCpu.toFixed(0)}%`}</b></span><span>RAM <b>{canonicalRam == null ? "—" : `${canonicalRam.toFixed(0)}%`}</b></span>{hasDedicatedGpu && <span>GPU <b>{canonicalGpu == null ? "—" : `${canonicalGpu.toFixed(0)}%`}</b></span>}</div></div>
          <div className="live-chart">
            <div className="live-chart-sweep" aria-hidden="true" />
            <div className="live-chart-aurora" aria-hidden="true" />
            <div className="live-chart-particles" aria-hidden="true">
              <i/><i/><i/><i/><i/><i/>
            </div>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={liveHistory} margin={{ top: 8, right: 4, bottom: 0, left: -28 }}>
                <defs><linearGradient id="cpuLive" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#9b87ff" stopOpacity={0.38}/><stop offset="100%" stopColor="#9b87ff" stopOpacity={0}/></linearGradient><linearGradient id="ramLive" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#64d8d0" stopOpacity={0.22}/><stop offset="100%" stopColor="#64d8d0" stopOpacity={0}/></linearGradient><linearGradient id="gpuLive" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ffad75" stopOpacity={0.24}/><stop offset="100%" stopColor="#ffad75" stopOpacity={0}/></linearGradient></defs>
                <CartesianGrid stroke="#292837" strokeDasharray="3 5" vertical={false}/>
                <XAxis dataKey="time" tick={{ fill:"#77798b",fontSize:10 }} axisLine={false} tickLine={false} interval="preserveStartEnd"/>
                <YAxis domain={[0,100]} tick={{ fill:"#77798b",fontSize:10 }} axisLine={false} tickLine={false}/>
                <Tooltip contentStyle={{ background:"#171724",border:"1px solid #403b54",borderRadius:10,boxShadow:"0 16px 40px rgba(0,0,0,.3)" }} labelStyle={{ color:"#aaa7b8",marginBottom:6 }}/>
                <Area type="monotone" dataKey="cpu" name="CPU" stroke="#a58cff" fill="url(#cpuLive)" strokeWidth={2.2} isAnimationActive animationDuration={700}/>
                <Area type="monotone" dataKey="ram" name="Memory" stroke="#64d8d0" fill="url(#ramLive)" strokeWidth={2} isAnimationActive animationDuration={700}/>
                {hasDedicatedGpu && <Area type="monotone" dataKey="gpu" name="GPU" stroke="#ffad75" fill="url(#gpuLive)" strokeWidth={2} isAnimationActive animationDuration={700}/>}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </article>
        <article className="card health-card animated-card" style={{ "--glow-delay": "-4.3s", "--glow-duration": "6.4s" } as CSSProperties}>
          <div className="card-edge-light" aria-hidden="true"/>
          <div className="card-title"><div><p>System health</p><h2>Hardware</h2></div><Gauge size={18}/></div>
          <div className="health-gauge" style={{ "--gauge": `${Math.min(canonicalCpu ?? 0, 100) * 2.64}deg` } as CSSProperties}>
            <svg viewBox="0 0 160 160" role="img" aria-label="CPU utilization">
              <defs>
                <linearGradient id="healthArc" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#7564ff"/><stop offset="55%" stopColor="#b39cff"/><stop offset="100%" stopColor="#64d8d0"/></linearGradient>
                <linearGradient id="healthArcLight" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#b98961"/><stop offset="55%" stopColor="#d2a77f"/><stop offset="100%" stopColor="#88a88f"/></linearGradient>
                <filter id="healthGlow"><feGaussianBlur stdDeviation="2.2" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
              </defs>
              {Array.from({ length: 24 }).map((_, i) => <line key={i} x1="80" y1="8" x2="80" y2={i % 3 === 0 ? "13" : "11"} className="gauge-tick" transform={`rotate(${i * 15} 80 80)`}/>)}
              <circle cx="80" cy="80" r="62" className="gauge-track"/>
              <circle cx="80" cy="80" r="62" className="gauge-progress" pathLength="264" strokeDasharray={`${264 * (Math.min(canonicalCpu ?? 0, 100) / 100)} 264`} transform="rotate(-132 80 80)"/>
              <circle cx="80" cy="80" r="48" className="gauge-inner"/>
            </svg>
            <div className="health-orbit health-orbit-one" aria-hidden="true"><i /></div>
            <div className="health-orbit health-orbit-two" aria-hidden="true"><i /></div>
            <div className="health-gauge-value"><strong>{canonicalCpu == null ? "—" : `${Math.round(canonicalCpu)}%`}</strong><span>CPU load</span></div>
          </div>
          <div className="health-details">
            <span><Thermometer size={15}/> Temperature <b>{smoothCpuTemperature == null ? "—" : `${smoothCpuTemperature.toFixed(0)}°C`}</b></span>
            <span><Zap size={15}/> Power <b>{smoothPower == null ? "—" : `${smoothPower.toFixed(0)}W`}</b></span>
            <span><Activity size={15}/> Fan <b>{data.resources.fanRpm == null ? "—" : `${Math.round(data.resources.fanRpm)} RPM`}</b></span>
            {data.resources.gpu && <span><MonitorCog size={15}/> GPU load <b>{smoothGpuLoad == null ? "—" : `${smoothGpuLoad.toFixed(0)}%`}</b></span>}
            {data.resources.gpu && data.resources.gpu.temperatureC != null && <span><Thermometer size={15}/> GPU temperature <b>{data.resources.gpu.temperatureC.toFixed(0)}°C</b></span>}
            {data.resources.batteryPercent != null && <span><Gauge size={15}/> Battery <b>{Math.round(data.resources.batteryPercent)}%</b></span>}
          </div>
        </article>
      </div>
      <div className="resource-grid monitor-tiles">
        {[
          { cls:"cpu", icon:<Cpu size={16}/>, title:"CPU load", value:smoothCpu == null ? "—" : `${smoothCpu.toFixed(1)}%`, kind:"cpu" },
          { cls:"ram", icon:<MemoryStick size={16}/>, title:"RAM usage", value:smoothRam == null ? "—" : `${smoothRam.toFixed(1)}%`, kind:"ram" },
          { cls:"response", icon:<Activity size={16}/>, title:"AI response", value:smoothResponse === null ? "—" : `${Math.round(smoothResponse)} ms`, kind:"response" },
        ].map((tile, index) => <article className="card resource monitor-tile animated-card" style={{ "--glow-delay": `${-index * 1.9}s`, "--glow-duration": `${6.2 + index}s` } as CSSProperties} key={tile.title}><div className="card-edge-light" aria-hidden="true"/><div className="resource-title"><span className={`metric-icon ${tile.cls}`}>{tile.icon}</span><span>{tile.title}</span><b>{tile.value}</b></div>{tile.kind === "response" ? <><div className="compact-success"><i/><span>{data.metrics.successfulRequests} successful · {data.metrics.failedRequests} failed</span></div><small>{smoothBandwidth == null ? "0.0" : smoothBandwidth.toFixed(1)} KB/s bandwidth</small></> : <><div className="meter"><i style={{ width: `${Math.min((tile.kind === "cpu" ? smoothCpu : smoothRam) || 0, 100)}%` }}/></div><small>{tile.kind === "cpu" ? "Processor utilization" : `${smoothRamUsed?.toFixed(1) || "—"} / ${smoothRamTotal?.toFixed(1) || "—"} GB`}</small></>}</article>)}
        {data.resources.gpu && <article className="card resource monitor-tile gpu-tile animated-card" style={{ "--glow-delay":"-5.1s","--glow-duration":"7.1s" } as CSSProperties}><div className="card-edge-light" aria-hidden="true"/><div className="resource-title"><span className="metric-icon gpu"><MonitorCog size={16}/></span><span>GPU load</span><b>{smoothGpuLoad == null ? "—" : `${smoothGpuLoad.toFixed(0)}%`}</b></div><b className="resource-primary" title={data.resources.gpu.name}>{data.resources.gpu.name}</b><small>{smoothGpuUsed == null ? "GPU memory usage unavailable" : `${(smoothGpuUsed / 1024).toFixed(1)} GB ${data.resources.gpu.vramType === "dedicated" ? "VRAM" : "shared GPU memory"} used${data.resources.gpu.vramMb ? ` / ${(data.resources.gpu.vramMb / 1024).toFixed(1)} GB` : ""}`}</small></article>}
        <article className="card resource monitor-tile animated-card" style={{ "--glow-delay":"-3.2s","--glow-duration":"5.9s" } as CSSProperties}><div className="card-edge-light" aria-hidden="true"/><div className="resource-title"><span className="metric-icon disk"><HardDrive size={16}/></span><span>Primary disk</span><b>{smoothDisk == null ? "—" : `${smoothDisk.toFixed(0)}%`}</b></div><div className="meter"><i style={{ width: `${smoothDisk || 0}%` }}/></div><small>{smoothDiskUsed != null && smoothDiskTotal != null ? `${smoothDiskUsed.toFixed(1)} / ${smoothDiskTotal.toFixed(1)} GB` : "Telemetry unavailable"}</small></article>
        <article className="card resource monitor-tile animated-card" style={{ "--glow-delay":"-6.4s","--glow-duration":"8.3s" } as CSSProperties}><div className="card-edge-light" aria-hidden="true"/><div className="resource-title"><span className="metric-icon network"><Network size={16}/></span><span>Network</span></div><div className="network-values compact-network"><b>{smoothRx == null ? "0" : smoothRx.toFixed(1)} <small>KB/s down</small></b><b>{smoothTx == null ? "0" : smoothTx.toFixed(1)} <small>KB/s up</small></b></div></article>
      </div>
      <div className="grid-two dashboard-grid">
        <article className="card chart-card"><div className="card-title"><h2>AI request activity</h2><span>Current session</span></div><div className="chart">
          {data.hourlyUsage.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={data.hourlyUsage}><defs><linearGradient id="usage" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#9b87ff" stopOpacity={0.55}/><stop offset="100%" stopColor="#9b87ff" stopOpacity={0}/></linearGradient></defs><XAxis dataKey="hour" tick={{ fill:"#858da1",fontSize:11 }} axisLine={false} tickLine={false}/><YAxis allowDecimals={false} tick={{ fill:"#858da1",fontSize:11 }} axisLine={false} tickLine={false}/><Tooltip contentStyle={{ background:"#171a24",border:"1px solid #343849",borderRadius:8 }}/><Area type="monotone" dataKey="requests" stroke="#9b87ff" fill="url(#usage)" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <div className="chart-empty">Request activity will appear here.</div>}
        </div></article>
        <article className="card"><h2>Runtime inventory</h2><div className="runtime-row"><span>Installed models</span><b>{data.installedModels.length}</b></div><div className="runtime-row"><span>Running models</span><b>{data.runningModels.length}</b></div>{data.resources.gpu && <div className="runtime-row"><span>GPU telemetry</span><b>{data.resources.gpu.name}</b></div>}</article>
      </div>
      <div className="grid-two">
        <article className="card"><h2>Installed models</h2>{data.installedModels.map((model) => <div className="row" key={model.name}><b>{model.name}</b><span>{model.details?.parameter_size || "Size unavailable"} · {model.details?.quantization_level || "—"}</span></div>)}</article>
        <article className="card"><h2>Recent conversations</h2>{data.conversations.length ? data.conversations.map((item, i) => <div className="row" key={i}><b>{item.title}</b><span>{item.updatedAt ? new Date(item.updatedAt).toLocaleString() : "Recent"}</span></div>) : <p className="muted">No conversations yet.</p>}</article>
      </div>
      <div className="llm-insights-grid">
        <article className="card llm-daily-card">
          <div className="daily-card-heading">
            <div><p>LLM activity</p><h2>Requests by day</h2></div>
            <div className="daily-card-actions"><span><small>Today</small><b>{data.metrics.todayRequests}</b></span><span><small>Peak</small><b>{data.metrics.peakDayRequests}</b></span></div>
          </div>
          <div className="daily-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dailyUsage}>
                <defs><linearGradient id="dailyBar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#d1c9ff"/><stop offset="38%" stopColor="#9b87ff"/><stop offset="100%" stopColor="#5541d7"/></linearGradient></defs>
                <CartesianGrid stroke="#303044" strokeDasharray="2 7" vertical={false}/>
                <XAxis dataKey="date" tick={{ fill:"#8c8da0",fontSize:9 }} axisLine={false} tickLine={false} dy={7}/>
                <YAxis allowDecimals={false} tick={{ fill:"#77798b",fontSize:9 }} axisLine={false} tickLine={false} width={24}/>
                <Tooltip cursor={{ fill:"rgba(155,135,255,.055)" }} contentStyle={{ background:"#171724",border:"1px solid #50476d",borderRadius:10,boxShadow:"0 12px 38px rgba(0,0,0,.35)" }} formatter={(value) => [`${value} requests`, "Activity"]}/>
                <Bar dataKey="requests" fill="url(#dailyBar)" radius={[7,7,2,2]} maxBarSize={34} isAnimationActive animationDuration={900}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
        <article className="card llm-model-card">
          <div className="card-title"><div><p>Model intelligence</p><h2>Usage leaders</h2></div></div>
          {data.modelUsage.length ? data.modelUsage.slice(0,5).map((item, index) => {
            const max = data.modelUsage[0]?.requests || 1;
            return <div className="model-usage-row" key={item.model}><span className="model-rank">{String(index + 1).padStart(2,"0")}</span><div><b title={item.model}>{item.model}</b><i><em style={{ width:`${item.requests/max*100}%` }}/></i></div><strong>{item.requests}</strong></div>;
          }) : <div className="empty-insight">No model usage recorded yet.</div>}
        </article>
        <article className="card llm-summary-card">
          <p>LLM footprint</p>
          <div><span>Total requests</span><b>{data.metrics.totalRequests}</b></div>
          <div><span>Today</span><b>{data.metrics.todayRequests}</b></div>
          <div><span>Most used</span><b title={data.metrics.mostUsedModel}>{data.metrics.mostUsedModel}</b></div>
          <div><span>Avg. response</span><b>{data.metrics.averageResponseMs == null ? "—" : `${Math.round(data.metrics.averageResponseMs)} ms`}</b></div>
          <div><span>Response data</span><b>{formatBytes(data.metrics.responseBytes)}</b></div>
          <div><span>Peak day</span><b>{data.metrics.peakDayRequests}</b></div>
        </article>
      </div>
    </section>
  );
}

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B","KB","MB","GB"];
  const index = Math.min(Math.floor(Math.log(bytes)/Math.log(1024)), units.length-1);
  return `${(bytes / Math.pow(1024,index)).toFixed(index ? 1 : 0)} ${units[index]}`;
}

function useSmoothNumber(target: number | null, duration = 650) {
  const [display, setDisplay] = useState<number | null>(target);
  const displayRef = useRef<number | null>(target);
  useEffect(() => {
    if (target == null) {
      displayRef.current = null;
      setDisplay(null);
      return;
    }
    const startValue = displayRef.current ?? target;
    if (startValue === target) {
      displayRef.current = target;
      setDisplay(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const animate = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startValue + (target - startValue) * eased;
      displayRef.current = next;
      setDisplay(next);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return display;
}

function formatUptime(seconds?: number | null) {
  if (!seconds) return "—";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function BotIcon(props: { size?: number }) { return <Cpu {...props}/>; }
