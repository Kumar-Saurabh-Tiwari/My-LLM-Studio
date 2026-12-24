import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import Tesseract from "tesseract.js";
import pdfParse from "pdf-parse";
import mongoose from "mongoose";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import si from "systeminformation";
import Conversation from "./models/Conversation.js";
import { health, models, ps, show, generate, pull, remove } from "./services/ollama.service.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "25mb" }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
const documentVaultDir = path.resolve(process.cwd(), "data", "documents");
const documentIndexPath = path.resolve(documentVaultDir, "index.json");
fs.mkdirSync(documentVaultDir, { recursive: true });
function readDocumentIndex() {
  try { return JSON.parse(fs.readFileSync(documentIndexPath, "utf8")); } catch { return []; }
}
function writeDocumentIndex(items) { fs.writeFileSync(documentIndexPath, JSON.stringify(items, null, 2)); }
const memoryConversations = [];
let runtimeDefaultModel = process.env.DEFAULT_MODEL || "qwen3.5:4b";
const aiRequests = [];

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
  const [currentLoad, memory, graphics, cpuTemp, fans, battery, fsSize, networkStats, systemInfo, cpuInfo, osInfo, timeInfo, processes] = await Promise.all([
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
    si.processes().catch(() => null)
  ]);
  const controller = graphics?.controllers?.[0];
  const disk = fsSize?.find((item) => item.mount?.match(/^[A-Z]:/i)) || fsSize?.[0];
  const network = networkStats?.[0];
  const cpuPercent = currentLoad?.currentLoad ?? null;
  const totalMemory = memory?.total;
  const usedMemory = memory?.active ?? (totalMemory ? totalMemory - (memory.available || 0) : null);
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
    gpu: controller ? {
      name: controller.model || "Unknown GPU",
      vramMb: controller.vram || null,
      vramUsedMb: controller.vramUsed || null,
      temperatureC: controller.temperatureGpu ?? null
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

async function conversationCreate(body) {
  if (mongoose.connection.readyState === 1) return Conversation.create(body);
  const conversation = { _id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...body };
  memoryConversations.unshift(conversation);
  return conversation;
}

async function conversationList() {
  if (mongoose.connection.readyState === 1) return Conversation.find().sort({ updatedAt: -1 }).lean();
  return memoryConversations;
}

async function conversationGet(id) {
  if (mongoose.connection.readyState === 1) return Conversation.findById(id).lean();
  return memoryConversations.find((item) => item._id === id) || null;
}

async function conversationSave(id, body) {
  if (mongoose.connection.readyState === 1) return Conversation.findByIdAndUpdate(id, body, { new: true }).lean();
  const index = memoryConversations.findIndex((item) => item._id === id);
  if (index < 0) return null;
  memoryConversations[index] = { ...memoryConversations[index], ...body, updatedAt: new Date() };
  return memoryConversations[index];
}

async function ollamaChat(payload) {
  const response = await generate(payload);
  if (!payload.stream) return response.json();
  return response;
}

app.get("/api/health", async (_req, res, next) => {
  try {
    const status = await health();
    res.json({ status: "ok", ollama: status, mongodb: mongoose.connection.readyState === 1 ? "connected" : "memory-fallback" });
  } catch (error) { next(error); }
});

app.get("/api/dashboard", async (_req, res, next) => {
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
      conversations: (await conversationList()).slice(0, 8),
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
        gpu: system.gpu ? `${system.gpu.name}${system.gpu.vramMb ? ` · ${system.gpu.vramMb} MB VRAM` : ""}` : "No GPU reported by system telemetry",
        cpuPercent: system.cpuPercent,
        cpuTemperatureC: system.cpuTemperatureC,
        fanRpm: system.fanRpm,
        powerWatts: system.powerWatts
      }
    });
  } catch (error) { next(error); }
});

app.put("/api/settings", async (req, res, next) => {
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

app.get("/api/conversations", async (_req, res, next) => {
  try { res.json(await conversationList()); } catch (error) { next(error); }
});

app.post("/api/conversations", async (req, res, next) => {
  try { res.status(201).json(await conversationCreate(req.body)); } catch (error) { next(error); }
});

app.get("/api/conversations/:id", async (req, res, next) => {
  try {
    const conversation = await conversationGet(req.params.id);
    if (!conversation) return res.status(404).json({ error: "Conversation not found" });
    res.json(conversation);
  } catch (error) { next(error); }
});

app.put("/api/conversations/:id", async (req, res, next) => {
  try {
    const conversation = await conversationSave(req.params.id, req.body);
    if (!conversation) return res.status(404).json({ error: "Conversation not found" });
    res.json(conversation);
  } catch (error) { next(error); }
});

app.post("/api/chat", async (req, res, next) => {
  try {
    const response = await ollamaChat(req.body);
    if (req.body.stream !== false) {
      res.setHeader("Content-Type", "application/x-ndjson");
      res.setHeader("Cache-Control", "no-cache");
      for await (const chunk of response.body) res.write(chunk);
      res.end();
    } else {
      res.json(response);
    }
  } catch (error) { next(error); }
});

app.post("/api/analyze", async (req, res, next) => {
  try {
    const { text = "", instruction = "Analyze the following content.", model = runtimeDefaultModel } = req.body;
    const response = await generate({ model, stream: false, messages: [{ role: "user", content: `${instruction}\n\n${text}` }] });
    res.json(await response.json());
  } catch (error) { next(error); }
});

app.post("/api/ocr", upload.array("files", 10), async (req, res, next) => {
  try {
    const documents = [];
    for (const file of req.files || []) {
      let text = "";
      if (file.mimetype === "application/pdf") text = (await pdfParse(file.buffer)).text;
      else {
        const result = await Tesseract.recognize(file.buffer, "eng");
        text = result.data.text;
      }
      documents.push({ name: file.originalname, text });
    }
    res.json(documents);
  } catch (error) { next(error); }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(error.status || 500).json({ error: error.message || "Server error" });
});

export default app;
