"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type Map as MapLibreMapType,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { ActiveStorm, MapPoint } from "@/lib/types";

if (typeof window !== "undefined") {
  setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.js`);
}

type Props = {
  points: MapPoint[];
  selectedId: number | null;
  storm: ActiveStorm | null;
  activeTauH?: number | null;
  onSelect: (id: number) => void;
};

const MALE: [number, number] = [73.5093, 4.1755];

/** Locked kaani.live-style frame: Maldives chain + approach corridor. */
const FRAME: [[number, number], [number, number]] = [
  [70.4, 0.35],
  [81.6, 7.35],
];

const COMPACT_MQ = "(max-width: 640px)";

const ATOLL_CODES: Record<string, string> = {
  "Haa Alifu": "HA",
  "Haa Dhaalu": "HDH",
  Shaviyani: "SH",
  Noonu: "N",
  Raa: "R",
  Baa: "B",
  Lhaviyani: "LH",
  Kaafu: "K",
  "Alifu Alifu": "AA",
  "Alifu Dhaalu": "ADH",
  Vaavu: "V",
  Meemu: "M",
  Faafu: "F",
  Dhaalu: "DH",
  Thaa: "TH",
  Laamu: "L",
  "Gaafu Alifu": "GA",
  "Gaafu Dhaalu": "GDH",
  Gnaviyani: "GN",
  Seenu: "S",
  MLE: "MLE",
  Malé: "MLE",
  Male: "MLE",
};

/** Flat chart style matching kaani.live (no muddy basemap tiles). */
const CHART_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
  sources: {},
  layers: [
    {
      id: "background",
      type: "background",
      paint: { "background-color": "#07101f" },
    },
  ],
};

function isCompactMap(width?: number) {
  if (typeof width === "number") return width < 640;
  if (typeof window === "undefined") return false;
  return window.matchMedia(COMPACT_MQ).matches;
}

export function IslandMap({ points, selectedId, storm, activeTauH = 0, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMapType | null>(null);
  const maleMarkerRef = useRef<Marker | null>(null);
  const cycloneMarkerRef = useRef<Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  const atollPointsRef = useRef<ReturnType<typeof buildAtollAnchors>>([]);
  const pointsRef = useRef(points);
  const selectedIdRef = useRef(selectedId);
  const stormRef = useRef(storm);
  const activeTauHRef = useRef(activeTauH);
  const compactRef = useRef(false);

  const atollPoints = useMemo(() => buildAtollAnchors(points), [points]);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    atollPointsRef.current = atollPoints;
  }, [atollPoints]);

  useEffect(() => {
    pointsRef.current = points;
    selectedIdRef.current = selectedId;
  }, [points, selectedId]);

  useEffect(() => {
    stormRef.current = storm;
    activeTauHRef.current = activeTauH;
  }, [storm, activeTauH]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: CHART_STYLE,
      bounds: FRAME,
      fitBoundsOptions: { padding: 28 },
      attributionControl: false,
      dragPan: false,
      dragRotate: false,
      scrollZoom: false,
      boxZoom: false,
      doubleClickZoom: false,
      keyboard: false,
      touchZoomRotate: false,
      touchPitch: false,
      pitchWithRotate: false,
      renderWorldCopies: false,
    });

    mapRef.current = map;

    const lockCamera = () => {
      const compact = isCompactMap(containerRef.current?.clientWidth);
      compactRef.current = compact;
      map.setMinZoom(0);
      map.setMaxZoom(22);
      // Mobile: tighter left/bottom, more right padding so the chain isn't crushed by India/Sri Lanka.
      const padding = compact
        ? { top: 18, bottom: 36, left: 10, right: 72 }
        : 28;
      map.fitBounds(FRAME, { padding, duration: 0, maxZoom: compact ? 6.6 : 6.2 });
      const zoom = map.getZoom();
      map.setMinZoom(zoom);
      map.setMaxZoom(zoom);
    };

    const refreshLabelDensity = () => {
      const compact = isCompactMap(containerRef.current?.clientWidth);
      compactRef.current = compact;
      applyLabelDensity(map, compact);
      syncAtolls(map, atollPointsRef.current, compact);
      syncCities(map, pointsRef.current, compact);
      syncSelectedIsland(map, pointsRef.current, selectedIdRef.current, compact);
      syncStormOverlays(map, stormRef.current, activeTauHRef.current, cycloneMarkerRef, compact);
    };

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
      lockCamera();
      if (map.isStyleLoaded()) refreshLabelDensity();
    });
    resizeObserver.observe(containerRef.current);

    map.on("load", () => {
      lockCamera();

      map.addSource("chart-grid", { type: "geojson", data: buildGrid() });
      map.addSource("chart-land", { type: "geojson", data: buildLand() });
      map.addSource("chart-labels", { type: "geojson", data: buildLandLabels() });
      map.addSource("storm-cone", { type: "geojson", data: emptyPoly() });
      map.addSource("storm-track-past", { type: "geojson", data: emptyLine() });
      map.addSource("storm-track-forecast", { type: "geojson", data: emptyLine() });
      map.addSource("storm-points", { type: "geojson", data: emptyCollection() });
      map.addSource("atolls", { type: "geojson", data: emptyCollection() });
      map.addSource("cities", { type: "geojson", data: emptyCollection() });
      map.addSource("selected-island", { type: "geojson", data: emptyCollection() });

      map.addLayer({
        id: "chart-grid-line",
        type: "line",
        source: "chart-grid",
        paint: {
          "line-color": "#16264a",
          "line-width": 1,
          "line-opacity": 1,
        },
      });

      map.addLayer({
        id: "chart-land-fill",
        type: "fill",
        source: "chart-land",
        paint: {
          "fill-color": "#1b2d52",
          "fill-opacity": 1,
        },
      });
      map.addLayer({
        id: "chart-land-outline",
        type: "line",
        source: "chart-land",
        paint: {
          "line-color": "#3a5286",
          "line-width": 1.2,
        },
      });
      map.addLayer({
        id: "chart-land-labels",
        type: "symbol",
        source: "chart-labels",
        layout: {
          "text-field": ["get", "name"],
          "text-size": 12,
          "text-font": ["Open Sans Regular", "Arial Unicode MS Regular"],
          "text-anchor": "center",
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": "#8fa4c8",
          "text-halo-color": "#07101f",
          "text-halo-width": 1.2,
        },
      });

      map.addLayer({
        id: "storm-cone-fill",
        type: "fill",
        source: "storm-cone",
        paint: {
          "fill-color": "#ff5500",
          "fill-opacity": 0.13,
        },
      });
      map.addLayer({
        id: "storm-cone-outline",
        type: "line",
        source: "storm-cone",
        paint: {
          "line-color": "#ff5500",
          "line-width": 1,
          "line-opacity": 0.28,
          "line-dasharray": [2, 2.5],
        },
      });

      map.addLayer({
        id: "atolls-dots",
        type: "circle",
        source: "atolls",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2.6, 6, 4, 8, 5.5],
          "circle-color": "#7fe0d0",
          "circle-opacity": 0.85,
          "circle-stroke-width": 0,
        },
      });
      map.addLayer({
        id: "atolls-labels",
        type: "symbol",
        source: "atolls",
        layout: {
          "text-field": ["get", "label"],
          "text-size": 10,
          "text-font": ["Open Sans Semibold", "Arial Unicode MS Regular"],
          "text-anchor": "right",
          "text-offset": [-0.9, 0],
          "text-padding": 2,
          "text-allow-overlap": false,
          "text-optional": true,
          "symbol-sort-key": ["get", "sort"],
        },
        paint: {
          "text-color": "#9eb6d8",
          "text-halo-color": "#07101f",
          "text-halo-width": 1.4,
        },
      });

      map.addLayer({
        id: "cities-dots",
        type: "circle",
        source: "cities",
        paint: {
          "circle-radius": 3.5,
          "circle-color": "#f8fafc",
          "circle-stroke-width": 1.2,
          "circle-stroke-color": "#7fe0d0",
          "circle-opacity": 0.95,
        },
      });
      map.addLayer({
        id: "cities-labels",
        type: "symbol",
        source: "cities",
        layout: {
          "text-field": ["get", "label"],
          "text-size": 11,
          "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
          "text-anchor": "left",
          "text-offset": [0.9, 0],
          "text-padding": 4,
          "text-allow-overlap": false,
          "text-optional": true,
          "text-ignore-placement": false,
        },
        paint: {
          "text-color": "#e8f7ff",
          "text-halo-color": "#07101f",
          "text-halo-width": 1.5,
        },
      });

      map.addLayer({
        id: "storm-track-past-line",
        type: "line",
        source: "storm-track-past",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ff5500",
          "line-width": 3,
          "line-opacity": 1,
        },
      });

      map.addLayer({
        id: "storm-track-forecast-line",
        type: "line",
        source: "storm-track-forecast",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ff5500",
          "line-width": 2.5,
          "line-opacity": 1,
          "line-dasharray": [0.8, 2.2],
        },
      });

      map.addLayer({
        id: "storm-track-points",
        type: "circle",
        source: "storm-points",
        paint: {
          "circle-radius": 4.5,
          "circle-color": "#07101f",
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ff5500",
          "circle-opacity": 1,
        },
      });

      map.addLayer({
        id: "storm-track-labels",
        type: "symbol",
        source: "storm-points",
        layout: {
          "text-field": ["get", "label"],
          "text-size": 11,
          "text-font": ["Open Sans Semibold", "Arial Unicode MS Regular"],
          "text-offset": [
            "case",
            ["==", ["get", "label_anchor"], "bottom"],
            ["literal", [0, -1.25]],
            ["literal", [0, 1.25]],
          ],
          "text-anchor": ["get", "label_anchor"],
          "text-padding": 3,
          "text-allow-overlap": false,
          "text-optional": true,
          "text-ignore-placement": false,
        },
        paint: {
          "text-color": "#ffd0b5",
          "text-halo-color": "#07101f",
          "text-halo-width": 1.6,
        },
      });

      map.addLayer({
        id: "selected-island-pulse",
        type: "circle",
        source: "selected-island",
        paint: {
          "circle-radius": 14,
          "circle-color": "#7fe0d0",
          "circle-opacity": 0.22,
        },
      });
      map.addLayer({
        id: "selected-island-core",
        type: "circle",
        source: "selected-island",
        paint: {
          "circle-radius": 6.5,
          "circle-color": "#7fe0d0",
          "circle-stroke-width": 2,
          "circle-stroke-color": "#0b2a2a",
        },
      });
      map.addLayer({
        id: "selected-island-label",
        type: "symbol",
        source: "selected-island",
        layout: {
          "text-field": ["get", "name"],
          "text-size": 12,
          "text-font": ["Open Sans Semibold", "Arial Unicode MS Regular"],
          "text-offset": [0, -1.5],
          "text-anchor": "bottom",
          "text-padding": 4,
          "text-allow-overlap": false,
          "text-optional": true,
        },
        paint: {
          "text-color": "#b8fff4",
          "text-halo-color": "#07101f",
          "text-halo-width": 1.4,
        },
      });

      map.on("mouseenter", "atolls-dots", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "atolls-dots", () => {
        map.getCanvas().style.cursor = "default";
      });
      map.on("click", "atolls-dots", (event) => {
        const feature = event.features?.[0];
        const id = feature?.properties?.representative_id;
        if (typeof id === "number") onSelectRef.current(id);
        else if (typeof id === "string") onSelectRef.current(Number(id));
      });

      map.getCanvas().style.cursor = "default";

      const maleEl = document.createElement("div");
      maleEl.className = "male-marker";
      maleEl.innerHTML = `<span class="male-dot"></span><span class="male-label">Malé</span>`;
      maleMarkerRef.current = new Marker({ element: maleEl, anchor: "left" })
        .setLngLat(MALE)
        .addTo(map);

      const cycloneEl = document.createElement("div");
      cycloneEl.className = "cyclone-marker";
      cycloneEl.innerHTML = cycloneMarkup("Kaani");
      cycloneMarkerRef.current = new Marker({ element: cycloneEl, anchor: "center" })
        .setLngLat([80.1, 3.4])
        .addTo(map);

      // Seed overlays after sources exist (blank style can finish before React effects).
      compactRef.current = isCompactMap(containerRef.current?.clientWidth);
      applyLabelDensity(map, compactRef.current);
      syncAtolls(map, atollPointsRef.current, compactRef.current);
      syncCities(map, pointsRef.current, compactRef.current);
      syncSelectedIsland(map, pointsRef.current, selectedIdRef.current, compactRef.current);
      syncStormOverlays(
        map,
        stormRef.current,
        activeTauHRef.current,
        cycloneMarkerRef,
        compactRef.current,
      );
    });

    return () => {
      resizeObserver.disconnect();
      maleMarkerRef.current?.remove();
      maleMarkerRef.current = null;
      cycloneMarkerRef.current?.remove();
      cycloneMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const run = () => {
      const compact = compactRef.current || isCompactMap(containerRef.current?.clientWidth);
      syncAtolls(map, atollPoints, compact);
      syncCities(map, points, compact);
    };
    if (map.getSource("atolls") && map.getSource("cities")) run();
    else map.once("load", run);
  }, [atollPoints, points]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const run = () =>
      syncSelectedIsland(
        map,
        points,
        selectedId,
        compactRef.current || isCompactMap(containerRef.current?.clientWidth),
      );
    if (map.getSource("selected-island")) run();
    else map.once("load", run);
  }, [points, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !storm) return;
    const run = () =>
      syncStormOverlays(
        map,
        storm,
        activeTauH,
        cycloneMarkerRef,
        compactRef.current || isCompactMap(containerRef.current?.clientWidth),
      );
    if (map.getSource("storm-cone")) run();
    else map.once("load", run);
  }, [storm, activeTauH]);

  return <div ref={containerRef} className="h-full w-full touch-none" />;
}

function cycloneMarkup(label: string) {
  return `
    <div class="cyclone-glow" aria-hidden="true"></div>
    <div class="cyclone-rings" aria-hidden="true">
      <span></span><span></span><span></span>
    </div>
    <div class="cyclone-spin" aria-hidden="true">
      <svg viewBox="0 0 80 80" width="68" height="68" fill="none">
        <path d="M40 40 C46 16 68 18 62 32 C57 44 46 46 40 40 Z" fill="#ff5500"/>
        <path d="M40 40 C64 46 62 68 48 62 C36 57 34 46 40 40 Z" fill="#ff7733"/>
        <path d="M40 40 C34 64 12 62 18 48 C23 36 34 34 40 40 Z" fill="#ff5500"/>
        <path d="M40 40 C16 34 18 12 32 18 C44 23 46 34 40 40 Z" fill="#ff7733"/>
        <path d="M40 40 C56 24 74 38 66 48 C58 58 46 50 40 40 Z" fill="#ff9966"/>
        <path d="M40 40 C24 56 6 42 14 32 C22 22 34 30 40 40 Z" fill="#ff9966"/>
        <circle cx="40" cy="40" r="9" fill="#fff7f0"/>
        <circle cx="40" cy="40" r="4" fill="#ff5500"/>
      </svg>
    </div>
    <span class="cyclone-label">${label}</span>
  `;
}

function buildAtollAnchors(points: MapPoint[]) {
  const byAtoll = new Map<
    string,
    { lat: number; lon: number; count: number; representativeId: number; atoll: string }
  >();

  for (const point of points) {
    const key = point.atoll || point.name;
    const preferred =
      /residential|capital|city/i.test(point.category || "") ||
      /malé|male|hulhule|addu|gan|kulhudhuffushi/i.test(point.name);

    const existing = byAtoll.get(key);
    if (!existing) {
      byAtoll.set(key, {
        atoll: key,
        lat: point.lat,
        lon: point.lon,
        count: 1,
        representativeId: point.id,
      });
      continue;
    }
    existing.lat = (existing.lat * existing.count + point.lat) / (existing.count + 1);
    existing.lon = (existing.lon * existing.count + point.lon) / (existing.count + 1);
    existing.count += 1;
    if (preferred) existing.representativeId = point.id;
  }

  return [...byAtoll.values()];
}

function dateLabel(validAt: string, tauH: number) {
  if (tauH === 0) return "Now";
  const date = new Date(validAt);
  if (Number.isNaN(date.getTime())) return `+${tauH}h`;
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Indian/Maldives",
  });
}

function pickTrackPoint(track: ActiveStorm["track"], tauH: number) {
  if (!track.length) return { lat: 3.4, lon: 80.1, tau_h: 0, valid_at: "" };
  let best = track[0];
  let bestDelta = Math.abs(track[0].tau_h - tauH);
  for (const point of track) {
    const delta = Math.abs(point.tau_h - tauH);
    if (delta < bestDelta) {
      best = point;
      bestDelta = delta;
    }
  }
  return best;
}

function buildGrid(): GeoJSON.FeatureCollection {
  const [[west, south], [east, north]] = FRAME;
  const features: GeoJSON.Feature[] = [];
  for (let lon = Math.ceil(west); lon <= Math.floor(east); lon += 1) {
    features.push({
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: [
          [lon, south],
          [lon, north],
        ],
      },
    });
  }
  for (let lat = Math.ceil(south); lat <= Math.floor(north); lat += 1) {
    features.push({
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: [
          [west, lat],
          [east, lat],
        ],
      },
    });
  }
  return { type: "FeatureCollection", features };
}

function buildLand(): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "India" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [76.8, 7.35],
              [77.2, 6.9],
              [77.8, 6.4],
              [78.3, 6.15],
              [78.9, 6.5],
              [79.5, 6.85],
              [79.8, 7.35],
              [76.8, 7.35],
            ],
          ],
        },
      },
      {
        type: "Feature",
        properties: { name: "Sri Lanka" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [79.7, 6.95],
              [80.0, 6.98],
              [80.5, 6.55],
              [80.8, 6.2],
              [81.35, 5.55],
              [81.4, 5.15],
              [80.95, 4.85],
              [80.3, 4.65],
              [79.9, 4.7],
              [79.7, 5.15],
              [79.55, 5.8],
              [79.7, 6.4],
              [79.7, 6.95],
            ],
          ],
        },
      },
    ],
  };
}

function buildLandLabels(): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "India" },
        geometry: { type: "Point", coordinates: [78.2, 7.05] },
      },
      {
        type: "Feature",
        properties: { name: "Sri Lanka" },
        geometry: { type: "Point", coordinates: [80.55, 5.85] },
      },
    ],
  };
}

function formatAtollLabel(atoll: string, compact = false) {
  if (atoll === "MLE" || /^mal[eé]$/i.test(atoll)) return compact ? "MLE" : "Malé";
  if (compact) {
    return ATOLL_CODES[atoll] || atoll.slice(0, 3).toUpperCase();
  }
  return atoll;
}

function applyLabelDensity(map: MapLibreMapType, compact: boolean) {
  if (!map.getLayer("atolls-labels")) return;

  map.setLayoutProperty("atolls-labels", "text-size", compact ? 9 : 10);
  map.setLayoutProperty("atolls-labels", "text-padding", compact ? 5 : 2);
  map.setLayoutProperty(
    "atolls-labels",
    "text-offset",
    compact ? [-0.55, 0] : [-0.9, 0],
  );

  map.setLayoutProperty("cities-labels", "text-size", compact ? 10 : 11);
  map.setLayoutProperty("cities-labels", "text-padding", compact ? 6 : 4);
  map.setPaintProperty("cities-dots", "circle-radius", compact ? 2.8 : 3.5);
  map.setPaintProperty("cities-dots", "circle-opacity", compact ? 0.85 : 0.95);

  // Long selected-island names crush Malé on phones — marker only on compact.
  map.setLayoutProperty("selected-island-label", "visibility", compact ? "none" : "visible");

  map.setLayoutProperty("storm-track-labels", "text-size", compact ? 10 : 11);
  map.setLayoutProperty("storm-track-labels", "text-padding", compact ? 6 : 3);
  map.setLayoutProperty("chart-land-labels", "text-size", compact ? 10 : 12);
  map.setLayoutProperty(
    "chart-land-labels",
    "visibility",
    compact ? "none" : "visible",
  );
}

const CITY_PRIORITY: Array<{
  match: RegExp;
  label: string;
  preferAtoll?: RegExp;
  compact?: boolean;
}> = [
  { match: /^mal[eé]$/i, label: "Malé", preferAtoll: /^mle$/i },
  { match: /^hulhumal[eé]$/i, label: "Hulhumalé" },
  { match: /^kulhudhuffushi$/i, label: "Kulhudhuffushi", compact: true },
  { match: /^fuvahmulah$/i, label: "Fuvahmulah", compact: true },
  { match: /^hithadhoo$/i, label: "Hithadhoo", preferAtoll: /^seenu$/i, compact: true },
  { match: /^thinadhoo$/i, label: "Thinadhoo", preferAtoll: /^gaafu dhaalu$/i, compact: true },
  { match: /^naifaru$/i, label: "Naifaru" },
  { match: /^eydhafushi$/i, label: "Eydhafushi" },
  { match: /^mahibadhoo$/i, label: "Mahibadhoo" },
  { match: /^fonadhoo$/i, label: "Fonadhoo" },
  { match: /^viligili$/i, label: "Viligili" },
];

function syncAtolls(
  map: MapLibreMapType,
  atollPoints: ReturnType<typeof buildAtollAnchors>,
  compact = false,
) {
  const source = map.getSource("atolls") as GeoJSONSource | undefined;
  if (!source) return;

  // Mobile: keep dots for every atoll, but label a spaced subset so names don't stack.
  const labelable = compact ? thinAtollLabels(atollPoints) : null;

  source.setData({
    type: "FeatureCollection",
    features: atollPoints.map((point) => {
      const showLabel = !compact || (labelable?.has(point.atoll) ?? false);
      const isMale =
        point.atoll === "MLE" || /^mal[eé]$/i.test(point.atoll);
      return {
        type: "Feature",
        properties: {
          atoll: point.atoll,
          // Malé already has a dedicated marker — skip the duplicate code on phones.
          label: showLabel && !(compact && isMale) ? formatAtollLabel(point.atoll, compact) : "",
          representative_id: point.representativeId,
          sort: compact ? Math.abs(point.lat - 3.8) : -point.lat,
        },
        geometry: { type: "Point", coordinates: [point.lon, point.lat] },
      };
    }),
  });
}

/** Pick atolls ~0.55° apart so mobile labels breathe. Always keep ends of the chain. */
function thinAtollLabels(atollPoints: ReturnType<typeof buildAtollAnchors>) {
  const sorted = [...atollPoints].sort((a, b) => b.lat - a.lat);
  const kept = new Set<string>();
  if (!sorted.length) return kept;
  kept.add(sorted[0].atoll);
  kept.add(sorted[sorted.length - 1].atoll);
  let lastLat = sorted[0].lat;
  for (let i = 1; i < sorted.length - 1; i += 1) {
    const point = sorted[i];
    if (Math.abs(lastLat - point.lat) < 0.55) continue;
    kept.add(point.atoll);
    lastLat = point.lat;
  }
  return kept;
}

function syncCities(map: MapLibreMapType, points: MapPoint[], compact = false) {
  const source = map.getSource("cities") as GeoJSONSource | undefined;
  if (!source) return;

  const rules = compact ? CITY_PRIORITY.filter((rule) => rule.compact) : CITY_PRIORITY;

  const picked: Array<{
    label: string;
    lat: number;
    lon: number;
    id: number;
    score: number;
  }> = [];

  for (const rule of rules) {
    let best: MapPoint | null = null;
    let bestScore = -1;
    for (const point of points) {
      if (!rule.match.test(point.name)) continue;
      let score = 10;
      if (rule.preferAtoll && rule.preferAtoll.test(point.atoll || "")) score += 50;
      if (/residential|capital|city/i.test(point.category || "")) score += 20;
      if (score > bestScore) {
        best = point;
        bestScore = score;
      }
    }
    if (!best) continue;
    // Skip plain Malé — HTML marker already labels it.
    if (rule.label === "Malé") continue;
    picked.push({
      label: rule.label,
      lat: best.lat,
      lon: best.lon,
      id: best.id,
      score: bestScore,
    });
  }

  source.setData({
    type: "FeatureCollection",
    features: picked.map((city) => ({
      type: "Feature",
      properties: {
        label: city.label,
        id: city.id,
      },
      geometry: { type: "Point", coordinates: [city.lon, city.lat] },
    })),
  });
}

function syncSelectedIsland(
  map: MapLibreMapType,
  points: MapPoint[],
  selectedId: number | null,
  compact = false,
) {
  const source = map.getSource("selected-island") as GeoJSONSource | undefined;
  if (!source) return;
  const selected = points.find((p) => p.id === selectedId);
  source.setData({
    type: "FeatureCollection",
    features: selected
      ? [
          {
            type: "Feature",
            properties: {
              name: compact ? "" : selected.name,
              id: selected.id,
            },
            geometry: { type: "Point", coordinates: [selected.lon, selected.lat] },
          },
        ]
      : [],
  });
}

function syncStormOverlays(
  map: MapLibreMapType,
  storm: ActiveStorm | null,
  activeTauH: number | null | undefined,
  cycloneMarkerRef: { current: Marker | null },
  compact = false,
) {
  if (!storm) return;
  const cone = map.getSource("storm-cone") as GeoJSONSource | undefined;
  const past = map.getSource("storm-track-past") as GeoJSONSource | undefined;
  const forecast = map.getSource("storm-track-forecast") as GeoJSONSource | undefined;
  const pts = map.getSource("storm-points") as GeoJSONSource | undefined;
  if (!cone || !past || !forecast || !pts) return;

  const tau = activeTauH ?? 0;
  const activePoint = pickTrackPoint(storm.track, tau);
  const activeIndex = storm.track.findIndex(
    (p) => p.lat === activePoint.lat && p.lon === activePoint.lon && p.tau_h === activePoint.tau_h,
  );
  const idx = activeIndex >= 0 ? activeIndex : 0;

  const coords = storm.track.map((p) => [p.lon, p.lat] as [number, number]);
  const pastCoords = coords.slice(0, idx + 1);
  const forecastCoords = coords.slice(idx);

  past.setData({
    type: "Feature",
    properties: {},
    geometry: { type: "LineString", coordinates: pastCoords.length > 1 ? pastCoords : [] },
  });
  forecast.setData({
    type: "Feature",
    properties: {},
    geometry: {
      type: "LineString",
      coordinates: forecastCoords.length > 1 ? forecastCoords : [],
    },
  });

  const lastTau = storm.track[storm.track.length - 1]?.tau_h;
  const dayPoints = storm.track.filter((p, i) => {
    if (i === 0 || p.tau_h === lastTau) return true;
    // Mobile: label every 48h so dates don't stack on the dashed track.
    if (compact) return p.tau_h % 48 === 0;
    return p.tau_h % 24 === 0;
  });

  pts.setData({
    type: "FeatureCollection",
    features: dayPoints.map((p, index) => {
      const above = index % 2 === 0;
      return {
        type: "Feature",
        properties: {
          tau_h: p.tau_h,
          label: dateLabel(p.valid_at, p.tau_h),
          label_anchor: above ? "bottom" : "top",
        },
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      };
    }),
  });

  const coneFeature = storm.geometry?.cone as GeoJSON.Feature | undefined;
  if (coneFeature?.geometry) {
    cone.setData(coneFeature);
  }

  const label = activePoint.tau_h === 0 ? "Kaani" : `Kaani · +${activePoint.tau_h}h`;

  if (!cycloneMarkerRef.current) {
    const cycloneEl = document.createElement("div");
    cycloneEl.className = "cyclone-marker";
    cycloneEl.innerHTML = cycloneMarkup(label);
    cycloneMarkerRef.current = new Marker({ element: cycloneEl, anchor: "center" })
      .setLngLat([activePoint.lon, activePoint.lat])
      .addTo(map);
  } else {
    const el = cycloneMarkerRef.current.getElement();
    const labelNode = el.querySelector(".cyclone-label");
    if (labelNode) labelNode.textContent = label;
    cycloneMarkerRef.current.setLngLat([activePoint.lon, activePoint.lat]);
  }
}

function emptyCollection(): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features: [] };
}

function emptyLine(): GeoJSON.Feature {
  return {
    type: "Feature",
    properties: {},
    geometry: { type: "LineString", coordinates: [] },
  };
}

function emptyPoly(): GeoJSON.Feature {
  return {
    type: "Feature",
    properties: {},
    geometry: { type: "Polygon", coordinates: [] },
  };
}
