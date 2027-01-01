import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUp, Download, FileText, Film, Folder, HardDrive, Image as ImageIcon, LayoutGrid, List, LoaderCircle, Monitor, Music2, ShieldAlert, X } from "lucide-react";
import RecordsDrawer from "../components/RecordsDrawer";

type StorageDrive = { name: string; path: string };
type QuickAccessFolder = { name: string; path: string; icon: string };
type StorageEntry = {
  name: string;
  path: string;
  type: "directory" | "file";
  size: number | null;
  modifiedAt: string;
  previewKind?: "image" | "video" | "audio" | "text" | null;
  mimeType?: string | null;
};
type DirectoryResult = { path: string; parentPath: string | null; entries: StorageEntry[]; inaccessibleCount: number; nextOffset: number | null };
type TextPreview = { text: string; truncated: boolean };

async function storageJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    let message = response.statusText;
    try {
      const body = await response.json() as { error?: string };
      message = body.error || message;
    } catch {
      // Use the HTTP status text if the response is not JSON.
    }
    throw new Error(message || `Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

function formatSize(size: number | null) {
  if (size === null) return "Folder";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function storageFileUrl(endpoint: string, filePath: string) {
  return `${endpoint}?${new URLSearchParams({ path: filePath })}`;
}

function QuickAccessIcon({ kind }: { kind: string }) {
  if (kind === "desktop") return <Monitor size={18}/>;
  if (kind === "downloads") return <Download size={18}/>;
  if (kind === "pictures") return <ImageIcon size={18}/>;
  if (kind === "music") return <Music2 size={18}/>;
  if (kind === "videos") return <Film size={18}/>;
  return <FileText size={18}/>;
}

export default function Storage() {
  const [drives, setDrives] = useState<StorageDrive[]>([]);
  const [quickAccess, setQuickAccess] = useState<QuickAccessFolder[]>([]);
  const [quickAccessError, setQuickAccessError] = useState("");
  const [currentPath, setCurrentPath] = useState("");
  const [historyPaths, setHistoryPaths] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<StorageEntry[]>([]);
  const [inaccessibleCount, setInaccessibleCount] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [selected, setSelected] = useState<StorageEntry | null>(null);
  const [textPreview, setTextPreview] = useState<TextPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [recordsOpen, setRecordsOpen] = useState(false);
  const currentPathRef = useRef(currentPath);
  currentPathRef.current = currentPath;

  const navigateTo = (target: string) => {
    if (!target || target === currentPath) return;
    const nextHistory = historyPaths.slice(0, historyIndex + 1);
    nextHistory.push(target);
    setHistoryPaths(nextHistory);
    setHistoryIndex(nextHistory.length - 1);
    setCurrentPath(target);
  };

  const chooseDrive = (target: string) => {
    if (!target || target === currentPath) return;
    setHistoryPaths([target]);
    setHistoryIndex(0);
    setCurrentPath(target);
  };

  const goBack = () => {
    if (historyIndex <= 0) return;
    const nextIndex = historyIndex - 1;
    setHistoryIndex(nextIndex);
    setCurrentPath(historyPaths[nextIndex]);
  };

  const goForward = () => {
    if (historyIndex >= historyPaths.length - 1) return;
    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    setCurrentPath(historyPaths[nextIndex]);
  };

  useEffect(() => {
    let active = true;
    void storageJson<QuickAccessFolder[]>("/api/storage/quick-access")
      .then((folders) => { if (active) setQuickAccess(folders); })
      .catch((cause) => { if (active) setQuickAccessError((cause as Error).message); });
    void storageJson<StorageDrive[]>("/api/storage/drives")
      .then((available) => {
        if (!active) return;
        setDrives(available);
        if (available.length) {
          setHistoryPaths([available[0].path]);
          setHistoryIndex(0);
          setCurrentPath(available[0].path);
        }
        else setError("No accessible drives were found on this computer.");
      })
      .catch((cause) => { if (active) setError((cause as Error).message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!currentPath) return;
    let active = true;
    setLoading(true);
    setError("");
    setEntries([]);
    setInaccessibleCount(0);
    setSelected(null);
    setTextPreview(null);
    const query = new URLSearchParams({ path: currentPath });
    void storageJson<DirectoryResult>(`/api/storage/browse?${query}`)
      .then((directory) => {
        if (!active) return;
        setParentPath(directory.parentPath);
        setEntries(directory.entries);
        setInaccessibleCount(directory.inaccessibleCount);
        setNextOffset(directory.nextOffset);
      })
      .catch((cause) => { if (active) setError((cause as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentPath]);

  useEffect(() => {
    if (!selected || selected.type !== "file") return;
    let active = true;
    setTextPreview(null);
    setPreviewError("");
    if (selected.previewKind === "text") {
      const query = new URLSearchParams({ path: selected.path });
      void storageJson<TextPreview>(`/api/storage/preview?${query}`)
        .then((preview) => { if (active) setTextPreview(preview); })
        .catch((cause) => { if (active) setPreviewError((cause as Error).message); });
    }
    return () => { active = false; };
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selected]);

  const loadMore = async () => {
    if (nextOffset === null || !currentPath) return;
    const targetPath = currentPath;
    setLoadingMore(true);
    setError("");
    const query = new URLSearchParams({ path: targetPath, offset: String(nextOffset) });
    try {
      const directory = await storageJson<DirectoryResult>(`/api/storage/browse?${query}`);
      if (currentPathRef.current !== targetPath) return;
      setEntries((current) => [...current, ...directory.entries]);
      setInaccessibleCount((current) => current + directory.inaccessibleCount);
      setNextOffset(directory.nextOffset);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const rootPath = /^[a-z]:\\/i.exec(currentPath)?.[0] || "";
  const folderNames = currentPath.slice(rootPath.length).split("\\").filter(Boolean);
  const breadcrumbs = [{ label: rootPath, path: rootPath }];
  let breadcrumbPath = rootPath;
  folderNames.forEach((name) => {
    breadcrumbPath = `${breadcrumbPath}${name}\\`;
    breadcrumbs.push({ label: name, path: breadcrumbPath });
  });

  return <section className="storage-page">
    <div className="page-heading"><div><p>Read-only file access</p><h1>Storage Explorer</h1></div><button type="button" className="secondary-button" onClick={() => setRecordsOpen(true)}>Saved Records</button></div>
    <div className="storage-security-note"><ShieldAlert size={16}/><p>Shared with devices on this network. Use only on a trusted network.</p></div>
    <div className="storage-quick-access">
      <div className="storage-quick-heading"><b>Quick access</b><span>Open a common folder directly</span></div>
      <div className="storage-quick-links" aria-label="Quick access folders">
        {quickAccess.map((folder) => {
          const folderPath = folder.path.toLowerCase().replace(/[\\/]+$/, "");
          const active = currentPath.toLowerCase() === folderPath || currentPath.toLowerCase().startsWith(`${folderPath}\\`);
          return <button type="button" key={folder.name} className={active ? "active" : ""} onClick={() => navigateTo(folder.path)}><QuickAccessIcon kind={folder.icon}/><span>{folder.name}</span></button>;
        })}
      </div>
      {quickAccessError && <p className="storage-quick-error" role="alert">Quick access folders could not be loaded: {quickAccessError}</p>}
      {!quickAccessError && !quickAccess.length && <p className="storage-quick-empty">No common profile folders were found. Choose a drive below to browse.</p>}
    </div>
    <div className="storage-browser">
      <div className="storage-toolbar">
        <div className="storage-nav-buttons">
          <button type="button" className="storage-nav-button" title="Back" aria-label="Back" disabled={historyIndex <= 0 || loading} onClick={goBack}><ArrowLeft size={17}/></button>
          <button type="button" className="storage-nav-button" title="Forward" aria-label="Forward" disabled={historyIndex >= historyPaths.length - 1 || loading} onClick={goForward}><ArrowRight size={17}/></button>
          <button type="button" className="storage-nav-button" title="Up one folder" aria-label="Up one folder" disabled={!parentPath || loading} onClick={() => parentPath && navigateTo(parentPath)}><ArrowUp size={17}/></button>
        </div>
        <label className="storage-drive-select"><HardDrive size={17}/><span>Drive</span><select aria-label="Choose drive" value={rootPath} onChange={(event) => chooseDrive(event.target.value)}>{drives.map((drive) => <option key={drive.path} value={drive.path}>{drive.name}</option>)}</select></label>
        <nav className="storage-breadcrumbs" aria-label="Current folder">
          {breadcrumbs.map((crumb, index) => <span key={crumb.path}><button type="button" disabled={index === breadcrumbs.length - 1} onClick={() => navigateTo(crumb.path)}>{crumb.label}</button>{index < breadcrumbs.length - 1 && <span aria-hidden="true">/</span>}</span>)}
        </nav>
        <div className="storage-view-toggle" aria-label="File layout">
          <button type="button" className={viewMode === "grid" ? "active" : ""} title="Grid view" aria-label="Grid view" aria-pressed={viewMode === "grid"} onClick={() => setViewMode("grid")}><LayoutGrid size={17}/></button>
          <button type="button" className={viewMode === "list" ? "active" : ""} title="List view" aria-label="List view" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}><List size={17}/></button>
        </div>
      </div>
      <div className="storage-panel-heading"><b>{entries.length}{nextOffset !== null ? "+" : ""} items</b>{inaccessibleCount > 0 && <span>{inaccessibleCount} item(s) hidden by Windows permissions</span>}</div>
      {loading && <div className="storage-message"><LoaderCircle className="spin" size={18}/>Loading folder...</div>}
      {error && <div className="storage-message error" role="alert">{error}</div>}
      {!loading && !error && !entries.length && !inaccessibleCount && <div className="storage-message">This folder is empty.</div>}
      <div className={`storage-entry-list ${viewMode}`}>
        {entries.map((entry) => viewMode === "grid" ?
          <button type="button" key={entry.path} className={`storage-grid-card ${entry.type === "directory" ? "is-folder" : ""}`} onClick={() => entry.type === "directory" ? navigateTo(entry.path) : setSelected(entry)}>
            <span className="storage-grid-thumb">
              {entry.type === "directory" ? <Folder size={34}/> :
                entry.previewKind === "image" && entry.size !== null && entry.size <= 8 * 1024 * 1024 ? <img loading="lazy" decoding="async" src={storageFileUrl("/api/storage/preview", entry.path)} alt=""/> :
                entry.previewKind === "image" ? <ImageIcon size={32}/> :
                entry.previewKind === "video" ? <Film size={32}/> :
                entry.previewKind === "audio" ? <Music2 size={32}/> : <FileText size={32}/>}
            </span>
            <span className="storage-grid-name" title={entry.name}>{entry.name}</span>
            <span className="storage-grid-meta">{entry.type === "directory" ? "Folder" : `${formatSize(entry.size)} · ${entry.name.split(".").pop()?.toUpperCase() || "File"}`}</span>
          </button> :
          <button type="button" key={entry.path} className={`storage-entry ${selected?.path === entry.path ? "selected" : ""}`} onClick={() => entry.type === "directory" ? navigateTo(entry.path) : setSelected(entry)}>
            {entry.type === "directory" ? <Folder size={19}/> : entry.previewKind === "image" ? <ImageIcon size={19}/> : <FileText size={19}/>}
            <span className="storage-entry-name">{entry.name}</span>
            <span className="storage-entry-size">{formatSize(entry.size)}</span>
            <time>{new Date(entry.modifiedAt).toLocaleDateString()}</time>
          </button>
        )}
      </div>
      {nextOffset !== null && <button type="button" className="storage-load-more" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore && <LoaderCircle className="spin" size={16}/>}Load more</button>}
      {selected && <div className="storage-preview-overlay" onClick={() => setSelected(null)}>
        <article className="storage-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="storage-preview-title" onClick={(event) => event.stopPropagation()}>
          <div className="storage-preview-heading"><div><span>File preview</span><h2 id="storage-preview-title">{selected.name}</h2><small>{formatSize(selected.size)} · {new Date(selected.modifiedAt).toLocaleString()}</small></div><div className="storage-preview-actions"><a href={storageFileUrl("/api/storage/download", selected.path)}><Download size={16}/>Download</a><button type="button" title="Close preview" aria-label="Close preview" onClick={() => setSelected(null)}><X size={18}/></button></div></div>
          <div className="storage-preview-content">
            {selected.previewKind === "image" && <img src={storageFileUrl("/api/storage/preview", selected.path)} alt={selected.name} onError={() => setPreviewError("Image preview could not be loaded. You can still download the file.")}/>}
            {selected.previewKind === "video" && (previewError ? <p className="storage-preview-error">{previewError}</p> : <video controls preload="metadata" src={storageFileUrl("/api/storage/preview", selected.path)} onError={() => setPreviewError("Video preview could not be loaded. You can still download the file.")}/>)}
            {selected.previewKind === "audio" && (previewError ? <p className="storage-preview-error">{previewError}</p> : <audio controls preload="metadata" src={storageFileUrl("/api/storage/preview", selected.path)} onError={() => setPreviewError("Audio preview could not be loaded. You can still download the file.")}/>)}
            {selected.previewKind === "text" && (previewError ? <p className="storage-preview-error">{previewError}</p> : textPreview ? <><pre>{textPreview.text || "This file is empty."}</pre>{textPreview.truncated && <p className="storage-preview-note">Preview limited to the first 256 KB. Download the file to see the rest.</p>}</> : <div className="storage-message"><LoaderCircle className="spin" size={18}/>Loading preview...</div>)}
            {!selected.previewKind && <p className="storage-preview-note">Preview is unavailable for this file type. Download it to open it.</p>}
            {previewError && selected.previewKind === "image" && <p className="storage-preview-error">{previewError}</p>}
          </div>
        </article>
      </div>}
    </div>
    <RecordsDrawer open={recordsOpen} onClose={() => setRecordsOpen(false)} initialTool="all" />
  </section>;
}
