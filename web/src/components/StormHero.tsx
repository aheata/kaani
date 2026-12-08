"use client";

import type { ActiveStorm } from "@/lib/types";

type Props = {
  storm: ActiveStorm | null;
  loading?: boolean;
};

const STAGES = [
  { id: "low", label: "Low", range: "< 20 mph" },
  { id: "depression", label: "Depression", range: "20–31" },
  { id: "deep", label: "Deep depression", range: "32–38" },
  { id: "cyclone", label: 'Cyclone "Kaani"', range: "39–54" },
  { id: "severe", label: "Severe cyclone", range: "55+" },
];

function crossingCountdown(storm: ActiveStorm): string {
  const tau = storm.male_context.closest_approach.tau_h;
  if (tau == null) return "—";
  const totalMinutes = Math.max(0, Math.round(tau * 60));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  return `${hours}h ${mins}m`;
}

export function StormHero({ storm, loading }: Props) {
  if (loading && !storm) {
    return <div className="h-56 animate-pulse rounded-3xl bg-white/5" />;
  }

  if (!storm) return null;

  const activeStage = 3;
  const windMph = Math.round(storm.current.wind_kmh / 1.60934);
  const gustMph = Math.round(storm.current.gust_kmh / 1.60934);

  return (
    <section className="animate-fade">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[12px] uppercase tracking-[0.2em] text-[color:var(--muted)]">
          Is it Cyclone Kaani yet?
        </p>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[color:var(--accent-soft)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--accent)]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[color:var(--accent)]" />
          Live · {storm.official_warning.level}
        </span>
      </div>

      <h1 className="glow-accent mt-4 max-w-3xl font-[family-name:var(--font-display)] text-[clamp(2.4rem,7vw,4.4rem)] leading-[0.95] text-[color:var(--accent)]">
        Cyclone Kaani has formed
      </h1>

      <p className="mt-5 max-w-3xl text-[16px] leading-relaxed text-[color:var(--ink)]/88 sm:text-[17px]">
        About {Math.round(storm.male_context.distance_now_km)} km east of Malé, with winds around{" "}
        {windMph}–{gustMph} mph. It is tracking west-southwest and is expected to intensify further.
        The Met Office expects it to cross the Maldives between 10 and 12 December. A white alert
        remains in force.
      </p>

      <div className="mt-8">
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-5">
          {STAGES.map((stage, index) => {
            const on = index <= activeStage;
            const current = index === activeStage;
            return (
              <div key={stage.id} className="min-w-0">
                <div
                  className={`h-1.5 rounded-full ${
                    on ? "bg-[color:var(--accent)]" : "bg-white/10"
                  } ${current ? "shadow-[0_0_14px_rgba(255,106,26,0.7)]" : ""}`}
                />
                <p
                  className={`mt-2 text-[12px] leading-tight ${
                    current ? "font-semibold text-[color:var(--accent)]" : "text-[color:var(--muted)]"
                  }`}
                >
                  {stage.label}
                </p>
                <p className="text-[11px] text-[color:var(--muted)]/80">{stage.range}</p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric
          label="Distance from Malé"
          value={`${Math.round(storm.male_context.distance_now_km)}`}
          unit="km"
          source="Met Office · Alert White"
        />
        <Metric
          label="Wind"
          value={`${windMph}–${gustMph}`}
          unit="mph"
          source="JTWC · current"
        />
        <Metric
          label="Pressure"
          value={`${storm.current.pressure_mb}`}
          unit="hPa"
          source="JTWC analysis"
        />
        <Metric
          label="Crossing window opens in"
          value={crossingCountdown(storm)}
          unit="10–12 Dec · Met Office"
          source={`Closest ~${Math.round(storm.male_context.closest_approach.distance_km ?? 0)} km`}
        />
      </div>
    </section>
  );
}

function Metric({
  label,
  value,
  unit,
  source,
}: {
  label: string;
  value: string;
  unit: string;
  source: string;
}) {
  return (
    <div className="rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-4">
      <p className="text-[12px] text-[color:var(--muted)]">{label}</p>
      <p className="mt-2 font-[family-name:var(--font-display)] text-[2rem] leading-none tracking-tight text-[color:var(--ink)]">
        {value}
      </p>
      <p className="mt-2 text-[12px] text-[color:var(--muted)]">{unit}</p>
      <p className="mt-3 text-[10px] uppercase tracking-[0.1em] text-[color:var(--muted)]/70">
        {source}
      </p>
    </div>
  );
}
