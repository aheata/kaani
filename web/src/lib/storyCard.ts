import type { MyIslandSummary } from "@/lib/api";
import type { SavedIsland } from "@/lib/myIsland";

export const STORY_W = 1080;
export const STORY_H = 1920;

export type StoryMapPoint = { lat: number; lon: number; id?: number };
export type StoryMapData = {
  track: StoryMapPoint[];
  /** Outer ring of uncertainty cone as [lon, lat] pairs. */
  coneRing?: Array<[number, number]> | null;
  island: StoryMapPoint & { name?: string };
  /** Other Maldives islands — drawn as dots, unlabeled. */
  others?: StoryMapPoint[];
};

type StoryCardInput = {
  island: SavedIsland;
  summary: MyIslandSummary | null;
  shareUrl: string;
  hostLabel: string;
  map?: StoryMapData | null;
};

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function ensureFonts() {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  await Promise.all([
    document.fonts.load("700 96px Fraunces"),
    document.fonts.load("600 48px Fraunces"),
    document.fonts.load("700 120px Fraunces"),
    document.fonts.load("600 36px Manrope"),
    document.fonts.load("500 28px Manrope"),
    document.fonts.load("700 28px Manrope"),
  ]).catch(() => undefined);
}

function toneColor(tone: MyIslandSummary["tone"] | undefined) {
  if (tone === "danger") return "#ff6a1a";
  if (tone === "warn") return "#f5b942";
  return "#5eead4";
}

function projectBounds(points: Array<{ lon: number; lat: number }>) {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const p of points) {
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
  }
  const padLon = Math.max(0.6, (maxLon - minLon) * 0.18);
  const padLat = Math.max(0.45, (maxLat - minLat) * 0.22);
  return {
    minLon: minLon - padLon,
    maxLon: maxLon + padLon,
    minLat: minLat - padLat,
    maxLat: maxLat + padLat,
  };
}

function drawMiniStormMap(
  ctx: CanvasRenderingContext2D,
  frame: { x: number; y: number; w: number; h: number },
  map: StoryMapData,
) {
  const { x, y, w, h } = frame;
  roundRect(ctx, x, y, w, h, 32);
  ctx.fillStyle = "#081224";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  roundRect(ctx, x, y, w, h, 32);
  ctx.clip();

  // Chart grid
  ctx.strokeStyle = "rgba(22, 38, 74, 0.95)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const gx = x + (w * i) / 6;
    const gy = y + (h * i) / 6;
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }

  const samples: Array<{ lon: number; lat: number }> = [
    ...map.track.map((p) => ({ lon: p.lon, lat: p.lat })),
    { lon: map.island.lon, lat: map.island.lat },
  ];
  if (map.coneRing?.length) {
    for (const [lon, lat] of map.coneRing) samples.push({ lon, lat });
  }
  // Keep Maldives chain in frame even when storm is far east.
  for (const p of map.others || []) samples.push({ lon: p.lon, lat: p.lat });

  const bounds = projectBounds(samples);
  const lonSpan = Math.max(0.01, bounds.maxLon - bounds.minLon);
  const latSpan = Math.max(0.01, bounds.maxLat - bounds.minLat);
  const pad = 28;
  const toX = (lon: number) => x + pad + ((lon - bounds.minLon) / lonSpan) * (w - pad * 2);
  const toY = (lat: number) => y + h - pad - ((lat - bounds.minLat) / latSpan) * (h - pad * 2);

  // Other islands first (unlabeled dots)
  const others = map.others || [];
  for (const p of others) {
    if (map.island.id != null && p.id === map.island.id) continue;
    const dx = Math.abs(p.lon - map.island.lon);
    const dy = Math.abs(p.lat - map.island.lat);
    if (dx < 0.02 && dy < 0.02) continue;
    const ox = toX(p.lon);
    const oy = toY(p.lat);
    if (ox < x - 4 || ox > x + w + 4 || oy < y - 4 || oy > y + h + 4) continue;
    ctx.fillStyle = "rgba(127, 224, 208, 0.55)";
    ctx.beginPath();
    ctx.arc(ox, oy, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cone fill
  if (map.coneRing && map.coneRing.length > 2) {
    ctx.beginPath();
    map.coneRing.forEach(([lon, lat], i) => {
      const px = toX(lon);
      const py = toY(lat);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = "rgba(255, 85, 0, 0.16)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 85, 0, 0.4)";
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Track
  if (map.track.length > 1) {
    ctx.beginPath();
    map.track.forEach((p, i) => {
      const px = toX(p.lon);
      const py = toY(p.lat);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = "#ff5500";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();

    // Current storm center
    const now = map.track[0];
    const sx = toX(now.lon);
    const sy = toY(now.lat);
    ctx.fillStyle = "rgba(255, 106, 26, 0.28)";
    ctx.beginPath();
    ctx.arc(sx, sy, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ff6a1a";
    ctx.beginPath();
    ctx.arc(sx, sy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff7f0";
    ctx.beginPath();
    ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // My island — only labeled marker
  const ix = toX(map.island.lon);
  const iy = toY(map.island.lat);
  ctx.fillStyle = "rgba(127, 224, 208, 0.28)";
  ctx.beginPath();
  ctx.arc(ix, iy, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7fe0d0";
  ctx.beginPath();
  ctx.arc(ix, iy, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#0b2a2a";
  ctx.lineWidth = 2;
  ctx.stroke();

  const label = map.island.name || "My island";
  ctx.font = "700 22px Manrope, sans-serif";
  const labelW = ctx.measureText(label).width;
  const labelX = Math.min(Math.max(ix + 14, x + 12), x + w - labelW - 16);
  const labelY = Math.max(iy - 12, y + 28);
  ctx.fillStyle = "rgba(8, 18, 36, 0.72)";
  roundRect(ctx, labelX - 8, labelY - 22, labelW + 16, 32, 10);
  ctx.fill();
  ctx.fillStyle = "#e8fff9";
  ctx.fillText(label, labelX, labelY);

  // Legend
  ctx.font = "600 20px Manrope, sans-serif";
  ctx.fillStyle = "rgba(8, 18, 36, 0.55)";
  roundRect(ctx, x + 12, y + h - 52, w - 24, 40, 12);
  ctx.fill();

  ctx.fillStyle = "#ff5500";
  ctx.beginPath();
  ctx.arc(x + 32, y + h - 32, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(245, 247, 251, 0.9)";
  ctx.fillText("Kaani track", x + 44, y + h - 26);

  ctx.fillStyle = "rgba(127, 224, 208, 0.7)";
  ctx.beginPath();
  ctx.arc(x + 190, y + h - 32, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(245, 247, 251, 0.9)";
  ctx.fillText("Islands", x + 202, y + h - 26);

  ctx.fillStyle = "#7fe0d0";
  ctx.beginPath();
  ctx.arc(x + 300, y + h - 32, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(245, 247, 251, 0.9)";
  ctx.fillText("My island", x + 312, y + h - 26);

  ctx.fillStyle = "rgba(245, 247, 251, 0.7)";
  ctx.fillText("Cone = uncertainty", x + 440, y + h - 26);

  ctx.restore();
}

export async function renderMyIslandStoryCard(input: StoryCardInput): Promise<Blob> {
  await ensureFonts();

  const canvas = document.createElement("canvas");
  canvas.width = STORY_W;
  canvas.height = STORY_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create story card");

  const { island, summary, shareUrl, hostLabel, map } = input;
  const accent = "#ff6a1a";
  const ink = "#f5f7fb";
  const muted = "#93a0b8";
  const chance =
    summary?.chance.percent != null ? Math.round(summary.chance.percent) : null;
  const tone = toneColor(summary?.tone);
  const windMph =
    summary?.wind.speed_kmh != null
      ? Math.round(summary.wind.speed_kmh / 1.60934)
      : null;
  const wind = windMph != null ? `${windMph} mph` : "—";
  const rain =
    summary?.rain.next_24h_mm != null
      ? `${Math.round(summary.rain.next_24h_mm)} mm`
      : "—";
  const sea =
    summary?.sea.wave_height_m != null
      ? `${summary.sea.wave_height_m.toFixed(1)} m`
      : "—";
  const distance =
    summary?.distance_now_km != null
      ? `${Math.round(summary.distance_now_km)} km from Kaani now`
      : summary?.storm_name
        ? `vs ${summary.storm_name}`
        : "Live Maldives storm outlook";
  const chanceLabel = summary?.chance.inside_cone
    ? "Inside forecast cone"
    : "Chance within 200 km";

  // Background
  const bg = ctx.createLinearGradient(0, 0, 0, STORY_H);
  bg.addColorStop(0, "#0a1428");
  bg.addColorStop(0.45, "#07101f");
  bg.addColorStop(1, "#050b16");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, STORY_W, STORY_H);

  const glow = ctx.createRadialGradient(540, 360, 40, 540, 420, 560);
  glow.addColorStop(0, "rgba(255, 106, 26, 0.28)");
  glow.addColorStop(0.5, "rgba(255, 106, 26, 0.1)");
  glow.addColorStop(1, "rgba(255, 106, 26, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, STORY_W, 1000);

  const lagoon = ctx.createRadialGradient(540, 1680, 20, 540, 1760, 480);
  lagoon.addColorStop(0, "rgba(62, 199, 214, 0.16)");
  lagoon.addColorStop(1, "rgba(62, 199, 214, 0)");
  ctx.fillStyle = lagoon;
  ctx.fillRect(0, 1200, STORY_W, 720);

  ctx.strokeStyle = "rgba(190, 220, 245, 0.1)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 28; i++) {
    const rx = (i * 97 + 40) % STORY_W;
    const ry = (i * 131) % 760;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + 16, ry + 48);
    ctx.stroke();
  }

  // Brand
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(120, 150, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = "700 42px Manrope, sans-serif";
  ctx.fillStyle = ink;
  ctx.fillText("KAANI", 148, 164);
  ctx.font = "600 26px Manrope, sans-serif";
  ctx.fillStyle = muted;
  ctx.fillText("Maldives storm intelligence", 148, 202);

  ctx.font = "700 28px Manrope, sans-serif";
  ctx.fillStyle = accent;
  ctx.fillText("MY ISLAND", 88, 300);

  ctx.fillStyle = ink;
  ctx.font = "700 88px Fraunces, Georgia, serif";
  const nameLines = wrapText(ctx, island.name, STORY_W - 176);
  let nameY = 400;
  for (const line of nameLines.slice(0, 2)) {
    ctx.fillText(line, 88, nameY);
    nameY += 96;
  }

  const meta = [island.atoll, island.category].filter(Boolean).join(" · ") || "Maldives";
  ctx.font = "500 30px Manrope, sans-serif";
  ctx.fillStyle = muted;
  ctx.fillText(meta, 88, nameY + 4);

  // Probability + mini map (replaces big circle)
  const blockY = nameY + 48;
  const probW = 280;
  const mapX = 88 + probW + 28;
  const mapW = STORY_W - mapX - 88;
  const mapH = 520;

  // Probability panel
  roundRect(ctx, 88, blockY, probW, mapH, 32);
  ctx.fillStyle = "rgba(255, 106, 26, 0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 106, 26, 0.4)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = "700 22px Manrope, sans-serif";
  ctx.fillStyle = muted;
  ctx.fillText("PROBABILITY", 112, blockY + 56);

  ctx.fillStyle = tone;
  ctx.font = "700 120px Fraunces, Georgia, serif";
  ctx.fillText(chance != null ? `${chance}%` : "—", 112, blockY + 190);

  const labelLines = wrapText(
    ctx,
    chanceLabel.toUpperCase(),
    probW - 48,
  );
  ctx.font = "700 24px Manrope, sans-serif";
  ctx.fillStyle = ink;
  let labelY = blockY + 250;
  for (const line of labelLines.slice(0, 3)) {
    ctx.fillText(line, 112, labelY);
    labelY += 34;
  }

  ctx.font = "600 24px Manrope, sans-serif";
  ctx.fillStyle = muted;
  const distLines = wrapText(ctx, distance, probW - 48);
  let distY = blockY + mapH - 70;
  for (const line of distLines.slice(0, 2)) {
    ctx.fillText(line, 112, distY);
    distY += 32;
  }

  // Mini storm path / cone / island
  if (map && map.track.length) {
    drawMiniStormMap(ctx, { x: mapX, y: blockY, w: mapW, h: mapH }, map);
  } else {
    roundRect(ctx, mapX, blockY, mapW, mapH, 32);
    ctx.fillStyle = "#081224";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = "600 28px Manrope, sans-serif";
    ctx.fillStyle = muted;
    ctx.fillText("Storm path loading…", mapX + 40, blockY + mapH / 2);
  }

  // Stat chips
  const chips = [
    { label: "WIND NOW", value: wind, sub: windMph != null ? `${Math.round(windMph * 1.60934)} km/h` : "" },
    { label: "RAIN 24H", value: rain, sub: "" },
    { label: "SEA", value: sea, sub: "" },
  ];
  const chipW = 290;
  const chipGap = 24;
  const chipsTotal = chips.length * chipW + (chips.length - 1) * chipGap;
  let chipX = (STORY_W - chipsTotal) / 2;
  const chipY = blockY + mapH + 36;
  for (const chip of chips) {
    roundRect(ctx, chipX, chipY, chipW, 150, 28);
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, chipX, chipY, chipW, 150, 28);
    ctx.clip();
    ctx.font = "700 22px Manrope, sans-serif";
    ctx.fillStyle = muted;
    ctx.fillText(chip.label, chipX + 26, chipY + 46);
    ctx.font = "700 44px Fraunces, Georgia, serif";
    ctx.fillStyle = ink;
    ctx.fillText(chip.value, chipX + 26, chipY + 100);
    if (chip.sub) {
      ctx.font = "600 22px Manrope, sans-serif";
      ctx.fillStyle = muted;
      ctx.fillText(chip.sub, chipX + 26, chipY + 130);
    }
    ctx.restore();
    chipX += chipW + chipGap;
  }

  // CTA
  const ctaY = 1580;
  roundRect(ctx, 72, ctaY, STORY_W - 144, 230, 36);
  const ctaGrad = ctx.createLinearGradient(72, ctaY, STORY_W - 72, ctaY + 230);
  ctaGrad.addColorStop(0, "rgba(255, 106, 26, 0.95)");
  ctaGrad.addColorStop(1, "rgba(255, 140, 60, 0.92)");
  ctx.fillStyle = ctaGrad;
  ctx.fill();

  ctx.fillStyle = "#1a0b04";
  ctx.font = "700 36px Manrope, sans-serif";
  ctx.fillText("Check YOUR island live →", 112, ctaY + 72);
  ctx.font = "700 52px Fraunces, Georgia, serif";
  ctx.fillText(hostLabel, 112, ctaY + 138);
  ctx.font = "600 26px Manrope, sans-serif";
  ctx.fillStyle = "rgba(26, 11, 4, 0.78)";
  const shortUrl = shareUrl.replace(/^https?:\/\//, "");
  ctx.fillText(shortUrl.length > 42 ? `${shortUrl.slice(0, 40)}…` : shortUrl, 112, ctaY + 186);

  ctx.font = "500 22px Manrope, sans-serif";
  ctx.fillStyle = "rgba(147, 160, 184, 0.85)";
  ctx.textAlign = "center";
  ctx.fillText("Not an official warning · Follow MMS & NDMA", 540, 1870);
  ctx.textAlign = "left";

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not export story card"))),
      "image/png",
      0.95,
    );
  });
}

export async function shareOrDownloadStoryCard(opts: {
  blob: Blob;
  filename: string;
  title: string;
  text: string;
  url: string;
}): Promise<"shared" | "downloaded"> {
  const file = new File([opts.blob], opts.filename, { type: "image/png" });

  const canShareFiles =
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] });

  if (canShareFiles) {
    try {
      await navigator.share({
        files: [file],
        title: opts.title,
        text: opts.text,
        url: opts.url,
      });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
    }
  }

  const objectUrl = URL.createObjectURL(opts.blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = opts.filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

  try {
    await navigator.clipboard.writeText(opts.url);
  } catch {
    // ignore
  }
  return "downloaded";
}
