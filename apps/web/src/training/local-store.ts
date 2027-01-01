import type { Vec2 } from "@chinese-8-ball/geometry";
import type { PersistSession } from "./persist";

const PENDING_BLIND_KEY = "chinese8.pendingBlindSession";
const SEEN_LAYOUTS_KEY = "chinese8.seenLayouts";
const MARKER_STYLE_KEY = "chinese8.markerStyle";

export type StoredMarkerStyle = "practice-ghost" | "blind-marker";

export type RecordSource = "user" | "automation";

export function trainingSource(
  search = window.location.search,
  webdriver = Boolean(navigator.webdriver),
): RecordSource {
  const params = new URLSearchParams(search);
  if (params.get("source") === "automation" || webdriver) {
    return "automation";
  }
  return "user";
}

export function layoutSeenKey(pocketId: string, cue: Vec2, object: Vec2): string {
  return [
    pocketId,
    cue.x.toFixed(1),
    cue.y.toFixed(1),
    object.x.toFixed(1),
    object.y.toFixed(1),
  ].join(":");
}

export function hasSeenLayout(key: string): boolean {
  return readSeenLayouts().includes(key);
}

export function markLayoutSeen(key: string): void {
  const seen = new Set(readSeenLayouts());
  seen.add(key);
  window.localStorage.setItem(SEEN_LAYOUTS_KEY, JSON.stringify([...seen]));
}

export function savePendingBlind(payload: PersistSession): void {
  window.localStorage.setItem(PENDING_BLIND_KEY, JSON.stringify(payload));
}

export function loadPendingBlind(): PersistSession | null {
  const raw = window.localStorage.getItem(PENDING_BLIND_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as PersistSession;
  } catch {
    return null;
  }
}

export function clearPendingBlind(): void {
  window.localStorage.removeItem(PENDING_BLIND_KEY);
}

export function loadMarkerStyle(): StoredMarkerStyle {
  const raw = window.localStorage.getItem(MARKER_STYLE_KEY);
  return raw === "blind-marker" ? "blind-marker" : "practice-ghost";
}

export function saveMarkerStyle(style: StoredMarkerStyle): void {
  window.localStorage.setItem(MARKER_STYLE_KEY, style);
}

function readSeenLayouts(): string[] {
  const raw = window.localStorage.getItem(SEEN_LAYOUTS_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}
