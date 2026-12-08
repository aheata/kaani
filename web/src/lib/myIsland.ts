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

/** Share/query key: prefer stable numeric id (names collide across atolls). */
export function islandSharePath(island: Pick<SavedIsland, "id" | "name" | "atoll">) {
  return `/?island=${encodeURIComponent(String(island.id))}`;
}

export function islandQueryFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("island");
  return value?.trim() ? value.trim() : null;
}

export function writeIslandQuery(island: Pick<SavedIsland, "id">) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.set("island", String(island.id));
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

export function foldIslandKey(text: string | null | undefined) {
  return (text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-_']/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
