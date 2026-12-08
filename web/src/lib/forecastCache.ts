import { fetchIslandForecast } from "@/lib/api";
import type { IslandForecast } from "@/lib/types";

const TTL_MS = 5 * 60 * 1000;

type Entry = {
  data: IslandForecast;
  savedAt: number;
};

const cache = new Map<number, Entry>();
const inflight = new Map<number, Promise<IslandForecast>>();

export function getCachedForecast(id: number): IslandForecast | null {
  const entry = cache.get(id);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > TTL_MS) {
    cache.delete(id);
    return null;
  }
  return entry.data;
}

export function clearForecastCache(id?: number) {
  if (id == null) cache.clear();
  else cache.delete(id);
}

export function prefetchIslandForecast(id: number, force = false): Promise<IslandForecast> {
  if (!force) {
    const cached = getCachedForecast(id);
    if (cached) return Promise.resolve(cached);
  } else {
    cache.delete(id);
  }

  const pending = inflight.get(id);
  if (pending) return pending;

  const request = fetchIslandForecast(id)
    .then((data) => {
      cache.set(id, { data, savedAt: Date.now() });
      inflight.delete(id);
      return data;
    })
    .catch((err) => {
      inflight.delete(id);
      throw err;
    });

  inflight.set(id, request);
  return request;
}

export async function loadIslandForecast(id: number, force = false): Promise<IslandForecast> {
  return prefetchIslandForecast(id, force);
}
