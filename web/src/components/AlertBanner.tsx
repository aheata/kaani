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
  return {
    bar: "bg-[#e8eef8]",
    badge: "bg-white/15 text-[#f5f7fb] ring-white/25",
    chip: "border-white/10 bg-white/[0.04] text-[color:var(--muted)]",
    chipFocus: "border-[color:var(--accent)]/40 bg-[color:var(--accent-soft)] text-[color:var(--accent)]",
    panel: "border-white/12 bg-white/[0.04]",
  };
}

function formatMvtShort(iso: string) {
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

export function AlertBanner({
  warning,
}: {
  warning: ActiveStorm["official_warning"];
  crossing?: ActiveStorm["crossing_window"] | null;
}) {
  const tone = toneForLevel(warning.level);
  const atolls = warning.atolls ?? [];

  return (
    <section
      className={`animate-fade overflow-hidden rounded-2xl border ${tone.panel}`}
      aria-label={`${warning.level} official alert`}
    >
      <div className={`h-1 w-full ${tone.bar}`} />
      <div className="px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ring-1 ring-inset ${tone.badge}`}
          >
            <span className={`h-1.5 w-1.5 animate-pulse rounded-full ${tone.bar}`} />
            {warning.level}
          </span>
          <span className="text-[11px] text-[color:var(--muted)]">
            Until {formatMvtShort(warning.valid_until)} MVT
          </span>
          <a
            href={warning.source_url}
            target="_blank"
            rel="noreferrer"
            className="ml-auto text-[11px] text-[color:var(--muted)] underline-offset-2 hover:text-[color:var(--ink)] hover:underline"
          >
            Source
          </a>
        </div>

        {atolls.length ? (
          <div className="mt-2">
            <p className="text-[10px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
              Atolls under alert
            </p>
            <ul className="mt-1.5 flex flex-wrap gap-1">
              {atolls.map((atoll) => (
                <li key={atoll.code}>
                  <span
                    title={atoll.name}
                    className={`inline-flex min-w-[2.2rem] items-center justify-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${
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
