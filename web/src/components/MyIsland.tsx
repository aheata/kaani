"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Link2, MapPin, RefreshCw } from "lucide-react";
import { IslandSearch } from "@/components/IslandSearch";
import { fetchMyIslandSummary, resolveIsland, type MyIslandSummary } from "@/lib/api";
import {
  clearSavedIsland,
  foldIslandKey,
  islandSharePath,
  readSavedIsland,
  saveIsland,
  type SavedIsland,
  writeIslandQuery,
} from "@/lib/myIsland";
import { formatWindBoth } from "@/lib/units";
import type { Island } from "@/lib/types";

type Props = {
  onOpenDetail?: (id: number) => void;
};

export function MyIsland({ onOpenDetail }: Props) {
  const [saved, setSaved] = useState<SavedIsland | null>(null);
  const [summary, setSummary] = useState<MyIslandSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadSummary = useCallback(async (island: SavedIsland) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMyIslandSummary(island.id);
      setSummary(data);
    } catch (err) {
      setSummary(null);
      setError(err instanceof Error ? err.message : "Could not load island summary");
    } finally {
      setLoading(false);
    }
  }, []);

  const adoptIsland = useCallback(
    async (island: Island | SavedIsland) => {
      const savedIsland: SavedIsland = {
        id: island.id,
        name: island.name,
        atoll: island.atoll,
        category: island.category,
        lat: island.lat,
        lon: island.lon,
      };
      saveIsland(savedIsland);
      writeIslandQuery(savedIsland);
      setSaved(savedIsland);
      setPicking(false);
      await loadSummary(savedIsland);
    },
    [loadSummary],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const fromUrl = new URLSearchParams(window.location.search).get("island")?.trim();
      const local = readSavedIsland();
      try {
        if (fromUrl) {
          // Ambiguous legacy links used name only (e.g. ?island=Dhidhdhoo).
          // Prefer the user's saved island when the name matches.
          const urlIsId = /^\d+$/.test(fromUrl);
          if (
            !urlIsId &&
            local &&
            foldIslandKey(local.name) === foldIslandKey(fromUrl.split(/[|,·]/)[0] || fromUrl)
          ) {
            if (cancelled) return;
            writeIslandQuery(local);
            setSaved(local);
            await loadSummary(local);
            return;
          }
          const island = await resolveIsland(fromUrl);
          if (cancelled) return;
          await adoptIsland(island);
          return;
        }
        if (local) {
          if (cancelled) return;
          setSaved(local);
          writeIslandQuery(local);
          await loadSummary(local);
          return;
        }
        if (!cancelled) {
          setPicking(true);
          setLoading(false);
        }
      } catch (err) {
        if (cancelled) return;
        if (local) {
          setSaved(local);
          writeIslandQuery(local);
          setError(
            err instanceof Error
              ? err.message
              : `Could not open “${fromUrl}”. Showing your saved island.`,
          );
          await loadSummary(local);
        } else {
          setPicking(true);
          setError(err instanceof Error ? err.message : "Could not resolve island link");
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adoptIsland, loadSummary]);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setInterval(() => {
      void loadSummary(saved);
    }, 3 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [saved, loadSummary]);

  const onShare = async () => {
    if (!saved) return;
    const url = `${window.location.origin}${islandSharePath(saved)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Kaani · ${saved.name}`,
          text: `Storm outlook for ${saved.name}`,
          url,
        });
        return;
      }
    } catch {
      // fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Could not copy link");
    }
  };

  const toneClass =
    summary?.tone === "danger"
      ? "border-[color:var(--accent)]/35 bg-[color:var(--accent-soft)]"
      : summary?.tone === "warn"
        ? "border-amber-400/30 bg-amber-400/[0.08]"
        : "border-white/12 bg-white/[0.04]";

  if (!saved && picking) {
    return (
      <section className="relative z-50 animate-fade rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 sm:px-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 shrink-0 sm:max-w-[11rem]">
            <p className="text-[10px] uppercase tracking-[0.14em] text-[color:var(--accent)]">
              My island
            </p>
            <p className="truncate text-sm text-[color:var(--ink)]">Set your island</p>
          </div>
          <div className="relative z-50 min-w-0 flex-1">
            <IslandSearch
              compact
              placeholder="Search island…"
              onSelect={(island) => void adoptIsland(island)}
            />
          </div>
        </div>
        {error ? <p className="mt-1.5 text-xs text-[color:var(--accent)]">{error}</p> : null}
      </section>
    );
  }

  return (
    <section className={`animate-fade overflow-hidden rounded-2xl border sm:rounded-3xl ${toneClass}`}>
      <div className="px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--accent)]">
              My island
            </p>
            <h2 className="mt-1 flex items-center gap-2 font-[family-name:var(--font-display)] text-2xl text-[color:var(--ink)] sm:text-3xl">
              <MapPin className="h-5 w-5 shrink-0 text-[color:var(--accent)]" aria-hidden />
              <span className="truncate">{saved?.name ?? "—"}</span>
            </h2>
            <p className="mt-1 text-sm text-[color:var(--muted)]">
              {[saved?.atoll, saved?.category].filter(Boolean).join(" · ") || "Maldives"}
              {summary?.storm_name ? ` · vs ${summary.storm_name}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onShare()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 px-3 py-1.5 text-xs text-[color:var(--muted)] transition hover:border-white/25 hover:text-[color:var(--ink)]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Share link"}
            </button>
            <button
              type="button"
              onClick={() => setPicking((v) => !v)}
              className="rounded-full border border-white/12 px-3 py-1.5 text-xs text-[color:var(--muted)] transition hover:border-white/25 hover:text-[color:var(--ink)]"
            >
              Change
            </button>
            <button
              type="button"
              onClick={() => saved && void loadSummary(saved)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 px-3 py-1.5 text-xs text-[color:var(--muted)] transition hover:border-white/25 hover:text-[color:var(--ink)]"
              aria-label="Refresh island summary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {picking ? (
          <div className="mt-4">
            <IslandSearch
              compact
              placeholder="Switch island…"
              onSelect={(island) => void adoptIsland(island)}
            />
            <button
              type="button"
              className="mt-2 text-xs text-[color:var(--muted)] underline-offset-2 hover:text-[color:var(--ink)] hover:underline"
              onClick={() => {
                clearSavedIsland();
                setSaved(null);
                setSummary(null);
                setPicking(true);
                const url = new URL(window.location.href);
                url.searchParams.delete("island");
                window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
              }}
            >
              Clear saved island
            </button>
          </div>
        ) : null}

        {error ? <p className="mt-3 text-sm text-[color:var(--accent)]">{error}</p> : null}

        {loading && !summary ? (
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-white/[0.05]" />
            ))}
          </div>
        ) : null}

        {summary ? (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Metric
                label="Chance"
                value={
                  summary.chance.percent != null ? `${Math.round(summary.chance.percent)}%` : "—"
                }
                hint={
                  summary.chance.inside_cone
                    ? "Inside forecast cone"
                    : summary.chance.label || "Major wind field"
                }
              />
              <Metric
                label="Wind"
                value={formatWindBoth(summary.wind.speed_kmh)}
                hint={
                  summary.wind.gust_kmh != null
                    ? `Gusts ${formatWindBoth(summary.wind.gust_kmh)}`
                    : "Now"
                }
              />
              <Metric
                label="Rain"
                value={
                  summary.rain.next_24h_mm != null
                    ? `${Math.round(summary.rain.next_24h_mm)} mm`
                    : "—"
                }
                hint="Next 24h"
              />
              <Metric
                label="Sea"
                value={
                  summary.sea.wave_height_m != null
                    ? `${summary.sea.wave_height_m.toFixed(1)} m`
                    : "—"
                }
                hint="Waves near island"
              />
            </div>

            <div className="mt-5">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
                What to do
              </p>
              <ul className="mt-2 space-y-2">
                {summary.advice.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm text-[color:var(--ink)]">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--accent)]" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-[color:var(--muted)]">
              {summary.closest_approach_km != null ? (
                <span>Closest approach ~{Math.round(summary.closest_approach_km)} km</span>
              ) : null}
              {summary.distance_now_km != null ? (
                <span>Now {Math.round(summary.distance_now_km)} km from storm</span>
              ) : null}
              {onOpenDetail && saved ? (
                <button
                  type="button"
                  className="text-[color:var(--accent)] hover:underline"
                  onClick={() => onOpenDetail(saved.id)}
                >
                  Full island detail
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-3">
      <p className="text-[10px] uppercase tracking-[0.14em] text-[color:var(--muted)]">{label}</p>
      <p className="mt-1 text-lg font-semibold leading-tight text-[color:var(--ink)] sm:text-xl">
        {value}
      </p>
      <p className="mt-1 text-[11px] text-[color:var(--muted)]">{hint}</p>
    </div>
  );
}
