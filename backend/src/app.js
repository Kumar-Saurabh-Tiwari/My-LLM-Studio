import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import Tesseract from "tesseract.js";
import pdfParse from "pdf-parse";
import mongoose from "mongoose";
import { execFile } from "node:child_process";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { promisify } from "node:util";
import si from "systeminformation";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Conversation from "./models/Conversation.js";
import User from "./models/User.js";
import ToolRecord from "./models/ToolRecord.js";
import { health, models, ps, show, generate, pull, remove } from "./services/ollama.service.js";
import { decryptPayload, encryptPayload, transportKey } from "./utils/cryptoPayload.js";
import { acquireSemaphore, cacheGet, cacheHash, cacheSet, initRedis, redisStatus, releaseSemaphore } from "./services/redis.service.js";

const app = express();
const execFileAsync = promisify(execFile);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "25mb" }));
app.use(cookieParser());

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
const documentVaultDir = path.resolve(process.cwd(), "data", "documents");
const documentIndexPath = path.resolve(documentVaultDir, "index.json");
const storagePageSize = 500;
const storagePreviewLimit = 256 * 1024;
const windowsGpuCounterScript = [
  "$ErrorActionPreference = 'Stop'",
  "$paths = @('\\GPU Engine(*)\\Utilization Percentage', '\\GPU Adapter Memory(*)\\Dedicated Usage', '\\GPU Adapter Memory(*)\\Shared Usage')",
  "$samples = @()",
  "foreach ($counterPath in $paths) { try { $samples += @(Get-Counter -Counter $counterPath -ErrorAction Stop | ForEach-Object { $_.CounterSamples } | Where-Object { $_.Status -eq 0 }) } catch { } }",
  "$engineGroups = @($samples | Where-Object { $_.Path -like '*\\Utilization Percentage' -and $_.InstanceName -match 'engtype_' -and $_.InstanceName -notmatch '(^|_)Total$' } | Group-Object { $_.InstanceName -replace '^pid_\\d+_', '' })",
  "$engineLoads = @($engineGroups | ForEach-Object { [double](($_.Group | Measure-Object -Property CookedValue -Sum).Sum) })",
  "$utilization = if ($engineLoads.Count -gt 0) { [Math]::Round([Math]::Min(100, [Math]::Max(0, ($engineLoads | Measure-Object -Maximum).Maximum)), 1) } else { $null }",
  "$dedicated = @($samples | Where-Object { $_.Path -like '*\\Dedicated Usage' -and $_.InstanceName -notmatch '(^|_)Total$' })",
  "$shared = @($samples | Where-Object { $_.Path -like '*\\Shared Usage' -and $_.InstanceName -notmatch '(^|_)Total$' })",
  "$dedicatedMb = if ($dedicated.Count -gt 0) { [Math]::Round((($dedicated | Measure-Object -Property CookedValue -Sum).Sum) / 1MB, 1) } else { $null }",
  "$sharedMb = if ($shared.Count -gt 0) { [Math]::Round((($shared | Measure-Object -Property CookedValue -Sum).Sum) / 1MB, 1) } else { $null }",
  "[PSCustomObject]@{ utilizationPercent = $utilization; dedicatedUsedMb = $dedicatedMb; sharedUsedMb = $sharedMb } | ConvertTo-Json -Compress"
].join("; ");
const gpuCounterCache = { updatedAt: 0, value: null, pending: null };
let gpuCounterWarningShown = false;
const storageMediaTypes = new Map([
  [".png", { previewKind: "image", mimeType: "image/png" }],
  [".jpg", { previewKind: "image", mimeType: "image/jpeg" }],
  [".jpeg", { previewKind: "image", mimeType: "image/jpeg" }],
  [".gif", { previewKind: "image", mimeType: "image/gif" }],
  [".webp", { previewKind: "image", mimeType: "image/webp" }],
  [".bmp", { previewKind: "image", mimeType: "image/bmp" }],
  [".avif", { previewKind: "image", mimeType: "image/avif" }],
  [".mp4", { previewKind: "video", mimeType: "video/mp4" }],
  [".webm", { previewKind: "video", mimeType: "video/webm" }],
  [".mov", { previewKind: "video", mimeType: "video/quicktime" }],
  [".m4v", { previewKind: "video", mimeType: "video/x-m4v" }],
  [".mp3", { previewKind: "audio", mimeType: "audio/mpeg" }],
  [".wav", { previewKind: "audio", mimeType: "audio/wav" }],
  [".ogg", { previewKind: "audio", mimeType: "audio/ogg" }],
  [".m4a", { previewKind: "audio", mimeType: "audio/mp4" }],
  [".aac", { previewKind: "audio", mimeType: "audio/aac" }],
  [".flac", { previewKind: "audio", mimeType: "audio/flac" }]
]);
const storageTextExtensions = new Set([".txt", ".md", ".csv", ".json", ".log", ".xml", ".yaml", ".yml", ".js", ".jsx", ".ts", ".tsx", ".py", ".html", ".css", ".ini", ".cfg", ".conf", ".sql"]);
fs.mkdirSync(documentVaultDir, { recursive: true });
const recordFilesDir = path.resolve(process.cwd(), "data", "records");
fs.mkdirSync(recordFilesDir, { recursive: true });
void initRedis();

function storageError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function availableStorageDrives() {
  if (process.platform !== "win32") throw storageError("Storage Explorer is available on Windows only", 501);
  const drives = [];
  for (let letter = 65; letter <= 90; letter++) {
    const root = `${String.fromCharCode(letter)}:\\`;
    try {
      if (fs.statSync(root).isDirectory()) {
        fs.accessSync(root, fs.constants.R_OK);
        drives.push(root);
      }
    } catch {
      // A drive letter may be unused, disconnected, or inaccessible to this user.
    }
  }
  return drives;
}

function availableQuickAccessFolders() {
  if (process.platform !== "win32") throw storageError("Storage Explorer is available on Windows only", 501);
  const folders = [
    { name: "Desktop", directory: "Desktop", icon: "desktop" },
    { name: "Downloads", directory: "Downloads", icon: "downloads" },
    { name: "Documents", directory: "Documents", icon: "documents" },
    { name: "Pictures", directory: "Pictures", icon: "pictures" },
    { name: "Music", directory: "Music", icon: "music" },
    { name: "Videos", directory: "Videos", icon: "videos" }
  ];
  return folders.flatMap((folder) => {
    try {
      const location = fs.realpathSync.native(path.win32.join(os.homedir(), folder.directory));
      const resolved = resolveStoragePath(location);
      if (!fs.statSync(resolved.path).isDirectory()) return [];
      fs.accessSync(resolved.path, fs.constants.R_OK);
      return [{ name: folder.name, path: resolved.path, icon: folder.icon }];
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR" || error.code === "EACCES" || error.code === "EPERM" || [400, 403, 404].includes(error.status)) return [];
      throw error;
    }
  });
}

function resolveStoragePath(input) {
  if (process.platform !== "win32") throw storageError("Storage Explorer is available on Windows only", 501);
  if (typeof input !== "string" || !/^[a-z]:[\\/]/i.test(input)) {
    throw storageError("Choose a path on an available local drive", 400);
  }
  const resolved = path.win32.resolve(input);
  const root = path.win32.parse(resolved).root;
  if (path.win32.relative(root, resolved).split(path.win32.sep).some((segment) => segment.includes(":"))) {
    throw storageError("Alternate data stream paths are not supported", 400);
  }
  if (!availableStorageDrives().some((drive) => drive.toLowerCase() === root.toLowerCase())) {
    throw storageError("Drive is unavailable or inaccessible", 404);
  }
  const segments = path.win32.relative(root, resolved).split(path.win32.sep).filter(Boolean);
  let current = root;
  for (let index = 0; index < segments.length; index++) {
    current = path.win32.join(current, segments[index]);
    const entry = fs.lstatSync(current);
    if (entry.isSymbolicLink()) throw storageError("Browsing through linked folders is not allowed", 403);
    if (index < segments.length - 1 && !entry.isDirectory()) {
      throw storageError("A path segment is not a folder", 400);
    }
  }
  return { path: resolved, root };
}

function storageFileType(name) {
  const extension = path.win32.extname(name).toLowerCase();
  if (storageMediaTypes.has(extension)) return storageMediaTypes.get(extension);
  if (storageTextExtensions.has(extension)) return { previewKind: "text", mimeType: "text/plain" };
  return { previewKind: null, mimeType: null };
}

function passStorageError(error, next) {
  if (error.code === "ENOENT") error.status = 404;
  else if (error.code === "EACCES" || error.code === "EPERM") error.status = 403;
  else if (error.code === "ENOTDIR") error.status = 400;
  next(error);
}

function readDocumentIndex() {
  try { return JSON.parse(fs.readFileSync(documentIndexPath, "utf8")); } catch { return []; }
}
function writeDocumentIndex(items) { fs.writeFileSync(documentIndexPath, JSON.stringify(items, null, 2)); }
const memoryConversations = [];
const memoryUsers = [];
const memoryToolRecords = [];
let runtimeDefaultModel = process.env.DEFAULT_MODEL || "qwen3.5:4b";
const aiRequests = [];
const analyzeCache = new Map();
const analyzeFilesCache = new Map();
const ocrCache = new Map();
let ocrWorkerPromise = null;

async function windowsGpuCounters() {
  if (process.platform !== "win32") return null;
  if (gpuCounterCache.pending) return gpuCounterCache.pending;
  if (Date.now() - gpuCounterCache.updatedAt < 4000) return gpuCounterCache.value;

  gpuCounterCache.pending = execFileAsync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", windowsGpuCounterScript], {
    timeout: 3000,
    windowsHide: true,
    maxBuffer: 64 * 1024
  }).then(({ stdout }) => {
    const raw = JSON.parse(stdout.trim());
    const numberOrNull = (value) => value == null || !Number.isFinite(Number(value)) ? null : Number(value);
    return {
      utilizationPercent: numberOrNull(raw.utilizationPercent),
      dedicatedUsedMb: numberOrNull(raw.dedicatedUsedMb),
      sharedUsedMb: numberOrNull(raw.sharedUsedMb)
    };
  }).catch((error) => {
    if (!gpuCounterWarningShown) {
      console.warn(`Windows GPU performance counters are unavailable: ${error.message}`);
      gpuCounterWarningShown = true;
    }
    return null;
  }).then((value) => {
    gpuCounterCache.value = value;
    gpuCounterCache.updatedAt = Date.now();
    return value;
  }).finally(() => {
    gpuCounterCache.pending = null;
  });
  return gpuCounterCache.pending;
}

async function recognizeImage(buffer) {
  const hash = crypto.createHash("sha256").update(buffer).digest("hex");
  if (ocrCache.has(hash)) return ocrCache.get(hash);
  if (!ocrWorkerPromise) ocrWorkerPromise = Tesseract.createWorker("eng");
  const worker = await ocrWorkerPromise;
  const result = await worker.recognize(buffer);
  const text = result.data.text || "";
  ocrCache.set(hash, text);
  if (ocrCache.size > 40) ocrCache.delete(ocrCache.keys().next().value);
  return text;
}

async function extractFileText(file) {
  if (file.mimetype === "application/pdf") return (await pdfParse(file.buffer)).text;
  if (file.mimetype.startsWith("text/") || /\.(md|csv|json|txt)$/i.test(file.originalname)) return file.buffer.toString("utf8");
  if (file.mimetype.startsWith("image/")) return recognizeImage(file.buffer);
  return "";
}

function saveRecordFiles(files = []) {
  return (files || []).map((file) => {
    const sha256Hash = crypto.createHash("sha256").update(file.buffer).digest("hex");
    const extension = path.extname(file.originalname || "").replace(/[^.a-z0-9]/gi, "").slice(0, 12);
    const storedName = `${sha256Hash}${extension}`;
    const storagePath = path.join(recordFilesDir, storedName);
    if (!fs.existsSync(storagePath)) fs.writeFileSync(storagePath, file.buffer);
    return {
      originalName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storagePath,
      thumbnailUrl: file.mimetype.startsWith("image/") ? `/api/records/file/${sha256Hash}${extension}` : "",
      sha256Hash
    };
  });
}

async function persistToolRecord(data) {
  if (mongoose.connection.readyState === 1) {
    return ToolRecord.create(data);
  }
  const record = { _id: crypto.randomUUID(), id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...data };
  memoryToolRecords.unshift(record);
  return record;
}

app.use((req, res, next) => {
  if (!["/api/chat", "/api/analyze"].includes(req.path)) return next();
  const started = Date.now();
const requestModel = req.body?.model || runtimeDefaultModel;
  let responseBytes = 0;
  const originalWrite = res.write.bind(res);
  res.write = (chunk, ...args) => {
    responseBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
    return originalWrite(chunk, ...args);
  };
  res.once("finish", () => {
    aiRequests.push({ at: Date.now(), duration: Date.now() - started, success: res.statusCode < 400, responseBytes, model: requestModel, endpoint: req.path });
    if (aiRequests.length > 500) aiRequests.shift();
  });
  next();
});

async function liveSystem() {
  const [currentLoad, memory, graphics, cpuTemp, fans, battery, fsSize, networkStats, systemInfo, cpuInfo, osInfo, timeInfo, processes, gpuCounters] = await Promise.all([
    si.currentLoad().catch(() => null),
    si.mem().catch(() => null),
    si.graphics().catch(() => null),
    si.cpuTemperature().catch(() => null),
    si.fans().catch(() => null),
    si.battery().catch(() => null),
    si.fsSize().catch(() => []),
    si.networkStats().catch(() => []),
    si.system().catch(() => null),
    si.cpu().catch(() => null),
    si.osInfo().catch(() => null),
    si.time().catch(() => null),
    si.processes().catch(() => null),
    windowsGpuCounters()
  ]);
  const controllers = (graphics?.controllers || []).filter((item) =>
    item?.model && !/microsoft basic display|remote display|virtual display/i.test(`${item.vendor || ""} ${item.model}`)
  );
  const isDedicatedController = (item) => Number(item?.vram) > 0 && !item?.vramDynamic;
  const controller = controllers.find(isDedicatedController)
    || controllers.find((item) => /nvidia/i.test(`${item?.vendor || ""} ${item?.model || ""}`))
    || controllers[0]
    || null;
  const disk = fsSize?.find((item) => item.mount?.match(/^[A-Z]:/i)) || fsSize?.[0];
  const network = networkStats?.[0];
  const cpuPercent = currentLoad?.currentLoad ?? null;
  const totalMemory = memory?.total;
  const usedMemory = memory?.active ?? (totalMemory ? totalMemory - (memory.available || 0) : null);
  const reportedVramMb = Number(controller?.vram) > 0 ? Number(controller.vram) : null;
  const dedicatedVramMb = reportedVramMb && !controller?.vramDynamic ? reportedVramMb : null;
  const reportedVramUsedMb = (controller?.memoryUsed ?? controller?.vramUsed) != null && Number.isFinite(Number(controller?.memoryUsed ?? controller?.vramUsed))
    ? Number(controller?.memoryUsed ?? controller?.vramUsed)
    : null;
  const gpuUtilizationPercent = controller?.utilizationGpu != null && Number.isFinite(Number(controller.utilizationGpu))
    ? Math.max(0, Math.min(100, Number(controller.utilizationGpu)))
    : gpuCounters?.utilizationPercent ?? null;
  const windowsVramUsedMb = dedicatedVramMb ? gpuCounters?.dedicatedUsedMb : gpuCounters?.sharedUsedMb;
  return {
    cpuPercent,
    ramPercent: totalMemory ? usedMemory / totalMemory * 100 : null,
    ramUsedGb: usedMemory ? usedMemory / 1024 / 1024 / 1024 : null,
    ramTotalGb: totalMemory ? totalMemory / 1024 / 1024 / 1024 : null,
    ramAvailableGb: memory?.available ? memory.available / 1024 / 1024 / 1024 : null,
    cpuTemperatureC: cpuTemp?.main ?? null,
    fanRpm: fans?.[0]?.rpm ?? null,
    powerWatts: battery?.hasBattery ? battery?.powerConsumption : null,
    batteryPercent: battery?.percent ?? null,
    gpu: controller || gpuCounters ? {
      name: controller?.model || "Unknown GPU",
      vramMb: dedicatedVramMb || reportedVramMb,
      vramType: dedicatedVramMb ? "dedicated" : "shared",
      vramUsedMb: reportedVramUsedMb ?? windowsVramUsedMb ?? null,
      utilizationPercent: gpuUtilizationPercent,
      temperatureC: controller?.temperatureGpu ?? null
    } : null,
    disk: disk ? { totalGb: disk.size / 1024 / 1024 / 1024, usedGb: disk.used / 1024 / 1024 / 1024, percent: disk.use } : null,
    network: network ? { rxSecKb: network.rx_sec / 1024, txSecKb: network.tx_sec / 1024 } : null,
    host: systemInfo ? {
      manufacturer: systemInfo.manufacturer || null,
      model: systemInfo.model || null,
      hostname: osInfo?.hostname || null
    } : { manufacturer: null, model: null, hostname: osInfo?.hostname || null },
    cpuInfo: cpuInfo ? {
      manufacturer: cpuInfo.manufacturer || null,
      brand: cpuInfo.brand || null,
      cores: cpuInfo.cores || null,
      physicalCores: cpuInfo.physicalCores || null,
      speedGHz: cpuInfo.speed || null
    } : null,
    operatingSystem: osInfo ? {
      platform: osInfo.platform || null,
      distro: osInfo.distro || null,
      release: osInfo.release || null,
      arch: osInfo.arch || null,
      kernel: osInfo.kernel || null
    } : null,
    uptimeSeconds: timeInfo?.uptime ?? null,
    processSummary: processes ? {
      all: processes.all || null,
      running: processes.running || null,
      sleeping: processes.sleeping || null,
      blocked: processes.blocked || null
    } : null
  };
}

async function conversationCreate(userId, body) {
  if (mongoose.connection.readyState === 1) return Conversation.create({ ...body, userId });
  const conversation = { _id: crypto.randomUUID(), userId: String(userId), createdAt: new Date(), updatedAt: new Date(), ...body };
  memoryConversations.unshift(conversation);
  return conversation;
}

async function conversationList(userId) {
  if (mongoose.connection.readyState === 1) return Conversation.find({ userId }).sort({ updatedAt: -1 }).lean();
  return memoryConversations.filter((item) => item.userId === String(userId));
}

async function conversationGet(userId, id) {
  if (mongoose.connection.readyState === 1) return Conversation.findOne({ _id: id, userId }).lean();
  return memoryConversations.find((item) => item._id === id && item.userId === String(userId)) || null;
}

async function conversationSave(userId, id, body) {
  if (mongoose.connection.readyState === 1) return Conversation.findOneAndUpdate({ _id: id, userId }, body, { new: true }).lean();
  const index = memoryConversations.findIndex((item) => item._id === id && item.userId === String(userId));
  if (index < 0) return null;
  memoryConversations[index] = { ...memoryConversations[index], ...body, updatedAt: new Date() };
  return memoryConversations[index];
}

async function ollamaChat(payload) {
  const response = await generate(payload);
  if (!payload.stream) return response.json();
  return response;
}

const jwtSecret = () => process.env.JWT_SECRET || "local-development-change-this-secret";
function publicUser(user) {
  return { id: String(user._id), name: user.name, email: user.email, avatar: user.avatar || "", createdAt: user.createdAt };
}
function setAuthCookie(res, user) {
  const token = jwt.sign({ sub: String(user._id), email: user.email }, jwtSecret(), { expiresIn: "7d" });
  res.cookie("localai_auth", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: reqSecure,
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
  return token;
}
let reqSecure = false;
app.use((req, _res, next) => {
  reqSecure = req.secure || req.headers["x-forwarded-proto"] === "https";
  next();
});

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.localai_auth || String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ error: "Authentication required" });
    const payload = jwt.verify(token, jwtSecret());
    let user;
    if (mongoose.connection.readyState === 1) user = await User.findById(payload.sub).lean();
    else user = memoryUsers.find((item) => item._id === payload.sub);
    if (!user) return res.status(401).json({ error: "Authentication required" });
    req.user = { id: String(user._id), name: user.name, email: user.email, avatar: user.avatar || "" };
    next();
  } catch {
    res.status(401).json({ error: "Authentication required" });
  }
}

function decryptApiBody(req, res, next) {
  if (!req.body || req.body.plaintext || !req.body.alg) return next();
  try { req.body = decryptPayload(req.body); next(); }
  catch (error) { res.status(error.status || 400).json({ error: error.message }); }
}

app.post("/api/auth/register", decryptApiBody, async (req, res, next) => {
  try {
    const name = String(req.body?.name || "").trim();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (name.length < 2) return res.status(400).json({ error: "Enter a valid display name." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
    const passwordHash = await bcrypt.hash(password, 11);
    let user;
    if (mongoose.connection.readyState === 1) {
      if (await User.findOne({ email })) return res.status(409).json({ error: "An account already exists for this email." });
      user = await User.create({ name, email, passwordHash });
    } else {
      if (memoryUsers.some((item) => item.email === email)) return res.status(409).json({ error: "An account already exists for this email." });
      user = { _id: crypto.randomUUID(), name, email, passwordHash, avatar: "", createdAt: new Date() };
      memoryUsers.push(user);
    }
    setAuthCookie(res, user);
    res.status(201).json({ user: publicUser(user), transportKey: transportKey().toString("base64") });
  } catch (error) { next(error); }
});

app.post("/api/auth/login", decryptApiBody, async (req, res, next) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    let user;
    if (mongoose.connection.readyState === 1) user = await User.findOne({ email }).lean();
    else user = memoryUsers.find((item) => item.email === email);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    setAuthCookie(res, user);
    res.json({ user: publicUser(user), transportKey: transportKey().toString("base64") });
  } catch (error) { next(error); }
});

app.post("/api/auth/logout", (_req, res) => {
  res.clearCookie("localai_auth", { httpOnly: true, sameSite: "lax", secure: reqSecure });
  res.status(204).end();
});

app.get("/api/auth/me", requireAuth, (_req, res) => res.json({ user: _req.user, transportKey: transportKey().toString("base64") }));

app.patch("/api/auth/profile", requireAuth, decryptApiBody, async (req, res, next) => {
  try {
    const name = req.body?.name == null ? undefined : String(req.body.name).trim();
    const email = req.body?.email == null ? undefined : String(req.body.email).trim().toLowerCase();
    const avatar = req.body?.avatar == null ? undefined : String(req.body.avatar).slice(0, 2_000_000);
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");
    if (name !== undefined && name.length < 2) return res.status(400).json({ error: "Enter a valid display name." });
    if (email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    if (newPassword && (newPassword.length < 8 || !currentPassword)) return res.status(400).json({ error: "Enter the current password and an 8-character new password." });
    let user;
    if (mongoose.connection.readyState === 1) user = await User.findById(req.user.id);
    else user = memoryUsers.find((item) => item._id === req.user.id);
    if (!user) return res.status(404).json({ error: "Profile not found" });
    if (newPassword && !(await bcrypt.compare(currentPassword, user.passwordHash))) return res.status(401).json({ error: "Current password is incorrect." });
    if (email !== undefined && email !== user.email) {
      const duplicate = mongoose.connection.readyState === 1
        ? await User.findOne({ email, _id: { $ne: user._id } })
        : memoryUsers.find((item) => item.email === email && item._id !== user._id);
      if (duplicate) return res.status(409).json({ error: "An account already exists for this email." });
    }
    if (name !== undefined) user.name = name;
    if (email !== undefined) user.email = email;
    if (avatar !== undefined) user.avatar = avatar;
    if (newPassword) user.passwordHash = await bcrypt.hash(newPassword, 11);
    if (mongoose.connection.readyState === 1) await user.save();
    res.json({ user: publicUser(user) });
  } catch (error) { next(error); }
});

app.use("/api", (req, res, next) => {
  if (!req.path.startsWith("/auth/") && req.path !== "/health") {
    const originalJson = res.json.bind(res);
    res.json = (body) => originalJson(encryptPayload(body));
  }
  next();
});

app.use("/api", (req, res, next) => {
  if (req.path === "/health" || req.path.startsWith("/auth/")) return next();
  return requireAuth(req, res, next);
});

app.get("/api/health", async (_req, res, next) => {
  try {
    const status = await health();
    res.json({
      status: "ok",
      ollama: status,
      mongodb: mongoose.connection.readyState === 1 ? "connected" : "memory-fallback",
      redis: redisStatus()
    });
  } catch (error) { next(error); }
});

app.get("/api/dashboard", async (req, res, next) => {
  try {
    const [installed, running] = await Promise.all([models(), ps()]);
    const system = await liveSystem();
    const averageTime = aiRequests.length ? aiRequests.reduce((sum, item) => sum + item.duration, 0) / aiRequests.length : null;
    const recentBytes = aiRequests.filter((item) => Date.now() - item.at < 60_000).reduce((sum, item) => sum + (item.responseBytes || 0), 0);
    const bandwidthKbs = recentBytes ? recentBytes / 60 / 1024 : 0;
    const success = aiRequests.filter((item) => item.success).length;
    const buckets = new Map();
    aiRequests.forEach((item) => {
      const hour = new Date(item.at).getHours();
      buckets.set(hour, (buckets.get(hour) || 0) + 1);
    });
    const modelCounts = new Map();
    aiRequests.forEach((item) => modelCounts.set(item.model || "Unknown", (modelCounts.get(item.model || "Unknown") || 0) + 1));
    const dailyUsage = [];
    for (let offset = 6; offset >= 0; offset--) {
      const day = new Date();
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - offset);
      const nextDay = new Date(day);
      nextDay.setDate(nextDay.getDate() + 1);
      dailyUsage.push({
        date: day.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        requests: aiRequests.filter((item) => item.at >= day.getTime() && item.at < nextDay.getTime()).length
      });
    }
    const modelUsage = [...modelCounts.entries()].sort(([, a], [, b]) => b - a).map(([model, requests]) => ({ model, requests }));
    const todayKey = new Date().toLocaleDateString();
    const todayRequests = aiRequests.filter((item) => new Date(item.at).toLocaleDateString() === todayKey).length;
    const responseBytes = aiRequests.reduce((sum, item) => sum + (item.responseBytes || 0), 0);
    res.json({
      defaultModel: runtimeDefaultModel,
      ollamaConnected: true,
      installedModels: installed,
      runningModels: running,
      conversations: (await conversationList(req.user.id)).slice(0, 8),
      resources: system,
      metrics: {
        totalRequests: aiRequests.length,
        successfulRequests: success,
        failedRequests: aiRequests.length - success,
        averageResponseMs: averageTime,
        aiBandwidthKbs: bandwidthKbs,
        todayRequests,
        responseBytes,
        mostUsedModel: modelUsage[0]?.model || runtimeDefaultModel,
        peakDayRequests: Math.max(0, ...dailyUsage.map((item) => item.requests))
      },
      hourlyUsage: [...buckets.entries()].sort(([a], [b]) => a - b).map(([hour, requests]) => ({ hour: `${String(hour).padStart(2, "0")}:00`, requests })),
      dailyUsage,
      modelUsage
    });
  } catch (error) { next(error); }
});

app.get("/api/settings", async (_req, res, next) => {
  try {
    const installed = await models();
    const cpus = os.cpus();
    const system = await liveSystem();
    const totalRamGb = system.ramTotalGb || os.totalmem() / 1024 / 1024 / 1024;
    const modelProfiles = installed.map((model) => {
      const sizeGb = model.size / 1024 / 1024 / 1024;
      const parameterText = model.details?.parameter_size || "";
      const parameterMatch = parameterText.match(/([\d.]+)\s*B/i);
      const parametersB = parameterMatch ? Number(parameterMatch[1]) : null;
      const estimatedRamGb = Number((sizeGb * 1.35 + 1.5).toFixed(1));
      const ramFit = totalRamGb >= estimatedRamGb;
      const cpuEstimate = parametersB
        ? parametersB <= 5 ? 18 : parametersB <= 8 ? 11 : parametersB <= 14 ? 7 : 4
        : 8;
      const useCase = parametersB && parametersB <= 5
        ? "Fast everyday chat, summaries, extraction and lower-latency workspaces"
        : "Higher-quality reasoning, coding and document analysis with slower responses";
      return {
        name: model.name,
        sizeGb: Number(sizeGb.toFixed(1)),
        parameters: parameterText || "Not reported",
        quantization: model.details?.quantization_level || "Not reported",
        estimatedRamGb,
        ramFit,
        estimatedTokensPerSecondCpu: cpuEstimate,
        useCase,
        capabilities: model.capabilities || []
      };
    });
    res.json({
      defaultModel: runtimeDefaultModel,
      availableModels: installed.map((model) => model.name),
      modelProfiles,
      hardware: {
        totalRamGb: Number(totalRamGb.toFixed(1)),
        availableRamGb: Number((system.ramAvailableGb || os.freemem() / 1024 / 1024 / 1024).toFixed(1)),
        cpuModel: cpus[0]?.model || "Unknown CPU",
        logicalCpuCount: cpus.length,
        gpu: system.gpu,
        cpuPercent: system.cpuPercent,
        cpuTemperatureC: system.cpuTemperatureC,
        fanRpm: system.fanRpm,
        powerWatts: system.powerWatts
      }
    });
  } catch (error) { next(error); }
});

app.put("/api/settings", decryptApiBody, async (req, res, next) => {
  try {
    const model = String(req.body.defaultModel || "");
    const installed = await models();
    if (!installed.some((item) => item.name === model)) return res.status(400).json({ error: "Selected model is not installed" });
    runtimeDefaultModel = model;
    res.json({ defaultModel: runtimeDefaultModel, availableModels: installed.map((item) => item.name) });
  } catch (error) { next(error); }
});

app.get("/api/models", async (_req, res, next) => {
  try { res.json(await models()); } catch (error) { next(error); }
});

app.get("/api/models/running", async (_req, res, next) => {
  try { res.json(await ps()); } catch (error) { next(error); }
});

app.post("/api/models/pull", async (req, res, next) => {
  try {
    const response = await pull(req.body.model);
    res.json(await response.json());
  } catch (error) { next(error); }
});

app.delete("/api/models/:model", async (req, res, next) => {
  try {
    await remove(decodeURIComponent(req.params.model));
    res.status(204).end();
  } catch (error) { next(error); }
});

app.get("/api/conversations", async (req, res, next) => {
  try { res.json(await conversationList(req.user.id)); } catch (error) { next(error); }
});

app.post("/api/conversations", decryptApiBody, async (req, res, next) => {
  try { res.status(201).json(await conversationCreate(req.user.id, req.body)); } catch (error) { next(error); }
});

app.get("/api/conversations/:id", async (req, res, next) => {
  try {
    const conversation = await conversationGet(req.user.id, req.params.id);
    if (!conversation) return res.status(404).json({ error: "Conversation not found" });
    res.json(conversation);
  } catch (error) { next(error); }
});

app.put("/api/conversations/:id", decryptApiBody, async (req, res, next) => {
  try {
    const conversation = await conversationSave(req.user.id, req.params.id, req.body);
    if (!conversation) return res.status(404).json({ error: "Conversation not found" });
    res.json(conversation);
  } catch (error) { next(error); }
});

app.delete("/api/conversations/:id", async (req, res, next) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const deleted = await Conversation.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
      if (!deleted) return res.status(404).json({ error: "Conversation not found" });
    } else {
      const index = memoryConversations.findIndex((item) => item._id === req.params.id && item.userId === String(req.user.id));
      if (index < 0) return res.status(404).json({ error: "Conversation not found" });
      memoryConversations.splice(index, 1);
    }
    res.status(204).end();
  } catch (error) { next(error); }
});

app.post("/api/chat", decryptApiBody, async (req, res, next) => {
  try {
    if (!Array.isArray(req.body?.messages) || req.body.messages.length === 0) {
      return res.status(400).json({ error: "At least one chat message is required." });
    }
    const payload = { ...req.body, think: req.body.think ?? false };
    const started = Date.now();
    const workspaceTool = req.body.workspaceTool === "code" ? "code" : "chat";
    const prompt = String(req.body.messages.filter((item) => item.role === "user").map((item) => item.content).join("\n").slice(0, 1200));
    const response = await ollamaChat(payload);
    if (req.body.stream !== false) {
      res.setHeader("Content-Type", "application/x-ndjson");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders();
      let streamedOutput = "";
      for await (const chunk of response.body) {
        res.write(chunk);
        const lines = chunk.toString("utf8").split("\n").filter(Boolean);
        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            streamedOutput += data?.message?.content || data?.response || "";
          } catch {}
        }
      }
      res.end();
      await persistToolRecord({
        userId: req.user.id,
        workspaceTool,
        kind: workspaceTool,
        title: prompt.split("\n")[0].slice(0, 120) || "AI conversation",
        prompt,
        instruction: String(req.body.system || ""),
        modelUsed: String(req.body.model || runtimeDefaultModel),
        latencyMs: Date.now() - started,
        aiOutput: streamedOutput,
        status: "completed"
      });
    } else {
      const raw = await response.json();
      const aiOutput = raw?.message?.content || raw?.response || raw?.content || "";
      await persistToolRecord({
        userId: req.user.id,
        workspaceTool,
        kind: workspaceTool,
        title: prompt.split("\n")[0].slice(0, 120) || "AI conversation",
        prompt,
        instruction: String(req.body.system || ""),
        modelUsed: String(req.body.model || runtimeDefaultModel),
        latencyMs: Date.now() - started,
        tokenUsage: raw?.eval_count != null ? { promptTokens: raw.prompt_eval_count, completionTokens: raw.eval_count } : {},
        aiOutput,
        status: "completed"
      });
      res.json(raw);
    }
  } catch (error) { next(error); }
});

app.post("/api/web-search", decryptApiBody, async (req, res, next) => {
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (!query || query.length > 400) {
    return res.status(400).json({ error: "Enter a search query of 1 to 400 characters." });
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const url = new URL("https://api.duckduckgo.com/");
    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");
    url.searchParams.set("no_html", "1");
    url.searchParams.set("skip_disambig", "1");
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) {
      return res.status(502).json({ error: `DuckDuckGo search failed with HTTP ${response.status}.` });
    }
    const data = await response.json();
    const results = [];
    const addTopics = (topics) => {
      for (const topic of topics || []) {
        if (results.length >= 6) return;
        if (Array.isArray(topic.Topics)) addTopics(topic.Topics);
        else if (typeof topic.Text === "string" && typeof topic.FirstURL === "string") {
          try {
            const resultUrl = new URL(topic.FirstURL);
            if (["http:", "https:"].includes(resultUrl.protocol)) {
              results.push({ text: topic.Text.slice(0, 500), url: resultUrl.href });
            }
          } catch { /* ignore malformed result links */ }
        }
      }
    };
    addTopics(data.Results);
    addTopics(data.RelatedTopics);
    let abstractUrl = "";
    try {
      const parsedAbstractUrl = new URL(data.AbstractURL);
      if (["http:", "https:"].includes(parsedAbstractUrl.protocol)) abstractUrl = parsedAbstractUrl.href;
    } catch { /* an abstract may not include a source link */ }
    res.json({
      query,
      heading: typeof data.Heading === "string" ? data.Heading.slice(0, 200) : "",
      answer: typeof data.Answer === "string" ? data.Answer.slice(0, 1000) : "",
      abstract: typeof data.AbstractText === "string" ? data.AbstractText.slice(0, 2000) : "",
      abstractSource: typeof data.AbstractSource === "string" ? data.AbstractSource.slice(0, 200) : "",
      abstractUrl,
      results,
      searchUrl: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`
    });
  } catch (error) {
    if (controller.signal.aborted) return res.status(504).json({ error: "DuckDuckGo search timed out. Try again." });
    error.status = 502;
    error.message = `DuckDuckGo search is unavailable: ${error.message}`;
    next(error);
  } finally {
    clearTimeout(timeout);
  }
});

app.post("/api/analyze", decryptApiBody, async (req, res, next) => {
  try {
    const { text = "", instruction = "Analyze the following content.", model = runtimeDefaultModel, preset = "", force = false } = req.body;
    const workspaceTool = ["code", "document"].includes(req.body.workspaceTool) ? req.body.workspaceTool : "analyzer";
    const started = Date.now();
    const cacheKey = cacheHash({ userId: req.user.id, tool: workspaceTool, model, instruction: `${preset}\0${instruction}`, context: text });
    if (!force) {
      const cached = await cacheGet(`record_cache:${cacheKey}`);
      if (cached) return res.json({ cached: true, ...cached });
      if (analyzeCache.has(cacheKey)) return res.json({ cached: true, ...analyzeCache.get(cacheKey) });
    }
    const response = await generate({
      model,
      stream: false,
      think: false,
      options: { temperature: 0.2, num_predict: 700, top_p: 0.9 },
      messages: [{ role: "user", content: `${instruction}\n\n${text.slice(0, 6000)}` }]
    });
    const raw = await response.json();
    const content = raw?.message?.content
      || raw?.response
      || raw?.content
      || (typeof raw?.message?.thinking === "string" ? raw.message.thinking : "")
      || "";
    const result = { ...raw, content, message: { ...(raw?.message || {}), content } };
    await cacheSet(`record_cache:${cacheKey}`, result, 7 * 24 * 60 * 60);
    analyzeCache.set(cacheKey, result);
    if (analyzeCache.size > 100) analyzeCache.delete(analyzeCache.keys().next().value);
    await persistToolRecord({
      userId: req.user.id,
      workspaceTool,
      kind: workspaceTool,
      title: instruction.split("\n")[0].slice(0, 120) || "AI analysis",
      instruction,
      preset,
      prompt: text.slice(0, 6000),
      additionalContext: text.slice(0, 6000),
      modelUsed: model,
      latencyMs: Date.now() - started,
      aiOutput: content,
      tags: preset ? [preset] : [],
      cached: false,
      input: { text: text.slice(0, 6000), instruction, model },
      output: result,
      status: "completed"
    });
    res.json({ cached: false, ...result });
  } catch (error) { next(error); }
});

app.get("/api/tool-records", async (req, res, next) => {
  try {
    const records = mongoose.connection.readyState === 1
      ? await ToolRecord.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(200).lean()
      : memoryToolRecords.filter((item) => item.userId === String(req.user.id)).slice(0, 200);
    res.json(records);
  } catch (error) { next(error); }
});

app.get("/api/records", async (req, res, next) => {
  try {
    const tool = String(req.query.tool || "all");
    const search = String(req.query.q || "").trim();
    const from = req.query.from ? new Date(String(req.query.from)) : null;
    const to = req.query.to ? new Date(String(req.query.to)) : null;
    let records;
    if (mongoose.connection.readyState === 1) {
      const filter = { userId: req.user.id };
      if (tool !== "all") filter.workspaceTool = tool;
      if (search) filter.$text = { $search: search };
      if (from || to) filter.createdAt = {};
      if (from && !Number.isNaN(from.getTime())) filter.createdAt.$gte = from;
      if (to && !Number.isNaN(to.getTime())) {
        const end = new Date(to); end.setHours(23, 59, 59, 999); filter.createdAt.$lte = end;
      }
      records = await ToolRecord.find(filter).sort({ createdAt: -1 }).limit(500).lean();
    } else {
      records = memoryToolRecords.filter((item) => item.userId === String(req.user.id));
      if (tool !== "all") records = records.filter((item) => item.workspaceTool === tool);
      if (search) {
        const needle = search.toLowerCase();
        records = records.filter((item) => [item.title, item.instruction, item.prompt, item.extractedText, JSON.stringify(item.aiOutput)].join(" ").toLowerCase().includes(needle));
      }
    }
    res.json(records);
  } catch (error) { next(error); }
});

app.get("/api/records/:id", async (req, res, next) => {
  try {
    const record = mongoose.connection.readyState === 1
      ? await ToolRecord.findOne({ _id: req.params.id, userId: req.user.id }).lean()
      : memoryToolRecords.find((item) => (item.id === req.params.id || item._id === req.params.id) && item.userId === String(req.user.id));
    if (!record) return res.status(404).json({ error: "Saved record not found" });
    res.json(record);
  } catch (error) { next(error); }
});

app.patch("/api/records/:id", decryptApiBody, async (req, res, next) => {
  try {
    const updates = {};
    if (typeof req.body.title === "string") updates.title = req.body.title.slice(0, 240);
    if (Array.isArray(req.body.tags)) updates.tags = req.body.tags.slice(0, 30).map((tag) => String(tag).slice(0, 50));
    let record;
    if (mongoose.connection.readyState === 1) {
      record = await ToolRecord.findOneAndUpdate({ _id: req.params.id, userId: req.user.id }, updates, { new: true }).lean();
    } else {
      const index = memoryToolRecords.findIndex((item) => (item.id === req.params.id || item._id === req.params.id) && item.userId === String(req.user.id));
      if (index >= 0) memoryToolRecords[index] = { ...memoryToolRecords[index], ...updates, updatedAt: new Date() };
      record = memoryToolRecords[index];
    }
    if (!record) return res.status(404).json({ error: "Saved record not found" });
    res.json(record);
  } catch (error) { next(error); }
});

app.delete("/api/records/:id", async (req, res, next) => {
  try {
    let record;
    if (mongoose.connection.readyState === 1) record = await ToolRecord.findOneAndDelete({ _id: req.params.id, userId: req.user.id }).lean();
    else {
      const index = memoryToolRecords.findIndex((item) => (item.id === req.params.id || item._id === req.params.id) && item.userId === String(req.user.id));
      if (index >= 0) record = memoryToolRecords.splice(index, 1)[0];
    }
    if (!record) return res.status(404).json({ error: "Saved record not found" });
    for (const file of record.files || []) {
      if (file.storagePath && fs.existsSync(file.storagePath)) fs.unlinkSync(file.storagePath);
    }
    res.status(204).end();
  } catch (error) { next(error); }
});

app.get("/api/records/file/:name", async (req, res, next) => {
  try {
    const name = path.basename(req.params.name);
    const allRecords = mongoose.connection.readyState === 1
      ? await ToolRecord.find({ userId: req.user.id, "files.storagePath": { $exists: true } }).lean()
      : memoryToolRecords.filter((item) => item.userId === String(req.user.id));
    const file = allRecords.flatMap((record) => record.files || []).find((item) => path.basename(item.storagePath || "") === name);
    if (!file || !file.storagePath || !fs.existsSync(file.storagePath)) return res.status(404).json({ error: "Saved file not found" });
    res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.sendFile(file.storagePath);
  } catch (error) { next(error); }
});

app.post("/api/ocr", upload.array("files", 10), async (req, res, next) => {
  try {
    const started = Date.now();
    const model = String(req.body.model || "tesseract-eng");
    const fileHashes = (req.files || []).map((file) => crypto.createHash("sha256").update(file.buffer).digest("hex"));
    const force = String(req.body.force || "") === "true";
    const cacheKey = cacheHash({ userId: req.user.id, tool: "ocr", model, instruction: "ocr-extraction", context: "", fileHashes });
    if (!force) {
      const cached = await cacheGet(`record_cache:${cacheKey}`);
      if (cached) return res.json({ ...cached, cached: true });
    }
    const queueKey = `ai_queue:ocr:${req.user.id}`;
    const acquired = await acquireSemaphore(queueKey, 300);
    if (!acquired) return res.status(429).json({ error: "Another OCR or image analysis run is active. Please try again shortly." });
    const documents = [];
    try {
      for (const file of req.files || []) {
        let text = "";
        if (file.mimetype === "application/pdf") text = (await pdfParse(file.buffer)).text;
        else text = await recognizeImage(file.buffer);
        documents.push({ name: file.originalname, text });
      }
    } finally {
      await releaseSemaphore(queueKey);
    }
    const files = saveRecordFiles(req.files || []);
    const extractedText = documents.map((item) => `## ${item.name}\n${item.text}`).join("\n\n");
    await cacheSet(`record_cache:${cacheKey}`, { documents, extractedText }, 24 * 60 * 60);
    await persistToolRecord({
      userId: req.user.id,
      workspaceTool: "ocr",
      kind: "ocr",
      title: documents[0]?.name ? `OCR - ${documents[0].name}` : "OCR scan",
      files,
      instruction: "Extract text from uploaded documents",
      preset: "OCR extraction",
      modelUsed: model,
      latencyMs: Date.now() - started,
      extractedText,
      aiOutput: documents,
      tags: ["ocr"],
      status: "completed"
    });
    res.json({ documents, extractedText, cached: false });
  } catch (error) { next(error); }
});

app.post("/api/analyze-files", upload.array("files", 10), async (req, res, next) => {
  try {
    const started = Date.now();
    const instruction = String(req.body.instruction || "Analyze this content and provide key points and recommendations.");
    const preset = String(req.body.preset || "");
    const force = String(req.body.force || "") === "true";
    let model = String(req.body.model || runtimeDefaultModel);
    const text = String(req.body.text || "");
    const extracted = await Promise.all((req.files || []).map(async (file) => ({
      name: file.originalname,
      text: await extractFileText(file)
    })));
    const imageFiles = (req.files || []).filter((file) => file.mimetype.startsWith("image/"));
    const extractedBlocks = extracted.map((item) => `## ${item.name}\n${item.text || "[No readable text was extracted]"}`);
    const combinedText = [text, ...extractedBlocks].filter(Boolean).join("\n\n").slice(0, 6000);
    if (imageFiles.length) {
      try {
        const selectedInfo = await show(model);
        const selectedText = JSON.stringify(selectedInfo || {}).toLowerCase();
        const selectedSupportsVision = Array.isArray(selectedInfo?.capabilities)
          ? selectedInfo.capabilities.includes("vision")
          : /vision|clip|multimodal/.test(selectedText);
        if (!selectedSupportsVision) {
          const installed = await models();
          const visionCandidate = installed.find((item) => /llava|llama.*vision|qwen.*vl|gemma3|moondream|bakllava|minicpm-v|cogvlm|internvl/i.test(item.name));
          if (visionCandidate) model = visionCandidate.name;
        }
      } catch {
        // The requested model may still support images; let Ollama validate the payload.
      }
    }
    const fileHashes = (req.files || []).map((file) => crypto.createHash("sha256").update(file.buffer).digest("hex"));
    const cacheKey = cacheHash({ userId: req.user.id, tool: "analyzer", model, instruction: `${preset}\0${instruction}`, context: `${text}\0${combinedText}`, fileHashes });
    if (!force) {
      const redisCached = await cacheGet(`record_cache:${cacheKey}`);
      if (redisCached) return res.json({ ...redisCached, cached: true, extracted: extractedBlocks });
      if (analyzeFilesCache.has(cacheKey)) return res.json({ cached: true, ...analyzeFilesCache.get(cacheKey), extracted: extractedBlocks });
    }
    const queueKey = `ai_queue:analyzer:${req.user.id}`;
    const acquired = await acquireSemaphore(queueKey, 300);
    if (!acquired) return res.status(429).json({ error: "Another image analysis run is active. Please try again shortly." });
    let result;
    try {
    const payload = {
      model,
      stream: false,
      think: false,
      options: { temperature: 0.15, num_predict: 900, top_p: 0.9, num_ctx: 4096 },
      messages: [{
        role: "user",
        content: `Current date/time: ${new Date().toISOString()} (${Intl.DateTimeFormat().resolvedOptions().timeZone}).\n\nUser instruction:\n${instruction}\n\nInspect the uploaded image(s) directly. If the uploads are images or screenshots, first identify the document/item shown (for example: "Passport", "Bank statement", "Stock chart", "Screenshot of <app>", or "Unknown image"). Start the response with that identification on the first line as "Type: ...". Then separate sections: "Observed Facts" and "Recommendations". Explain when visible data is historical or when live market/stock data is unavailable; never guess current prices or market values.\n\nPrefer concise, evidence-based findings over generic filler. Separate observed facts from interpretations and state uncertainty. Do not invent details that are not visible or provided by OCR.\n\nUploaded file and OCR context:\n${combinedText}`,
        ...(imageFiles.length ? { images: imageFiles.map((file) => file.buffer.toString("base64")) } : {})
      }]
    };
    let response;
    try {
      response = await generate(payload);
    } catch (visionError) {
      if (!imageFiles.length) throw visionError;
      // Text-only/fallback models can still analyze OCR. Retry without image payloads.
      const fallbackPayload = {
        ...payload,
        messages: [{ ...payload.messages[0], images: undefined, content: `${payload.messages[0].content}\n\nThe selected local model could not process image attachments directly. Analyze only the available OCR text and clearly state that the image itself could not be visually inspected.` }]
      };
      response = await generate(fallbackPayload);
    }
    const raw = await response.json();
    const content = raw?.message?.content || raw?.response || raw?.content || "";
    result = { ...raw, content, message: { ...(raw?.message || {}), content }, extracted: extractedBlocks };
    } finally {
      await releaseSemaphore(queueKey);
    }
    await cacheSet(`record_cache:${cacheKey}`, result, 7 * 24 * 60 * 60);
    analyzeFilesCache.set(cacheKey, result);
    if (analyzeFilesCache.size > 50) analyzeFilesCache.delete(analyzeFilesCache.keys().next().value);
    const files = saveRecordFiles(req.files || []);
    await persistToolRecord({
      userId: req.user.id,
      workspaceTool: "analyzer",
      kind: "analyzer",
      title: String(req.files?.[0]?.originalname || instruction.split("\n")[0]).slice(0, 120),
      files,
      instruction,
      preset,
      additionalContext: text,
      prompt: text,
      modelUsed: model,
      latencyMs: Date.now() - started,
      tokenUsage: result?.eval_count != null ? { promptTokens: result.prompt_eval_count, completionTokens: result.eval_count } : {},
      extractedText: extractedBlocks.join("\n\n"),
      aiOutput: result.content,
      tags: preset ? [preset] : [],
      cached: false,
      status: "completed"
    });
    res.json({ cached: false, ...result });
  } catch (error) { next(error); }
});

app.get("/api/storage/drives", (_req, res, next) => {
  try {
    res.json(availableStorageDrives().map((root) => ({ name: root.slice(0, 2), path: root })));
  } catch (error) { passStorageError(error, next); }
});

app.get("/api/storage/quick-access", (_req, res, next) => {
  try {
    res.json(availableQuickAccessFolders());
  } catch (error) { passStorageError(error, next); }
});

app.get("/api/storage/browse", (req, res, next) => {
  try {
    const target = resolveStoragePath(req.query.path);
    const directory = fs.statSync(target.path);
    if (!directory.isDirectory()) throw storageError("Choose a folder to browse", 400);
    const offset = Number(req.query.offset || 0);
    if (!Number.isSafeInteger(offset) || offset < 0) throw storageError("Invalid folder offset", 400);
    const children = fs.readdirSync(target.path, { withFileTypes: true })
      .filter((entry) => !entry.isSymbolicLink() && (entry.isDirectory() || entry.isFile()))
      .sort((left, right) => Number(right.isDirectory()) - Number(left.isDirectory()) || left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: "base" }));
    const page = children.slice(offset, offset + storagePageSize);
    let inaccessibleCount = 0;
    const entries = [];
    for (const entry of page) {
      const entryPath = path.win32.join(target.path, entry.name);
      let stats;
      try {
        stats = fs.lstatSync(entryPath);
      } catch (error) {
        if (error.code === "EACCES" || error.code === "EPERM") {
          inaccessibleCount++;
          continue;
        }
        throw error;
      }
      if (stats.isSymbolicLink()) continue;
      const type = stats.isDirectory() ? "directory" : stats.isFile() ? "file" : null;
      if (!type) continue;
      entries.push({
        name: entry.name,
        path: entryPath,
        type,
        size: type === "file" ? stats.size : null,
        modifiedAt: stats.mtime.toISOString(),
        ...(type === "file" ? storageFileType(entry.name) : {})
      });
    }
    res.json({
      path: target.path,
      parentPath: target.path.toLowerCase() === target.root.toLowerCase() ? null : path.win32.dirname(target.path),
      entries,
      inaccessibleCount,
      nextOffset: offset + page.length < children.length ? offset + page.length : null
    });
  } catch (error) { passStorageError(error, next); }
});

app.get("/api/storage/preview", (req, res, next) => {
  try {
    const target = resolveStoragePath(req.query.path);
    const stats = fs.statSync(target.path);
    if (!stats.isFile()) throw storageError("Choose a file to preview", 400);
    const fileType = storageFileType(target.path);
    if (fileType.previewKind === "image" || fileType.previewKind === "video" || fileType.previewKind === "audio") {
      res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.type(fileType.mimeType).sendFile(target.path);
      return;
    }
    if (fileType.previewKind !== "text") throw storageError("Preview is not available for this file type. Download it to open it.", 415);
    const descriptor = fs.openSync(target.path, "r");
    let buffer;
    try {
      buffer = Buffer.alloc(Math.min(stats.size, storagePreviewLimit));
      if (buffer.length) fs.readSync(descriptor, buffer, 0, buffer.length, 0);
    } finally {
      fs.closeSync(descriptor);
    }
    res.json({ text: buffer.toString("utf8"), truncated: stats.size > storagePreviewLimit });
  } catch (error) { passStorageError(error, next); }
});

app.get("/api/storage/download", (req, res, next) => {
  try {
    const target = resolveStoragePath(req.query.path);
    if (!fs.statSync(target.path).isFile()) throw storageError("Choose a file to download", 400);
    res.download(target.path, path.win32.basename(target.path), (error) => {
      if (error && !res.headersSent) passStorageError(error, next);
    });
  } catch (error) { passStorageError(error, next); }
});

app.get("/api/documents", (req, res) => {
  const query = String(req.query.q || "").trim().toLowerCase();
  const documents = readDocumentIndex()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((item) => !query || [item.name, item.type, item.text].join(" ").toLowerCase().includes(query));
  res.json(documents);
});

app.post("/api/documents", upload.array("files", 20), async (req, res, next) => {
  try {
    const index = readDocumentIndex();
    const created = [];
    for (const file of req.files || []) {
      let text = "";
      if (file.mimetype === "application/pdf") text = (await pdfParse(file.buffer)).text;
      else if (file.mimetype.startsWith("text/") || /\.(md|csv|json|txt)$/i.test(file.originalname)) text = file.buffer.toString("utf8");
      else if (file.mimetype.startsWith("image/")) text = await recognizeImage(file.buffer);
      else continue;
      const id = crypto.randomUUID();
      const storedName = `${id}-${file.originalname}`.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_");
      fs.writeFileSync(path.join(documentVaultDir, storedName), file.buffer);
      const item = {
        id,
        name: file.originalname,
        storedName,
        mimeType: file.mimetype,
        size: file.size,
        text,
        createdAt: new Date().toISOString()
      };
      index.push(item);
      created.push(item);
      await persistToolRecord({
        userId: req.user.id,
        workspaceTool: "document",
        kind: "document",
        title: file.originalname,
        files: saveRecordFiles([file]),
        instruction: "Document Intelligence upload",
        extractedText: text,
        aiOutput: "",
        tags: ["document"],
        status: "completed"
      });
    }
    writeDocumentIndex(index);
    res.status(201).json(created);
  } catch (error) { next(error); }
});

app.get("/api/documents/:id/open", (req, res) => {
  const document = readDocumentIndex().find((item) => item.id === req.params.id);
  if (!document) return res.status(404).json({ error: "Document not found" });
  res.setHeader("Content-Type", document.mimeType || "application/octet-stream");
  res.sendFile(path.join(documentVaultDir, document.storedName));
});

app.delete("/api/documents/:id", (req, res) => {
  const index = readDocumentIndex();
  const document = index.find((item) => item.id === req.params.id);
  if (!document) return res.status(404).json({ error: "Document not found" });
  const storedPath = path.join(documentVaultDir, document.storedName);
  if (fs.existsSync(storedPath)) fs.unlinkSync(storedPath);
  writeDocumentIndex(index.filter((item) => item.id !== req.params.id));
  res.status(204).end();
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(error.status || 500).json({ error: error.message || "Server error" });
});

export default app;
