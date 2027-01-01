import { FormEvent, useEffect, useState } from "react";
import RecordsDrawer from "../components/RecordsDrawer";
import { api } from "../api";
import { CheckCircle2, Download, FileImage, FileText, FolderOpen, LoaderCircle, Maximize2, Minimize2, ScanLine, Search, Sparkles, Trash2, UploadCloud, WandSparkles, X } from "lucide-react";

export default function Workspaces({ kind }: { kind: string }) {
  const [text, setText] = useState("");
  const [instruction, setInstruction] = useState(kind === "Code Assistant" ? "Review this code for bugs, security issues and improvements." : kind === "AI Analyzer" ? "Analyze this content and provide key points and recommendations." : "");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [runPhase, setRunPhase] = useState("Preparing analysis");
  const [runProgress, setRunProgress] = useState(0);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [cachedResult, setCachedResult] = useState(false);
  const [forceRun, setForceRun] = useState(false);

  useEffect(() => {
    const urls = files.map((file) => file.type.startsWith("image/") ? URL.createObjectURL(file) : "");
    setPreviewUrls(urls);
    setSelectedIndex((current) => files.length ? Math.min(current, files.length - 1) : 0);
    return () => urls.forEach((url) => url && URL.revokeObjectURL(url));
  }, [files]);

  if (kind === "Document Intelligence") return <DocumentVault />;

  const prepareImage = async (file: File) => {
    if (!file.type.startsWith("image/") || file.size <= 4 * 1024 * 1024) return file;
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) { bitmap.close(); return file; }
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
    } catch {
      return file;
    }
  };

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    void Promise.all(Array.from(incoming).map(prepareImage)).then((prepared) => {
      setFiles((current) => [...current, ...prepared].slice(0, 10));
    });
  };

  const run = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setResult(""); setCachedResult(false);
    setRunPhase(files.length ? "Reading uploaded files" : "Preparing local context");
    setRunProgress(8);
    const started = Date.now();
    const progressTimer = window.setInterval(() => {
      const elapsed = (Date.now() - started) / 1000;
      setRunProgress((current) => Math.min(92, Math.max(current, 12 + Math.round(elapsed * 7))));
      setRunPhase(elapsed < 5 ? "Reading uploaded files" : elapsed < 12 ? "Collecting instruction-specific details" : "Local model is analyzing");
    }, 300);
    try {
      if (kind === "AI Analyzer" && files.length) {
        const form = new FormData();
        for (const file of files) form.append("files", file);
        form.append("text", text);
        form.append("instruction", instruction);
        form.append("preset", instruction.slice(0, 80));
        form.append("force", String(forceRun));
        const data = await api<{
          cached?: boolean;
          message?: { content?: string };
          content?: string;
          response?: string;
        }>("/analyze-files", { method: "POST", body: form });
        const content = data.message?.content || data.content || data.response || JSON.stringify(data, null, 2);
        setCachedResult(Boolean(data.cached));
        setRunProgress(100);
        setRunPhase("Analysis complete");
        setResult(content);
      } else if (kind === "OCR Scanner" && files.length) {
        const form = new FormData();
        for (const file of files) form.append("files", file);
        form.append("force", String(forceRun));
        const payload = await api<{ documents?: Array<{ name: string; text: string }>; cached?: boolean } | Array<{ name: string; text: string }>>("/ocr", { method: "POST", body: form });
        const documents = Array.isArray(payload) ? payload : payload.documents || [];
        setCachedResult(!Array.isArray(payload) && Boolean((payload as { cached?: boolean }).cached));
        setResult(documents.map((document) => `## ${document.name}\n\n${document.text}`).join("\n\n"));
      } else {
        const data = await api<{ message?: { content?: string }; response?: string }>("/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, instruction, workspaceTool: kind === "Code Assistant" ? "code" : "analyzer", force: forceRun })
        });
        setResult(data.message?.content || data.response || JSON.stringify(data, null, 2));
      }
    } catch (error) { setResult(`Error: ${(error as Error).message}`); }
    finally {
      window.clearInterval(progressTimer);
      window.setTimeout(() => setBusy(false), 650);
    }
  };

  if (kind === "AI Analyzer") {
    const stockInstruction = "Analyze this stock/market image or chart. Identify visible symbols, prices, dates, trends, and indicators; explain what can be observed and clearly state that this is not live market data or financial advice.";
    const instructionPresets = [
      ["Detailed analysis", "First identify what the uploaded image or document is. Start with 'Type: ...' on the first line. Then analyze the content in detail, collect relevant evidence, organize findings by section, include important numbers/dates/names, risks or inconsistencies, conclusions and actionable recommendations."],
      ["Extract information", "Extract all important information requested by the instruction: names, values, dates, labels, totals, locations and relationships. Return a structured list and reference where each item appears."],
      ["Screenshot explanation", "Explain this screenshot step by step for a non-expert. Identify the interface or document type, summarize visible content, and separate observed facts from interpretations."],
      ["Compare files", "Compare all uploaded files against the instruction. Identify similarities, differences, changes, contradictions, missing items and supporting evidence."],
      ["Stock/market chart", stockInstruction],
      ["Business review", "Review this content for business relevance. Identify opportunities, risks, assumptions, key metrics, decisions required and concrete next actions."]
    ];
    return <section className="analyzer-page">
      <div className="page-heading"><div><p>Local AI workspace</p><h1>AI Analyzer</h1></div><div className="heading-actions"><button type="button" className="secondary-button" onClick={() => setRecordsOpen(true)}>Saved Records</button><span className="live">● Local analysis</span></div></div>
      <form className="analyzer-layout" onSubmit={run}>
        <div className="analyzer-input-column">
          <div className={`analyzer-dropzone ${dragging ? "dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}>
            <input id="analyzer-files" type="file" multiple accept=".png,.jpg,.jpeg,.pdf,.txt,.md,.csv,.json" onChange={(event) => addFiles(event.target.files)} />
            {files.length ? <>
              <div className="analyzer-main-preview">
                {previewUrls[selectedIndex] ? <img src={previewUrls[selectedIndex]} alt={`Preview of ${files[selectedIndex]?.name}`} /> : <><FileText size={44}/><b>{files[selectedIndex]?.name}</b></>}
                {busy && <div className="analyzer-scan-line"/>}
              </div>
              <div className="analyzer-preview-footer">
                <div className="analyzer-thumbnails">
                  {files.map((file, index) => <button type="button" className={selectedIndex === index ? "selected" : ""} key={`${file.name}-${index}`} onClick={() => setSelectedIndex(index)}>
                    {previewUrls[index] ? <img src={previewUrls[index]} alt="" /> : <FileText size={18}/>}
                    <span>{file.name}</span>
                  </button>)}
                </div>
                <div className="analyzer-file-actions"><label htmlFor="analyzer-files">Add files</label><button type="button" onClick={() => setFiles([])}>Clear</button></div>
              </div>
            </> : <div className="analyzer-empty"><div className="upload-icon"><UploadCloud size={28}/></div><h2>{dragging ? "Release to add" : "Drop screenshots or documents here"}</h2><p>Images, PDFs, text, CSV or JSON · up to 10 files</p><label className="browse-button" htmlFor="analyzer-files">Browse files</label></div>}
          </div>
        </div>
        <div className="analyzer-controls">
          <div className="analyzer-instruction-head"><b>Instruction</b><span>Choose a preset or write your own</span></div>
          <textarea className="analyzer-instruction" value={instruction} onChange={(event) => setInstruction(event.target.value)} />
          <div className="instruction-presets">{instructionPresets.map(([label, preset]) => <button type="button" key={label} onClick={() => setInstruction(preset)}>{label}</button>)}</div>
          <label>Additional context<textarea className="analyzer-context" value={text} onChange={(event) => setText(event.target.value)} placeholder="Ask a question or add context (for example: compare these charts or explain the numbers)." /></label>
          <p className="analyzer-note">Images are inspected directly by a local vision model with OCR assistance; PDFs and text files are processed locally. The app does not fetch live stock prices or provide financial advice.</p>
          <label className="force-run"><input type="checkbox" checked={forceRun} onChange={(event) => setForceRun(event.target.checked)} /> Force re-run instead of using cache</label>
          <button className="analyzer-run" disabled={busy || (!files.length && !text.trim())}>{busy ? "Analyzing..." : "Run with local model"}</button>
        </div>
      </form>
      {busy && <div className="analyzer-processing" role="status">
        <div className="analyzer-processing-grid"/>
        <div className="analyzer-processing-core"><Sparkles size={24}/><i/></div>
        <div className="analyzer-processing-copy"><span>Local AI processing</span><b>{runPhase}</b><small>Collecting details according to the instruction</small><div><i><em style={{ width: `${runProgress}%` }}/></i><b>{runProgress}%</b></div></div>
      </div>}
      {result && <article className="card analyzer-result"><h2>Analysis result {cachedResult && <span className="cached-badge">Cached</span>}</h2><pre>{result}</pre></article>}
      <RecordsDrawer open={recordsOpen} onClose={() => setRecordsOpen(false)} initialTool="analyzer" onReload={(record) => { setInstruction(record.instruction || record.prompt || instruction); setText(record.additionalContext || record.prompt || ""); setRecordsOpen(false); setForceRun(true); }} />
    </section>;
  }

  if (kind === "OCR Scanner") {
    return <section className="ocr-page">
      <div className="page-heading"><div><p>Document intelligence</p><h1>OCR Scanner</h1></div><div className="heading-actions"><button type="button" className="secondary-button" onClick={() => setRecordsOpen(true)}>Saved Records</button><span className="live">● Local engine</span></div></div>
      <form className="ocr-layout" onSubmit={run}>
        <div className="ocr-upload-column">
          <label className={`ocr-dropzone ${dragging ? "dragging" : ""} ${busy ? "scanning" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}>
            <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg" onChange={(event) => addFiles(event.target.files)} />
            {busy ? <div className="scan-stage"><div className="scan-preview">{previewUrls[selectedIndex] ? <img src={previewUrls[selectedIndex]} alt="Document being scanned"/> : <div className="scan-page"/>}<div className="scan-line"/></div><ScanLine size={24}/><b>Scanning documents</b><span>Running local OCR...</span></div> :
              previewUrls[selectedIndex] ? <div className="ocr-large-preview"><img src={previewUrls[selectedIndex]} alt={`Preview of ${files[selectedIndex]?.name}`}/><div className="preview-label"><b>{files[selectedIndex]?.name}</b><span>Click queue item to change preview</span></div></div> :
              <><div className="upload-icon"><UploadCloud size={28}/></div><h2>{dragging ? "Release to add" : "Drop documents here"}</h2><p>PDF, PNG, JPG or JPEG · up to 10 files</p><span className="browse-button">Browse files</span></>}
          </label>
        </div>
        <div className="ocr-files-column">
          <div className="ocr-panel-heading"><div><p>Queue</p><h2>{files.length ? `${files.length} document${files.length === 1 ? "" : "s"}` : "No documents"}</h2></div>{files.length > 0 && <button type="button" className="text-button" onClick={() => setFiles([])}>Clear all</button>}</div>
          <div className="ocr-file-list">
            {!files.length && <div className="ocr-empty"><FileText size={26}/><b>Your scan queue is empty</b><span>Add one or more documents to begin.</span></div>}
            {files.map((file, index) => <button type="button" className={`ocr-file ${busy ? "active" : ""} ${selectedIndex === index ? "selected" : ""}`} key={`${file.name}-${index}`} onClick={() => setSelectedIndex(index)}>
              {file.type.startsWith("image/") ? <div className="ocr-thumb"><img src={previewUrls[index]} alt={`Preview of ${file.name}`}/>{busy && <div className="thumb-scan-line"/>}</div> : <div className="file-icon">{file.type.includes("pdf") ? <FileText size={20}/> : <FileImage size={20}/>}</div>}
              <div><b>{file.name}</b><span>{(file.size / 1024 / 1024).toFixed(2)} MB · {file.type.includes("pdf") ? "PDF" : "Image"}</span></div>
              {busy ? <LoaderCircle className="spin" size={18}/> : <span className="icon-button" role="button" aria-label={`Remove ${file.name}`} onClick={(event) => { event.stopPropagation(); setFiles((current) => current.filter((_, i) => i !== index)); }}><X size={16}/></span>}
            </button>)}
          </div>
          <label className="force-run"><input type="checkbox" checked={forceRun} onChange={(event) => setForceRun(event.target.checked)} /> Force re-run instead of using cache</label>
          <button className="ocr-run" disabled={!files.length || busy}>{busy ? <><LoaderCircle className="spin" size={18}/>Scanning...</> : <><ScanLine size={18}/>Extract text</>}</button>
        </div>
      </form>
      {result && <article className="card ocr-result"><div className="ocr-result-heading"><div><p>Extraction complete</p><h2>Extracted text {cachedResult && <span className="cached-badge">Cached</span>}</h2></div><button type="button" className="secondary-button" onClick={() => navigator.clipboard.writeText(result)}>Copy text</button></div><pre>{result}</pre></article>}
      <RecordsDrawer open={recordsOpen} onClose={() => setRecordsOpen(false)} initialTool="ocr" onReload={(record) => { setText(record.extractedText || record.prompt || ""); setInstruction(record.instruction || "Extract text from uploaded documents"); setRecordsOpen(false); setForceRun(true); }} />
    </section>;
  }

  return <section><div className="page-heading"><div><p>Local AI workspace</p><h1>{kind}</h1></div><button type="button" className="secondary-button" onClick={() => setRecordsOpen(true)}>Saved Records</button></div>
    <form className="workspace" onSubmit={run}><label>Instruction<textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} /></label><label>{kind === "Code Assistant" ? "Source code" : "Input"}<textarea className="large" value={text} onChange={(event) => setText(event.target.value)} /></label><button disabled={busy}>{busy ? "Working..." : "Run with local model"}</button></form>
    {result && <article className="card result"><h2>Result</h2><pre>{result}</pre></article>}
    <RecordsDrawer open={recordsOpen} onClose={() => setRecordsOpen(false)} initialTool={kind === "Code Assistant" ? "code" : "all"} onReload={(record) => { setInstruction(record.instruction || instruction); setText(record.prompt || record.additionalContext || ""); setRecordsOpen(false); }} />
  </section>;
}

type VaultDocument = { id: string; name: string; mimeType: string; size: number; text: string; createdAt: string };
const documentAiCacheKey = "localai-document-ai-cache";

function readDocumentAiCache(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(documentAiCacheKey) || "{}"); } catch { return {}; }
}

function cacheDocumentAi(key: string, value: string) {
  const cache = readDocumentAiCache();
  cache[key] = value;
  const entries = Object.entries(cache).slice(-40);
  localStorage.setItem(documentAiCacheKey, JSON.stringify(Object.fromEntries(entries)));
}

function DocumentVault() {
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<VaultDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [analysis, setAnalysis] = useState("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [aiState, setAiState] = useState("");
  const [aiProgress, setAiProgress] = useState(0);
  const [aiElapsed, setAiElapsed] = useState(0);
  const [readerTab, setReaderTab] = useState<"preview" | "text">("preview");
  const [previewZoom, setPreviewZoom] = useState(100);
  const [previewFullscreen, setPreviewFullscreen] = useState(false);

  const load = async (search = "") => {
    try {
      setDocuments(await api<VaultDocument[]>(`/documents${search ? `?q=${encodeURIComponent(search)}` : ""}`));
    } catch {
      setDocuments([]);
    }
  };
  useEffect(() => { void load(); }, []);

  const upload = async (incoming: FileList | null) => {
    if (!incoming?.length) return;
    setBusy(true);
    setUploadProgress(0);
    const optimistic = Array.from(incoming).map((file) => ({
      id: `uploading-${crypto.randomUUID()}`,
      name: file.name,
      mimeType: file.type,
      size: file.size,
      text: "",
      createdAt: new Date().toISOString(),
      uploading: true
    }));
    setDocuments((current) => [...optimistic as unknown as VaultDocument[], ...current]);
    const form = new FormData();
    Array.from(incoming).forEach((file) => form.append("files", file));
    try {
      setUploadProgress(35);
      const created = await api<VaultDocument[]>("/documents", { method: "POST", body: form });
      setUploadProgress(90);
      setUploadProgress(100);
      setDocuments((current) => [...created, ...current.filter((document) => !(document as VaultDocument & { uploading?: boolean }).uploading)]);
      if (created[0]) setSelected(created[0]);
    } catch (error) {
      setDocuments((current) => current.filter((document) => !(document as VaultDocument & { uploading?: boolean }).uploading));
      setAnalysis(`Upload failed: ${(error as Error).message}`);
    } finally {
      setBusy(false);
      window.setTimeout(() => setUploadProgress(null), 250);
      await load(query);
    }
  };
  const remove = async (id: string) => {
    await api(`/documents/${id}`, { method: "DELETE" });
    if (selected?.id === id) setSelected(null);
    await load(query);
  };
  const analyze = async (instruction: string) => {
    if (!selected) return;
    const cacheKey = `${selected.id}:${instruction}`;
    const cached = readDocumentAiCache()[cacheKey];
    if (cached) {
      setBusy(true);
      setAiProgress(100);
      setAiElapsed(0);
      setAiState("Loaded from local cache");
      setAnalysis(cached);
      window.setTimeout(() => { setBusy(false); setAiState(""); }, 180);
      return;
    }
    const started = Date.now();
    setBusy(true); setAnalysis(""); setAiState("Reading selected document"); setAiProgress(8); setAiElapsed(0);
    const timer = window.setInterval(() => {
      const elapsed = (Date.now() - started) / 1000;
      setAiElapsed(elapsed);
      setAiProgress((current) => Math.min(92, Math.max(current, Math.round(18 + elapsed * 5))));
    }, 250);
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 120));
      setAiState("Preparing local context"); setAiProgress(24);
      setAiState("Local model is thinking"); setAiProgress(38);
      const data = await api<{ content?: string; message?: { content?: string; thinking?: string }; response?: string }>("/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: selected.text.slice(0, 6000), instruction, workspaceTool: "document" })
      });
      const content = data.content || data.message?.content || data.response || data.message?.thinking;
      setAiProgress(100);
      const result = typeof content === "string" && content.trim()
        ? content
        : "The local model returned no text. This may be a temporary Ollama/reasoning-model issue. Try again, or switch to a non-thinking model in Settings.";
      setAnalysis(result);
      cacheDocumentAi(cacheKey, result);
      setAiState("Complete");
    } catch (error) {
      setAnalysis(`AI request failed: ${(error as Error).message}`);
      setAiState("Request failed");
    } finally {
      window.clearInterval(timer);
      window.setTimeout(() => { setBusy(false); setAiState(""); }, 420);
    }
  };

  return <section className="document-vault-page">
    <div className="page-heading"><div><p>Local AI workspace</p><h1>Document Intelligence</h1></div><span className="live">● Private local vault</span></div>
    <div className="vault-toolbar"><label className="vault-search"><Search size={17}/><input value={query} onChange={(event) => { setQuery(event.target.value); void load(event.target.value); }} placeholder="Search names and document content"/></label><label className={`vault-upload ${busy ? "working" : ""}`}><UploadCloud size={17}/><span>{busy && uploadProgress !== null ? `Uploading ${uploadProgress}%` : busy ? "Working..." : "Add documents"}</span><input type="file" multiple accept=".pdf,.txt,.md,.csv,.json,.png,.jpg,.jpeg" onChange={(event) => void upload(event.target.files)} /></label></div>
    {uploadProgress !== null && <div className="vault-upload-progress"><div><span>Uploading to local vault</span><b>{uploadProgress}%</b></div><i><em style={{ width: `${uploadProgress}%` }}/></i></div>}
    <div className="vault-layout">
      <aside className="vault-library"><div className="vault-panel-heading"><div><p>Local library</p><h2>{documents.length} document{documents.length === 1 ? "" : "s"}</h2></div><FolderOpen size={18}/></div><div className="vault-files">
        {!documents.length && <div className="vault-empty"><FileText size={30}/><b>Your vault is empty</b><span>Add PDFs, text files or images to build your private local library.</span></div>}
        {documents.map((document) => <button type="button" className={`vault-file ${selected?.id === document.id ? "selected" : ""}`} key={document.id} onClick={() => { setSelected(document); setAnalysis(""); }}><div className="vault-file-icon"><FileText size={19}/></div><div><b>{document.name}</b><span>{(document.size / 1024 / 1024).toFixed(2)} MB · {new Date(document.createdAt).toLocaleDateString()}</span></div></button>)}
      </div></aside>
      <main className="vault-reader">
        {!selected ? <div className="vault-reader-empty"><Sparkles size={32}/><h2>Select a document</h2><p>Open a file from your vault, then summarize or ask the local model questions about it.</p></div> :
          <><div className="vault-reader-heading"><div><p>Selected document</p><h2>{selected.name}</h2></div><div><a href={`/api/documents/${selected.id}/open`} target="_blank" rel="noreferrer" title="Open document"><Download size={17}/>Open</a><button type="button" onClick={() => void remove(selected.id)} title="Delete document"><Trash2 size={17}/></button></div></div>
          <div className="vault-actions"><button type="button" disabled={busy} onClick={() => void analyze("Summarize this document clearly. Include the main purpose, key points, important details, and conclusions.")}><WandSparkles size={16}/>Summarize</button><button type="button" disabled={busy} onClick={() => void analyze("Explain this document in simple terms. Identify unclear concepts and explain them step by step.")}><Sparkles size={16}/>Explain</button><button type="button" disabled={busy} onClick={() => void analyze("Review this document for issues, inconsistencies, missing information, risks, and actionable improvements.")}>Review & improve</button></div>
          {busy && aiState && <div className="vault-ai-processing">
            <div className="vault-ai-grid" aria-hidden="true"/>
            <div className="vault-ai-scan" aria-hidden="true"/>
            <div className="vault-ai-core"><div className="vault-ai-orbit orbit-a"><i/></div><div className="vault-ai-orbit orbit-b"><i/></div><div className="vault-ai-orb"><Sparkles size={20}/><i/></div></div>
            <div className="vault-ai-copy"><span>Local AI processing · live</span><b>{aiState}</b><small>Elapsed {aiElapsed.toFixed(1)}s · estimated completion varies by model and document size.</small><div className="vault-ai-progress"><i><em style={{ width: `${aiProgress}%` }}/></i><b>{aiProgress}%</b></div><div className="vault-ai-stages"><i className={aiState === "Reading selected document" ? "active" : "done"}>01 Read</i><i className={aiState === "Preparing local context" ? "active" : aiState !== "Reading selected document" ? "done" : ""}>02 Context</i><i className={aiState === "Local model is thinking" ? "active" : aiState === "Complete" ? "done" : ""}>03 Inference</i></div></div>
            <div className="vault-ai-status"><LoaderCircle className="spin" size={17}/><span>{aiProgress}% · {aiElapsed.toFixed(1)}s</span></div>
          </div>}
          <div className="vault-reader-tabs"><button className={readerTab === "preview" ? "active" : ""} type="button" onClick={() => setReaderTab("preview")}>Document preview</button><button className={readerTab === "text" ? "active" : ""} type="button" onClick={() => setReaderTab("text")}>Extracted text</button></div>
          {readerTab === "preview" ? <div className="vault-document-preview">
            {selected.mimeType === "application/pdf" ? <div className="vault-pdf-shell">
              <div className="vault-preview-toolbar"><span>{selected.name}</span><div><button type="button" onClick={() => setPreviewZoom((zoom) => Math.max(70, zoom - 10))}>−</button><b>{previewZoom}%</b><button type="button" onClick={() => setPreviewZoom((zoom) => Math.min(150, zoom + 10))}>+</button><button type="button" title="Full preview" onClick={() => setPreviewFullscreen(true)}><Maximize2 size={14}/></button></div></div>
              <iframe title={`Preview ${selected.name}`} src={`/api/documents/${selected.id}/open#toolbar=1&navpanes=0&view=FitH`} style={{ width: `${previewZoom}%` }}/>
            </div> : <div className="vault-office-preview"><FileText size={42}/><b>{selected.name}</b><span>{selected.mimeType || "Document"} · {(selected.size / 1024).toFixed(1)} KB</span><p>{selected.text.slice(0, 900) || "No extracted preview text."}</p><a href={`/api/documents/${selected.id}/open`} target="_blank" rel="noreferrer">Open original</a></div>}
          </div> : <div className="vault-text-preview professional-text"><div className="professional-text-heading"><b>Extracted document text</b><span>{selected.text.length.toLocaleString()} characters</span></div><p>{selected.text || "No extracted text is available. Open the original document to view it."}</p></div>}
          {analysis && <article className="vault-analysis"><div><Sparkles size={16}/><b>Local AI insight</b></div><pre>{analysis}</pre></article>}</>}
      </main>
    </div>
    {previewFullscreen && selected && <div className="vault-full-preview">
      <div className="vault-full-preview-header"><div><p>Full document preview</p><b>{selected.name}</b></div><button type="button" onClick={() => setPreviewFullscreen(false)}><Minimize2 size={17}/>Exit full preview</button></div>
      <iframe title={`Full preview ${selected.name}`} src={`/api/documents/${selected.id}/open#toolbar=1&navpanes=0&view=FitH`}/>
      <div className="vault-full-preview-ai"><button type="button" disabled={busy} onClick={() => void analyze("Summarize this document clearly. Include the main purpose, key points, important details, and conclusions.")}><WandSparkles size={16}/>Summarize</button><button type="button" disabled={busy} onClick={() => void analyze("Explain this document in simple terms. Identify unclear concepts and explain them step by step.")}><Sparkles size={16}/>Explain</button><button type="button" disabled={busy} onClick={() => void analyze("Review this document for issues, inconsistencies, missing information, risks, and actionable improvements.")}>Review & improve</button></div>
    </div>}
  </section>;
}
