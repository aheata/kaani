"""Background + on-demand refresh of the active storm dataset."""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .jtwc import fetch_jtwc_warning, parse_jtwc_warning, storm_key_from_jtwc_id
from .storms import STORMS_DIR, clear_storm_cache

logger = logging.getLogger(__name__)

_refresh_state: dict[str, Any] = {
    "running": False,
    "last_attempt_at": None,
    "last_success_at": None,
    "last_error": None,
    "last_warning_nr": None,
    "last_source_url": None,
    "changed": False,
}


def refresh_status() -> dict[str, Any]:
    return dict(_refresh_state)


def _storm_path() -> Path:
    return STORMS_DIR / "kaani.json"


def _load_storm_file() -> dict[str, Any]:
    path = _storm_path()
    return json.loads(path.read_text(encoding="utf-8"))


def _save_storm_file(data: dict[str, Any]) -> None:
    path = _storm_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    clear_storm_cache()


def _merge_jtwc(base: dict[str, Any], parsed: dict[str, Any], source_url: str) -> tuple[dict[str, Any], bool]:
    changed = False
    current = dict(base.get("current") or {})
    new_current = parsed["current"]

    # Preserve original MMS bulletin distance separately; never freeze live JTWC distance.
    advisory_distance = current.get("distance_from_male_mms_km")
    if advisory_distance is None:
        legacy = current.get("distance_from_male_km")
        jtwc_dist = new_current.get("distance_from_male_km")
        if legacy is not None and jtwc_dist is not None and abs(float(legacy) - float(jtwc_dist)) > 25:
            advisory_distance = legacy
        elif legacy is not None and jtwc_dist is None:
            advisory_distance = legacy

    old_track = list(base.get("track") or [])
    new_track = parsed["track"]

    if (
        current.get("valid_at") != new_current.get("valid_at")
        or current.get("lat") != new_current.get("lat")
        or current.get("lon") != new_current.get("lon")
        or current.get("wind_kt") != new_current.get("wind_kt")
        or base.get("jtwc_warning_nr") != parsed.get("warning_nr")
        or [(p.get("tau_h"), p.get("lat"), p.get("lon"), p.get("wind_kt")) for p in old_track]
        != [(p.get("tau_h"), p.get("lat"), p.get("lon"), p.get("wind_kt")) for p in new_track]
    ):
        changed = True

    if not changed and base.get("jtwc_warning_nr") == parsed.get("warning_nr"):
        return base, False

    # Archive previous fix when the analysis time moves.
    previous = list(base.get("previous_positions") or [])
    if current.get("valid_at") and current.get("valid_at") != new_current.get("valid_at"):
        previous.insert(
            0,
            {
                "valid_at": current.get("valid_at"),
                "lat": current.get("lat"),
                "lon": current.get("lon"),
                "wind_kt": current.get("wind_kt"),
                "movement_kt": current.get("movement_kt"),
                "kind": "best_track",
            },
        )
        previous = previous[:8]

    merged_current = {
        **current,
        **new_current,
        # Always take live JTWC distance so the UI keeps moving with the storm.
        "distance_from_male_km": new_current.get("distance_from_male_km"),
        "distance_from_male_mms_km": advisory_distance,
    }

    sources = list(base.get("sources") or [])
    jtwc_source = {
        "name": "Joint Typhoon Warning Center",
        "role": "Forecast track and intensity (live refresh)",
        "product": parsed.get("product"),
        "url": source_url,
    }
    replaced = False
    for idx, row in enumerate(sources):
        if "JTWC" in str(row.get("name", "")).upper() or "Joint Typhoon" in str(row.get("name", "")):
            sources[idx] = {**row, **jtwc_source}
            replaced = True
            break
    if not replaced:
        sources.append(jtwc_source)

    intensity_note = base.get("intensity_note")
    if new_current.get("wind_kt", 0) >= 48:
        intensity_note = "Tracked as Severe Cyclonic Storm intensity on the JTWC scale"
    elif new_current.get("wind_kt", 0) >= 34:
        intensity_note = "Tracked as Cyclonic Storm intensity on the JTWC scale"

    warning_nr = parsed.get("warning_nr")
    disclaimer = (
        f"Track points are from JTWC TC 06B Warning {warning_nr:03d}. "
        "Naming and Alert White text are from Maldives Meteorological Service. "
        "This platform does not replace official warnings."
        if isinstance(warning_nr, int)
        else base.get("disclaimer")
    )

    updated = {
        **base,
        "category": parsed.get("category") or base.get("category"),
        "intensity_note": intensity_note,
        "jtwc_id": parsed.get("jtwc_id") or base.get("jtwc_id"),
        "jtwc_warning_nr": warning_nr,
        "current": merged_current,
        "previous_positions": previous,
        "track": new_track,
        "sources": sources,
        "disclaimer": disclaimer,
        "fetched_at": parsed.get("fetched_at") or datetime.now(timezone.utc).isoformat(),
        "auto_refresh": {
            "jtwc_url": source_url,
            "warning_nr": warning_nr,
            "refreshed_at": datetime.now(timezone.utc).isoformat(),
            "distance_jtwc_km": new_current.get("distance_from_male_km"),
        },
    }
    return updated, True


async def refresh_active_storm(*, force: bool = False) -> dict[str, Any]:
    if _refresh_state["running"]:
        return {"ok": False, "status": "busy", **refresh_status()}

    _refresh_state["running"] = True
    _refresh_state["last_attempt_at"] = datetime.now(timezone.utc).isoformat()
    _refresh_state["last_error"] = None
    _refresh_state["changed"] = False

    try:
        base = _load_storm_file()
        jtwc_id = str(base.get("jtwc_id") or "06B")
        key = storm_key_from_jtwc_id(jtwc_id)
        source_url, text = await fetch_jtwc_warning(key)
        parsed = parse_jtwc_warning(text, storm_id=jtwc_id)
        parsed["source_url"] = source_url

        updated, changed = _merge_jtwc(base, parsed, source_url)
        if not changed:
            # Heartbeat so clients know the poller is alive even when JTWC is unchanged.
            # Still refresh live distance from the latest JTWC parse.
            current = dict(base.get("current") or {})
            current["distance_from_male_km"] = parsed["current"].get("distance_from_male_km")
            if current.get("distance_from_male_mms_km") is None:
                legacy = (base.get("current") or {}).get("distance_from_male_km")
                jtwc_dist = parsed["current"].get("distance_from_male_km")
                if legacy is not None and jtwc_dist is not None and abs(float(legacy) - float(jtwc_dist)) > 25:
                    current["distance_from_male_mms_km"] = legacy
            warning_nr = parsed.get("warning_nr")
            disclaimer = (
                f"Track points are from JTWC TC 06B Warning {warning_nr:03d}. "
                "Naming and Alert White text are from Maldives Meteorological Service. "
                "This platform does not replace official warnings."
                if isinstance(warning_nr, int)
                else base.get("disclaimer")
            )
            updated = {
                **base,
                "current": current,
                "disclaimer": disclaimer,
                "fetched_at": datetime.now(timezone.utc).isoformat(),
                "jtwc_warning_nr": warning_nr,
                "auto_refresh": {
                    "jtwc_url": source_url,
                    "warning_nr": warning_nr,
                    "refreshed_at": datetime.now(timezone.utc).isoformat(),
                    "distance_jtwc_km": parsed["current"].get("distance_from_male_km"),
                    "unchanged": True,
                },
            }

        _save_storm_file(updated)
        _refresh_state["changed"] = changed
        _refresh_state["last_success_at"] = datetime.now(timezone.utc).isoformat()
        _refresh_state["last_warning_nr"] = parsed.get("warning_nr")
        _refresh_state["last_source_url"] = source_url
        logger.info(
            "Storm refresh ok warning_nr=%s changed=%s url=%s",
            parsed.get("warning_nr"),
            changed,
            source_url,
        )
        return {
            "ok": True,
            "changed": changed,
            "warning_nr": parsed.get("warning_nr"),
            "source_url": source_url,
            "current": updated.get("current"),
        }
    except Exception as exc:  # noqa: BLE001
        _refresh_state["last_error"] = str(exc)
        logger.exception("Storm refresh failed")
        return {"ok": False, "error": str(exc), **refresh_status()}
    finally:
        _refresh_state["running"] = False


async def storm_refresh_loop(interval_sec: int = 600) -> None:
    # First refresh shortly after boot.
    await asyncio.sleep(3)
    while True:
        try:
            await refresh_active_storm()
        except Exception:  # noqa: BLE001
            logger.exception("Storm refresh loop error")
        await asyncio.sleep(max(60, interval_sec))
