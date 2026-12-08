from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .islands import all_map_points, get_island, list_islands, load_islands, resolve_island
from .my_island import build_my_island_summary
from .open_meteo import fetch_current_wind, fetch_marine, fetch_weather, summarize_impacts
from .storm_refresh import refresh_active_storm, refresh_status, storm_refresh_loop
from .storms import get_active_storm, island_storm_proximity, top_path_islands


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task: asyncio.Task | None = None
    if settings.storm_refresh_enabled:
        task = asyncio.create_task(
            storm_refresh_loop(settings.storm_refresh_interval_sec),
            name="storm-refresh-loop",
        )
    try:
        yield
    finally:
        if task:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


app = FastAPI(title=settings.app_name, version="0.2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, Any]:
    islands_ready = settings.islands_path.exists()
    count = load_islands()["count"] if islands_ready else 0
    storm = None
    try:
        active = get_active_storm()
        storm = {
            "id": active["id"],
            "name": active["name"],
            "category": active["category"],
            "status": active["status"],
            "fetched_at": active.get("fetched_at"),
            "jtwc_warning_nr": active.get("jtwc_warning_nr"),
            "auto_refresh": active.get("auto_refresh"),
        }
    except Exception:
        storm = None
    return {
        "status": "ok",
        "islands_ready": islands_ready,
        "island_count": count,
        "active_storm": storm,
        "refresh": refresh_status(),
        "phase": 2,
    }


@app.get("/storms/active")
def active_storm() -> dict[str, Any]:
    return get_active_storm()


@app.post("/storms/active/refresh")
async def refresh_storm(force: bool = Query(default=False)) -> dict[str, Any]:
    """Pull the latest JTWC warning and update the local storm dataset."""
    result = await refresh_active_storm(force=force)
    if result.get("ok"):
        storm = get_active_storm()
        return {
            **result,
            "storm": {
                "id": storm["id"],
                "name": storm["name"],
                "category": storm["category"],
                "fetched_at": storm.get("fetched_at"),
                "jtwc_warning_nr": storm.get("jtwc_warning_nr"),
                "current": storm.get("current"),
                "auto_refresh": storm.get("auto_refresh"),
            },
        }
    return result


@app.get("/storms/active/refresh/status")
def refresh_storm_status() -> dict[str, Any]:
    return refresh_status()


@app.get("/storms/active/hotspots")
def active_storm_hotspots(
    limit: int = Query(default=40, ge=1, le=80),
    per_atoll: int = Query(default=2, ge=1, le=8),
) -> dict[str, Any]:
    return top_path_islands(limit=limit, per_atoll=per_atoll)


@app.get("/storms/active/hotspots/wind")
async def hotspot_current_wind(
    ids: str = Query(..., description="Comma-separated island ids"),
) -> dict[str, Any]:
    """Batch current wind for hotspot cards (Open-Meteo current only)."""
    raw_ids = [part.strip() for part in ids.split(",") if part.strip()]
    island_ids: list[int] = []
    for part in raw_ids[:12]:
        try:
            island_ids.append(int(part))
        except ValueError:
            continue

    async def one(island_id: int) -> dict[str, Any]:
        island = get_island(island_id)
        try:
            wind = await fetch_current_wind(island["lat"], island["lon"])
            return {
                "id": island_id,
                "wind_speed_kmh": wind.get("wind_speed_kmh"),
                "wind_gusts_kmh": wind.get("wind_gusts_kmh"),
                "ok": True,
            }
        except Exception:
            return {
                "id": island_id,
                "wind_speed_kmh": None,
                "wind_gusts_kmh": None,
                "ok": False,
            }

    results = await asyncio.gather(*(one(island_id) for island_id in island_ids))
    return {"count": len(results), "results": list(results)}


@app.get("/islands")
def islands(
    q: str | None = Query(default=None, description="Search by island or atoll name"),
    limit: int = Query(default=40, ge=1, le=500),
) -> dict[str, Any]:
    results = list_islands(q=q, limit=limit)
    meta = load_islands()
    return {
        "count": len(results),
        "total": meta["count"],
        "source": meta.get("source"),
        "results": results,
    }


@app.get("/islands/map")
def islands_map() -> dict[str, Any]:
    meta = load_islands()
    return {
        "count": meta["count"],
        "source": meta.get("source"),
        "points": all_map_points(),
    }


@app.get("/islands/resolve")
def islands_resolve(
    q: str = Query(..., description="Island name or id, e.g. Isdhoo"),
) -> dict[str, Any]:
    return resolve_island(q)


@app.get("/islands/{island_id}")
def island_detail(island_id: int) -> dict[str, Any]:
    return get_island(island_id)


@app.get("/islands/{island_id}/mysummary")
async def island_my_summary(island_id: int) -> dict[str, Any]:
    """Compact My Island card payload."""
    island = get_island(island_id)
    proximity = island_storm_proximity(island)
    weather, marine = await asyncio.gather(
        fetch_weather(island["lat"], island["lon"]),
        fetch_marine(island["lat"], island["lon"]),
    )
    summary = build_my_island_summary(
        island=island,
        proximity=proximity,
        weather=weather,
        marine=marine,
    )
    warning = proximity.get("official_warning") or {}
    return {
        **summary,
        "fetched_at": weather.get("fetched_at"),
        "providers": {
            "weather": weather.get("provider"),
            "marine": marine.get("provider"),
            "track": "JTWC",
        },
        "warning_level": warning.get("level"),
    }


def _proximity_payload(proximity: dict[str, Any]) -> dict[str, Any]:
    return {
        "status": "active",
        "storm_name": proximity["storm_name"],
        "distance_now_km": proximity["distance_now_km"],
        "closest_approach_km": proximity["closest_approach_km"],
        "band": proximity["band"],
        "in_focus_corridor": proximity["in_focus_corridor"],
        "radii": proximity["radii"],
        "closest_approach": proximity["closest_approach"],
        "path_probability": proximity.get("path_probability"),
        "note": proximity["note"],
        "radii_km": [25, 50, 100, 200],
    }


@app.get("/islands/{island_id}/proximity")
def island_proximity_fast(island_id: int) -> dict[str, Any]:
    """Geo-only path scores — no Open-Meteo round trip."""
    island = get_island(island_id)
    proximity = island_storm_proximity(island)
    warning = proximity.get("official_warning") or {}
    return {
        "island": island,
        "proximity": _proximity_payload(proximity),
        "warnings": {
            "status": "active" if warning else "not_connected",
            "authority": warning.get("authority"),
            "level": warning.get("level"),
            "issued_at": warning.get("issued_at"),
            "valid_until": warning.get("valid_until"),
            "text": warning.get("text"),
            "source_url": warning.get("source_url"),
            "note": "Official MMS warning shown separately from model track estimates.",
        },
    }


@app.get("/islands/{island_id}/forecast")
async def island_forecast(island_id: int) -> dict[str, Any]:
    island = get_island(island_id)
    weather, marine = await asyncio.gather(
        fetch_weather(island["lat"], island["lon"]),
        fetch_marine(island["lat"], island["lon"]),
    )
    impacts = summarize_impacts(weather, marine)
    proximity = island_storm_proximity(island)
    warning = proximity.get("official_warning") or {}
    return {
        "island": island,
        "weather": weather,
        "marine": marine,
        "impacts": {
            **impacts,
            "proximity": _proximity_payload(proximity),
        },
        "storm": {
            "id": proximity["storm_id"],
            "name": proximity["storm_name"],
            "proximity": proximity,
        },
        "warnings": {
            "status": "active" if warning else "not_connected",
            "authority": warning.get("authority"),
            "level": warning.get("level"),
            "issued_at": warning.get("issued_at"),
            "valid_until": warning.get("valid_until"),
            "text": warning.get("text"),
            "source_url": warning.get("source_url"),
            "note": "Official MMS warning shown separately from model track estimates.",
        },
    }
