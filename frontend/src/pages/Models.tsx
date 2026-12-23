import { useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { api } from "../api";

type Model = { name: string; size: number; details?: { parameter_size?: string; quantization_level?: string } };

export default function Models() {
  const [models, setModels] = useState<Model[]>([]);
  const [pullName, setPullName] = useState("");
  const [status, setStatus] = useState("");
  const load = () => api<Model[]>("/models").then(setModels).catch((e) => setStatus(e.message));
  useEffect(() => { void load(); }, []);
  const pull = async () => {
    if (!pullName.trim()) return;
    setStatus(`Pulling ${pullName}...`);
    try { await api("/models/pull", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: pullName }) }); setStatus("Pull complete"); load(); } catch (e) { setStatus((e as Error).message); }
  };
  const remove = async (name: string) => {
    if (!confirm(`Delete ${name}?`)) return;
    try { await api(`/models/${encodeURIComponent(name)}`, { method: "DELETE" }); load(); } catch (e) { setStatus((e as Error).message); }
  };
  return <section><div className="page-heading"><div><p>Local runtime</p><h1>Model Manager</h1></div></div>
    <div className="toolbar"><input value={pullName} onChange={(e) => setPullName(e.target.value)} placeholder="Model name, e.g. llama3.2:3b"/><button onClick={pull}><Download size={16}/> Pull model</button></div>
    {status && <p className="status">{status}</p>}
    <div className="model-list">{models.map((model) => <article className="card model" key={model.name}><div><h2>{model.name}</h2><p>{model.details?.parameter_size || "Parameters unavailable"} · {model.details?.quantization_level || "Quantization unavailable"}</p></div><b>{(model.size / 1e9).toFixed(2)} GB</b><button className="danger" onClick={() => remove(model.name)}><Trash2 size={16}/>Delete</button></article>)}</div>
  </section>;
}
