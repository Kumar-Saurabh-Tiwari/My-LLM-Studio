import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";

type DashboardTelemetry = {
  resources?: {
    cpuPercent: number | null;
    ramPercent: number | null;
    gpu?: { name?: string; vramMb: number | null; vramUsedMb: number | null; vramType?: "dedicated" | "shared"; utilizationPercent?: number | null } | null;
  };
  runningModels?: Array<{ size_vram?: number }>;
  ollamaConnected?: boolean;
};

const telemetryCacheKey = "localai-dashboard-cache";
let snapshot: DashboardTelemetry = {};
try {
  const cached = localStorage.getItem(telemetryCacheKey);
  if (cached) snapshot = JSON.parse(cached) as DashboardTelemetry;
} catch {}
const listeners = new Set<() => void>();
let timer: number | null = null;

function publish(next: DashboardTelemetry) {
  snapshot = next;
  try { localStorage.setItem(telemetryCacheKey, JSON.stringify(next)); } catch {}
  listeners.forEach((listener) => listener());
}

async function refresh() {
  try {
    publish(await api<DashboardTelemetry>("/dashboard"));
  } catch {}
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void refresh();
    timer = window.setInterval(refresh, 5000);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size && timer != null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

export function useLiveTelemetry() {
  useEffect(() => {
    void refresh();
  }, []);
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}
