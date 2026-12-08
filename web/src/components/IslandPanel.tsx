"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { ForecastCharts } from "@/components/ForecastCharts";
import { formatWindBoth, kmhToMph } from "@/lib/units";
import type { IslandForecast } from "@/lib/types";

type Props = {
  forecast: IslandForecast | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
};

function formatValue(value: number | null | undefined, digits = 1) {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

export function IslandPanel({ forecast, loading, error, onClose }: Props) {
  if (!loading && !forecast && !error) return null;

  const windKmh = forecast?.weather.current?.wind_speed_10m as number | undefined;
  const gustKmh = forecast?.weather.current?.wind_gusts_10m as number | undefined;
  const windMph = kmhToMph(windKmh);
  const waveFt =
    forecast?.marine.current?.wave_height != null
      ? Number(forecast.marine.current.wave_height) * 3.28084
      : null;
  const rainToday = forecast?.impacts.expected_maxima.precipitation_mm.value;

  return (
    <aside className="island-panel pointer-events-auto absolute bottom-4 right-4 top-24 z-20 flex w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-white/10 bg-[color:var(--panel)] shadow-[0_30px_80px_rgba(0,0,0,0.5)] backdrop-blur-2xl animate-rise">
      <div className="flex items-start justify-between gap-3 border-b border-white/8 px-5 py-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--accent)]">
            Island check
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-display)] text-2xl leading-tight text-[color:var(--ink)]">
            {forecast?.island.name ?? (loading ? "Loading…" : "Island")}
          </h2>
          <p className="mt-1 text-sm text-[color:var(--muted)]">
            {forecast
              ? [forecast.island.atoll, forecast.island.category].filter(Boolean).join(" · ")
              : "Fetching live conditions"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-2 text-[color:var(--muted)] transition hover:bg-white/5 hover:text-[color:var(--ink)]"
          aria-label="Close panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {loading ? (
          <div className="space-y-3">
            <div className="h-24 animate-pulse rounded-2xl bg-white/5" />
            <div className="h-28 animate-pulse rounded-2xl bg-white/5" />
          </div>
        ) : null}

        {error ? (
          <div className="rounded-2xl border border-[color:var(--accent)]/30 bg-[color:var(--accent-soft)] px-4 py-3 text-sm text-[color:var(--accent)]">
            {error}
          </div>
        ) : null}

        {forecast ? (
          <>
            <section className="rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
                    Wind now
                  </p>
                  <p className="mt-1 font-[family-name:var(--font-display)] text-5xl leading-none text-[color:var(--ink)]">
                    {formatValue(windMph, 0)}
                    <span className="ml-1 text-lg text-[color:var(--muted)]">mph</span>
                  </p>
                  <p className="mt-1 text-sm text-[color:var(--muted)]">
                    {windKmh == null || Number.isNaN(Number(windKmh))
                      ? "—"
                      : `${Math.round(Number(windKmh))} km/h`}
                  </p>
                </div>
                <div className="text-right text-sm text-[color:var(--muted)]">
                  <p>
                    Gusting{" "}
                    <span className="text-[color:var(--ink)]">{formatWindBoth(gustKmh)}</span>
                  </p>
                  <p className="mt-1">
                    Waves <span className="text-[color:var(--ink)]">{formatValue(waveFt, 1)} ft</span>
                  </p>
                  <p className="mt-1">
                    Rain max <span className="text-[color:var(--ink)]">{formatValue(rainToday, 1)} mm</span>
                  </p>
                </div>
              </div>
            </section>

            {forecast.impacts.proximity.status === "active" ? (
              <section>
                <SectionLabel>Distance to Kaani</SectionLabel>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <MiniStat
                    label="Now"
                    value={`${formatValue(forecast.impacts.proximity.distance_now_km, 0)} km`}
                  />
                  <MiniStat
                    label="Closest on track"
                    value={`${formatValue(forecast.impacts.proximity.closest_approach_km, 0)} km`}
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {[25, 50, 100, 200].map((radius) => {
                    const hit = forecast.impacts.proximity.radii?.[`within_${radius}_km`];
                    return (
                      <span
                        key={radius}
                        className={`rounded-full px-2.5 py-1 text-[10px] uppercase tracking-[0.12em] ${
                          hit
                            ? "bg-[color:var(--accent)] text-[#1a0b04]"
                            : "bg-white/5 text-[color:var(--muted)]"
                        }`}
                      >
                        {radius} km
                      </span>
                    );
                  })}
                </div>
                {forecast.impacts.proximity.in_focus_corridor ? (
                  <p className="mt-2 text-xs text-[color:var(--accent)]">
                    Central impact corridor (Kaafu–Vaavu / nearby).
                  </p>
                ) : null}
              </section>
            ) : null}

            <section>
              <SectionLabel>Next days · max gust / rain / waves</SectionLabel>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <MiniStat
                  label="Gust"
                  value={formatWindBoth(forecast.impacts.expected_maxima.wind_gust_kmh.value)}
                />
                <MiniStat
                  label="Rain"
                  value={`${formatValue(forecast.impacts.expected_maxima.precipitation_mm.value, 1)} mm`}
                />
                <MiniStat
                  label="Waves"
                  value={`${formatValue(
                    forecast.impacts.expected_maxima.wave_height_m.value != null
                      ? forecast.impacts.expected_maxima.wave_height_m.value * 3.28084
                      : null,
                    1,
                  )} ft`}
                />
              </div>
            </section>

            {forecast.warnings.status === "active" && forecast.warnings.text ? (
              <section className="rounded-2xl border border-[color:var(--accent)]/25 bg-[color:var(--accent-soft)] px-3.5 py-3">
                <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--accent)]">
                  {forecast.warnings.level} · {forecast.warnings.authority}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[color:var(--ink)]/90">
                  {forecast.warnings.text}
                </p>
              </section>
            ) : null}

            <section>
              <SectionLabel>Forecast evolution</SectionLabel>
              <div className="mt-3">
                <ForecastCharts forecast={forecast} />
              </div>
            </section>

            <section className="pb-2">
              <SectionLabel>Sources</SectionLabel>
              <ul className="mt-2 space-y-1 text-xs leading-relaxed text-[color:var(--muted)]">
                <li>Weather / marine: Open-Meteo · {formatStamp(forecast.weather.fetched_at)}</li>
                <li>
                  Island: OneMap · {forecast.island.lat.toFixed(3)}°N, {forecast.island.lon.toFixed(3)}°E
                </li>
                <li>Track distances: JTWC 06B centre line (not calibrated probability)</li>
              </ul>
            </section>
          </>
        ) : null}
      </div>
    </aside>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h3 className="text-[11px] uppercase tracking-[0.16em] text-[color:var(--muted)]">{children}</h3>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/8 bg-white/[0.03] px-3 py-2.5">
      <p className="text-[10px] uppercase tracking-[0.12em] text-[color:var(--muted)]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-display)] text-lg text-[color:var(--ink)]">
        {value}
      </p>
    </div>
  );
}

function formatStamp(value: string) {
  try {
    return new Date(value).toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return value;
  }
}
