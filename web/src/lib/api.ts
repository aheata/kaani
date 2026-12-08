import type {
  ActiveStorm,
  HotspotResponse,
  Island,
  IslandForecast,
  MapPoint,
} from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    cache: "no-store",
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || `Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function searchIslands(q: string, limit = 12): Promise<Island[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (q.trim()) params.set("q", q.trim());
  const data = await getJson<{ results: Island[] }>(`/islands?${params}`);
  return data.results;
}

export async function resolveIsland(q: string): Promise<Island> {
  const params = new URLSearchParams({ q: q.trim() });
  return getJson<Island>(`/islands/resolve?${params}`);
}

export type MyIslandSummary = {
  island: Pick<Island, "id" | "name" | "atoll" | "category" | "lat" | "lon">;
  tone: "ok" | "warn" | "danger";
  chance: {
    percent: number | null;
    label: string | null;
    title: string;
    inside_cone: boolean;
    center_percent?: number | null;
  };
  wind: { speed_kmh: number | null; gust_kmh: number | null };
  rain: { next_24h_mm: number | null };
  sea: { wave_height_m: number | null; label: string; note: string };
  advice: string[];
  distance_now_km?: number | null;
  closest_approach_km?: number | null;
  storm_name?: string;
  fetched_at?: string;
  warning_level?: string;
};

export async function fetchMyIslandSummary(id: number): Promise<MyIslandSummary> {
  return getJson<MyIslandSummary>(`/islands/${id}/mysummary`);
}

export async function fetchMapPoints(): Promise<MapPoint[]> {
  const data = await getJson<{ points: MapPoint[] }>("/islands/map");
  return data.points;
}

export async function fetchIslandForecast(id: number): Promise<IslandForecast> {
  return getJson<IslandForecast>(`/islands/${id}/forecast`);
}

export async function fetchIslandProximity(id: number): Promise<{
  island: Island;
  proximity: IslandForecast["impacts"]["proximity"];
  warnings: IslandForecast["warnings"];
}> {
  return getJson(`/islands/${id}/proximity`);
}

export async function fetchActiveStorm(): Promise<ActiveStorm> {
  return getJson<ActiveStorm>("/storms/active");
}

export async function refreshActiveStorm(force = false): Promise<{
  ok: boolean;
  changed?: boolean;
  warning_nr?: number;
  error?: string;
}> {
  const q = force ? "?force=true" : "";
  const response = await fetch(`${API_URL}/storms/active/refresh${q}`, {
    method: "POST",
    cache: "no-store",
  });
  const data = (await response.json()) as {
    ok: boolean;
    changed?: boolean;
    warning_nr?: number;
    error?: string;
  };
  if (!response.ok && data.ok !== false) {
    throw new Error(data.error || `Refresh failed: ${response.status}`);
  }
  return data;
}

export async function fetchHotspotIslands(limit = 40): Promise<HotspotResponse> {
  return getJson<HotspotResponse>(`/storms/active/hotspots?limit=${limit}&per_atoll=2`);
}

export type IslandCurrentWind = {
  id: number;
  wind_speed_kmh: number | null;
  wind_gusts_kmh: number | null;
  ok: boolean;
};

export async function fetchIslandsCurrentWind(ids: number[]): Promise<IslandCurrentWind[]> {
  if (!ids.length) return [];
  const params = new URLSearchParams({ ids: ids.slice(0, 12).join(",") });
  const data = await getJson<{ results: IslandCurrentWind[] }>(
    `/storms/active/hotspots/wind?${params}`,
  );
  return data.results;
}
