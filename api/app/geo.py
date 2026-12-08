from __future__ import annotations

import math
from typing import Iterable, Sequence


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def bearing_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dlmb = math.radians(lon2 - lon1)
    y = math.sin(dlmb) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dlmb)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def point_to_segment_km(
    lat: float,
    lon: float,
    a_lat: float,
    a_lon: float,
    b_lat: float,
    b_lon: float,
) -> tuple[float, float, float]:
    """Return (distance_km, closest_lat, closest_lon) for a point vs a track segment."""
    # Local equirectangular projection around the island for short TC segments.
    lat0 = math.radians(lat)
    ax = (a_lon - lon) * math.cos(lat0) * 111.32
    ay = (a_lat - lat) * 110.57
    bx = (b_lon - lon) * math.cos(lat0) * 111.32
    by = (b_lat - lat) * 110.57
    abx, aby = bx - ax, by - ay
    denom = abx * abx + aby * aby
    if denom <= 1e-9:
        return haversine_km(lat, lon, a_lat, a_lon), a_lat, a_lon
    t = max(0.0, min(1.0, (-ax * abx - ay * aby) / denom))
    cx = ax + t * abx
    cy = ay + t * aby
    c_lat = lat + cy / 110.57
    c_lon = lon + cx / (111.32 * math.cos(lat0))
    return haversine_km(lat, lon, c_lat, c_lon), c_lat, c_lon


def min_distance_to_track_km(
    lat: float,
    lon: float,
    track: Sequence[dict],
) -> dict:
    if not track:
        return {"distance_km": None, "at": None}
    if len(track) == 1:
        p = track[0]
        return {
            "distance_km": round(haversine_km(lat, lon, p["lat"], p["lon"]), 1),
            "closest_lat": p["lat"],
            "closest_lon": p["lon"],
            "valid_at": p.get("valid_at"),
            "tau_h": p.get("tau_h"),
            "wind_kt": p.get("wind_kt"),
        }

    best: dict | None = None
    for i in range(len(track) - 1):
        a, b = track[i], track[i + 1]
        dist, clat, clon = point_to_segment_km(lat, lon, a["lat"], a["lon"], b["lat"], b["lon"])
        # Interpolate metadata by distance along segment in lon/lat space.
        span = max(haversine_km(a["lat"], a["lon"], b["lat"], b["lon"]), 1e-6)
        along = haversine_km(a["lat"], a["lon"], clat, clon) / span
        tau = a.get("tau_h", 0) + along * (b.get("tau_h", 0) - a.get("tau_h", 0))
        wind = None
        if a.get("wind_kt") is not None and b.get("wind_kt") is not None:
            wind = a["wind_kt"] + along * (b["wind_kt"] - a["wind_kt"])
        candidate = {
            "distance_km": round(dist, 1),
            "closest_lat": round(clat, 4),
            "closest_lon": round(clon, 4),
            "tau_h": round(tau, 1),
            "wind_kt": round(wind, 0) if wind is not None else None,
            "from_point": a,
            "to_point": b,
        }
        if best is None or candidate["distance_km"] < best["distance_km"]:
            best = candidate
    assert best is not None
    return best


def cone_polygon(track: Iterable[dict], base_nm: float, growth_nm_per_day: float) -> list[list[float]]:
    pts = list(track)
    if len(pts) < 2:
        return []

    left: list[list[float]] = []
    right: list[list[float]] = []
    for i, p in enumerate(pts):
        if i < len(pts) - 1:
            brg = bearing_deg(p["lat"], p["lon"], pts[i + 1]["lat"], pts[i + 1]["lon"])
        else:
            brg = bearing_deg(pts[i - 1]["lat"], pts[i - 1]["lon"], p["lat"], p["lon"])
        radius_km = (base_nm + growth_nm_per_day * (p.get("tau_h", 0) / 24.0)) * 1.852
        left.append(_offset_point(p["lat"], p["lon"], brg - 90.0, radius_km))
        right.append(_offset_point(p["lat"], p["lon"], brg + 90.0, radius_km))

    ring = left + list(reversed(right)) + [left[0]]
    return ring


def _offset_point(lat: float, lon: float, bearing: float, distance_km: float) -> list[float]:
    brng = math.radians(bearing)
    ang = distance_km / 6371.0
    lat1 = math.radians(lat)
    lon1 = math.radians(lon)
    lat2 = math.asin(math.sin(lat1) * math.cos(ang) + math.cos(lat1) * math.sin(ang) * math.cos(brng))
    lon2 = lon1 + math.atan2(
        math.sin(brng) * math.sin(ang) * math.cos(lat1),
        math.cos(ang) - math.sin(lat1) * math.sin(lat2),
    )
    return [math.degrees(lon2), math.degrees(lat2)]


def proximity_band(distance_km: float | None) -> str | None:
    if distance_km is None:
        return None
    if distance_km <= 25:
        return "very_close"
    if distance_km <= 50:
        return "close"
    if distance_km <= 100:
        return "nearby"
    if distance_km <= 200:
        return "wider"
    return "outside"


def uncertainty_radius_km(tau_h: float | None, base_nm: float, growth_nm_per_day: float) -> float:
    """Cone radius at lead time — sized like a ~2/3 historical-error circle."""
    hours = max(0.0, float(tau_h or 0.0))
    return (base_nm + growth_nm_per_day * (hours / 24.0)) * 1.852


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def path_hit_probability(
    distance_km: float | None,
    uncertainty_km: float | None,
    strike_km: float = 100.0,
) -> float | None:
    """
    Approximate chance the storm centre passes within `strike_km` of a point.

    Cross-track error is treated as Gaussian with σ fitted so the cone radius
    (uncertainty_km) encloses ~2/3 of outcomes — same idea as NHC-style cones.
    Not a calibrated ensemble / official strike probability.
    """
    if distance_km is None or uncertainty_km is None:
        return None
    # P(|E| < u) = 2/3 ⇒ u/σ = Φ⁻¹(5/6) ≈ 0.9674
    sigma = max(float(uncertainty_km) / 0.967421566, 1.0)
    lo = (float(distance_km) - float(strike_km)) / sigma
    hi = (float(distance_km) + float(strike_km)) / sigma
    probability = _norm_cdf(hi) - _norm_cdf(lo)
    return round(100.0 * max(0.0, min(1.0, probability)), 0)


def path_probability_label(percent: float | None) -> str | None:
    if percent is None:
        return None
    if percent >= 60:
        return "High"
    if percent >= 35:
        return "Moderate"
    if percent >= 15:
        return "Low"
    return "Remote"
