from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from typing import Any

from fastapi import HTTPException

from .config import settings


@lru_cache(maxsize=1)
def load_islands() -> dict[str, Any]:
    path = settings.islands_path
    if not path.exists():
        raise HTTPException(
            status_code=503,
            detail=(
                "Island database missing. Run `python scripts/ingest_islands.py` "
                "to download OneMap Maldives data."
            ),
        )
    return json.loads(path.read_text(encoding="utf-8"))


def _fold(text: str | None) -> str:
    """Lowercase + strip accents so 'male' matches 'Malé'."""
    raw = (text or "").replace("-", " ").replace("_", " ").replace("'", "").replace("’", "")
    decomposed = unicodedata.normalize("NFKD", raw)
    ascii_ish = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", ascii_ish).strip().lower()


def _search_rank(island: dict[str, Any], needle: str) -> tuple[int, int, str]:
    """Better matches first: exact → prefix → contains; prefer Malé / residential."""
    name = _fold(island.get("name"))
    atoll = _fold(island.get("atoll"))
    category = (island.get("category") or "").lower()
    usage = (island.get("usage") or "").lower()

    score = 0
    if name == needle:
        score += 500
    elif name.startswith(needle):
        score += 300
    elif needle in name:
        score += 100
    elif needle in atoll or atoll == needle:
        score += 40
    else:
        score -= 1000

    if name in {"male", "hulhumale", "addu city", "fuvahmulah"}:
        score += 80
    if atoll in {"mle", "male"}:
        score += 25
    if "residential" in category or "inhabited" in category or "inhabited" in usage:
        score += 20
    if "capital" in category or "capital" in usage:
        score += 30
    if "tourism" in category or "resort" in category:
        score -= 10

    return (-score, island.get("id") or 0, name)


def list_islands(q: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
    data = load_islands()
    islands = data["islands"]
    if q:
        needle = _fold(q)
        matched = [
            island
            for island in islands
            if needle in _fold(island.get("name")) or needle in _fold(island.get("atoll"))
        ]
        matched.sort(key=lambda island: _search_rank(island, needle))
        islands = matched
    return islands[: max(1, min(limit, 500))]


def get_island(island_id: int) -> dict[str, Any]:
    for island in load_islands()["islands"]:
        if island["id"] == island_id:
            return island
    raise HTTPException(status_code=404, detail=f"Island {island_id} not found")


def _island_rank(island: dict[str, Any]) -> tuple[int, int]:
    """Prefer inhabited / capital islands when resolving by name."""
    return _search_rank(island, _fold(island.get("name")))[:2]


def _split_name_atoll(q: str) -> tuple[str, str | None]:
    """Parse 'Dhidhdhoo, Haa Alifu' / 'Dhidhdhoo|Haa Alifu' into (name, atoll?)."""
    raw = (q or "").strip()
    for sep in ("|", ",", "·", " - "):
        if sep in raw:
            left, right = raw.split(sep, 1)
            name, atoll = left.strip(), right.strip()
            if name and atoll:
                return name, atoll
    return raw, None


def resolve_island(q: str) -> dict[str, Any]:
    """Resolve /?island=625 or /?island=Dhidhdhoo,+Haa+Alifu to a single island."""
    needle_raw = (q or "").strip()
    if not needle_raw:
        raise HTTPException(status_code=400, detail="Island query required")

    if needle_raw.isdigit():
        return get_island(int(needle_raw))

    name_raw, atoll_raw = _split_name_atoll(needle_raw)
    islands = load_islands()["islands"]
    needle = _fold(name_raw)
    atoll_needle = _fold(atoll_raw) if atoll_raw else None

    def _atoll_ok(island: dict[str, Any]) -> bool:
        if not atoll_needle:
            return True
        atoll = _fold(island.get("atoll"))
        return atoll_needle == atoll or atoll_needle in atoll or atoll in atoll_needle

    exact = [i for i in islands if _fold(i.get("name")) == needle and _atoll_ok(i)]
    if exact:
        return sorted(exact, key=lambda i: _search_rank(i, needle))[0]

    starts = [
        i for i in islands if _fold(i.get("name")).startswith(needle) and _atoll_ok(i)
    ]
    if starts:
        return sorted(starts, key=lambda i: _search_rank(i, needle))[0]

    contains = [
        i
        for i in islands
        if _atoll_ok(i)
        and (needle in _fold(i.get("name")) or needle in _fold(i.get("atoll")))
    ]
    if contains:
        return sorted(contains, key=lambda i: _search_rank(i, needle))[0]

    raise HTTPException(status_code=404, detail=f"No island matched “{needle_raw}”")


def all_map_points() -> list[dict[str, Any]]:
    return [
        {
            "id": island["id"],
            "name": island["name"],
            "atoll": island.get("atoll"),
            "category": island.get("category"),
            "lon": island["lon"],
            "lat": island["lat"],
        }
        for island in load_islands()["islands"]
    ]
