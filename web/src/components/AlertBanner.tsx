"use client";

import type { ActiveStorm } from "@/lib/types";

type AlertTone = {
  bar: string;
  badge: string;
  chip: string;
  chipFocus: string;
  panel: string;
};

function toneForLevel(level: string): AlertTone {
  const key = level.toLowerCase();
  if (key.includes("red")) {
    return {
      bar: "bg-red-500",
      badge: "bg-red-500/20 text-red-200 ring-red-400/30",
      chip: "border-red-400/20 bg-red-500/10 text-red-100/80",
      chipFocus: "border-red-300/50 bg-red-500/25 text-red-50",
      panel: "border-red-400/25 bg-red-500/[0.08]",
    };
  }
  if (key.includes("yellow") || key.includes("orange")) {
    return {
      bar: "bg-amber-400",
      badge: "bg-amber-400/20 text-amber-100 ring-amber-300/30",
      chip: "border-amber-400/20 bg-amber-500/10 text-amber-100/80",
      chipFocus: "border-amber-300/50 bg-amber-500/25 text-amber-50",
      panel: "border-amber-400/25 bg-amber-500/[0.08]",
    };
  }
  // Alert White / default
  return {
    bar: "bg-[#e8eef8]",
    badge: "bg-white/15 text-[#f5f7fb] ring-white/25",
    chip: "border-white/10 bg-white/[0.04] text-[color:var(--muted)]",
    chipFocus: "border-[color:var(--accent)]/40 bg-[color:var(--accent-soft)] text-[color:var(--accent)]",
    panel: "border-white/12 bg-white/[0.04]",
  };
}

function formatMvt(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Indian/Maldives",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(",", "");
}

function formatMvtRange(start: string, end: string) {
  return `${formatMvt(start)} – ${formatMvt(end)} MVT`;
}

export function AlertBanner({
  warning,
  crossing,
}: {
  warning: ActiveStorm["official_warning"];
  crossing?: ActiveStorm["crossing_window"] | null;
}) {
  const tone = toneForLevel(warning.level);
  const atolls = warning.atolls ?? [];
  const focusCount = atolls.filter((a) => a.focus).length;

  return (
    <section
      className={`animate-fade overflow-hidden rounded-2xl border ${tone.panel} sm:rounded-3xl`}
      aria-label={`${warning.level} official alert`}
    >
      <div className={`h-1 w-full ${tone.bar}`} />
      <div className="px-4 py-4 sm:px-5 sm:py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] ring-1 ring-inset ${tone.badge}`}
              >
                <span className={`h-1.5 w-1.5 animate-pulse rounded-full ${tone.bar}`} />
                {warning.level}
              </span>
              {warning.coverage_label ? (
                <span className="text-xs text-[color:var(--muted)]">{warning.coverage_label}</span>
              ) : null}
            </div>
            <p className="text-sm font-medium text-[color:var(--ink)] sm:text-[15px]">
              {formatMvtRange(warning.issued_at, warning.valid_until)}
            </p>
            <p className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--muted)]">
              {warning.authority}
            </p>
          </div>
          <a
            href={warning.source_url}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 rounded-full border border-white/12 px-3 py-1.5 text-xs text-[color:var(--muted)] transition hover:border-white/25 hover:text-[color:var(--ink)]"
          >
            Official source
          </a>
        </div>

        <p className="mt-3 max-w-3xl text-[13px] leading-relaxed text-[color:var(--muted)] sm:text-sm">
          {warning.text}
        </p>

        {crossing ? (
          <p className="mt-3 text-xs text-[color:var(--ink)]">
            Crossing window ·{" "}
            <span className="font-medium text-[color:var(--accent)]">
              {formatMvt(crossing.starts_at).replace(/\d{2}:\d{2}$/, "").trim()} –{" "}
              {formatMvt(crossing.ends_at).replace(/\d{2}:\d{2}$/, "").trim()}
            </span>
            <span className="text-[color:var(--muted)]"> · {crossing.source}</span>
          </p>
        ) : null}

        {atolls.length ? (
          <div className="mt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
                Atolls under alert
              </p>
              {focusCount ? (
                <p className="text-[11px] text-[color:var(--muted)]">
                  <span className="text-[color:var(--accent)]">Highlighted</span> = track corridor
                </p>
              ) : null}
            </div>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {atolls.map((atoll) => (
                <li key={atoll.code}>
                  <span
                    title={atoll.name}
                    className={`inline-flex min-w-[2.4rem] items-center justify-center rounded-lg border px-2 py-1 text-[11px] font-semibold tracking-wide ${
                      atoll.focus ? tone.chipFocus : tone.chip
                    }`}
                  >
                    {atoll.code}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
