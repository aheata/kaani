"""Fetch and parse JTWC North Indian Ocean warning text products."""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from .geo import haversine_km

MALE = {"lat": 4.1755, "lon": 73.5093}

JTWC_WRN_URLS = [
    "https://science.nrlmry.navy.mil/atcf/docs/current_storms/{storm_key}.wrn",
    "https://www.nrlmry.navy.mil/atcf/docs/current_storms/{storm_key}.wrn",
]

_HEADERS = {
    "User-Agent": "KaaniStormBot/1.0 (+https://github.com/local; storm awareness)",
    "Accept": "text/plain,*/*",
}


def _parse_latlon(token: str) -> tuple[float, float] | None:
    m = re.search(r"(\d+(?:\.\d+)?)([NS])\s+(\d+(?:\.\d+)?)([EW])", token, re.I)
    if not m:
        return None
    lat = float(m.group(1))
    lon = float(m.group(3))
    if m.group(2).upper() == "S":
        lat = -lat
    if m.group(4).upper() == "W":
        lon = -lon
    return lat, lon


def _parse_zulu(stamp: str, issued_year: int | None = None) -> datetime | None:
    """Parse DDHHMMZ into aware UTC datetime. Stamp month/year from bulletin context."""
    m = re.fullmatch(r"(\d{2})(\d{2})(\d{2})Z", stamp.strip())
    if not m:
        return None
    day, hour, minute = int(m.group(1)), int(m.group(2)), int(m.group(3))
    now = datetime.now(timezone.utc)
    year = issued_year or now.year
    month = now.month
    # Prefer month inferred from nearby REMARKS like 08DEC26
    try:
        return datetime(year, month, day, hour, minute, tzinfo=timezone.utc)
    except ValueError:
        # Rollover month (e.g. day 01 near month end)
        month = month + 1 if month < 12 else 1
        year = year if month > 1 else year + 1
        try:
            return datetime(year, month, day, hour, minute, tzinfo=timezone.utc)
        except ValueError:
            return None


def _category_from_kt(wind_kt: float) -> str:
    # Approximate IMD labels from JTWC 1-minute sustained winds.
    if wind_kt < 28:
        return "Low pressure area"
    if wind_kt < 34:
        return "Depression"
    if wind_kt < 48:
        return "Cyclonic Storm"
    if wind_kt < 64:
        return "Severe Cyclonic Storm"
    if wind_kt < 90:
        return "Very Severe Cyclonic Storm"
    return "Extremely Severe Cyclonic Storm"


def _fix_kind(tau_h: int) -> str:
    if tau_h == 0:
        return "analysis"
    if tau_h <= 72:
        return "forecast"
    return "outlook"


def parse_jtwc_warning(text: str, storm_id: str = "06B") -> dict[str, Any]:
    cleaned = text.replace("\r", "")
    warn_nr = None
    m = re.search(r"WARNING\s+NR\s+(\d+)", cleaned, re.I)
    if m:
        warn_nr = int(m.group(1))

    issued_year = None
    m = re.search(r"(\d{2})([A-Z]{3})(\d{2})\.", cleaned)
    month_map = {
        "JAN": 1,
        "FEB": 2,
        "MAR": 3,
        "APR": 4,
        "MAY": 5,
        "JUN": 6,
        "JUL": 7,
        "AUG": 8,
        "SEP": 9,
        "OCT": 10,
        "NOV": 11,
        "DEC": 12,
    }
    bulletin_month = None
    if m:
        issued_year = 2000 + int(m.group(3))
        bulletin_month = month_map.get(m.group(2).upper())

    # Warning position block
    pos_block = re.search(
        r"WARNING POSITION:\s*\n\s*(\d{6}Z)\s+---\s+NEAR\s+([0-9.]+[NS]\s+[0-9.]+[EW])"
        r".*?MOVEMENT PAST SIX HOURS -\s*(\d+)\s+DEGREES AT\s*(\d+)\s+KTS"
        r".*?POSITION ACCURATE TO WITHIN\s*(\d+)\s*NM"
        r".*?MAX SUSTAINED WINDS -\s*(\d+)\s*KT,\s*GUSTS\s*(\d+)\s*KT",
        cleaned,
        re.I | re.S,
    )
    if not pos_block:
        raise ValueError("Could not parse JTWC warning position block")

    valid_stamp = pos_block.group(1)
    latlon = _parse_latlon(pos_block.group(2))
    if not latlon:
        raise ValueError("Could not parse JTWC lat/lon")
    lat, lon = latlon
    movement_deg = int(pos_block.group(3))
    movement_kt = int(pos_block.group(4))
    accuracy_nm = int(pos_block.group(5))
    wind_kt = int(pos_block.group(6))
    gust_kt = int(pos_block.group(7))

    valid_at = _parse_zulu(valid_stamp, issued_year)
    if valid_at and bulletin_month:
        valid_at = valid_at.replace(month=bulletin_month, year=issued_year or valid_at.year)

    pressure_mb = None
    pm = re.search(r"MINIMUM CENTRAL PRESSURE.*?IS\s+(\d+)\s*MB", cleaned, re.I | re.S)
    if pm:
        pressure_mb = int(pm.group(1))

    r34 = None
    r34m = re.search(
        r"RADIUS OF 034 KT WINDS -\s*(\d+)\s*NM NORTHEAST.*?"
        r"(\d+)\s*NM SOUTHEAST.*?"
        r"(\d+)\s*NM SOUTHWEST.*?"
        r"(\d+)\s*NM NORTHWEST",
        cleaned,
        re.I | re.S,
    )
    if r34m:
        r34 = {
            "ne": int(r34m.group(1)),
            "se": int(r34m.group(2)),
            "sw": int(r34m.group(3)),
            "nw": int(r34m.group(4)),
        }

    track: list[dict[str, Any]] = [
        {
            "tau_h": 0,
            "valid_at": valid_at.isoformat() if valid_at else None,
            "lat": lat,
            "lon": lon,
            "wind_kt": wind_kt,
            "kind": "analysis",
        }
    ]

    for fm in re.finditer(
        r"(\d+)\s+HRS,\s+VALID AT:\s*\n\s*(\d{6}Z)\s+---\s+([0-9.]+[NS]\s+[0-9.]+[EW])\s*\n"
        r"\s*MAX SUSTAINED WINDS -\s*(\d+)\s*KT",
        cleaned,
        re.I,
    ):
        tau_h = int(fm.group(1))
        f_latlon = _parse_latlon(fm.group(3))
        if not f_latlon:
            continue
        f_valid = _parse_zulu(fm.group(2), issued_year)
        if f_valid and bulletin_month and issued_year:
            f_valid = f_valid.replace(month=bulletin_month, year=issued_year)
            # Forecast days can roll into next month
            if valid_at and f_valid < valid_at - timedelta(days=1):
                nm = bulletin_month + 1
                ny = issued_year
                if nm > 12:
                    nm = 1
                    ny += 1
                f_valid = f_valid.replace(month=nm, year=ny)
        track.append(
            {
                "tau_h": tau_h,
                "valid_at": f_valid.isoformat() if f_valid else None,
                "lat": f_latlon[0],
                "lon": f_latlon[1],
                "wind_kt": int(fm.group(4)),
                "kind": _fix_kind(tau_h),
            }
        )

    track.sort(key=lambda row: row["tau_h"])
    distance_km = round(haversine_km(lat, lon, MALE["lat"], MALE["lon"]), 1)

    return {
        "jtwc_id": storm_id,
        "warning_nr": warn_nr,
        "product": f"WTIO31 PGTW · Warning NR {warn_nr}" if warn_nr else "JTWC warning",
        "source_url": f"https://science.nrlmry.navy.mil/atcf/docs/current_storms/io{storm_id[-2:]}{datetime.now(timezone.utc).year}.wrn",
        "category": _category_from_kt(wind_kt),
        "current": {
            "valid_at": valid_at.isoformat() if valid_at else None,
            "lat": lat,
            "lon": lon,
            "wind_kt": wind_kt,
            "gust_kt": gust_kt,
            "wind_kmh": round(wind_kt * 1.852, 1),
            "gust_kmh": round(gust_kt * 1.852, 1),
            "movement_deg": movement_deg,
            "movement_kt": movement_kt,
            "pressure_mb": pressure_mb,
            "position_accuracy_nm": accuracy_nm,
            "distance_from_male_km": distance_km,
            "wind_radii_nm": {"r34": r34} if r34 else {},
        },
        "track": track,
        "raw_excerpt": cleaned[:400],
        "fetched_at": datetime.now(timezone.utc).isoformat(),
    }


async def fetch_jtwc_warning(storm_key: str = "io062026") -> tuple[str, str]:
    """Return (url, text) for the latest available JTWC warning body."""
    errors: list[str] = []
    async with httpx.AsyncClient(timeout=25.0, headers=_HEADERS, follow_redirects=True) as client:
        for template in JTWC_WRN_URLS:
            url = template.format(storm_key=storm_key)
            try:
                response = await client.get(url)
                if response.status_code == 200 and "WARNING" in response.text.upper():
                    return url, response.text
                errors.append(f"{url} -> {response.status_code}")
            except Exception as exc:  # noqa: BLE001
                errors.append(f"{url} -> {exc}")
    raise RuntimeError("JTWC warning fetch failed: " + "; ".join(errors))


def storm_key_from_jtwc_id(jtwc_id: str, year: int | None = None) -> str:
    """06B / IO06B -> io062026."""
    year = year or datetime.now(timezone.utc).year
    digits = re.sub(r"\D", "", jtwc_id)
    if len(digits) >= 2:
        num = digits[-2:]
    else:
        num = digits.zfill(2)
    return f"io{num}{year}"
