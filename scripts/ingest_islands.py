"""Download Maldives islands from OneMap ArcGIS FeatureServer into a local JSON cache."""

from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path

import httpx

BASE_URL = (
    "https://services7.arcgis.com/yvCbn3q8PPtPLZIM/arcgis/rest/services/"
    "island_20240509/FeatureServer/0/query"
)
OUT_PATH = Path(__file__).resolve().parents[1] / "api" / "data" / "islands.json"
PAGE_SIZE = 500


def web_mercator_to_lonlat(x: float, y: float) -> tuple[float, float]:
    lon = (x / 20037508.34) * 180.0
    lat = (y / 20037508.34) * 180.0
    lat = (180.0 / math.pi) * (2.0 * math.atan(math.exp(lat * math.pi / 180.0)) - math.pi / 2.0)
    return lon, lat


def parse_dms(value: str | None) -> float | None:
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    match = re.match(
        r"""(?P<deg>\d+(?:\.\d+)?)\s*°\s*(?P<min>\d+(?:\.\d+)?)\s*'\s*(?P<sec>\d+(?:\.\d+)?)\s*"?\s*(?P<hem>[NSEW])""",
        text,
        re.IGNORECASE | re.VERBOSE,
    )
    if not match:
        try:
            return float(text)
        except ValueError:
            return None
    deg = float(match.group("deg"))
    minutes = float(match.group("min"))
    seconds = float(match.group("sec"))
    hem = match.group("hem").upper()
    decimal = deg + minutes / 60.0 + seconds / 3600.0
    if hem in {"S", "W"}:
        decimal = -decimal
    return decimal


def ring_centroid(ring: list[list[float]]) -> tuple[float, float] | None:
    if len(ring) < 3:
        return None
    xs = [p[0] for p in ring[:-1]]
    ys = [p[1] for p in ring[:-1]]
    if not xs:
        return None
    return sum(xs) / len(xs), sum(ys) / len(ys)


def feature_to_island(feature: dict) -> dict | None:
    attrs = feature.get("attributes") or {}
    name = (attrs.get("islandName") or "").strip()
    if not name:
        return None

    lon = parse_dms(attrs.get("longitude"))
    lat = parse_dms(attrs.get("latitude"))

    geometry = feature.get("geometry") or {}
    rings = geometry.get("rings") or []
    if (lon is None or lat is None) and rings:
        centroid = ring_centroid(rings[0])
        if centroid:
            lon, lat = web_mercator_to_lonlat(centroid[0], centroid[1])

    if lon is None or lat is None:
        return None

    return {
        "id": int(attrs["OBJECTID"]),
        "name": name,
        "atoll": (attrs.get("atoll") or "").strip() or None,
        "category": (attrs.get("category") or "").strip() or None,
        "usage": (attrs.get("Usage") or "").strip() or None,
        "area_ha": attrs.get("Area_ha"),
        "lon": round(float(lon), 6),
        "lat": round(float(lat), 6),
        "source": "OneMap Maldives island_20240509",
    }


def fetch_all(client: httpx.Client) -> list[dict]:
    islands: list[dict] = []
    offset = 0
    while True:
        params = {
            "where": "1=1",
            "outFields": "OBJECTID,atoll,islandName,longitude,latitude,category,Usage,Area_ha",
            "returnGeometry": "true",
            "f": "json",
            "resultOffset": offset,
            "resultRecordCount": PAGE_SIZE,
            "orderByFields": "OBJECTID",
        }
        response = client.get(BASE_URL, params=params, timeout=60.0)
        response.raise_for_status()
        payload = response.json()
        features = payload.get("features") or []
        if not features:
            break
        for feature in features:
            island = feature_to_island(feature)
            if island:
                islands.append(island)
        print(f"Fetched {len(features)} features (offset {offset}); islands so far: {len(islands)}")
        if not payload.get("exceededTransferLimit"):
            break
        offset += PAGE_SIZE
    return islands


def main() -> int:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with httpx.Client(headers={"User-Agent": "KaaniStormIntelligence/0.1"}) as client:
        islands = fetch_all(client)

    islands.sort(key=lambda item: ((item.get("atoll") or ""), item["name"]))
    payload = {
        "source": "OneMap Maldives ArcGIS FeatureServer island_20240509",
        "source_url": BASE_URL.rsplit("/query", 1)[0],
        "count": len(islands),
        "islands": islands,
    }
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {len(islands)} islands to {OUT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
