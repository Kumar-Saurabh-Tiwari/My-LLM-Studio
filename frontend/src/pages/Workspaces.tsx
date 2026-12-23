import { FormEvent, useEffect, useState } from "react";
import { CheckCircle2, FileImage, FileText, LoaderCircle, ScanLine, UploadCloud, X } from "lucide-react";

export default function Workspaces({ kind }: { kind: string }) {
  const [text, setText] = useState("");
  const [instruction, setInstruction] = useState(kind === "Code Assistant" ? "Review this code for bugs, security issues and improvements." : kind === "AI Analyzer" ? "Analyze this content and provide key points and recommendations." : "");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const urls = files.map((file) => file.type.startsWith("image/") ? URL.createObjectURL(file) : "");
    setPreviewUrls(urls);
    setSelectedIndex((current) => files.length ? Math.min(current, files.length - 1) : 0);
    return () => urls.forEach((url) => url && URL.revokeObjectURL(url));
  }, [files]);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    setFiles((current) => [...current, ...Array.from(incoming)].slice(0, 10));
  };

  const run = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setResult("");
    try {
      if (kind === "OCR Scanner" && files.length) {
        const form = new FormData();
        for (const file of files) form.append("files", file);
        const response = await fetch("/api/ocr", { method: "POST", body: form });
        if (!response.ok) throw new Error(await response.text());
        const documents = await response.json() as Array<{ name: string; text: string }>;
        setResult(documents.map((document) => `## ${document.name}\n\n${document.text}`).join("\n\n"));
      } else {
        const response = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, instruction }) });
        if (!response.ok) throw new Error(await response.text());
        const data = await response.json();
        setResult(data.message?.content || data.response || JSON.stringify(data, null, 2));
      }
    } catch (error) { setResult(`Error: ${(error as Error).message}`); }
    finally { setBusy(false); }
  };

  if (kind === "OCR Scanner") {
    return <section className="ocr-page">
      <div className="page-heading"><div><p>Document intelligence</p><h1>OCR Scanner</h1></div><span className="live">● Local engine</span></div>
      <form className="ocr-layout" onSubmit={run}>
        <div className="ocr-upload-column">
          <label
            className={`ocr-dropzone ${dragging ? "dragging" : ""} ${busy ? "scanning" : ""}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}
          >
            <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg" onChange={(event) => addFiles(event.target.files)} />
            {busy ? <div className="scan-stage"><div className="scan-preview">{previewUrls[selectedIndex] ? <img src={previewUrls[selectedIndex]} alt="Document being scanned"/> : <div className="scan-page"/>}<div className="scan-line"/></div><ScanLine size={24}/><b>Scanning documents</b><span>Running local OCR...</span></div> :
              previewUrls[selectedIndex] ? <div className="ocr-large-preview"><img src={previewUrls[selectedIndex]} alt={`Preview of ${files[selectedIndex]?.name}`}/><div className="preview-label"><b>{files[selectedIndex]?.name}</b><span>Click queue item to change preview</span></div></div> :
              <><div className="upload-icon"><UploadCloud size={28}/></div><h2>{dragging ? "Release to add" : "Drop documents here"}</h2><p>PDF, PNG, JPG or JPEG · up to 10 files</p><span className="browse-button">Browse files</span></>}
          </label>
          <div className="ocr-privacy"><CheckCircle2 size={16}/><div><b>Private by default</b><span>Files are processed locally and not sent to a cloud service.</span></div></div>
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
          <button className="ocr-run" disabled={!files.length || busy}>{busy ? <><LoaderCircle className="spin" size={18}/>Scanning...</> : <><ScanLine size={18}/>Extract text</>}</button>
        </div>
      </form>
      {result && <article className="card ocr-result"><div className="ocr-result-heading"><div><p>Extraction complete</p><h2>Extracted text</h2></div><button type="button" className="secondary-button" onClick={() => navigator.clipboard.writeText(result)}>Copy text</button></div><pre>{result}</pre></article>}
    </section>;
  }

  return <section><div className="page-heading"><div><p>Local AI workspace</p><h1>{kind}</h1></div></div>
    <form className="workspace" onSubmit={run}>
      {(kind === "OCR Scanner") ? null :
        <><label>Instruction<textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} /></label><label>{kind === "Code Assistant" ? "Source code" : kind === "Document Intelligence" ? "Document text" : "Input"}<textarea className="large" value={text} onChange={(e) => setText(e.target.value)} /></label></>}
      <button disabled={busy}>{busy ? "Working..." : kind === "OCR Scanner" ? "Extract text" : "Run with local model"}</button>
    </form>
    {result && <article className="card result"><h2>Result</h2><pre>{result}</pre></article>}
  </section>;
}
