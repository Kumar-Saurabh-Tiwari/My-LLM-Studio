import crypto from "node:crypto";

let redis = null;
const memoryCache = new Map();
const memoryLocks = new Set();

export function redisStatus() {
  return redis?.status || "disabled";
}

export async function initRedis() {
  if (redis) return redis;
  const url = process.env.REDIS_URL || "redis://127.0.0.1:6379";
  try {
    const { default: Redis } = await import("ioredis");
    redis = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
    redis.on("error", () => {});
    await redis.connect();
  } catch {
    redis = null;
  }
  return redis;
}

export function cacheHash({ userId, tool, model, instruction, context = "", fileHashes = [] }) {
  return crypto.createHash("sha256").update([userId, tool, model, instruction, context, ...fileHashes].join("\0")).digest("hex");
}

export async function cacheGet(key) {
  if (redis?.status === "ready") {
    try {
      const value = await redis.get(key);
      return value ? JSON.parse(value) : null;
    } catch { return null; }
  }
  const item = memoryCache.get(key);
  if (!item) return null;
  if (item.expiresAt <= Date.now()) { memoryCache.delete(key); return null; }
  return item.value;
}

export async function cacheSet(key, value, ttlSeconds) {
  if (redis?.status === "ready") {
    try { await redis.set(key, JSON.stringify(value), "EX", ttlSeconds); return; } catch {}
  }
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  if (memoryCache.size > 200) memoryCache.delete(memoryCache.keys().next().value);
}

export async function acquireSemaphore(key, ttlSeconds = 300) {
  if (redis?.status === "ready") {
    try {
      const acquired = await redis.set(key, "1", "EX", ttlSeconds, "NX");
      return acquired === "OK";
    } catch { return true; }
  }
  if (memoryLocks.has(key)) return false;
  memoryLocks.add(key);
  setTimeout(() => memoryLocks.delete(key), ttlSeconds * 1000);
  return true;
}

export async function releaseSemaphore(key) {
  if (redis?.status === "ready") {
    try { await redis.del(key); } catch {}
  }
  memoryLocks.delete(key);
}
