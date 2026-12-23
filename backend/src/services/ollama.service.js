import { ollamaUrl } from "../config/ollama.js";

async function request(path, options = {}) {
  const response = await fetch(`${ollamaUrl()}${path}`, options);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Ollama ${response.status}: ${text || response.statusText}`);
  }
  return response;
}

export async function health() {
  const response = await request("/api/tags");
  const data = await response.json();
  return { connected: true, models: data.models || [] };
}

export async function models() {
  const data = await (await request("/api/tags")).json();
  return data.models || [];
}

export async function ps() {
  const data = await (await request("/api/ps")).json();
  return data.models || [];
}

export async function show(model) {
  const response = await request("/api/show", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model })
  });
  return response.json();
}

export async function generate(payload) {
  return request("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stream: payload.stream !== false, ...payload })
  });
}

export async function pull(model) {
  return request("/api/pull", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, stream: false })
  });
}

export async function remove(model) {
  return request("/api/delete", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model })
  });
}
