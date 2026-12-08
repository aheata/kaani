# Kaani · Maldives Storm Intelligence Platform

Island-first storm monitoring for the Maldives. Phase 1 delivers the island directory, interactive map, search, and Open-Meteo weather/marine forecasts with transparent threshold reporting.

This is a planning/product prototype based on the technical blueprint — **not an operational weather forecast**.

## What's working

- **Live focus: Cyclonic Storm Kaani** (JTWC 06B) with forecast track, uncertainty cone and MMS Alert White
- **Auto-refresh**: API pulls the latest JTWC warning about every 10 minutes; the web app reloads storm/hotspots every 2 minutes and island winds every 3 minutes
- Map centred on the storm → Maldives approach corridor
- Island search with **distance now** and **closest approach to track** (25 / 50 / 100 / 200 km bands)
- **1,131 islands** from OneMap Maldives
- Open-Meteo weather + marine forecasts via FastAPI (fetched live on each request)
- Official warnings shown separately from model track estimates
- Visitor stats via **Umami** on a DigitalOcean droplet (`deploy/umami.docker-compose.yml`)

## Stack

| Layer | Tech |
| --- | --- |
| Frontend | Next.js, MapLibre GL JS, Recharts |
| Backend | Python FastAPI |
| Island data | OneMap Maldives (local JSON cache) |
| Forecasts | Open-Meteo Weather + Marine APIs |

## Deploy (GitHub → DigitalOcean)

Full guide from **GitHub push** through droplet (Nginx + systemd + HTTPS + Umami):

→ [`deploy/DEPLOY.md`](deploy/DEPLOY.md)

## Quick start (local)

### 1. Island cache (already generated if `api/data/islands.json` exists)

```bash
python scripts/ingest_islands.py
```

### 2. API

```bash
cd api
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

### 3. Web

```bash
cd web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Roadmap

1. **Phase 1** — islands, map, search, Open-Meteo weather/marine
2. **Phase 2 (in progress)** — live Kaani/JTWC track overlay + island proximity to forecast track
3. **Phase 3** — ensemble proximity/impact probability engine
4. **Phase 4** — historical analytics, alerts, advanced marine

## Safety principles

- Official warnings stay separate from model estimates
- Phase 1 “threshold hours” are **not** calibrated probabilities
- Every panel shows provider, fetch time and method notes

## Attribution

- Island geography: [OneMap Maldives](https://readme.onemap.mv/)
- Weather / marine: [Open-Meteo](https://open-meteo.com/)
- Map tiles: OpenFreeMap
