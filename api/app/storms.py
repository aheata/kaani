from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from .config import settings
from .geo import (
    bearing_deg,
    cone_polygon,
    haversine_km,
    min_distance_to_track_km,
    path_hit_probability,
    path_probability_label,
    proximity_band,
    uncertainty_radius_km,
)

STORMS_DIR = Path(settings.islands_path).parent / "storms"
MALE = {"lat": 4.1755, "lon": 73.5093}
_storm_cache: dict[str, Any] = {"mtime": None, "data": None}


def clear_storm_cache() -> None:
    _storm_cache["mtime"] = None
    _storm_cache["data"] = None


def _load_active() -> dict[str, Any]:
    path = STORMS_DIR / "kaani.json"
    if not path.exists():
        raise HTTPException(status_code=503, detail="Active storm dataset missing")
    mtime = path.stat().st_mtime
    if _storm_cache["data"] is not None and _storm_cache["mtime"] == mtime:
        return _storm_cache["data"]
    data = json.loads(path.read_text(encoding="utf-8"))
    _storm_cache["mtime"] = mtime
    _storm_cache["data"] = data
    return data


def _compass_label(deg: float | None) -> str | None:
    if deg is None:
        return None
    points = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
    idx = int((float(deg) + 11.25) // 22.5) % 16
    return points[idx]


def _motion_summary(storm: dict[str, Any]) -> dict[str, Any]:
    """Current translation speed plus change vs recent past fixes."""
    current = storm["current"]
    speed_kt = float(current.get("movement_kt") or 0)
    direction_deg = current.get("movement_deg")
    previous = list(storm.get("previous_positions") or [])
    previous.sort(key=lambda row: row.get("valid_at") or "", reverse=True)

    observed_kt = None
    lookback_h = None
    if previous:
        past = previous[0]
        past_at = _parse_iso(past.get("valid_at"))
        now_at = _parse_iso(current.get("valid_at"))
        if past_at and now_at:
            hours = max((now_at - past_at).total_seconds() / 3600.0, 0.25)
            dist_km = haversine_km(past["lat"], past["lon"], current["lat"], current["lon"])
            observed_kt = dist_km / (1.852 * hours)
            lookback_h = round(hours, 1)
            if direction_deg is None:
                direction_deg = bearing_deg(past["lat"], past["lon"], current["lat"], current["lon"])

    # Prefer bulletin movement; fall back to observed track speed.
    if not speed_kt and observed_kt is not None:
        speed_kt = observed_kt

    prev_speed_kt = None
    if previous and previous[0].get("movement_kt") is not None:
        prev_speed_kt = float(previous[0]["movement_kt"])
    elif len(previous) >= 2:
        newer, older = previous[0], previous[1]
        newer_at = _parse_iso(newer.get("valid_at"))
        older_at = _parse_iso(older.get("valid_at"))
        if newer_at and older_at:
            hours = max((newer_at - older_at).total_seconds() / 3600.0, 0.25)
            dist_km = haversine_km(older["lat"], older["lon"], newer["lat"], newer["lon"])
            prev_speed_kt = dist_km / (1.852 * hours)

    change_kt = None
    if prev_speed_kt is not None:
        change_kt = round(speed_kt - prev_speed_kt, 1)

    return {
        "speed_kt": round(speed_kt, 1),
        "speed_kmh": round(speed_kt * 1.852, 1),
        "direction_deg": None if direction_deg is None else round(float(direction_deg), 0),
        "direction_label": _compass_label(None if direction_deg is None else float(direction_deg)),
        "change_kt": change_kt,
        "change_kmh": None if change_kt is None else round(change_kt * 1.852, 1),
        "prev_speed_kt": None if prev_speed_kt is None else round(prev_speed_kt, 1),
        "lookback_h": lookback_h or 12,
        "observed_kt": None if observed_kt is None else round(observed_kt, 1),
        "note": "Movement from JTWC bulletin; change vs prior best-track fix.",
    }


def get_active_storm() -> dict[str, Any]:
    storm = _load_active()
    current = storm["current"]
    uncertainty = storm["uncertainty"]
    cone = cone_polygon(storm["track"], uncertainty["base_nm"], uncertainty["growth_nm_per_day"])
    male_computed = round(haversine_km(current["lat"], current["lon"], MALE["lat"], MALE["lon"]), 1)
    # Live JTWC geometry is the auto-updating distance. Keep any MMS advisory figure
    # as a separate field so the UI does not stay stuck on a stale bulletin number.
    advisory_male = current.get("distance_from_male_mms_km")
    if advisory_male is None:
        # Legacy files stored MMS under distance_from_male_km before JTWC refresh.
        stored = current.get("distance_from_male_km")
        if stored is not None and abs(float(stored) - male_computed) > 25:
            advisory_male = stored
    male_now = male_computed
    closest_to_male = min_distance_to_track_km(MALE["lat"], MALE["lon"], storm["track"])
    hit_at = _estimate_hit_at(storm["track"], closest_to_male)
    crossing = storm.get("crossing_window") or {}
    motion = _motion_summary(storm)

    return {
        **storm,
        "motion": motion,
        "geometry": {
            "center": {
                "type": "Feature",
                "properties": {
                    "name": storm["name"],
                    "wind_kt": current["wind_kt"],
                    "gust_kt": current["gust_kt"],
                    "category": storm["category"],
                },
                "geometry": {
                    "type": "Point",
                    "coordinates": [current["lon"], current["lat"]],
                },
            },
            "track": {
                "type": "Feature",
                "properties": {"name": storm["name"], "source": "JTWC"},
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[p["lon"], p["lat"]] for p in storm["track"]],
                },
            },
            "track_points": {
                "type": "FeatureCollection",
                "features": [
                    {
                        "type": "Feature",
                        "properties": {
                            "tau_h": p["tau_h"],
                            "valid_at": p["valid_at"],
                            "wind_kt": p["wind_kt"],
                            "kind": p["kind"],
                        },
                        "geometry": {"type": "Point", "coordinates": [p["lon"], p["lat"]]},
                    }
                    for p in storm["track"]
                ],
            },
            "cone": {
                "type": "Feature",
                "properties": {
                    "name": f"{storm['name']} uncertainty cone",
                    "method": uncertainty["method"],
                },
                "geometry": {"type": "Polygon", "coordinates": [cone] if cone else []},
            },
            "wind_field": {
                "type": "Feature",
                "properties": {"radius_nm": 35, "threshold_kt": 34},
                "geometry": {
                    "type": "Point",
                    "coordinates": [current["lon"], current["lat"]],
                },
            },
        },
        "male_context": {
            "distance_now_km": male_now,
            "distance_source": "jtwc_fix",
            "distance_jtwc_km": male_computed,
            "distance_mms_km": None if advisory_male is None else float(advisory_male),
            "closest_approach": {
                **closest_to_male,
                "hit_at": hit_at,
            },
            "band": proximity_band(closest_to_male.get("distance_km")),
        },
        "countdown": {
            "title": "Kaani expected near the Maldives in",
            "target_at": hit_at or crossing.get("starts_at"),
            "target_kind": "closest_approach_male" if hit_at else "window_start",
            "distance_km": closest_to_male.get("distance_km"),
            "window_starts_at": crossing.get("starts_at"),
            "window_ends_at": crossing.get("ends_at"),
            "window_label": crossing.get("label"),
            "note": (
                "Countdown targets the JTWC track’s closest approach to Malé. "
                "Met Office crossing window is 10–12 December. Times can shift with new bulletins."
            ),
        },
    }


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _estimate_hit_at(track: list[dict[str, Any]], closest: dict[str, Any]) -> str | None:
    """Interpolate an absolute time for closest approach along the forecast track."""
    from_point = closest.get("from_point")
    to_point = closest.get("to_point")
    tau = closest.get("tau_h")

    if from_point and to_point and from_point.get("valid_at") and to_point.get("valid_at"):
        start = _parse_iso(from_point["valid_at"])
        end = _parse_iso(to_point["valid_at"])
        if start and end:
            span_h = max((to_point.get("tau_h", 0) - from_point.get("tau_h", 0)), 1e-6)
            along = max(0.0, min(1.0, (float(tau or from_point.get("tau_h", 0)) - from_point.get("tau_h", 0)) / span_h))
            hit = start + (end - start) * along
            return hit.astimezone(timezone.utc).isoformat()

    if track and tau is not None:
        base = _parse_iso(track[0].get("valid_at"))
        if base:
            hit = base + timedelta(hours=float(tau))
            return hit.astimezone(timezone.utc).isoformat()
    return None


# Fixed bands so UI chips, hotspot cards, and island check always agree.
CENTER_STRIKE_KM = 100.0
MAJOR_STRIKE_KM = 200.0
RADIUS_BANDS_KM = (25, 50, 100, 200)


def _score_path(
    dist_km: float | None,
    tau_h: float | None,
    uncertainty: dict[str, Any],
) -> dict[str, Any] | None:
    if dist_km is None:
        return None
    cone_km = uncertainty_radius_km(
        tau_h,
        uncertainty["base_nm"],
        uncertainty["growth_nm_per_day"],
    )
    center_pct = path_hit_probability(dist_km, cone_km, CENTER_STRIKE_KM)
    major_pct = path_hit_probability(dist_km, cone_km, MAJOR_STRIKE_KM)
    by_radius = {
        str(r): path_hit_probability(dist_km, cone_km, float(r))
        for r in RADIUS_BANDS_KM
    }
    return {
        "cone_km": round(cone_km, 0),
        "center_percent": center_pct,
        "major_percent": major_pct,
        "by_radius_km": by_radius,
        "inside_cone": dist_km <= cone_km,
        "center_radius_km": CENTER_STRIKE_KM,
        "major_radius_km": MAJOR_STRIKE_KM,
    }


def island_storm_proximity(island: dict[str, Any]) -> dict[str, Any]:
    storm = get_active_storm()
    current = storm["current"]
    track = storm["track"]
    uncertainty = storm["uncertainty"]
    now_km = round(haversine_km(island["lat"], island["lon"], current["lat"], current["lon"]), 1)
    closest = min_distance_to_track_km(island["lat"], island["lon"], track)
    band = proximity_band(closest.get("distance_km"))
    focus = storm.get("impact_corridor", {}).get("focus_atolls") or []
    atoll = island.get("atoll") or ""
    in_focus = any(atoll.lower() == name.lower() for name in focus)

    dist = closest.get("distance_km")
    within = {
        f"within_{r}_km": bool(dist is not None and dist <= r) for r in RADIUS_BANDS_KM
    }
    scores = _score_path(dist, closest.get("tau_h"), uncertainty)
    if scores is None:
        raise ValueError("Could not score island path probability")

    center_pct = scores["center_percent"]
    major_pct = scores["major_percent"]
    major_km = scores["major_radius_km"]
    center_km = scores["center_radius_km"]
    gale_km = _mean_gale_radius_km(current, closest.get("wind_kt"))

    return {
        "storm_id": storm["id"],
        "storm_name": storm["name"],
        "method": "track-distance-plus-cone-uncertainty",
        "note": (
            "Centre = chance the storm centre passes within 100 km (same as the 100 km chip). "
            "Major field = chance a significant part of the storm reaches within 200 km "
            "(same as the 200 km chip). "
            "Not a calibrated ensemble product. Official MMS warnings remain authoritative."
        ),
        "distance_now_km": now_km,
        "closest_approach_km": closest.get("distance_km"),
        "closest_approach": closest,
        "band": band,
        "in_focus_corridor": in_focus,
        "radii": within,
        "path_probability": {
            "percent": major_pct,
            "label": path_probability_label(major_pct),
            "strike_radius_km": major_km,
            "uncertainty_km": scores["cone_km"],
            "inside_cone": scores["inside_cone"],
            "by_radius_km": scores["by_radius_km"],
            "center": {
                "percent": center_pct,
                "label": path_probability_label(center_pct),
                "radius_km": center_km,
                "title": "Centre pass",
                "description": "Chance the storm centre passes within 100 km",
            },
            "major_field": {
                "percent": major_pct,
                "label": path_probability_label(major_pct),
                "radius_km": major_km,
                "gale_radius_km": round(gale_km, 0),
                "title": "Major field",
                "description": (
                    "Chance a major part of the storm reaches within 200 km of the island"
                ),
            },
        },
        "official_warning": storm.get("official_warning"),
    }


def _mean_gale_radius_km(current: dict[str, Any], wind_kt_at_closest: float | None) -> float:
    """Mean R34 (gale) radius in km, lightly scaled by intensity at closest approach."""
    r34 = (current.get("wind_radii_nm") or {}).get("r34") or {}
    vals = [float(v) for v in r34.values() if isinstance(v, (int, float))]
    mean_nm = sum(vals) / len(vals) if vals else 35.0
    current_wind = float(current.get("wind_kt") or 40)
    closest_wind = float(wind_kt_at_closest or current_wind)
    scale = max(0.75, min(1.5, closest_wind / max(current_wind, 1.0)))
    return mean_nm * 1.852 * scale


def top_path_islands(limit: int = 8, per_atoll: int = 1) -> dict[str, Any]:
    """Rank islands by major-field path probability (geo only — no weather fetch)."""
    from .islands import load_islands

    storm = get_active_storm()
    track = storm["track"]
    uncertainty = storm["uncertainty"]

    scored: list[dict[str, Any]] = []
    for island in load_islands()["islands"]:
        closest = min_distance_to_track_km(island["lat"], island["lon"], track)
        scores = _score_path(closest.get("distance_km"), closest.get("tau_h"), uncertainty)
        if scores is None or scores["major_percent"] is None:
            continue
        scored.append(
            {
                "island": {
                    "id": island["id"],
                    "name": island["name"],
                    "atoll": island.get("atoll"),
                    "category": island.get("category"),
                    "lat": island["lat"],
                    "lon": island["lon"],
                },
                "closest_approach_km": closest.get("distance_km"),
                "tau_h": closest.get("tau_h"),
                "center_percent": scores["center_percent"],
                "major_percent": scores["major_percent"],
                "label": path_probability_label(scores["major_percent"]),
                "inside_cone": scores["inside_cone"],
                "major_radius_km": scores["major_radius_km"],
            }
        )

    scored.sort(
        key=lambda row: (
            -(row["major_percent"] or 0),
            -(row["center_percent"] or 0),
            row["closest_approach_km"] or 1e9,
        )
    )

    # Prefer geographic spread so the top strip is not one atoll only.
    picked: list[dict[str, Any]] = []
    atoll_counts: dict[str, int] = {}
    for row in scored:
        key = (row["island"].get("atoll") or row["island"]["name"]).lower()
        if atoll_counts.get(key, 0) >= max(1, per_atoll):
            continue
        atoll_counts[key] = atoll_counts.get(key, 0) + 1
        picked.append(row)
        if len(picked) >= limit:
            break

    if len(picked) < limit:
        seen = {row["island"]["id"] for row in picked}
        for row in scored:
            if row["island"]["id"] in seen:
                continue
            picked.append(row)
            if len(picked) >= limit:
                break

    return {
        "storm_id": storm["id"],
        "storm_name": storm["name"],
        "count": len(picked),
        "method": "track-distance-plus-cone-uncertainty",
        "note": (
            "Ranked by major-field probability (within 200 km). "
            "Same scoring as island check. Not a calibrated ensemble product."
        ),
        "results": picked,
    }
