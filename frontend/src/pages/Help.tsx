const examples = [
  ["Node.js + Express", "POST http://localhost:11434/api/chat", "Send { model, messages, stream } and return Ollama's NDJSON stream."],
  ["React", "POST /api/chat", "Proxy requests through Express; never expose Ollama credentials or bind Ollama publicly."],
  ["Python", "requests.post('http://localhost:11434/api/chat')", "Use Ollama's JSON chat endpoint and stream line-delimited JSON."],
  ["Python + FastAPI", "POST /chat", "Forward validated chat payloads to Ollama and stream Response with media type application/x-ndjson."]
];

export default function Help() {
  return <section><div className="page-heading"><div><p>Local LLM reference</p><h1>Help & Documentation</h1></div></div>
    <article className="card"><h2>Getting started</h2><ol><li>Install Ollama and run <code>ollama serve</code>.</li><li>Pull the default model with <code>ollama pull qwen3.5:4b</code>.</li><li>Verify <code>GET http://localhost:11434/api/tags</code>.</li><li>Start MongoDB/Chroma with Docker Desktop, or use the backend's temporary memory fallback.</li></ol></article>
    <h2 className="section-title">Project integration guides</h2><div className="guide-grid">{examples.map(([name, endpoint, text]) => <article className="card guide" key={name}><h3>{name}</h3><code>{endpoint}</code><p>{text}</p></article>)}</div>
    <article className="card"><h2>Troubleshooting</h2><p><b>Ollama not running:</b> start Ollama and verify port 11434.</p><p><b>Model not found:</b> run <code>ollama pull &lt;model&gt;</code>.</p><p><b>CORS/API errors:</b> keep browser clients behind this Express backend.</p><p><b>MongoDB unavailable:</b> start the MongoDB container or run the app with the explicitly labeled temporary memory fallback.</p></article>
  </section>;
}
