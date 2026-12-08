"use client";

import { useEffect, useState } from "react";
import type { ActiveStorm } from "@/lib/types";

type Props = {
  storm: ActiveStorm | null;
};

type Parts = {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  done: boolean;
};

function splitCountdown(targetAt: string, nowMs: number): Parts {
  const target = new Date(targetAt).getTime();
  const totalMs = Math.max(0, target - nowMs);
  const done = totalMs <= 0;
  const totalSeconds = Math.floor(totalMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { totalMs, days, hours, minutes, seconds, done };
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function useLiveCountdown(targetAt: string | null | undefined) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (!targetAt) {
      setNowMs(null);
      return;
    }
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [targetAt]);

  if (!targetAt || nowMs == null) return null;
  return splitCountdown(targetAt, nowMs);
}

export function HeaderCountdown({ storm }: { storm: ActiveStorm | null }) {
  const parts = useLiveCountdown(storm?.countdown?.target_at);

  if (!storm?.countdown?.target_at || !parts) {
    return (
      <div className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] uppercase tracking-[0.12em] text-[color:var(--muted)]">
        Loading countdown…
      </div>
    );
  }

  if (parts.done) {
    return (
      <div className="rounded-full border border-[color:var(--accent)]/40 bg-[color:var(--accent-soft)] px-3 py-1.5 text-[12px] font-semibold uppercase tracking-[0.12em] text-[color:var(--accent)]">
        Over the islands now
      </div>
    );
  }

  return (
    <div className="flex max-w-[min(100%,14.5rem)] items-center gap-1.5 rounded-full border border-[color:var(--accent)]/35 bg-[color:var(--accent-soft)] px-2 py-1.5 sm:max-w-none sm:gap-3 sm:px-3">
      <span className="hidden text-[10px] uppercase tracking-[0.14em] text-[color:var(--accent)] sm:inline">
        Hits Maldives
      </span>
      <div className="flex items-baseline gap-0.5 font-[family-name:var(--font-display)] text-[color:var(--accent)] sm:gap-1.5">
        <CompactUnit value={parts.days} label="d" />
        <span className="text-[color:var(--accent)]/50">:</span>
        <CompactUnit value={pad(parts.hours)} label="h" />
        <span className="text-[color:var(--accent)]/50">:</span>
        <CompactUnit value={pad(parts.minutes)} label="m" />
        <span className="text-[color:var(--accent)]/50">:</span>
        <CompactUnit value={pad(parts.seconds)} label="s" />
      </div>
    </div>
  );
}

function CompactUnit({ value, label }: { value: number | string; label: string }) {
  return (
    <span className="inline-flex items-baseline gap-0.5">
      <span className="text-sm leading-none tracking-tight sm:text-lg">{value}</span>
      <span className="text-[8px] uppercase tracking-[0.08em] text-[color:var(--accent)]/80 sm:text-[9px]">
        {label}
      </span>
    </span>
  );
}

export function CrossingCountdown({ storm }: Props) {
  const targetAt = storm?.countdown?.target_at ?? null;
  const parts = useLiveCountdown(targetAt);

  if (!storm || !targetAt || !parts) {
    return (
      <div className="rounded-3xl border border-white/10 bg-white/[0.03] px-5 py-8">
        <div className="h-24 animate-pulse rounded-2xl bg-white/5" />
      </div>
    );
  }

  const hitLabel = new Date(targetAt).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Indian/Maldives",
  });

  return (
    <section className="overflow-hidden rounded-3xl border border-[color:var(--accent)]/35 bg-gradient-to-br from-[color:var(--accent-soft)] via-white/[0.03] to-transparent px-5 py-6 shadow-[0_20px_60px_rgba(255,106,26,0.12)] sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] uppercase tracking-[0.2em] text-[color:var(--accent)]">
          {parts.done ? "Crossing window" : storm.countdown?.title ?? "Countdown"}
        </p>
        <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
          Maldives time · {hitLabel}
        </p>
      </div>

      {parts.done ? (
        <p className="glow-accent mt-4 font-[family-name:var(--font-display)] text-[clamp(2.2rem,8vw,4.5rem)] leading-none text-[color:var(--accent)]">
          Over the islands now
        </p>
      ) : (
        <div className="mt-5 grid grid-cols-4 gap-2 sm:gap-4">
          <Unit value={parts.days} label="Days" />
          <Unit value={pad(parts.hours)} label="Hours" />
          <Unit value={pad(parts.minutes)} label="Minutes" />
          <Unit value={pad(parts.seconds)} label="Seconds" />
        </div>
      )}

      <div className="mt-5 flex flex-col gap-1 text-sm text-[color:var(--muted)] sm:flex-row sm:items-center sm:justify-between">
        <p>
          Closest JTWC approach to Malé
          {storm.countdown?.distance_km != null
            ? ` · ~${Math.round(storm.countdown.distance_km)} km`
            : ""}
        </p>
        <p>
          Met Office window{" "}
          <span className="text-[color:var(--ink)]">10–12 Dec</span>
        </p>
      </div>
    </section>
  );
}

function Unit({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#070d1a]/55 px-2 py-4 text-center sm:px-3 sm:py-5">
      <p className="glow-accent font-[family-name:var(--font-display)] text-[clamp(2rem,8vw,4.25rem)] leading-none tracking-tight text-[color:var(--accent)]">
        {value}
      </p>
      <p className="mt-2 text-[10px] uppercase tracking-[0.16em] text-[color:var(--muted)] sm:text-[11px]">
        {label}
      </p>
    </div>
  );
}
