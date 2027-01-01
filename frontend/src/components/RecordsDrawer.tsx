import { useEffect, useMemo, useState } from "react";
import { Clock3, Download, FileText, Search, Trash2, X } from "lucide-react";
import { api } from "../api";

type RecordFile = {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  thumbnailUrl?: string;
  sha256Hash?: string;
};
type SavedRecord = {
  _id?: string;
  id?: string;
  workspaceTool: "analyzer" | "ocr" | "document" | "chat" | "code";
  title: string;
  files?: RecordFile[];
  instruction?: string;
  prompt?: string;
  preset?: string;
  additionalContext?: string;
  modelUsed?: string;
  extractedText?: string;
  aiOutput?: unknown;
  cached?: boolean;
  createdAt?: string;
};

export default function RecordsDrawer({ open, onClose, initialTool = "all", onReload }: {
  open: boolean;
  onClose: () => void;
  initialTool?: "all" | "analyzer" | "ocr" | "document" | "code";
  onReload?: (record: SavedRecord) => void;
}) {
  const [tool, setTool] = useState(initialTool);
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [records, setRecords] = useState<SavedRecord[]>([]);
  const [selected, setSelected] = useState<SavedRecord | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ tool, q: query });
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      setRecords(await api<SavedRecord[]>(`/records?${params}`));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { if (open) void load(); }, [open, tool, from, to]);
  useEffect(() => { if (!open) setSelected(null); }, [open]);

  const selectedOutput = useMemo(() => {
    if (!selected) return "";
    if (typeof selected.aiOutput === "string") return selected.aiOutput;
    return JSON.stringify(selected.aiOutput ?? "", null, 2);
  }, [selected]);

  if (!open) return null;
  const recordId = (record: SavedRecord) => record.id || record._id || "";

  const remove = async (record: SavedRecord) => {
    if (!window.confirm(`Delete "${record.title}"?`)) return;
    await api(`/records/${recordId(record)}`, { method: "DELETE" });
    setSelected(null);
    await load();
  };
  const copy = async (record: SavedRecord) => {
    const text = typeof record.aiOutput === "string" ? record.aiOutput : JSON.stringify(record.aiOutput ?? "", null, 2);
    await navigator.clipboard.writeText(text);
  };
  const exportRecord = (record: SavedRecord, format: "md" | "json") => {
    const body = format === "json"
      ? JSON.stringify(record, null, 2)
      : `# ${record.title}\n\n- Tool: ${record.workspaceTool}\n- Model: ${record.modelUsed || "Unknown"}\n- Created: ${record.createdAt || ""}\n\n## Prompt\n\n${record.prompt || record.instruction || ""}\n\n## Extracted text\n\n${record.extractedText || ""}\n\n## AI output\n\n${typeof record.aiOutput === "string" ? record.aiOutput : JSON.stringify(record.aiOutput, null, 2)}\n`;
    const url = URL.createObjectURL(new Blob([body], { type: format === "json" ? "application/json" : "text/markdown" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${record.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return <aside className="records-drawer" aria-label="Saved records">
    <div className="records-drawer-head"><div><p>Searchable history</p><h2>Saved Records</h2></div><button type="button" onClick={onClose} aria-label="Close"><X size={18}/></button></div>
    <div className="records-filters">
      <label><Search size={14}/><input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === "Enter" && void load()} placeholder="Search title, prompt or output"/></label>
      <select value={tool} onChange={(event) => setTool(event.target.value as typeof tool)}>
        <option value="all">All tools</option><option value="analyzer">AI Analyzer</option><option value="ocr">OCR Scanner</option><option value="document">Documents</option><option value="code">Code Assistant</option>
      </select>
      <div className="records-date-filters"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="From date"/><input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="To date"/></div>
    </div>
    <div className="records-content">
      <div className="records-list">
        {loading && <p>Loading records...</p>}
        {!loading && !records.length && <p className="records-empty">No saved records match these filters.</p>}
        {records.map((record) => <button type="button" key={recordId(record)} className={selected && recordId(selected) === recordId(record) ? "selected" : ""} onClick={() => setSelected(record)}>
          <span className="record-icon"><FileText size={16}/></span>
          <span><b>{record.title}</b><small>{record.workspaceTool} · {record.createdAt ? new Date(record.createdAt).toLocaleString() : ""}</small></span>
        </button>)}
      </div>
      {selected && <div className="records-detail">
        <div className="records-detail-head"><div><b>{selected.title}</b><small><Clock3 size={12}/> {selected.createdAt ? new Date(selected.createdAt).toLocaleString() : ""}</small></div></div>
        {selected.files?.map((file, index) => file.thumbnailUrl && <img key={index} className="records-preview" src={file.thumbnailUrl} alt={file.originalName}/>)}
        <label>Prompt / instruction<pre>{selected.prompt || selected.instruction || "No prompt saved"}</pre></label>
        {selected.extractedText && <label>Extracted text<pre>{selected.extractedText}</pre></label>}
        <label>AI response<pre>{selectedOutput}</pre></label>
        <div className="records-actions">
          {onReload && <button type="button" onClick={() => onReload(selected)}>Re-run</button>}
          <button type="button" onClick={() => void copy(selected)}>Copy</button>
          <button type="button" onClick={() => exportRecord(selected, "md")}><Download size={14}/> Markdown</button>
          <button type="button" onClick={() => exportRecord(selected, "json")}>JSON</button>
          <button type="button" className="danger" onClick={() => void remove(selected)}><Trash2 size={14}/></button>
        </div>
      </div>}
    </div>
  </aside>;
}
