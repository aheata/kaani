import type { Island } from "@/lib/types";

const STORAGE_KEY = "kaani.myIsland";

export type SavedIsland = Pick<Island, "id" | "name" | "atoll" | "category" | "lat" | "lon">;

export function readSavedIsland(): SavedIsland | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedIsland;
    if (!parsed?.id || !parsed?.name) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveIsland(island: SavedIsland) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(island));
}

export function clearSavedIsland() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}

export function islandSharePath(name: string) {
  return `/?island=${encodeURIComponent(name)}`;
}

export function islandQueryFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("island");
  return value?.trim() ? value.trim() : null;
}

export function writeIslandQuery(name: string) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.set("island", name);
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}
