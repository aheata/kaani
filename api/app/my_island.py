"""Compact “My island” summary: chance · wind · rain · sea · what to do."""

from __future__ import annotations

from typing import Any


def _advice(
    *,
    major_percent: float | None,
    wind_kmh: float | None,
    rain_mm_24h: float | None,
    wave_m: float | None,
    inside_cone: bool,
) -> list[str]:
    steps: list[str] = []
    chance = major_percent or 0
    wind = wind_kmh or 0
    rain = rain_mm_24h or 0
    wave = wave_m or 0

    if chance >= 40 or inside_cone or wind >= 50:
        steps.append("Stay indoors when winds pick up. Avoid jetties and open causeways.")
    elif chance >= 20 or wind >= 35:
        steps.append("Limit outdoor trips. Secure loose items on roofs and balconies.")
    else:
        steps.append("Keep following Met Office alerts. Conditions can change quickly.")

    if rain >= 40 or wave >= 2.2:
        steps.append("Prepare for flooding: lift valuables, clear drains, stay off low paths.")
    elif rain >= 15 or wave >= 1.5:
        steps.append("Watch for splash-over and puddles near the harbour.")

    if wind >= 40:
        steps.append("Do not cycle or walk into open wind corridors.")
    else:
        steps.append("Charge phones and keep drinking water ready.")

    # Keep to three crisp actions.
    return steps[:3]


def build_my_island_summary(
    *,
    island: dict[str, Any],
    proximity: dict[str, Any],
    weather: dict[str, Any],
    marine: dict[str, Any],
) -> dict[str, Any]:
    path = proximity.get("path_probability") or {}
    major = path.get("major_field") or {}
    center = path.get("center") or {}

    current = weather.get("current") or {}
    daily = weather.get("daily") or {}
    rain_sums = daily.get("precipitation_sum") or []
    rain_24h = None
    if rain_sums:
        try:
            rain_24h = float(rain_sums[0]) if rain_sums[0] is not None else None
        except (TypeError, ValueError):
            rain_24h = None

    marine_current = marine.get("current") or {}
    wave_m = marine_current.get("wave_height")
    if wave_m is None:
        waves = (marine.get("hourly") or {}).get("wave_height") or []
        nums = [float(v) for v in waves[:24] if v is not None]
        wave_m = max(nums) if nums else None

    wind_kmh = current.get("wind_speed_10m")
    gust_kmh = current.get("wind_gusts_10m")
    major_percent = major.get("percent")
    inside_cone = bool(path.get("inside_cone"))

    advice = _advice(
        major_percent=float(major_percent) if major_percent is not None else 0.0,
        wind_kmh=float(wind_kmh) if wind_kmh is not None else None,
        rain_mm_24h=rain_24h,
        wave_m=float(wave_m) if wave_m is not None else None,
        inside_cone=inside_cone,
    )

    tone = "ok"
    if (major_percent or 0) >= 40 or inside_cone or (wind_kmh or 0) >= 50:
        tone = "danger"
    elif (major_percent or 0) >= 20 or (wind_kmh or 0) >= 35 or (rain_24h or 0) >= 20:
        tone = "warn"

    return {
        "island": {
            "id": island["id"],
            "name": island["name"],
            "atoll": island.get("atoll"),
            "category": island.get("category"),
            "lat": island["lat"],
            "lon": island["lon"],
        },
        "tone": tone,
        "chance": {
            "percent": major_percent,
            "label": major.get("label") or path.get("label"),
            "title": major.get("title") or "Major wind field",
            "inside_cone": inside_cone,
            "center_percent": center.get("percent"),
        },
        "wind": {
            "speed_kmh": wind_kmh,
            "gust_kmh": gust_kmh,
        },
        "rain": {
            "next_24h_mm": rain_24h,
        },
        "sea": {
            # Open-Meteo has no island tide gauge — wave height is the live sea metric.
            "wave_height_m": wave_m,
            "label": "Sea / waves",
            "note": "Wave height near the island (not a tide-gauge reading).",
        },
        "advice": advice,
        "distance_now_km": proximity.get("distance_now_km"),
        "closest_approach_km": proximity.get("closest_approach_km"),
        "storm_name": proximity.get("storm_name"),
    }
