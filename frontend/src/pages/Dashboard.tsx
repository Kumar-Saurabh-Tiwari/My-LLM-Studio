import { useEffect, useState } from "react";
import { Activity, Cpu, HardDrive, Layers3, MemoryStick, Network, Server } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api";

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
    gpu: { name: string; vramMb: number | null; vramUsedMb: number | null; temperatureC: number | null } | null;
    disk: { totalGb: number; usedGb: number; percent: number } | null;
    network: { rxSecKb: number; txSecKb: number } | null;
  };
  metrics: { totalRequests: number; successfulRequests: number; failedRequests: number; averageResponseMs: number | null; aiBandwidthKbs: number };
  hourlyUsage: Array<{ hour: string; requests: number }>;
};

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const load = () => api<DashboardData>("/dashboard").then(setData).catch((e) => setError(e.message));
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, []);
  if (error) return <section><h1>Dashboard</h1><div className="error">{error}</div></section>;
  if (!data) return <section><h1>Dashboard</h1><div className="skeleton" /></section>;
  const cards = [
    ["Active model", data.defaultModel, BotIcon],
    ["Ollama", data.ollamaConnected ? "Connected" : "Disconnected", Server],
    ["AI requests", String(data.metrics.totalRequests), Activity],
    ["Success rate", data.metrics.totalRequests ? `${Math.round(data.metrics.successfulRequests / data.metrics.totalRequests * 100)}%` : "—", Layers3]
  ] as const;
  return (
    <section>
      <div className="page-heading"><div><p>Overview</p><h1>System Dashboard</h1></div><span className="live">● Live · 5s refresh</span></div>
      <div className="stat-grid">{cards.map(([label, value, Icon]) => <article className="card stat" key={label}><Icon size={22}/><div><span>{label}</span><b>{value}</b></div></article>)}</div>
      <div className="resource-grid">
        <article className="card resource"><div className="resource-title"><Cpu size={17}/><span>CPU load</span><b>{data.resources.cpuPercent == null ? "Unavailable" : `${data.resources.cpuPercent.toFixed(1)}%`}</b></div><div className="meter"><i style={{ width: `${Math.min(data.resources.cpuPercent || 0, 100)}%` }}/></div><small>System-wide processor utilization</small></article>
        <article className="card resource"><div className="resource-title"><MemoryStick size={17}/><span>RAM usage</span><b>{data.resources.ramPercent == null ? "Unavailable" : `${data.resources.ramPercent.toFixed(1)}%`}</b></div><div className="meter warm"><i style={{ width: `${Math.min(data.resources.ramPercent || 0, 100)}%` }}/></div><small>{data.resources.ramUsedGb?.toFixed(1) || "—"} / {data.resources.ramTotalGb?.toFixed(1) || "—"} GB · {data.resources.ramAvailableGb?.toFixed(1) || "—"} available</small></article>
        <article className="card resource"><div className="resource-title"><Activity size={17}/><span>AI response</span><b>{data.metrics.averageResponseMs === null ? "Waiting" : `${Math.round(data.metrics.averageResponseMs)} ms`}</b></div><div className="resource-status">{data.metrics.totalRequests ? `${data.metrics.successfulRequests} successful · ${data.metrics.failedRequests} failed` : "Ready for the next request"}</div></article>
      </div>
      <div className="resource-grid">
        <article className="card resource"><div className="resource-title"><Cpu size={17}/><span>Graphics</span></div><b className="resource-primary">{data.resources.gpu?.name || "No GPU detected"}</b><small>{data.resources.gpu?.vramMb ? `${(data.resources.gpu.vramMb / 1024).toFixed(0)} GB reported VRAM · usage unavailable` : "Dedicated VRAM usage unavailable"}</small></article>
        <article className="card resource"><div className="resource-title"><HardDrive size={17}/><span>Primary disk</span><b>{data.resources.disk ? `${data.resources.disk.percent.toFixed(0)}%` : "—"}</b></div><div className="meter"><i style={{ width: `${data.resources.disk?.percent || 0}%` }}/></div><small>{data.resources.disk ? `${data.resources.disk.usedGb.toFixed(1)} / ${data.resources.disk.totalGb.toFixed(1)} GB used` : "Disk telemetry unavailable"}</small></article>
        <article className="card resource"><div className="resource-title"><Network size={17}/><span>Network activity</span></div><div className="network-values"><b>{data.resources.network ? `${data.resources.network.rxSecKb.toFixed(1)} KB/s` : "0 KB/s"} <small>down</small></b><b>{data.resources.network ? `${data.resources.network.txSecKb.toFixed(1)} KB/s` : "0 KB/s"} <small>up</small></b></div><small>{data.metrics.aiBandwidthKbs.toFixed(1)} KB/s AI response bandwidth</small></article>
      </div>
      <div className="grid-two dashboard-grid">
        <article className="card chart-card"><div className="card-title"><h2>AI request activity</h2><span>Current session</span></div><div className="chart">
          {data.hourlyUsage.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={data.hourlyUsage}><defs><linearGradient id="usage" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#9b87ff" stopOpacity={0.55}/><stop offset="100%" stopColor="#9b87ff" stopOpacity={0}/></linearGradient></defs><XAxis dataKey="hour" tick={{ fill:"#858da1",fontSize:11 }} axisLine={false} tickLine={false}/><YAxis allowDecimals={false} tick={{ fill:"#858da1",fontSize:11 }} axisLine={false} tickLine={false}/><Tooltip contentStyle={{ background:"#171a24",border:"1px solid #343849",borderRadius:8 }}/><Area type="monotone" dataKey="requests" stroke="#9b87ff" fill="url(#usage)" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <div className="chart-empty">Request activity will appear here.</div>}
        </div></article>
        <article className="card"><h2>Runtime inventory</h2><div className="runtime-row"><span>Installed models</span><b>{data.installedModels.length}</b></div><div className="runtime-row"><span>Running models</span><b>{data.runningModels.length}</b></div><div className="runtime-row"><span>GPU telemetry</span><b>{data.resources.gpu?.name || "Unavailable"}</b></div></article>
      </div>
      <div className="grid-two">
        <article className="card"><h2>Installed models</h2>{data.installedModels.map((model) => <div className="row" key={model.name}><b>{model.name}</b><span>{model.details?.parameter_size || "Size unavailable"} · {model.details?.quantization_level || "—"}</span></div>)}</article>
        <article className="card"><h2>Recent conversations</h2>{data.conversations.length ? data.conversations.map((item, i) => <div className="row" key={i}><b>{item.title}</b><span>{item.updatedAt ? new Date(item.updatedAt).toLocaleString() : "Recent"}</span></div>) : <p className="muted">No conversations yet.</p>}</article>
      </div>
    </section>
  );
}

function BotIcon(props: { size?: number }) { return <Cpu {...props}/>; }
