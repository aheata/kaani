"use client";

import { useEffect, useRef, useState } from "react";
import { IslandSearch } from "@/components/IslandSearch";
import { fetchIslandsCurrentWind, type IslandCurrentWind } from "@/lib/api";
import { formatWindBoth } from "@/lib/units";
import type { HotspotIsland, Island } from "@/lib/types";

type Props = {
  items: HotspotIsland[];
  loading?: boolean;
  error?: string | null;
  selectedId?: number | null;
  onSelect: (id: number) => void;
  onSearchSelect: (island: Island) => void;
  onPrefetch?: (id: number) => void;
};

export function HotspotIslands({
  items,
  loading,
  error,
  selectedId,
  onSelect,
  onSearchSelect,
  onPrefetch,
}: Props) {
  const cards = items.slice(0, 8);
  const listItems = items;
  const cardsRef = useRef<HTMLDivElement | null>(null);
  const sideHeaderRef = useRef<HTMLDivElement | null>(null);
  const [panelHeight, setPanelHeight] = useState<number | null>(null);
  const [sideHeaderHeight, setSideHeaderHeight] = useState(0);
  const [isDesktop, setIsDesktop] = useState(false);
  const [winds, setWinds] = useState<Record<number, IslandCurrentWind>>({});

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const syncMq = () => setIsDesktop(mq.matches);
    syncMq();
    mq.addEventListener("change", syncMq);
    return () => mq.removeEventListener("change", syncMq);
  }, []);

  const cardIdsKey = cards.map((item) => item.island.id).join(",");

  useEffect(() => {
    if (!cardIdsKey) {
      setWinds({});
      return;
    }
    const ids = cardIdsKey.split(",").map(Number).filter(Boolean);
    let cancelled = false;

    const loadWinds = () => {
      void fetchIslandsCurrentWind(ids)
        .then((rows) => {
          if (cancelled) return;
          const next: Record<number, IslandCurrentWind> = {};
          for (const row of rows) next[row.id] = row;
          setWinds(next);
        })
        .catch(() => {
          if (!cancelled) setWinds({});
        });
    };

    loadWinds();
    const timer = window.setInterval(loadWinds, 3 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [cardIdsKey]);

  useEffect(() => {
    const node = cardsRef.current;
    if (!node || loading || !isDesktop) {
      setPanelHeight(null);
      return;
    }

    const sync = () => {
      setPanelHeight(Math.round(node.getBoundingClientRect().height));
      if (sideHeaderRef.current) {
        setSideHeaderHeight(Math.round(sideHeaderRef.current.getBoundingClientRect().height));
      }
    };

    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    if (sideHeaderRef.current) observer.observe(sideHeaderRef.current);
    window.addEventListener("resize", sync);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [loading, cards.length, isDesktop]);

  return (
    <section className="relative z-0 animate-fade">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--accent)]">
            Highest risk now
          </p>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-[1.75rem] leading-tight text-[color:var(--ink)] sm:text-4xl">
            Islands most likely in Kaani’s path
          </h2>
          <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-[color:var(--muted)] sm:text-[15px]">
            Ranked by chance the storm reaches within 200 km. Search or scroll the list, then tap
            an island for details.
          </p>
        </div>
      </div>

      {error ? (
        <p className="mt-5 rounded-2xl border border-[color:var(--accent)]/30 bg-[color:var(--accent-soft)] px-4 py-3 text-sm text-[color:var(--accent)]">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="mt-6 grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="h-36 animate-pulse rounded-3xl bg-white/5 sm:h-40" />
            ))}
          </div>
          <div className="h-64 animate-pulse rounded-3xl bg-white/5 lg:h-80" />
        </div>
      ) : (
        <div className="mt-6 flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start">
          <aside
            className="relative z-[1] order-1 flex w-full flex-col rounded-3xl border border-white/10 bg-white/[0.03] lg:order-2 lg:w-[260px]"
            style={isDesktop && panelHeight ? { height: panelHeight } : undefined}
          >
            <div
              ref={sideHeaderRef}
              className="relative z-[2] shrink-0 space-y-2 border-b border-white/8 px-3 py-2.5"
            >
              <div>
                <p className="text-[10px] uppercase tracking-[0.14em] text-[color:var(--accent)]">
                  Check an island
                </p>
                <p className="mt-0.5 text-[11px] text-[color:var(--muted)]">
                  {listItems.length} ranked · scroll
                </p>
              </div>
              <IslandSearch compact placeholder="Search island…" onSelect={onSearchSelect} />
            </div>
            <div
              className="min-h-0 overflow-y-auto overscroll-contain rounded-b-3xl px-1 py-1 [scrollbar-width:thin] max-h-[min(50vh,22rem)] lg:max-h-none"
              style={
                isDesktop && panelHeight
                  ? { height: Math.max(120, panelHeight - sideHeaderHeight), maxHeight: "none" }
                  : undefined
              }
            >
              {listItems.map((item, index) => {
                const selected = selectedId === item.island.id;
                return (
                  <button
                    key={item.island.id}
                    type="button"
                    onClick={() => onSelect(item.island.id)}
                    onMouseEnter={() => onPrefetch?.(item.island.id)}
                    onFocus={() => onPrefetch?.(item.island.id)}
                    className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-2 py-2.5 text-left transition active:scale-[0.99] ${
                      selected ? "bg-[color:var(--accent-soft)]" : "hover:bg-white/[0.04]"
                    }`}
                  >
                    <span className="w-4 shrink-0 text-[10px] tabular-nums text-[color:var(--muted)]">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] leading-tight text-[color:var(--ink)]">
                        {item.island.name}
                      </span>
                      <span className="block truncate text-[10px] text-[color:var(--muted)]">
                        {item.island.atoll || "—"}
                      </span>
                    </span>
                    <span className="shrink-0 font-[family-name:var(--font-display)] text-base leading-none text-[color:var(--accent)]">
                      {item.major_percent == null ? "—" : Math.round(item.major_percent)}
                      <span className="text-[10px] opacity-80">%</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          <div
            ref={cardsRef}
            className="order-2 grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4 lg:order-1"
          >
            {cards.map((item, index) => {
              const selected = selectedId === item.island.id;
              const major = item.major_percent ?? 0;
              const wind = winds[item.island.id];
              const windText = formatWindBoth(wind?.wind_speed_kmh);
              return (
                <button
                  key={item.island.id}
                  type="button"
                  onClick={() => onSelect(item.island.id)}
                  onMouseEnter={() => onPrefetch?.(item.island.id)}
                  onFocus={() => onPrefetch?.(item.island.id)}
                  className={`rounded-2xl border px-3 py-3 text-left transition active:scale-[0.99] sm:rounded-3xl sm:px-4 sm:py-4 ${
                    selected
                      ? "border-[color:var(--accent)]/50 bg-[color:var(--accent-soft)]"
                      : "border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-[10px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
                      #{index + 1}
                    </span>
                    {item.label ? (
                      <span className="rounded-full border border-[color:var(--accent)]/30 bg-[color:var(--accent-soft)] px-1.5 py-0.5 text-[8px] uppercase tracking-[0.1em] text-[color:var(--accent)] sm:px-2 sm:text-[9px]">
                        {item.label}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2 font-[family-name:var(--font-display)] text-base leading-tight text-[color:var(--ink)] sm:mt-3 sm:text-xl">
                    {item.island.name}
                  </p>
                  <p className="mt-1 truncate text-[11px] text-[color:var(--muted)] sm:text-xs">
                    {[item.island.atoll, item.island.category].filter(Boolean).join(" · ")}
                  </p>
                  <div className="mt-3 flex items-end justify-between gap-2 sm:mt-4">
                    <div>
                      <p className="text-[9px] leading-snug text-[color:var(--muted)] sm:text-[10px]">
                        Storm within 200 km
                      </p>
                      <p className="mt-1 font-[family-name:var(--font-display)] text-2xl leading-none text-[color:var(--accent)] sm:text-3xl">
                        {Math.round(major)}
                        <span className="ml-0.5 text-sm opacity-80">%</span>
                      </p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[9px] leading-snug text-[color:var(--muted)] sm:text-[10px]">
                        Wind now
                      </p>
                      <p className="mt-1 text-[12px] leading-snug text-[color:var(--ink)] sm:text-sm">
                        {windText}
                      </p>
                      <p
                        className={`mt-1 text-[11px] leading-tight ${
                          item.inside_cone
                            ? "text-[color:var(--accent)]"
                            : "text-[color:var(--muted)]"
                        }`}
                      >
                        {item.inside_cone ? "In cone" : "Outside cone"}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
