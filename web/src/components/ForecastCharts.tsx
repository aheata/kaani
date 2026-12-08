"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mphToKmh } from "@/lib/units";
import type { IslandForecast } from "@/lib/types";

function buildSeries(forecast: IslandForecast) {
  const times = (forecast.weather.hourly?.time ?? []) as string[];
  const wind = (forecast.weather.hourly?.wind_speed_10m ?? []) as Array<number | null>;
  const rain = (forecast.weather.hourly?.precipitation ?? []) as Array<number | null>;
  const waves = (forecast.marine.hourly?.wave_height ?? []) as Array<number | null>;

  return times.slice(0, 72).map((time, index) => ({
    label: new Date(time).toLocaleString("en-GB", {
      weekday: "short",
      hour: "2-digit",
      hour12: false,
      timeZone: "Indian/Maldives",
    }),
    wind: wind[index] != null ? Number(wind[index]) / 1.60934 : null,
    rain: rain[index] ?? null,
    wave: waves[index] != null ? Number(waves[index]) * 3.28084 : null,
  }));
}

export function ForecastCharts({ forecast }: { forecast: IslandForecast }) {
  const data = buildSeries(forecast);

  return (
    <div className="space-y-5">
      <ChartBlock title="Wind" unit="mph · km/h" color="#ff6a1a" dataKey="wind" data={data} />
      <ChartBlock title="Rain" unit="mm" color="#3ec7d6" dataKey="rain" data={data} />
      <ChartBlock title="Waves" unit="ft" color="#fbbf24" dataKey="wave" data={data} />
    </div>
  );
}

function ChartBlock({
  title,
  unit,
  color,
  dataKey,
  data,
}: {
  title: string;
  unit: string;
  color: string;
  dataKey: "wind" | "rain" | "wave";
  data: Array<{ label: string; wind: number | null; rain: number | null; wave: number | null }>;
}) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h4 className="text-sm font-medium text-[color:var(--ink)]">{title}</h4>
        <span className="text-[11px] uppercase tracking-[0.12em] text-[color:var(--muted)]">{unit}</span>
      </div>
      <div className="h-32 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id={`fill-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "#93a0b8", fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              minTickGap={28}
            />
            <YAxis tick={{ fill: "#93a0b8", fontSize: 10 }} tickLine={false} axisLine={false} width={36} />
            <Tooltip
              contentStyle={{
                borderRadius: 12,
                border: "1px solid rgba(255,255,255,0.08)",
                background: "rgba(16,24,40,0.96)",
                color: "#f5f7fb",
                fontSize: 12,
              }}
              formatter={(value) => {
                const num = typeof value === "number" ? value : Number(value);
                if (!Number.isFinite(num)) return ["—", title];
                if (dataKey === "wind") {
                  const kmh = mphToKmh(num);
                  return [
                    `${Math.round(num)} mph · ${kmh == null ? "—" : Math.round(kmh)} km/h`,
                    title,
                  ];
                }
                if (dataKey === "wave") return [`${num.toFixed(1)} ft`, title];
                return [`${num.toFixed(1)} mm`, title];
              }}
            />
            <Area
              type="monotone"
              dataKey={dataKey}
              stroke={color}
              fill={`url(#fill-${dataKey})`}
              strokeWidth={2}
              connectNulls
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
