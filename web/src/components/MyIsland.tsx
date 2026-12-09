"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Download, Link2, MapPin, RefreshCw, Share2, X } from "lucide-react";
import { IslandSearch } from "@/components/IslandSearch";
import {
  fetchActiveStorm,
  fetchMapPoints,
  fetchMyIslandSummary,
  resolveIsland,
  type MyIslandSummary,
} from "@/lib/api";
import {
  clearSavedIsland,
  foldIslandKey,
  islandSharePath,
  readSavedIsland,
  saveIsland,
  type SavedIsland,
  writeIslandQuery,
} from "@/lib/myIsland";
import {
  renderMyIslandStoryCard,
  shareOrDownloadStoryCard,
  type StoryMapData,
} from "@/lib/storyCard";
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
  const [storyBusy, setStoryBusy] = useState(false);
  const [storyPreview, setStoryPreview] = useState<string | null>(null);
  const [storyBlob, setStoryBlob] = useState<Blob | null>(null);
  const [storyNote, setStoryNote] = useState<string | null>(null);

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

  const shareUrlFor = useCallback((island: SavedIsland) => {
    return `${window.location.origin}${islandSharePath(island)}`;
  }, []);

  const onShare = async () => {
    if (!saved) return;
    const url = shareUrlFor(saved);
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Kaani · ${saved.name}`,
          text: `Check ${saved.name} on Kaani — live storm outlook for the Maldives.`,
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

  const openStoryPreview = async () => {
    if (!saved) return;
    setStoryBusy(true);
    setStoryNote(null);
    setError(null);
    try {
      let liveSummary = summary;
      if (!liveSummary || liveSummary.chance.percent == null) {
        liveSummary = await fetchMyIslandSummary(saved.id);
        setSummary(liveSummary);
      }

      const storm = await fetchActiveStorm();
      const coneGeom = storm.geometry?.cone?.geometry;
      let coneRing: StoryMapData["coneRing"] = null;
      if (coneGeom && coneGeom.type === "Polygon" && Array.isArray(coneGeom.coordinates?.[0])) {
        coneRing = coneGeom.coordinates[0].map(
          (c) => [Number(c[0]), Number(c[1])] as [number, number],
        );
      }

      const points = await fetchMapPoints();
      // Keep the chain readable: prefer one island per atoll, then fill a bit more.
      const byAtoll = new Map<string, { id: number; lat: number; lon: number }>();
      for (const p of points) {
        if (p.id === saved.id) continue;
        const key = p.atoll || String(p.id);
        const prefer =
          /residential|capital|city/i.test(p.category || "") ||
          /mal[eé]|hulhumal|addu|kulhudhuffushi|fuvahmulah|hithadhoo/i.test(p.name);
        const existing = byAtoll.get(key);
        if (!existing || prefer) {
          byAtoll.set(key, { id: p.id, lat: p.lat, lon: p.lon });
        }
      }
      let others = [...byAtoll.values()];
      if (others.length < 40) {
        const extras = points
          .filter((p) => p.id !== saved.id && !others.some((o) => o.id === p.id))
          .filter((_, i) => i % 18 === 0)
          .slice(0, 50)
          .map((p) => ({ id: p.id, lat: p.lat, lon: p.lon }));
        others = [...others, ...extras];
      }

      const map: StoryMapData = {
        track: (storm.track || []).map((p) => ({ lat: p.lat, lon: p.lon })),
        coneRing,
        island: { id: saved.id, lat: saved.lat, lon: saved.lon, name: saved.name },
        others,
      };

      const url = shareUrlFor(saved);
      const blob = await renderMyIslandStoryCard({
        island: saved,
        summary: liveSummary,
        shareUrl: url,
        hostLabel: window.location.host.replace(/^www\./, ""),
        map,
      });
      if (storyPreview) URL.revokeObjectURL(storyPreview);
      setStoryBlob(blob);
      setStoryPreview(URL.createObjectURL(blob));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build story card");
    } finally {
      setStoryBusy(false);
    }
  };

  const closeStoryPreview = () => {
    if (storyPreview) URL.revokeObjectURL(storyPreview);
    setStoryPreview(null);
    setStoryBlob(null);
    setStoryNote(null);
  };

  const onShareStory = async () => {
    if (!saved || !storyBlob) return;
    setStoryBusy(true);
    setStoryNote(null);
    try {
      const url = shareUrlFor(saved);
      const result = await shareOrDownloadStoryCard({
        blob: storyBlob,
        filename: `kaani-${saved.name.replace(/\s+/g, "-").toLowerCase()}-story.png`,
        title: `Kaani · ${saved.name}`,
        text: `Check ${saved.name} live on Kaani — open ${url}`,
        url,
      });
      setStoryNote(
        result === "shared"
          ? "Opened share sheet — pick Instagram Stories or Snapchat, then paste the link sticker if you can."
          : "Image saved + link copied. Add the image to your story, then paste the link.",
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Could not share story card");
    } finally {
      setStoryBusy(false);
    }
  };

  useEffect(() => {
    return () => {
      if (storyPreview) URL.revokeObjectURL(storyPreview);
    };
  }, [storyPreview]);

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
              onClick={() => void openStoryPreview()}
              disabled={storyBusy || !saved}
              className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--accent)]/40 bg-[color:var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[color:var(--accent)] transition hover:border-[color:var(--accent)]/70 disabled:opacity-60"
            >
              <Share2 className={`h-3.5 w-3.5 ${storyBusy ? "animate-pulse" : ""}`} />
              {storyBusy ? "Building…" : "Share story"}
            </button>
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

      {storyPreview ? (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-3 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Story card preview"
          onClick={closeStoryPreview}
        >
          <div
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/12 bg-[#0b1324] p-4 shadow-[0_30px_80px_rgba(0,0,0,0.55)] sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--accent)]">
                  Story card
                </p>
                <p className="mt-1 text-sm text-[color:var(--muted)]">
                  9:16 for Instagram / Snapchat — your link is baked into the image.
                </p>
              </div>
              <button
                type="button"
                onClick={closeStoryPreview}
                className="rounded-full border border-white/12 p-2 text-[color:var(--muted)] hover:text-[color:var(--ink)]"
                aria-label="Close story preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-black/30">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={storyPreview}
                alt={`Kaani story card for ${saved?.name ?? "island"}`}
                className="mx-auto block h-auto w-full max-w-[280px] sm:max-w-[320px]"
              />
            </div>

            {storyNote ? (
              <p className="mt-3 text-xs leading-relaxed text-[color:var(--muted)]">{storyNote}</p>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-[color:var(--muted)]">
                Share opens your phone sheet (pick Stories), or saves the PNG and copies the link so
                friends can open your island on Kaani.
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={storyBusy}
                onClick={() => void onShareStory()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[color:var(--accent)] px-4 py-2.5 text-sm font-semibold text-[#1a0b04] transition hover:brightness-110 disabled:opacity-60"
              >
                <Share2 className="h-4 w-4" />
                Share to Stories
              </button>
              <button
                type="button"
                disabled={storyBusy || !storyBlob}
                onClick={() => {
                  if (!storyBlob || !saved) return;
                  const objectUrl = URL.createObjectURL(storyBlob);
                  const a = document.createElement("a");
                  a.href = objectUrl;
                  a.download = `kaani-${saved.name.replace(/\s+/g, "-").toLowerCase()}-story.png`;
                  a.click();
                  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
                  setStoryNote("Image downloaded. Add it to your story and paste the island link.");
                }}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-sm text-[color:var(--ink)] transition hover:border-white/30"
              >
                <Download className="h-4 w-4" />
                Save PNG
              </button>
            </div>
          </div>
        </div>
      ) : null}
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
