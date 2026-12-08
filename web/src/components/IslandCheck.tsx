"use client";

import { ForecastCharts } from "@/components/ForecastCharts";
import { formatWindBoth, kmhToMph } from "@/lib/units";
import type { IslandForecast, IslandPreview } from "@/lib/types";

type Props = {
  forecast: IslandForecast | null;
  preview?: IslandPreview | null;
  loading: boolean;
  error: string | null;
  onClear: () => void;
};

function formatValue(value: number | null | undefined, digits = 1) {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

export function IslandCheck({ forecast, preview, loading, error, onClear }: Props) {
  const island = forecast?.island ?? preview?.island ?? null;
  const path =
    forecast?.impacts.proximity.path_probability ??
    preview?.path_probability ??
    (preview
      ? {
          percent: preview.major_percent ?? null,
          label: preview.label ?? null,
          strike_radius_km: 200,
          uncertainty_km: 0,
          inside_cone: Boolean(preview.inside_cone),
          center: {
            percent: preview.center_percent ?? null,
            label: null,
            radius_km: 100,
            title: "Centre pass",
            description: "Chance the storm centre passes within 100 km",
          },
          major_field: {
            percent: preview.major_percent ?? null,
            label: preview.label ?? null,
            radius_km: 200,
            title: "Major field",
            description: "Chance a major part of the storm reaches within 200 km",
          },
          by_radius_km: {
            "100": preview.center_percent ?? null,
            "200": preview.major_percent ?? null,
          },
        }
      : null);

  const closestKm =
    forecast?.impacts.proximity.closest_approach_km ?? preview?.closest_approach_km ?? null;
  const nowKm = forecast?.impacts.proximity.distance_now_km ?? preview?.distance_now_km ?? null;
  const pathPercent = path?.percent ?? preview?.major_percent ?? null;

  if (!loading && !forecast && !preview && !error) {
    return (
      <div className="rounded-3xl border border-dashed border-white/12 bg-white/[0.02] px-5 py-8 text-sm text-[color:var(--muted)]">
        Search or tap an island to see wind, waves and distance to Kaani.
      </div>
    );
  }

  if (error && !forecast && !preview) {
    return (
      <div className="rounded-3xl border border-[color:var(--accent)]/30 bg-[color:var(--accent-soft)] px-5 py-4 text-sm text-[color:var(--accent)]">
        {error}
      </div>
    );
  }

  if (!island) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 p-5">
        <div className="h-40 animate-pulse rounded-3xl bg-white/5" />
        <div className="h-40 animate-pulse rounded-3xl bg-white/5" />
      </div>
    );
  }

  const windKmh = forecast?.weather.current?.wind_speed_10m as number | undefined;
  const gustKmh = forecast?.weather.current?.wind_gusts_10m as number | undefined;
  const windMph = kmhToMph(windKmh);
  const waveFt =
    forecast?.marine.current?.wave_height != null
      ? Number(forecast.marine.current.wave_height) * 3.28084
      : null;
  const weatherReady = Boolean(forecast);

  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 pr-0 sm:pr-10">
        <div className="min-w-0">
          <p className="hidden text-[11px] uppercase tracking-[0.16em] text-[color:var(--accent)] sm:block">
            Island check
          </p>
          <h3 className="mt-0 font-[family-name:var(--font-display)] text-2xl text-[color:var(--ink)] sm:mt-1 sm:text-3xl">
            {island.name}
          </h3>
          <p className="mt-1 text-sm text-[color:var(--muted)]">
            {[island.atoll, island.category].filter(Boolean).join(" · ")}
          </p>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="hidden min-h-10 rounded-full border border-white/10 px-3 py-1.5 text-xs text-[color:var(--muted)] transition hover:border-white/20 hover:text-[color:var(--ink)] sm:inline-flex sm:items-center"
        >
          Close
        </button>
      </div>

      <div className="mt-5 grid gap-3 sm:mt-6 sm:gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-2xl border border-white/8 bg-[color:var(--bg)]/50 px-3.5 py-3.5 sm:px-4 sm:py-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
            Wind now
            {loading && !weatherReady ? (
              <span className="ml-2 text-[color:var(--accent)]">loading…</span>
            ) : null}
          </p>
          {weatherReady ? (
            <>
              <p className="mt-2 font-[family-name:var(--font-display)] text-4xl leading-none text-[color:var(--ink)] sm:text-5xl">
                {formatValue(windMph, 0)}
                <span className="ml-2 text-lg text-[color:var(--muted)]">mph</span>
              </p>
              <p className="mt-1.5 text-sm text-[color:var(--muted)]">
                {windKmh == null || Number.isNaN(Number(windKmh))
                  ? "—"
                  : `${Math.round(Number(windKmh))} km/h`}
              </p>
              <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div>
                  <p className="text-[color:var(--muted)]">Gusting</p>
                  <p className="mt-1 text-[color:var(--ink)]">{formatWindBoth(gustKmh)}</p>
                </div>
                <div>
                  <p className="text-[color:var(--muted)]">Waves</p>
                  <p className="mt-1 text-[color:var(--ink)]">{formatValue(waveFt, 1)} ft</p>
                </div>
                <div>
                  <p className="text-[color:var(--muted)]">Rain max</p>
                  <p className="mt-1 text-[color:var(--ink)]">
                    {formatValue(forecast?.impacts.expected_maxima.precipitation_mm.value, 1)} mm
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="h-12 w-28 animate-pulse rounded-xl bg-white/5" />
              <div className="grid grid-cols-3 gap-3">
                <div className="h-10 animate-pulse rounded-lg bg-white/5" />
                <div className="h-10 animate-pulse rounded-lg bg-white/5" />
                <div className="h-10 animate-pulse rounded-lg bg-white/5" />
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/8 bg-[color:var(--bg)]/50 px-4 py-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
            Path probability
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <ProbStat
              title="Centre within 100 km"
              percent={path?.center?.percent ?? preview?.center_percent ?? null}
              label={path?.center?.label}
              detail="Chance the storm centre passes this close"
            />
            <ProbStat
              title="Storm within 200 km"
              percent={path?.major_field?.percent ?? pathPercent}
              label={path?.major_field?.label ?? path?.label ?? preview?.label}
              detail="Chance a major part of the storm reaches this island"
              emphasize
            />
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[color:var(--muted)]">
            “Storm within 200 km” is the wider hit chance. “Centre within 100 km” is a nearer
            pass. Even if the centre misses {island.name}, the wider storm can still reach it
            {path?.inside_cone || preview?.inside_cone ? " · inside the cone" : ""}.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-[color:var(--muted)]">Now</p>
              <p className="mt-1 font-[family-name:var(--font-display)] text-2xl text-[color:var(--ink)]">
                {formatValue(nowKm, 0)} km
              </p>
            </div>
            <div>
              <p className="text-xs text-[color:var(--muted)]">Closest on track</p>
              <p className="mt-1 font-[family-name:var(--font-display)] text-2xl text-[color:var(--ink)]">
                {formatValue(closestKm, 0)} km
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {[25, 50, 100, 200].map((radius) => {
              const hit = forecast?.impacts.proximity.radii?.[`within_${radius}_km`];
              const pct =
                forecast?.impacts.proximity.path_probability?.by_radius_km?.[String(radius)] ??
                path?.by_radius_km?.[String(radius)];
              return (
                <span
                  key={radius}
                  className={`rounded-full px-2.5 py-1 text-[10px] uppercase tracking-[0.12em] ${
                    hit
                      ? "bg-[color:var(--accent)] text-[#1a0b04]"
                      : "bg-white/5 text-[color:var(--muted)]"
                  }`}
                  title={pct == null ? undefined : `${Math.round(pct)}% within ${radius} km`}
                >
                  {radius} km
                  {pct != null ? ` · ${Math.round(pct)}%` : ""}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {weatherReady ? (
        <>
          <div className="mt-4 grid grid-cols-3 gap-3">
            <Mini
              label="Next gust"
              value={formatWindBoth(forecast?.impacts.expected_maxima.wind_gust_kmh.value)}
            />
            <Mini
              label="Next rain"
              value={`${formatValue(forecast?.impacts.expected_maxima.precipitation_mm.value, 1)} mm`}
            />
            <Mini
              label="Next waves"
              value={`${formatValue(
                forecast?.impacts.expected_maxima.wave_height_m.value != null
                  ? forecast.impacts.expected_maxima.wave_height_m.value * 3.28084
                  : null,
                1,
              )} ft`}
            />
          </div>

          {forecast?.warnings.status === "active" && forecast.warnings.text ? (
            <div className="mt-4 rounded-2xl border border-[color:var(--accent)]/25 bg-[color:var(--accent-soft)] px-4 py-3">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--accent)]">
                {forecast.warnings.level} · {forecast.warnings.authority}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[color:var(--ink)]/90">
                {forecast.warnings.text}
              </p>
            </div>
          ) : null}

          {forecast ? (
            <div className="mt-6">
              <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
                Forecast evolution
              </p>
              <ForecastCharts forecast={forecast} />
            </div>
          ) : null}
        </>
      ) : (
        <div className="mt-4 grid grid-cols-3 gap-3">
          <div className="h-16 animate-pulse rounded-2xl bg-white/5" />
          <div className="h-16 animate-pulse rounded-2xl bg-white/5" />
          <div className="h-16 animate-pulse rounded-2xl bg-white/5" />
        </div>
      )}

      {error && forecast ? (
        <p className="mt-4 text-sm text-[color:var(--accent)]">{error}</p>
      ) : null}
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-[color:var(--bg)]/40 px-3 py-3">
      <p className="text-[10px] uppercase tracking-[0.12em] text-[color:var(--muted)]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-display)] text-lg text-[color:var(--ink)]">
        {value}
      </p>
    </div>
  );
}

function ProbStat({
  title,
  percent,
  label,
  detail,
  emphasize = false,
}: {
  title: string;
  percent: number | null | undefined;
  label?: string | null;
  detail: string;
  emphasize?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border px-3 py-3 ${
        emphasize
          ? "border-[color:var(--accent)]/35 bg-[color:var(--accent-soft)]"
          : "border-white/8 bg-[color:var(--bg)]/40"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] leading-snug text-[color:var(--muted)]">{title}</p>
        {label ? (
          <span
            className={`text-[9px] uppercase tracking-[0.12em] ${
              emphasize ? "text-[color:var(--accent)]" : "text-[color:var(--muted)]"
            }`}
          >
            {label}
          </span>
        ) : null}
      </div>
      <p
        className={`mt-2 font-[family-name:var(--font-display)] text-3xl leading-none ${
          emphasize ? "text-[color:var(--accent)]" : "text-[color:var(--ink)]"
        }`}
      >
        {percent == null ? "—" : `${Math.round(percent)}`}
        {percent != null ? <span className="ml-0.5 text-sm opacity-80">%</span> : null}
      </p>
      <p className="mt-2 text-[11px] leading-snug text-[color:var(--muted)]">{detail}</p>
    </div>
  );
}
