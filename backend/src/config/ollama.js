export function ollamaUrl() {
  return (process.env.OLLAMA_URL || "http://localhost:11434").replace(/\/$/, "");
}
