from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import HTTPException

from .config import settings

WEATHER_HOURLY = [
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation",
    "rain",
    "weather_code",
    "cloud_cover",
    "wind_speed_10m",
    "wind_gusts_10m",
    "wind_direction_10m",
]

WEATHER_DAILY = [
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_sum",
    "rain_sum",
    "wind_speed_10m_max",
    "wind_gusts_10m_max",
    "wind_direction_10m_dominant",
]

MARINE_HOURLY = [
    "wave_height",
    "wave_direction",
    "wave_period",
    "swell_wave_height",
    "swell_wave_direction",
    "swell_wave_period",
    "wind_wave_height",
]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def fetch_weather(lat: float, lon: float) -> dict[str, Any]:
    params = {
        "latitude": lat,
        "longitude": lon,
        "timezone": "Indian/Maldives",
        "forecast_days": 7,
        "wind_speed_unit": "kmh",
        "precipitation_unit": "mm",
        "current": ",".join(
            [
                "temperature_2m",
                "relative_humidity_2m",
                "precipitation",
                "weather_code",
                "cloud_cover",
                "wind_speed_10m",
                "wind_gusts_10m",
                "wind_direction_10m",
            ]
        ),
        "hourly": ",".join(WEATHER_HOURLY),
        "daily": ",".join(WEATHER_DAILY),
    }
    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(settings.open_meteo_forecast_url, params=params)
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"Open-Meteo weather error: {response.text}")
    payload = response.json()
    return {
        "provider": "Open-Meteo",
        "endpoint": settings.open_meteo_forecast_url,
        "fetched_at": _now_iso(),
        "model": payload.get("model") or payload.get("generationtime_ms"),
        "timezone": payload.get("timezone"),
        "current": payload.get("current"),
        "hourly": payload.get("hourly"),
        "daily": payload.get("daily"),
        "units": {
            "current": payload.get("current_units"),
            "hourly": payload.get("hourly_units"),
            "daily": payload.get("daily_units"),
        },
    }


async def fetch_current_wind(lat: float, lon: float) -> dict[str, Any]:
    """Lightweight current wind only — used for hotspot cards."""
    params = {
        "latitude": lat,
        "longitude": lon,
        "timezone": "Indian/Maldives",
        "wind_speed_unit": "kmh",
        "current": "wind_speed_10m,wind_gusts_10m,wind_direction_10m",
    }
    async with httpx.AsyncClient(timeout=20.0) as client:
        response = await client.get(settings.open_meteo_forecast_url, params=params)
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"Open-Meteo wind error: {response.text}")
    payload = response.json()
    current = payload.get("current") or {}
    return {
        "wind_speed_kmh": current.get("wind_speed_10m"),
        "wind_gusts_kmh": current.get("wind_gusts_10m"),
        "wind_direction_deg": current.get("wind_direction_10m"),
        "fetched_at": _now_iso(),
    }


async def fetch_marine(lat: float, lon: float) -> dict[str, Any]:
    params = {
        "latitude": lat,
        "longitude": lon,
        "timezone": "Indian/Maldives",
        "forecast_days": 7,
        "hourly": ",".join(MARINE_HOURLY),
        "current": ",".join(
            [
                "wave_height",
                "wave_direction",
                "wave_period",
                "swell_wave_height",
            ]
        ),
    }
    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(settings.open_meteo_marine_url, params=params)
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"Open-Meteo marine error: {response.text}")
    payload = response.json()
    return {
        "provider": "Open-Meteo Marine",
        "endpoint": settings.open_meteo_marine_url,
        "fetched_at": _now_iso(),
        "timezone": payload.get("timezone"),
        "current": payload.get("current"),
        "hourly": payload.get("hourly"),
        "units": {
            "current": payload.get("current_units"),
            "hourly": payload.get("hourly_units"),
        },
    }


def summarize_impacts(weather: dict[str, Any], marine: dict[str, Any]) -> dict[str, Any]:
    """Deterministic Phase-1 impact summary from single-model forecasts (not ensemble probabilities)."""
    hourly = weather.get("hourly") or {}
    times = hourly.get("time") or []
    winds = hourly.get("wind_speed_10m") or []
    gusts = hourly.get("wind_gusts_10m") or []
    rain = hourly.get("precipitation") or []

    marine_hourly = marine.get("hourly") or {}
    waves = marine_hourly.get("wave_height") or []

    def max_with_time(values: list[float | None], labels: list[str]) -> dict[str, Any]:
        best_val = None
        best_time = None
        for value, label in zip(values, labels):
            if value is None:
                continue
            if best_val is None or value > best_val:
                best_val = value
                best_time = label
        return {"value": best_val, "at": best_time}

    wind_max = max_with_time(winds, times)
    gust_max = max_with_time(gusts, times)
    rain_max = max_with_time(rain, times)
    wave_max = max_with_time(waves, marine_hourly.get("time") or times)

    thresholds = {
        "wind_kmh": 40,
        "gust_kmh": 60,
        "rain_mm": 10,
        "wave_m": 2.0,
    }

    def exceedance(values: list[float | None], threshold: float) -> dict[str, Any]:
        valid = [v for v in values if v is not None]
        if not valid:
            return {"threshold": threshold, "hours_exceeded": 0, "share_of_hours": None, "note": "no data"}
        exceeded = sum(1 for v in valid if v >= threshold)
        return {
            "threshold": threshold,
            "hours_exceeded": exceeded,
            "share_of_hours": round(100.0 * exceeded / len(valid), 1),
            "sample_hours": len(valid),
            "note": "Single-model forecast hours meeting threshold — not a calibrated probability.",
        }

    return {
        "method": "open-meteo-single-model-threshold-hours",
        "disclaimer": (
            "Phase 1 impact figures use Open-Meteo deterministic forecasts. "
            "They are not calibrated probabilities. Ensemble proximity probabilities arrive in Phase 2–3."
        ),
        "expected_maxima": {
            "wind_speed_kmh": wind_max,
            "wind_gust_kmh": gust_max,
            "precipitation_mm": rain_max,
            "wave_height_m": wave_max,
        },
        "threshold_hours": {
            "wind_speed": exceedance(winds, thresholds["wind_kmh"]),
            "wind_gust": exceedance(gusts, thresholds["gust_kmh"]),
            "precipitation": exceedance(rain, thresholds["rain_mm"]),
            "wave_height": exceedance(waves, thresholds["wave_m"]),
        },
        "proximity": {
            "status": "not_available",
            "note": "Cyclone-centre proximity requires ensemble track ingestion (Phase 2).",
            "radii_km": [25, 50, 100, 200],
        },
    }
