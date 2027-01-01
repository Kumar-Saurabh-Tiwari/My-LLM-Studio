let transportKey: CryptoKey | null = null;
let transportKeyBytes: Uint8Array | null = null;

export function setApiTransportKey(base64: string) {
  try {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    transportKeyBytes = bytes;
    transportKey = null;
  } catch {
    transportKeyBytes = null;
  }
}

async function aesKey() {
  if (transportKey) return transportKey;
  if (!transportKeyBytes) throw new Error("Secure API session key is unavailable.");
  const keyData = new Uint8Array(transportKeyBytes);
  transportKey = await crypto.subtle.importKey("raw", keyData, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  return transportKey;
}

export async function encryptApiBody(body: unknown) {
  if (!transportKeyBytes) return body;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(body));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(), encoded);
  const bytes = new Uint8Array(encrypted);
  const ciphertext = bytes.slice(0, bytes.length - 16);
  const tag = bytes.slice(bytes.length - 16);
  const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value));
  return { alg: "AES-256-GCM", iv: encode(iv), tag: encode(tag), ciphertext: encode(ciphertext), ts: Date.now() };
}

export async function decryptApiEnvelope(envelope: unknown) {
  if (!transportKeyBytes || !envelope || typeof envelope !== "object") return envelope;
  const value = envelope as { alg?: string; iv?: string; tag?: string; ciphertext?: string; ts?: number };
  if (value.alg !== "AES-256-GCM") return envelope;
  const decode = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  const iv = decode(value.iv || "");
  const tag = decode(value.tag || "");
  const ciphertext = decode(value.ciphertext || "");
  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext);
  combined.set(tag, ciphertext.length);
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await aesKey(), combined);
  return JSON.parse(new TextDecoder().decode(decrypted));
}

export async function apiFetch(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  let body = options.body;
  if (body && typeof body === "string" && transportKeyBytes) {
    body = JSON.stringify(await encryptApiBody(JSON.parse(body)));
  }
  return fetch(path.startsWith("/api") ? path : `/api${path}`, {
    ...options,
    credentials: "include",
    headers,
    body
  });
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await apiFetch(path, options);
  if (!response.ok) throw new Error(await response.text());
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  const decrypted = await decryptApiEnvelope(data);
  if (decrypted && typeof decrypted === "object" && "transportKey" in decrypted) {
    setApiTransportKey((decrypted as { transportKey: string }).transportKey);
  }
  return decrypted as T;
}
