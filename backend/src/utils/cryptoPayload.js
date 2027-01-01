import crypto from "node:crypto";

const IV_LENGTH = 12;
let ephemeralKey = null;
export function transportKey() {
  return apiEncryptionKey() || (ephemeralKey ||= crypto.randomBytes(32));
}

export function apiEncryptionKey() {
  const configured = process.env.API_ENCRYPTION_KEY;
  if (!configured) return null;
  const key = Buffer.from(configured, "base64");
  if (key.length !== 32) throw new Error("API_ENCRYPTION_KEY must contain 32 bytes encoded as base64");
  return key;
}

export function encryptPayload(value, key = transportKey()) {
  if (!key) return { plaintext: true, value };
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return {
    alg: "AES-256-GCM",
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    ts: Date.now()
  };
}

export function decryptPayload(envelope, key = transportKey()) {
  if (!key) return envelope;
  if (!envelope || typeof envelope !== "object"
    || envelope.alg !== "AES-256-GCM"
    || typeof envelope.iv !== "string"
    || typeof envelope.tag !== "string"
    || typeof envelope.ciphertext !== "string"
    || typeof envelope.ts !== "number") {
    throw Object.assign(new Error("Malformed encrypted payload"), { status: 400 });
  }
  if (Math.abs(Date.now() - envelope.ts) > 60_000) {
    throw Object.assign(new Error("Encrypted payload timestamp expired"), { status: 400 });
  }
  try {
    const iv = Buffer.from(envelope.iv, "base64");
    const tag = Buffer.from(envelope.tag, "base64");
    const ciphertext = Buffer.from(envelope.ciphertext, "base64");
    if (iv.length !== IV_LENGTH || tag.length !== 16) throw new Error("Invalid envelope");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(plain.toString("utf8"));
  } catch {
    throw Object.assign(new Error("Ciphertext authentication failed"), { status: 400 });
  }
}
