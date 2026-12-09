"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { HeaderCountdown } from "@/components/CrossingCountdown";
import { HotspotIslands } from "@/components/HotspotIslands";
import { IslandDetailModal } from "@/components/IslandDetailModal";
import { MyIsland } from "@/components/MyIsland";
import { WindSimulator } from "@/components/WindSimulator";
import {
  fetchActiveStorm,
  fetchHotspotIslands,
  fetchIslandProximity,
  fetchMapPoints,
  refreshActiveStorm,
} from "@/lib/api";
import {
  clearForecastCache,
  getCachedForecast,
  loadIslandForecast,
  prefetchIslandForecast,
} from "@/lib/forecastCache";
import type {
  ActiveStorm,
  HotspotIsland,
  Island,
  IslandForecast,
  IslandPreview,
  MapPoint,
} from "@/lib/types";

const IslandMap = dynamic(
  () => import("@/components/IslandMap").then((mod) => mod.IslandMap),
  {
    ssr: false,
    loading: () => <div className="h-full w-full animate-pulse bg-[#07101f]" />,
  },
);

export function StormApp() {
  const [points, setPoints] = useState<MapPoint[]>([]);
  const [storm, setStorm] = useState<ActiveStorm | null>(null);
  const [hotspots, setHotspots] = useState<HotspotIsland[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [forecast, setForecast] = useState<IslandForecast | null>(null);
  const [preview, setPreview] = useState<IslandPreview | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [loadingForecast, setLoadingForecast] = useState(false);
  const [loadingStorm, setLoadingStorm] = useState(true);
  const [loadingHotspots, setLoadingHotspots] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);
  const [hotspotError, setHotspotError] = useState<string | null>(null);
  const [forecastError, setForecastError] = useState<string | null>(null);
  const [activeTauH, setActiveTauH] = useState(0);
  const [dataUpdatedAt, setDataUpdatedAt] = useState<string | null>(null);

  const loadLiveData = useCallback(async (opts?: { initial?: boolean; refreshRemote?: boolean }) => {
    if (opts?.refreshRemote) {
      try {
        await refreshActiveStorm(false);
      } catch {
        // Keep serving last good local dataset if JTWC pull fails.
      }
    }

    const [mapResult, stormResult, hotspotResult] = await Promise.allSettled([
      opts?.initial ? fetchMapPoints() : Promise.resolve(null),
      fetchActiveStorm(),
      fetchHotspotIslands(40),
    ]);

    if (mapResult.status === "fulfilled" && mapResult.value) setPoints(mapResult.value);
    else if (mapResult.status === "rejected") {
      setMapError(mapResult.reason instanceof Error ? mapResult.reason.message : "Map failed");
    }

    if (stormResult.status === "fulfilled") {
      setStorm(stormResult.value);
      setDataUpdatedAt(
        stormResult.value.auto_refresh?.refreshed_at ||
          stormResult.value.fetched_at ||
          new Date().toISOString(),
      );
      setMapError(null);
    } else if (opts?.initial) {
      setMapError(
        stormResult.reason instanceof Error ? stormResult.reason.message : "Storm data failed",
      );
    }

    if (hotspotResult.status === "fulfilled") {
      setHotspots(hotspotResult.value.results);
      setHotspotError(null);
      clearForecastCache();
    } else if (opts?.initial) {
      const raw =
        hotspotResult.reason instanceof Error
          ? hotspotResult.reason.message
          : "Could not rank islands";
      setHotspotError(raw.includes("less_than_equal") ? "Could not load ranked islands." : raw);
    }

    if (opts?.initial) {
      setLoadingStorm(false);
      setLoadingHotspots(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (cancelled) return;
      await loadLiveData({ initial: true, refreshRemote: true });
    })();

    // Pull fresh JTWC on an interval, then reload storm + hotspot cards.
    const refreshTimer = window.setInterval(() => {
      void loadLiveData({ refreshRemote: true });
    }, 10 * 60 * 1000);

    // Re-read API data more often so Open-Meteo winds / hotspots stay current.
    const pollTimer = window.setInterval(() => {
      void loadLiveData();
    }, 2 * 60 * 1000);

    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      window.clearInterval(pollTimer);
    };
  }, [loadLiveData]);

  const previewFromHotspot = useCallback(
    (id: number): IslandPreview | null => {
      const hit = hotspots.find((row) => row.island.id === id);
      if (!hit) return null;
      return {
        island: hit.island,
        closest_approach_km: hit.closest_approach_km,
        center_percent: hit.center_percent,
        major_percent: hit.major_percent,
        label: hit.label,
        inside_cone: hit.inside_cone,
      };
    },
    [hotspots],
  );

  const selectIsland = useCallback(
    async (id: number, seed?: IslandPreview | null) => {
      setSelectedId(id);
      setDetailOpen(true);
      setForecastError(null);

      const cached = getCachedForecast(id);
      const instant = seed ?? previewFromHotspot(id);
      setPreview(instant);
      setForecast(cached);
      setLoadingForecast(!cached);

      if (!instant?.path_probability && !cached) {
        void fetchIslandProximity(id)
          .then((data) => {
            setPreview((prev) => ({
              island: data.island,
              closest_approach_km: data.proximity.closest_approach_km,
              distance_now_km: data.proximity.distance_now_km,
              center_percent: data.proximity.path_probability?.center?.percent ?? prev?.center_percent,
              major_percent: data.proximity.path_probability?.major_field?.percent ?? prev?.major_percent,
              label: data.proximity.path_probability?.label ?? prev?.label,
              inside_cone: data.proximity.path_probability?.inside_cone ?? prev?.inside_cone,
              path_probability: data.proximity.path_probability,
            }));
          })
          .catch(() => {
            /* full forecast may still succeed */
          });
      }

      try {
        const data = await loadIslandForecast(id);
        setForecast(data);
        setPreview({
          island: data.island,
          closest_approach_km: data.impacts.proximity.closest_approach_km,
          distance_now_km: data.impacts.proximity.distance_now_km,
          center_percent: data.impacts.proximity.path_probability?.center?.percent ?? null,
          major_percent: data.impacts.proximity.path_probability?.major_field?.percent ?? null,
          label: data.impacts.proximity.path_probability?.label ?? null,
          inside_cone: data.impacts.proximity.path_probability?.inside_cone,
          path_probability: data.impacts.proximity.path_probability,
        });
      } catch (err) {
        if (!cached) setForecast(null);
        setForecastError(err instanceof Error ? err.message : "Forecast request failed");
      } finally {
        setLoadingForecast(false);
      }
    },
    [previewFromHotspot],
  );

  const closeDetail = useCallback(() => {
    setDetailOpen(false);
  }, []);

  const onSearchSelect = useCallback(
    (island: Island) => {
      void selectIsland(island.id, {
        island: {
          id: island.id,
          name: island.name,
          atoll: island.atoll,
          category: island.category,
          lat: island.lat,
          lon: island.lon,
        },
      });
    },
    [selectIsland],
  );

  const onPrefetch = useCallback((id: number) => {
    void prefetchIslandForecast(id);
  }, []);

  return (
    <div className="min-h-screen bg-[color:var(--bg)] text-[color:var(--ink)]">
      <div className="pointer-events-none fixed inset-0 z-[1] storm-wash" />

      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[color:var(--bg)]/95 pt-[env(safe-area-inset-top)] shadow-[0_8px_28px_rgba(0,0,0,0.35)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-3 py-3 sm:gap-4 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span
              aria-hidden
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[color:var(--accent-soft)] ring-1 ring-[color:var(--accent)]/40 sm:h-10 sm:w-10"
            >
              <span className="absolute inset-1 rounded-lg border border-[color:var(--accent)]/25" />
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[color:var(--accent)] shadow-[0_0_12px_rgba(255,106,26,0.8)]" />
            </span>
            <div className="min-w-0 leading-none">
              <p className="font-[family-name:var(--font-display)] text-[1.55rem] font-semibold tracking-[-0.03em] text-[color:var(--ink)] sm:text-[1.85rem]">
                Kaani
              </p>
              <p className="mt-1 hidden text-[10px] uppercase tracking-[0.18em] text-[color:var(--muted)] sm:block">
                Storm intelligence
              </p>
            </div>
          </div>

          <HeaderCountdown storm={loadingStorm ? null : storm} />
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-3 pb-16 pt-[calc(4.75rem+env(safe-area-inset-top))] sm:px-6 sm:pt-[calc(5.5rem+env(safe-area-inset-top))]">
        {storm?.official_warning ? (
          <div className="mb-5 sm:mb-6">
            <AlertBanner warning={storm.official_warning} crossing={storm.crossing_window} />
            <p className="mt-2 px-0.5 text-[11px] text-[color:var(--muted)] sm:text-xs">
              {storm.category} · {Math.round(storm.male_context.distance_now_km)} km from Malé
              {storm.motion
                ? ` · ${Math.round(storm.motion.speed_kmh)} km/h${
                    storm.motion.direction_label ? ` ${storm.motion.direction_label}` : ""
                  }`
                : ""}
              {dataUpdatedAt
                ? ` · ${new Intl.DateTimeFormat("en-GB", {
                    timeZone: "Indian/Maldives",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                  }).format(new Date(dataUpdatedAt))} MVT`
                : ""}
            </p>
          </div>
        ) : null}

        <div className="relative z-50 mb-4 sm:mb-5">
          <MyIsland onOpenDetail={(id) => void selectIsland(id)} />
        </div>

        <HotspotIslands
          items={hotspots}
          loading={loadingHotspots}
          error={hotspotError}
          selectedId={selectedId}
          onSelect={(id) => void selectIsland(id)}
          onSearchSelect={onSearchSelect}
          onPrefetch={onPrefetch}
        />

        {mapError ? (
          <p className="mt-6 rounded-2xl border border-[color:var(--accent)]/30 bg-[color:var(--accent-soft)] px-4 py-3 text-sm text-[color:var(--accent)]">
            {mapError}
          </p>
        ) : null}

        <section className="mt-10 sm:mt-14">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--accent)]">
            Where it is
          </p>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-[1.75rem] text-[color:var(--ink)] sm:text-4xl">
            The likely path
          </h2>
          <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-[color:var(--muted)] sm:text-[15px]">
            JTWC forecast track for Cyclone Kaani. Move the storm along the path with the day
            buttons. Tap an atoll on the map for the same island detail popup.
          </p>

          {storm ? (
            <div className="-mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible">
              {storm.track
                .filter((p) => p.tau_h === 0 || p.tau_h % 24 === 0 || p.tau_h === 12)
                .map((point) => {
                  const selected = activeTauH === point.tau_h;
                  const label =
                    point.tau_h === 0
                      ? "Now"
                      : point.tau_h % 24 === 0
                        ? `+${point.tau_h / 24}d`
                        : `+${point.tau_h}h`;
                  return (
                    <button
                      key={point.tau_h}
                      type="button"
                      onClick={() => setActiveTauH(point.tau_h)}
                      className={`shrink-0 rounded-full px-3.5 py-2 text-sm transition ${
                        selected
                          ? "bg-[color:var(--accent)] text-[#1a0b04]"
                          : "border border-white/10 bg-white/[0.03] text-[color:var(--muted)] hover:border-white/20 hover:text-[color:var(--ink)]"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
            </div>
          ) : null}

          <div className="mt-5 overflow-hidden rounded-2xl border border-[#24385f] bg-[#07101f] shadow-[0_30px_80px_rgba(0,0,0,0.28)] sm:mt-6 sm:rounded-3xl">
            <div className="relative h-[min(52vh,420px)] w-full sm:h-[min(62vh,560px)]">
              <IslandMap
                points={points}
                selectedId={selectedId}
                storm={storm}
                activeTauH={activeTauH}
                onSelect={(id) => void selectIsland(id)}
              />
              <div className="pointer-events-none absolute bottom-3 left-3 rounded-2xl border border-[#24385f] bg-[#07101f]/90 px-3 py-2 text-[11px] text-[#8fa4c8] backdrop-blur">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[color:var(--accent)]" />
                  Kaani track
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-teal-300/90" />
                  Atolls
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-white" />
                  Malé
                </div>
              </div>
            </div>
          </div>
          {storm ? (
            <p className="mt-3 text-sm text-[color:var(--muted)]">
              {activeTauH === 0 ? "Now" : `+${activeTauH}h`}: about{" "}
              {storm.track.find((p) => p.tau_h === activeTauH)?.lat.toFixed(2) ?? "—"}°N{" "}
              {storm.track.find((p) => p.tau_h === activeTauH)?.lon.toFixed(2) ?? "—"}°E
              {activeTauH === 0
                ? `, ${Math.round(storm.male_context.distance_now_km)} km from Malé`
                : ""}
              . Cone is forecast uncertainty, not a danger zone.
            </p>
          ) : null}
          <p className="mt-2 text-xs leading-relaxed text-[color:var(--muted)]">
            Track points from JTWC 06B
            {storm?.jtwc_warning_nr != null
              ? ` Warning ${String(storm.jtwc_warning_nr).padStart(3, "0")}`
              : ""}
            . This is not the Met Office chart — official warnings stay authoritative.
          </p>
        </section>

        <div className="mt-14 sm:mt-16">
          <WindSimulator
            seedMph={
              storm?.current?.wind_kmh != null
                ? Math.round(storm.current.wind_kmh / 1.60934)
                : 40
            }
          />
        </div>

        <footer className="mt-16 border-t border-white/8 pt-6 text-sm leading-relaxed text-[color:var(--muted)]">
          <p>
            Not an official warning service. For safety decisions, follow the Maldives Met Service
            and NDMA.
          </p>
          <p className="mt-2 text-xs">
            Sources: MMS Alert White · JTWC 06B · Open-Meteo · OneMap Maldives
          </p>
        </footer>
      </main>

      <IslandDetailModal
        open={detailOpen}
        forecast={forecast}
        preview={preview}
        loading={loadingForecast}
        error={forecastError}
        onClose={closeDetail}
      />
    </div>
  );
}
