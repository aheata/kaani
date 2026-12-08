"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatWindBoth, mphToKmh } from "@/lib/units";

type Band = {
  id: string;
  minMph: number;
  maxMph: number;
  label: string;
  short: string;
  scene: string;
  effect: string;
  impacts: string[];
};

const BANDS: Band[] = [
  {
    id: "low",
    minMph: 0,
    maxMph: 19,
    label: "Light air",
    short: "Calm island",
    scene: "People walk · bikes easy",
    effect: "People stroll and cycle normally. Palms sway. Roofs sit firm. Paths stay dry.",
    impacts: ["Walking and cycling are fine", "Kids can play outside", "No bracing needed"],
  },
  {
    id: "depression",
    minMph: 20,
    maxMph: 31,
    label: "Depression range",
    short: "Depression",
    scene: "Rain starts · puddles",
    effect: "Light rain and puddles form. People lean into the wind. Cycles feel unstable.",
    impacts: ["Carry an umbrella", "Watch slippery paths", "Bring in outdoor chairs"],
  },
  {
    id: "deep",
    minMph: 32,
    maxMph: 38,
    label: "Deep depression",
    short: "Deep depression",
    scene: "Heavy rain · water rises",
    effect: "Hard rain. Floodwater creeps over the sand. Walkers brace. Roofs start to peel.",
    impacts: ["Avoid low paths", "Do not cycle through water", "Keep children close"],
  },
  {
    id: "cyclonic",
    minMph: 39,
    maxMph: 54,
    label: "Cyclonic storm",
    short: "Cyclonic storm",
    scene: "Flooding streets",
    effect: "Torrential rain. Floodwater around houses. People struggle. Debris and bikes blow over.",
    impacts: ["Do not walk outside", "Stay out of floodwater", "Expect power cuts"],
  },
  {
    id: "severe",
    minMph: 55,
    maxMph: 74,
    label: "Severe cyclonic storm",
    short: "Severe cyclone",
    scene: "Island flooding",
    effect: "Deep flood across the island. People down. Boats adrift. Roofs and palms fail.",
    impacts: ["Do not go outside", "Shelter on upper floors", "Roads may be underwater"],
  },
  {
    id: "extreme",
    minMph: 75,
    maxMph: 100,
    label: "Extreme / hurricane-force",
    short: "Extreme",
    scene: "Underwater · stripped",
    effect: "Severe flooding and hurricane wind. Island looks half submerged and stripped.",
    impacts: ["Emergency shelter only", "Follow NDMA orders", "Expect widespread damage"],
  },
];

const MARKS = [12, 25, 39, 50, 62, 75, 90];

type Particle = {
  x: number;
  y: number;
  vx: number;
  life: number;
  thick: number;
};

type Debris = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  kind: "leaf" | "sheet" | "frond";
  size: number;
};

function bandFor(mph: number): Band {
  return BANDS.find((b) => mph >= b.minMph && mph <= b.maxMph) ?? BANDS[BANDS.length - 1];
}

function damageLevel(mph: number) {
  if (mph < 20) return { score: 1, tone: "ok" as const };
  if (mph < 32) return { score: 2, tone: "warn" as const };
  if (mph < 39) return { score: 3, tone: "warn" as const };
  if (mph < 55) return { score: 4, tone: "danger" as const };
  return { score: 5, tone: "danger" as const };
}

export function WindSimulator({ seedMph = 40 }: { seedMph?: number }) {
  const [mph, setMph] = useState(() => Math.min(100, Math.max(0, Math.round(seedMph))));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const debrisRef = useRef<Debris[]>([]);
  const mphRef = useRef(mph);
  const seededRef = useRef(false);
  const band = useMemo(() => bandFor(mph), [mph]);
  const damage = useMemo(() => damageLevel(mph), [mph]);
  const kmh = mphToKmh(mph) ?? 0;

  useEffect(() => {
    mphRef.current = mph;
  }, [mph]);

  useEffect(() => {
    if (seededRef.current) return;
    if (seedMph == null) return;
    seededRef.current = true;
    setMph(Math.min(100, Math.max(0, Math.round(seedMph))));
  }, [seedMph]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let frame = 0;
    let raf = 0;
    let width = 0;
    let height = 0;
    let nextStrikeAt = 180;
    let flashUntil = 0;
    let flashStrength = 0;
    let boltPath: { x: number; y: number }[] = [];
    let boltBranches: { x: number; y: number }[][] = [];
    let boltAlpha = 0;

    const spawn = (w: number, h: number, speed: number): Particle => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: 0.4 + speed / 18 + Math.random() * (0.3 + speed / 40),
      life: 0.35 + Math.random() * 0.65,
      thick: 0.6 + Math.random() * 1.6,
    });

    const spawnDebris = (w: number, ground: number, speed: number): Debris => {
      const kinds: Debris["kind"][] = ["leaf", "sheet", "frond"];
      return {
        x: -20 - Math.random() * 40,
        y: ground - 30 - Math.random() * (ground * 0.55),
        vx: 1.2 + speed / 22 + Math.random() * 2,
        vy: (Math.random() - 0.4) * 0.8,
        rot: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.12,
        kind: kinds[Math.floor(Math.random() * kinds.length)],
        size: 6 + Math.random() * 14,
      };
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round((width * height) / 3200);
      particlesRef.current = Array.from({ length: count }, () => spawn(width, height, mphRef.current));
      debrisRef.current = [];
    };

    const drawPalm = (
      x: number,
      groundY: number,
      scale: number,
      bend: number,
      fallen: number,
      stripped: number,
    ) => {
      ctx.save();
      ctx.translate(x, groundY);

      if (fallen > 0.55) {
        // Fall downwind (wind blows left → right)
        const fallAngle = Math.PI / 2.15 + fallen * 0.15;
        ctx.rotate(fallAngle);
        ctx.translate(0, -8 * scale);
      } else {
        ctx.rotate(bend);
      }

      // Trunk — curves downwind with bend
      ctx.strokeStyle = "#8b6a45";
      ctx.lineWidth = 5 * scale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(bend * 320, -45 * scale, bend * 240, -95 * scale);
      ctx.stroke();

      // Rings on trunk
      ctx.strokeStyle = "rgba(60, 40, 22, 0.45)";
      ctx.lineWidth = 1.2;
      for (let i = 1; i <= 4; i++) {
        const ty = (-18 * i) * scale;
        ctx.beginPath();
        ctx.moveTo(-3 * scale, ty);
        ctx.lineTo(3 * scale, ty);
        ctx.stroke();
      }

      const crownX = bend * 240;
      const crownY = -95 * scale;
      const frondCount = stripped > 0.7 ? 3 : 7;
      for (let i = 0; i < frondCount; i++) {
        const base = -Math.PI / 2 + (i - (frondCount - 1) / 2) * 0.38;
        // Pull fronds further downwind (positive bend)
        const windPull = bend * 1.4 + Math.sin(frame * 0.1 + i) * 0.05 * (1 + Math.abs(bend) * 4);
        const a = base + windPull;
        const len = (38 - stripped * 18) * scale;
        ctx.strokeStyle = stripped > 0.5 ? "#6f8f55" : "#3f9a5c";
        ctx.lineWidth = 2.4 * scale;
        ctx.beginPath();
        ctx.moveTo(crownX, crownY);
        ctx.quadraticCurveTo(
          crownX + Math.cos(a) * len * 0.55,
          crownY + Math.sin(a) * len * 0.55 + bend * 20,
          crownX + Math.cos(a) * len,
          crownY + Math.sin(a) * len + bend * 30,
        );
        ctx.stroke();

        // Side leaflets
        if (stripped < 0.6) {
          ctx.strokeStyle = "rgba(90, 180, 110, 0.75)";
          ctx.lineWidth = 1.2 * scale;
          for (let j = 1; j <= 3; j++) {
            const t = j / 3.5;
            const px = crownX + Math.cos(a) * len * t;
            const py = crownY + Math.sin(a) * len * t + bend * 30 * t;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + Math.cos(a + 0.9) * 8 * scale, py + Math.sin(a + 0.9) * 8 * scale);
            ctx.moveTo(px, py);
            ctx.lineTo(px + Math.cos(a - 0.9) * 8 * scale, py + Math.sin(a - 0.9) * 8 * scale);
            ctx.stroke();
          }
        }
      }

      // Coconut cluster (drops when windy)
      if (stripped < 0.35) {
        ctx.fillStyle = "#6b4423";
        ctx.beginPath();
        ctx.arc(crownX - 4 * scale, crownY + 6 * scale, 3.2 * scale, 0, Math.PI * 2);
        ctx.arc(crownX + 3 * scale, crownY + 8 * scale, 2.8 * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    type TreeBranch = {
      side: number;
      height: number;
      length: number;
      thick: number;
      snapAt: number;
      leafSize: number;
    };

    const TREE_BRANCHES: TreeBranch[] = [
      { side: -1, height: 0.42, length: 34, thick: 3.2, snapAt: 0.22, leafSize: 16 },
      { side: 1, height: 0.48, length: 30, thick: 2.8, snapAt: 0.3, leafSize: 14 },
      { side: -1, height: 0.62, length: 28, thick: 2.6, snapAt: 0.4, leafSize: 15 },
      { side: 1, height: 0.68, length: 26, thick: 2.4, snapAt: 0.48, leafSize: 13 },
      { side: -1, height: 0.78, length: 22, thick: 2.1, snapAt: 0.58, leafSize: 12 },
      { side: 1, height: 0.84, length: 20, thick: 2.0, snapAt: 0.66, leafSize: 11 },
      { side: -1, height: 0.9, length: 16, thick: 1.7, snapAt: 0.74, leafSize: 10 },
      { side: 1, height: 0.92, length: 15, thick: 1.6, snapAt: 0.8, leafSize: 9 },
    ];

    const drawTree = (
      x: number,
      groundY: number,
      scale: number,
      bend: number,
      branchBreak: number,
      fallen: number,
      leafTone: string,
    ) => {
      ctx.save();
      ctx.translate(x, groundY);

      const trunkH = 110 * scale;
      if (fallen > 0.55) {
        ctx.rotate(Math.PI / 2.05 + fallen * 0.12);
        ctx.translate(0, -6 * scale);
      } else {
        ctx.rotate(bend * 0.85);
      }

      // Trunk
      ctx.strokeStyle = "#6a4a2e";
      ctx.lineWidth = 7 * scale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(bend * 180, -trunkH * 0.5, bend * 140, -trunkH);
      ctx.stroke();

      // Bark notches
      ctx.strokeStyle = "rgba(40, 28, 16, 0.4)";
      ctx.lineWidth = 1.2;
      for (let i = 1; i <= 5; i++) {
        const ty = (-trunkH * i) / 6;
        ctx.beginPath();
        ctx.moveTo(-3.5 * scale, ty);
        ctx.lineTo(3.5 * scale, ty + 2);
        ctx.stroke();
      }

      const crownX = bend * 140;
      const crownY = -trunkH;

      for (let i = 0; i < TREE_BRANCHES.length; i++) {
        const b = TREE_BRANCHES[i];
        const attachY = -trunkH * b.height;
        const attachX = bend * 140 * b.height * 0.35;
        const sway = Math.sin(frame * 0.09 + i * 0.7) * (0.04 + bend * 0.5);
        const windAngle = b.side * (0.55 + bend * 0.9) + sway;
        const snapping = branchBreak >= b.snapAt && branchBreak < b.snapAt + 0.12;
        const snapped = branchBreak >= b.snapAt + 0.08;

        if (snapped) {
          // Broken stub
          ctx.strokeStyle = "#7a5a3a";
          ctx.lineWidth = b.thick * scale;
          ctx.beginPath();
          ctx.moveTo(attachX, attachY);
          ctx.lineTo(
            attachX + Math.cos(windAngle) * 7 * scale,
            attachY + Math.sin(windAngle) * 5 * scale - 2 * scale,
          );
          ctx.stroke();
          // Fresh break mark
          ctx.fillStyle = "rgba(200, 170, 120, 0.7)";
          ctx.beginPath();
          ctx.arc(
            attachX + Math.cos(windAngle) * 7 * scale,
            attachY + Math.sin(windAngle) * 5 * scale - 2 * scale,
            2 * scale,
            0, Math.PI * 2,
          );
          ctx.fill();
          continue;
        }

        const hang = snapping ? 0.35 + (branchBreak - b.snapAt) * 4 : 0;
        const brAngle = windAngle + hang * b.side * 0.8;
        const brLen = b.length * scale * (snapping ? 1 - hang * 0.25 : 1);
        const tipX = attachX + Math.cos(brAngle) * brLen;
        const tipY = attachY - Math.sin(Math.abs(brAngle)) * brLen * 0.85 - bend * 18;

        ctx.strokeStyle = snapping ? "#8a6a45" : "#5c4028";
        ctx.lineWidth = b.thick * scale;
        ctx.beginPath();
        ctx.moveTo(attachX, attachY);
        ctx.quadraticCurveTo(
          attachX + Math.cos(brAngle) * brLen * 0.45,
          attachY - 8 * scale - bend * 10,
          tipX,
          tipY,
        );
        ctx.stroke();

        // Side twigs
        if (!snapping) {
          ctx.strokeStyle = "#6a5238";
          ctx.lineWidth = Math.max(1, b.thick * 0.45 * scale);
          for (let t = 0; t < 2; t++) {
            const tt = 0.4 + t * 0.3;
            const px = attachX + (tipX - attachX) * tt;
            const py = attachY + (tipY - attachY) * tt;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(
              px + b.side * (8 + t * 4) * scale,
              py - (6 - t * 2) * scale - bend * 6,
            );
            ctx.stroke();
          }
        }

        // Leaf cluster
        if (branchBreak < b.snapAt + 0.05) {
          const leafAlpha = snapping ? Math.max(0.15, 1 - hang * 2) : 1;
          ctx.fillStyle = leafTone.replace("ALPHA", String(0.75 * leafAlpha));
          ctx.beginPath();
          ctx.ellipse(
            tipX + b.side * 4 * scale,
            tipY - 4 * scale,
            b.leafSize * scale * (0.9 - hang * 0.3),
            b.leafSize * 0.65 * scale,
            brAngle * 0.4,
            0,
            Math.PI * 2,
          );
          ctx.ellipse(
            tipX - b.side * 2 * scale,
            tipY + 2 * scale,
            b.leafSize * 0.7 * scale,
            b.leafSize * 0.5 * scale,
            -brAngle * 0.3,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }

      // Top crown remnant until heavily broken
      if (branchBreak < 0.85 && fallen <= 0.55) {
        ctx.fillStyle = leafTone.replace("ALPHA", String(0.7 * (1 - branchBreak * 0.6)));
        ctx.beginPath();
        ctx.ellipse(crownX, crownY - 8 * scale, 18 * scale * (1 - branchBreak * 0.4), 14 * scale, bend, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const drawHouse = (
      x: number,
      groundY: number,
      scale: number,
      roofLift: number,
      roofGone: number,
      wallCrack: number,
      stories = 1,
      wallTone: "cream" | "coral" | "mint" = "cream",
    ) => {
      ctx.save();
      ctx.translate(x, groundY);

      const floors = stories >= 2 ? 2 : 1;
      const w = (floors === 2 ? 88 : 78) * scale;
      const storeyH = 38 * scale;
      const h = storeyH * floors;
      const wallTop = -h;
      const fill =
        wallTone === "coral" ? (wallCrack > 0.5 ? "#d9a898" : "#efc4b6") :
        wallTone === "mint" ? (wallCrack > 0.5 ? "#a8c4b8" : "#c5ddd2") :
        wallCrack > 0.5 ? "#d8c4a8" : "#efe2c9";

      // Shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
      ctx.beginPath();
      ctx.ellipse(0, 4, w * 0.55, 7 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Walls
      ctx.fillStyle = fill;
      ctx.fillRect(-w / 2, wallTop, w, h);
      ctx.strokeStyle = "rgba(80, 60, 40, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-w / 2, wallTop, w, h);

      // Floor line for two-storey
      if (floors === 2) {
        ctx.strokeStyle = "rgba(80, 60, 40, 0.28)";
        ctx.beginPath();
        ctx.moveTo(-w / 2, wallTop + storeyH);
        ctx.lineTo(w / 2, wallTop + storeyH);
        ctx.stroke();

        // Small balcony slab
        ctx.fillStyle = "rgba(230, 220, 200, 0.85)";
        ctx.fillRect(-w / 2 + 6 * scale, wallTop + storeyH - 3 * scale, w * 0.42, 4 * scale);
        ctx.strokeStyle = "rgba(200, 210, 230, 0.7)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 8 * scale, wallTop + storeyH - 3 * scale);
        ctx.lineTo(-w / 2 + 8 * scale, wallTop + storeyH - 12 * scale);
        ctx.lineTo(-w / 2 + 6 * scale + w * 0.4, wallTop + storeyH - 12 * scale);
        ctx.lineTo(-w / 2 + 6 * scale + w * 0.4, wallTop + storeyH - 3 * scale);
        ctx.stroke();
      }

      // Door on ground floor
      ctx.fillStyle = "#6b4a2e";
      ctx.fillRect(-8 * scale, -22 * scale, 16 * scale, 22 * scale);

      // Windows per storey
      const drawWindow = (wx: number, wy: number) => {
        ctx.fillStyle = "rgba(120, 190, 230, 0.55)";
        ctx.fillRect(wx, wy, 14 * scale, 11 * scale);
        ctx.strokeStyle = "rgba(40, 60, 80, 0.45)";
        ctx.strokeRect(wx, wy, 14 * scale, 11 * scale);
        ctx.beginPath();
        ctx.moveTo(wx + 7 * scale, wy);
        ctx.lineTo(wx + 7 * scale, wy + 11 * scale);
        ctx.moveTo(wx, wy + 5.5 * scale);
        ctx.lineTo(wx + 14 * scale, wy + 5.5 * scale);
        ctx.stroke();
      };

      drawWindow(12 * scale, -storeyH + 10 * scale);
      drawWindow(-w / 2 + 10 * scale, -storeyH + 10 * scale);
      if (floors === 2) {
        drawWindow(12 * scale, wallTop + 10 * scale);
        drawWindow(-w / 2 + 12 * scale, wallTop + 10 * scale);
      }

      if (wallCrack > 0.35) {
        ctx.strokeStyle = "rgba(90, 70, 50, 0.55)";
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 10, wallTop + 8);
        ctx.lineTo(-w / 2 + 18, wallTop + 28);
        ctx.lineTo(-w / 2 + 12, wallTop + 48);
        if (floors === 2) {
          ctx.lineTo(-w / 2 + 20, wallTop + storeyH + 10);
        }
        ctx.stroke();
      }

      // Bare frame once the roof has left
      if (roofGone > 0.35) {
        ctx.strokeStyle = "rgba(120, 90, 60, 0.75)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 4, wallTop);
        ctx.lineTo(0, wallTop - 24 * scale);
        ctx.lineTo(w / 2 - 4, wallTop);
        ctx.moveTo(-w / 4, wallTop);
        ctx.lineTo(-w / 8, wallTop - 14 * scale);
        ctx.moveTo(w / 4, wallTop);
        ctx.lineTo(w / 8, wallTop - 14 * scale);
        ctx.stroke();
      }

      // Roof sheet — peels, then flies off-screen downwind
      if (roofGone < 1) {
        ctx.save();
        const lift = Math.max(roofLift, roofGone);
        const liftX = lift * 160 * scale + roofGone * roofGone * 220 * scale;
        const liftY = -lift * 70 * scale - roofGone * roofGone * 140 * scale;
        const tilt = lift * 0.7 + roofGone * Math.PI * 0.85;
        const roofAlpha = Math.max(0, 1 - roofGone * 1.15);
        ctx.translate(liftX, wallTop + liftY);
        ctx.rotate(tilt);
        ctx.globalAlpha = roofAlpha;

        ctx.fillStyle = floors === 2 ? "#b84328" : "#c44a2a";
        ctx.beginPath();
        ctx.moveTo(-w / 2 - 10 * scale, 0);
        ctx.lineTo(0, -30 * scale);
        ctx.lineTo(w / 2 + 10 * scale, 0);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(140, 40, 20, 0.55)";
        ctx.lineWidth = 1;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(i * 14 * scale, -2);
          ctx.lineTo(i * 7 * scale, -18 * scale);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
    };

    const drawUmbrella = (
      canopyX: number,
      canopyY: number,
      mode: "open" | "strain" | "invert",
      color: string,
      flap: number,
    ) => {
      ctx.save();
      ctx.translate(canopyX, canopyY);
      if (mode === "strain") ctx.rotate(-0.25 + flap * 0.08);
      if (mode === "invert") ctx.rotate(-0.15 + flap * 0.12);

      // Shaft
      ctx.strokeStyle = "#d7e6f5";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, mode === "invert" ? 28 : 32);
      ctx.stroke();

      if (mode === "invert") {
        // Inside-out canopy blown upward
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-22, 4);
        ctx.quadraticCurveTo(-10, -18 + flap * 3, 0, -8);
        ctx.quadraticCurveTo(10, -18 - flap * 3, 22, 4);
        ctx.quadraticCurveTo(8, -2, 0, 2);
        ctx.quadraticCurveTo(-8, -2, -22, 4);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.25)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, 2);
        ctx.lineTo(-16, -8);
        ctx.moveTo(0, 2);
        ctx.lineTo(16, -8);
        ctx.stroke();
      } else {
        const lift = mode === "strain" ? -2 : 0;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-24, 2 + lift);
        ctx.quadraticCurveTo(-8, -16 + lift + flap, 0, -18 + lift);
        ctx.quadraticCurveTo(8, -16 + lift - flap, 24, 2 + lift);
        ctx.quadraticCurveTo(0, 6 + lift, -24, 2 + lift);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.28)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -16 + lift);
        ctx.lineTo(-14, 0 + lift);
        ctx.moveTo(0, -16 + lift);
        ctx.lineTo(14, 0 + lift);
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawPerson = (
      x: number,
      groundY: number,
      scale: number,
      lean: number,
      pose: "walk" | "brace" | "crouch" | "down",
      shade: string,
      stride: number,
      umbrella: "open" | "strain" | "invert" | "gone" | null = null,
      umbrellaColor = "#ff8f66",
    ) => {
      ctx.save();
      ctx.translate(x, groundY);
      ctx.scale(scale, scale);
      ctx.strokeStyle = shade;
      ctx.fillStyle = shade;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (pose === "down") {
        // Blown downwind (to the right)
        ctx.rotate(0.15);
        ctx.beginPath();
        ctx.arc(22, -10, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(16, -8);
        ctx.lineTo(-14, -2);
        ctx.moveTo(4, -5);
        ctx.lineTo(2, 8);
        ctx.moveTo(0, -4);
        ctx.lineTo(-10, 10);
        ctx.stroke();
        ctx.restore();
        return;
      }

      ctx.rotate(lean);
      const flap = Math.sin(stride * 1.4);

      if (pose === "crouch") {
        ctx.beginPath();
        ctx.arc(0, -30, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, -24);
        ctx.lineTo(-4, -6);
        ctx.moveTo(-4, -18);
        ctx.lineTo(-16, -8);
        ctx.moveTo(-4, -18);
        ctx.lineTo(10, -12);
        ctx.moveTo(-4, -6);
        ctx.lineTo(-12, 4);
        ctx.moveTo(-4, -6);
        ctx.lineTo(8, 5);
        ctx.stroke();
        if (umbrella && umbrella !== "gone") {
          // Still clutching shaft while crouched
          ctx.strokeStyle = shade;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(10, -12);
          ctx.lineTo(4, -34);
          ctx.stroke();
          drawUmbrella(4, -58, umbrella, umbrellaColor, flap);
        }
        ctx.restore();
        return;
      }

      const hasUmbrella = umbrella && umbrella !== "gone";
      const armY = pose === "brace" ? -26 : -30;
      const legA = pose === "walk" ? Math.sin(stride) * 9 : pose === "brace" ? 9 : 6;
      const legB = pose === "walk" ? Math.sin(stride + Math.PI) * 9 : pose === "brace" ? -9 : -5;
      ctx.beginPath();
      ctx.arc(0, -48, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -42);
      ctx.lineTo(0, -16);
      ctx.moveTo(0, armY);
      ctx.lineTo(hasUmbrella ? -8 : pose === "brace" ? -14 : -10, hasUmbrella ? -28 : pose === "brace" ? -16 : -20);
      ctx.moveTo(0, armY);
      // Upwind arm holds umbrella
      ctx.lineTo(hasUmbrella ? 12 : pose === "brace" ? 16 : 10, hasUmbrella ? -40 : pose === "brace" ? -24 : -22);
      ctx.moveTo(0, -16);
      ctx.lineTo(legA, 0);
      ctx.moveTo(0, -16);
      ctx.lineTo(legB, 0);
      ctx.stroke();

      if (hasUmbrella) {
        ctx.strokeStyle = "#d7e6f5";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(12, -40);
        ctx.lineTo(6, -62);
        ctx.stroke();
        drawUmbrella(6, -62, umbrella, umbrellaColor, flap);
      }

      ctx.restore();
    };

    const drawCycle = (
      x: number,
      groundY: number,
      scale: number,
      lean: number,
      state: "ride" | "wobble" | "tip" | "down",
      pedal: number,
    ) => {
      ctx.save();
      ctx.translate(x, groundY);
      // Face into the wind (left) while riding; tumble downwind when down
      ctx.scale(state === "down" ? scale : -scale, scale);

      if (state === "down") {
        ctx.translate(8, -6);
        ctx.rotate(1.15);
      } else {
        // lean is into-wind in world space; mirror flips the drawn lean
        ctx.rotate(-lean);
      }

      const wheel = (wx: number, wy: number, spinning: boolean) => {
        ctx.strokeStyle = "#d7e6f5";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(wx, wy, 10, 0, Math.PI * 2);
        ctx.stroke();
        if (spinning) {
          ctx.beginPath();
          ctx.moveTo(wx + Math.cos(pedal) * 8, wy + Math.sin(pedal) * 8);
          ctx.lineTo(wx - Math.cos(pedal) * 8, wy - Math.sin(pedal) * 8);
          ctx.moveTo(wx + Math.cos(pedal + 1.2) * 8, wy + Math.sin(pedal + 1.2) * 8);
          ctx.lineTo(wx - Math.cos(pedal + 1.2) * 8, wy - Math.sin(pedal + 1.2) * 8);
          ctx.stroke();
        }
      };

      wheel(-16, -10, state === "ride" || state === "wobble");
      wheel(16, -10, state === "ride" || state === "wobble");

      // Frame
      ctx.strokeStyle = "#7fe0d0";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, -10);
      ctx.lineTo(0, -28);
      ctx.lineTo(14, -12);
      ctx.lineTo(-16, -10);
      ctx.moveTo(0, -28);
      ctx.lineTo(16, -10);
      ctx.moveTo(14, -12);
      ctx.lineTo(18, -30);
      ctx.stroke();

      if (state !== "down") {
        // Rider
        ctx.fillStyle = "#f5f7fb";
        ctx.strokeStyle = "#f5f7fb";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(2, -42, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(2, -37);
        ctx.lineTo(-2, -18);
        ctx.moveTo(2, -30);
        ctx.lineTo(16, -28);
        ctx.moveTo(2, -30);
        ctx.lineTo(-8, -22);
        if (state === "tip") {
          ctx.moveTo(-2, -18);
          ctx.lineTo(-6, -8);
          ctx.moveTo(-2, -18);
          ctx.lineTo(8, -6);
        } else {
          ctx.moveTo(-2, -18);
          ctx.lineTo(-10 + Math.sin(pedal) * 3, -8);
          ctx.moveTo(-2, -18);
          ctx.lineTo(6 + Math.cos(pedal) * 3, -6);
        }
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawBoat = (
      x: number,
      waterY: number,
      scale: number,
      rock: number,
      heel: number,
      state: "float" | "rock" | "heel" | "capsize",
      hullColor: string,
      bob: number,
    ) => {
      ctx.save();
      ctx.translate(x, waterY + bob);

      if (state === "capsize") {
        ctx.rotate(Math.PI * 0.55 + heel * 0.2);
        ctx.translate(0, 6 * scale);
      } else {
        ctx.rotate(rock + heel);
      }

      const w = 46 * scale;
      const h = 12 * scale;

      // Hull reflection / shadow in water
      ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
      ctx.beginPath();
      ctx.ellipse(0, h * 0.7, w * 0.45, 4 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hull
      ctx.fillStyle = hullColor;
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.quadraticCurveTo(-w / 2 + 4 * scale, h, 0, h + 2 * scale);
      ctx.quadraticCurveTo(w / 2 - 4 * scale, h, w / 2, 0);
      ctx.lineTo(w / 2 - 2 * scale, -4 * scale);
      ctx.lineTo(-w / 2 + 2 * scale, -4 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(30, 40, 55, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();

      if (state !== "capsize") {
        // Cabin / gunwale
        ctx.fillStyle = "#f0e6d4";
        ctx.fillRect(-10 * scale, -14 * scale, 16 * scale, 10 * scale);
        ctx.strokeStyle = "rgba(80, 60, 40, 0.35)";
        ctx.strokeRect(-10 * scale, -14 * scale, 16 * scale, 10 * scale);

        // Mast + small sail / flag (flaps harder in wind)
        ctx.strokeStyle = "#d7c4a8";
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.moveTo(4 * scale, -4 * scale);
        ctx.lineTo(4 * scale + heel * 18, -36 * scale);
        ctx.stroke();

        const sailFlap = Math.sin(bob * 3) * (2 + Math.abs(heel) * 20);
        ctx.fillStyle = "rgba(255, 140, 100, 0.85)";
        ctx.beginPath();
        ctx.moveTo(4 * scale + heel * 8, -34 * scale);
        ctx.lineTo(18 * scale + sailFlap + heel * 24, -22 * scale);
        ctx.lineTo(4 * scale + heel * 6, -12 * scale);
        ctx.closePath();
        ctx.fill();

        // Tiny person silhouette on deck when still manageable
        if (state === "float" || state === "rock") {
          ctx.fillStyle = "rgba(245, 247, 251, 0.9)";
          ctx.beginPath();
          ctx.arc(-4 * scale, -18 * scale, 2.4 * scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(245, 247, 251, 0.9)";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-4 * scale, -15 * scale);
          ctx.lineTo(-4 * scale, -8 * scale);
          ctx.stroke();
        }
      } else {
        // Capsized hull underside + broken mast trailing
        ctx.fillStyle = "rgba(90, 70, 50, 0.55)";
        ctx.fillRect(-8 * scale, -6 * scale, 14 * scale, 5 * scale);
        ctx.strokeStyle = "rgba(215, 196, 168, 0.7)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(8 * scale, 0);
        ctx.lineTo(28 * scale, 10 * scale);
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawDebrisItem = (d: Debris) => {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      if (d.kind === "leaf") {
        ctx.fillStyle = "rgba(70, 150, 80, 0.8)";
        ctx.beginPath();
        ctx.ellipse(0, 0, d.size, d.size * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.kind === "frond") {
        ctx.strokeStyle = "rgba(90, 160, 90, 0.75)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-d.size, 0);
        ctx.quadraticCurveTo(0, -d.size * 0.4, d.size, 0);
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(196, 74, 42, 0.85)";
        ctx.fillRect(-d.size, -d.size * 0.25, d.size * 2, d.size * 0.5);
      }
      ctx.restore();
    };

    const buildBolt = (startX: number, startY: number, endY: number) => {
      const main: { x: number; y: number }[] = [{ x: startX, y: startY }];
      const branches: { x: number; y: number }[][] = [];
      let x = startX;
      let y = startY;
      while (y < endY) {
        x += (Math.random() - 0.45) * 28;
        y += 14 + Math.random() * 18;
        main.push({ x, y });
        if (Math.random() < 0.28) {
          const branch: { x: number; y: number }[] = [{ x, y }];
          let bx = x;
          let by = y;
          const dir = Math.random() < 0.5 ? -1 : 1;
          for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) {
            bx += dir * (10 + Math.random() * 16);
            by += 10 + Math.random() * 14;
            branch.push({ x: bx, y: by });
          }
          branches.push(branch);
        }
      }
      return { main, branches };
    };

    const strokeBolt = (points: { x: number; y: number }[], alpha: number, thick: number) => {
      if (points.length < 2) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "#eaf6ff";
      ctx.shadowColor = "#9ad0ff";
      ctx.shadowBlur = 18;
      ctx.lineWidth = thick;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1, thick * 0.35);
      ctx.stroke();
      ctx.restore();
    };

    const draw = () => {
      frame += 1;
      const speed = mphRef.current;
      const intensity = Math.min(1, speed / 90);
      const storm = Math.max(0, Math.min(1, (speed - 28) / 50));

      const ground = height * 0.78;
      const water = height * 0.86;

      // Schedule lightning once seas / roofs start getting serious
      if (storm > 0.15 && frame >= nextStrikeAt) {
        const bolt = buildBolt(
          width * (0.15 + Math.random() * 0.7),
          -10,
          ground * (0.35 + Math.random() * 0.4),
        );
        boltPath = bolt.main;
        boltBranches = bolt.branches;
        flashStrength = 0.35 + storm * 0.55 + Math.random() * 0.15;
        flashUntil = frame + 4 + Math.floor(Math.random() * 5);
        boltAlpha = 1;
        nextStrikeAt =
          frame +
          Math.floor(90 - storm * 55 + Math.random() * (140 - storm * 70));
        // Quick double-flash beat
        if (Math.random() < 0.4) nextStrikeAt = frame + 8 + Math.floor(Math.random() * 10);
      }
      if (boltAlpha > 0) boltAlpha = Math.max(0, boltAlpha - 0.08);
      const flashing = frame <= flashUntil;

      // Sky wash — darker storm ceiling as wind rises
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(
        0,
        `rgb(${8 + intensity * 10 + (flashing ? 70 : 0)}, ${14 + intensity * 6 + (flashing ? 80 : 0)}, ${28 - intensity * 6 + (flashing ? 90 : 0)})`,
      );
      sky.addColorStop(
        1,
        `rgb(${16 + intensity * 8 + (flashing ? 40 : 0)}, ${28 + (flashing ? 50 : 0)}, ${48 - intensity * 12 + (flashing ? 60 : 0)})`,
      );
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      // Heavy cloud banks
      if (storm > 0.05) {
        ctx.fillStyle = `rgba(18, 28, 48, ${0.25 + storm * 0.45})`;
        for (let c = 0; c < 5; c++) {
          const cx = ((c * 0.22 + frame * 0.00035) % 1.2) * width - width * 0.1;
          const cy = 18 + (c % 3) * 16;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 70 + c * 18, 18 + storm * 10, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 40, cy + 6, 55, 14 + storm * 8, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Distant island sand
      ctx.fillStyle = "#c9b189";
      ctx.beginPath();
      ctx.moveTo(0, ground + 8);
      ctx.quadraticCurveTo(width * 0.35, ground - 6, width * 0.55, ground + 2);
      ctx.quadraticCurveTo(width * 0.78, ground + 10, width, ground);
      ctx.lineTo(width, water);
      ctx.lineTo(0, water);
      ctx.closePath();
      ctx.fill();

      // Lagoon — darkens / greys out as seas build
      const waterGrad = ctx.createLinearGradient(0, water, 0, height);
      waterGrad.addColorStop(0, `rgb(${26 - intensity * 10}, ${111 - intensity * 40}, ${138 - intensity * 30})`);
      waterGrad.addColorStop(1, `rgb(${13 - intensity * 4}, ${61 - intensity * 18}, ${85 - intensity * 20})`);
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, water, width, height - water);

      // Waves respond to wind: taller, faster, choppier, more lines, foam
      const waveCount = 2 + Math.floor(intensity * 4);
      const waveAmp = 1.5 + intensity * 10;
      const waveSpeed = 0.03 + intensity * 0.14;
      const waveLen = 0.028 + intensity * 0.05;
      const scroll = frame * waveSpeed;

      for (let i = 0; i < waveCount; i++) {
        const wy = water + 6 + i * ((height - water - 8) / Math.max(waveCount, 1));
        const phase = scroll * (1 + i * 0.35) + i * 1.7;
        ctx.strokeStyle = `rgba(200, 235, 255, ${0.18 + intensity * 0.35 - i * 0.03})`;
        ctx.lineWidth = 1.2 + intensity * 1.8;
        ctx.beginPath();
        for (let x = 0; x <= width; x += 10) {
          const chop =
            Math.sin(x * waveLen + phase) * waveAmp +
            Math.sin(x * waveLen * 2.4 + phase * 1.6) * waveAmp * 0.35 * intensity;
          const y = wy + chop;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Whitecaps / foam streaks in stronger wind
        if (intensity > 0.35) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.12 + intensity * 0.35})`;
          ctx.lineWidth = 1 + intensity;
          for (let f = 0; f < 3 + Math.floor(intensity * 4); f++) {
            const fx =
              ((f * 97 + i * 41 + scroll * 40 * (1 + intensity)) % (width + 60)) - 30;
            const fy =
              wy +
              Math.sin(fx * waveLen + phase) * waveAmp * 0.6 -
              2 -
              intensity * 4;
            ctx.beginPath();
            ctx.moveTo(fx, fy);
            ctx.lineTo(fx + 10 + intensity * 18, fy - intensity * 2);
            ctx.stroke();
          }
        }
      }

      // Spray lofted from the shore in high wind
      if (intensity > 0.45) {
        ctx.fillStyle = `rgba(220, 240, 255, ${0.08 + intensity * 0.2})`;
        for (let s = 0; s < Math.floor(intensity * 14); s++) {
          const sx = ((s * 73 + scroll * 55) % (width + 40)) - 20;
          const sy = water - 4 - ((s * 19 + frame * (1 + intensity * 2)) % (18 + intensity * 28));
          ctx.beginPath();
          ctx.arc(sx, sy, 1 + intensity * 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Boats in the lagoon — rock, heel, then capsize / drift with the gale
      const boatState: "float" | "rock" | "heel" | "capsize" =
        speed < 22 ? "float" : speed < 36 ? "rock" : speed < 52 ? "heel" : "capsize";
      const boatRock =
        boatState === "float"
          ? Math.sin(frame * 0.05) * 0.04
          : boatState === "rock"
            ? Math.sin(frame * 0.1) * 0.12
            : boatState === "heel"
              ? Math.sin(frame * 0.14) * 0.1
              : Math.sin(frame * 0.08) * 0.05;
      const boatHeel =
        boatState === "float"
          ? 0.02
          : boatState === "rock"
            ? 0.1
            : boatState === "heel"
              ? 0.28 + Math.sin(frame * 0.09) * 0.06
              : 0.4;
      const drift =
        boatState === "capsize"
          ? (frame * (1.1 + intensity)) % (width + 80)
          : boatState === "heel"
            ? (frame * 0.25) % (width * 0.15)
            : Math.sin(frame * 0.01) * 6;

      drawBoat(
        width * 0.22 + drift * 0.35,
        water + 10,
        width < 420 ? 0.7 : 0.85,
        boatRock,
        boatHeel,
        boatState,
        "#c45c3a",
        Math.sin(frame * 0.06) * (1.5 + intensity * 3),
      );
      drawBoat(
        width * 0.55 + drift * 0.55,
        water + 16,
        width < 420 ? 0.6 : 0.75,
        boatRock * 1.15,
        boatHeel * 0.9,
        boatState === "float" && speed > 16 ? "rock" : boatState,
        "#3d7ea6",
        Math.sin(frame * 0.07 + 1) * (1.5 + intensity * 3),
      );
      if (width > 460) {
        drawBoat(
          width * 0.78 + drift * 0.25,
          water + 12,
          0.65,
          boatRock * 0.9,
          boatHeel * 1.1,
          boatState,
          "#d4a24e",
          Math.sin(frame * 0.055 + 2) * (1.5 + intensity * 3),
        );
      }

      // Wind streaks
      for (const p of particlesRef.current) {
        const gust = 1 + Math.sin(frame * 0.08 + p.y * 0.02) * (0.08 + intensity * 0.25);
        p.x += p.vx * gust;
        p.y += Math.sin(frame * 0.05 + p.x * 0.01) * (0.15 + intensity * 0.7);
        p.life -= 0.004 + intensity * 0.004;
        if (p.x > width + 20 || p.life <= 0 || p.y > ground - 8) {
          Object.assign(p, spawn(width, height, speed), {
            x: -10,
            y: Math.random() * (ground - 20),
          });
        }
        const alpha = Math.max(0.08, Math.min(0.75, p.life));
        ctx.strokeStyle = `rgba(255, 200, 160, ${alpha})`;
        ctx.lineWidth = p.thick;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - (10 + intensity * 22), p.y);
        ctx.stroke();
      }

      // Damage parameters from wind (positive bend = lean downwind / to the right)
      const bend =
        speed < 20
          ? 0.04 + Math.sin(frame * 0.04) * 0.02
          : speed < 32
            ? 0.14 + Math.sin(frame * 0.08) * 0.04
            : speed < 39
              ? 0.28 + Math.sin(frame * 0.1) * 0.05
              : speed < 55
                ? 0.42 + Math.sin(frame * 0.12) * 0.06
                : 0.55;
      const fallen = speed < 55 ? 0 : Math.min(1, (speed - 55) / 30);
      const stripped = Math.max(0, Math.min(1, (speed - 28) / 50));
      // Roof peels from ~36 mph, mostly gone by ~58, fully off by ~70
      const roofLift = speed < 30 ? 0 : Math.min(1, (speed - 30) / 22);
      const roofGone = speed < 38 ? 0 : Math.min(1, (speed - 38) / 28);
      const wallCrack = Math.max(0, Math.min(1, (speed - 48) / 35));

      // Palms — left cluster, mid, right
      const palmBase = Math.min(width * 0.18, 120);
      drawPalm(palmBase, ground + 2, 1.05, bend * 0.85, fallen * 0.3, stripped * 0.7);
      drawPalm(palmBase + 52, ground + 4, 0.9, bend * 1.05, fallen * 0.85, stripped);
      drawPalm(width * 0.72, ground + 2, 1.0, bend * 0.95, fallen * 0.55, stripped * 0.85);
      drawPalm(width * 0.82, ground + 6, 0.75, bend * 1.15, fallen, stripped);

      // Branching trees — limbs snap off before the trunk goes down
      const branchBreak = speed < 24 ? 0 : Math.min(1, (speed - 24) / 40);
      const treeFall = speed < 62 ? 0 : Math.min(1, (speed - 62) / 28);
      drawTree(
        width * 0.26,
        ground + 2,
        width < 420 ? 0.72 : 0.88,
        bend * 0.7,
        branchBreak,
        treeFall * 0.7,
        "rgba(62, 140, 78, ALPHA)",
      );
      drawTree(
        width * 0.7,
        ground + 3,
        width < 420 ? 0.65 : 0.8,
        bend * 0.85,
        Math.min(1, branchBreak + 0.08),
        treeFall,
        "rgba(52, 120, 70, ALPHA)",
      );
      if (width > 480) {
        drawTree(
          width * 0.14,
          ground + 1,
          0.7,
          bend * 0.6,
          Math.max(0, branchBreak - 0.05),
          treeFall * 0.4,
          "rgba(70, 150, 88, ALPHA)",
        );
      }

      // Snapped branches flying downwind once break stage starts
      if (branchBreak > 0.2) {
        const flyCount = Math.min(10, Math.floor(branchBreak * 12));
        for (let i = 0; i < flyCount; i++) {
          const fx = ((frame * (1.5 + i * 0.15) + i * 90) % (width + 60)) - 30;
          const fy = ground - 40 - ((i * 37 + frame * 0.8) % (60 + branchBreak * 40));
          const rot = frame * 0.05 + i;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(rot);
          ctx.strokeStyle = "#6a4a2e";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-12, 0);
          ctx.quadraticCurveTo(0, -4, 14, 2);
          ctx.stroke();
          ctx.fillStyle = "rgba(62, 140, 78, 0.65)";
          ctx.beginPath();
          ctx.ellipse(10, -2, 8, 5, 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Buildings — mix of 1- and 2-storey; taller roofs hold a beat longer
      const s = width < 420 ? 0.72 : 0.92;
      drawHouse(
        width * 0.34,
        ground,
        s * 0.95,
        Math.max(0, roofLift - 0.08),
        Math.max(0, roofGone - 0.1),
        wallCrack * 0.75,
        2,
        "mint",
      );
      drawHouse(width * 0.48, ground + 2, s * 0.85, roofLift * 0.95, roofGone, wallCrack, 1, "cream");
      drawHouse(
        width * 0.62,
        ground + 1,
        s,
        Math.max(0, roofLift - 0.15),
        Math.max(0, roofGone - 0.18),
        wallCrack * 0.85,
        2,
        "coral",
      );

      // People & cycles — lean into wind, then get blown downwind
      const personPose: "walk" | "brace" | "crouch" | "down" =
        speed < 28 ? "walk" : speed < 45 ? "brace" : speed < 60 ? "crouch" : "down";
      const personLean =
        personPose === "down"
          ? 0
          : personPose === "walk"
            ? -0.04 - intensity * 0.08
            : personPose === "brace"
              ? -0.22 - intensity * 0.12
              : -0.35;
      const wobble = Math.sin(frame * (0.09 + intensity * 0.1)) * (0.015 + intensity * 0.04);
      const walkSpeed =
        personPose === "walk" ? 0.55 - intensity * 0.25 : personPose === "brace" ? 0.18 : 0;
      const pathLeft = width * 0.22;
      const pathRight = width * 0.68;
      const pathSpan = Math.max(80, pathRight - pathLeft);

      // Walkers struggle left (into the wind); when down they slide right
      const walkerBase =
        personPose === "down"
          ? pathLeft + ((frame * 1.4) % pathSpan)
          : pathRight - ((frame * walkSpeed) % pathSpan);
      const stride = frame * (0.12 + walkSpeed * 0.08);

      const umbrellaMode: "open" | "strain" | "invert" | "gone" =
        speed < 18 ? "open" : speed < 30 ? "strain" : speed < 42 ? "invert" : "gone";

      drawPerson(
        walkerBase,
        ground + 1,
        0.95,
        personLean + wobble,
        personPose,
        "rgba(232, 247, 255, 0.95)",
        stride,
      );
      drawPerson(
        walkerBase + 36,
        ground + 2,
        0.82,
        personLean * 1.1 + wobble,
        personPose,
        "rgba(127, 224, 208, 0.92)",
        stride + 1.2,
      );

      // Umbrella walkers — canopy opens, strains, inverts, then flies off
      const umbrellaX =
        personPose === "down"
          ? pathLeft + 55 + ((frame * 1.2) % (pathSpan * 0.75))
          : pathRight - 50 - ((frame * Math.max(0.12, walkSpeed * 0.85)) % (pathSpan * 0.75));
      drawPerson(
        umbrellaX,
        ground + 1,
        0.9,
        personLean * 1.05 + wobble,
        personPose === "down" ? "down" : personPose === "walk" && umbrellaMode !== "open" ? "brace" : personPose,
        "rgba(255, 214, 170, 0.95)",
        stride + 0.6,
        personPose === "down" ? "gone" : umbrellaMode,
        "#ff8f66",
      );
      if (width > 400) {
        drawPerson(
          umbrellaX - 48,
          ground + 2,
          0.78,
          personLean * 0.95 + wobble,
          personPose === "down" ? "down" : personPose,
          "rgba(186, 210, 255, 0.95)",
          stride + 1.8,
          personPose === "down" ? "gone" : umbrellaMode === "open" ? "open" : umbrellaMode,
          "#7ec8ff",
        );
      }

      // Loose umbrella tumbling downwind after it is ripped away
      if (umbrellaMode === "gone" || speed >= 42) {
        const ux = ((frame * (2.2 + intensity * 2)) % (width + 80)) - 40;
        const uy = ground - 70 - Math.sin(frame * 0.08) * 18 - intensity * 30;
        ctx.save();
        ctx.translate(ux, uy);
        ctx.rotate(frame * 0.08);
        drawUmbrella(0, 0, "invert", "#ff8f66", Math.sin(frame * 0.2));
        ctx.restore();
        if (width > 400) {
          const ux2 = ((frame * (1.7 + intensity * 1.5) + 160) % (width + 80)) - 40;
          ctx.save();
          ctx.translate(ux2, uy + 24);
          ctx.rotate(-frame * 0.06);
          drawUmbrella(0, 0, "invert", "#7ec8ff", Math.sin(frame * 0.16));
          ctx.restore();
        }
      }

      const cycleState: "ride" | "wobble" | "tip" | "down" =
        speed < 22 ? "ride" : speed < 34 ? "wobble" : speed < 48 ? "tip" : "down";
      const cycleLean =
        cycleState === "down"
          ? 0
          : cycleState === "ride"
            ? -0.03 + Math.sin(frame * 0.05) * 0.02
            : cycleState === "wobble"
              ? -0.12 + Math.sin(frame * 0.18) * 0.1
              : -0.32 + Math.sin(frame * 0.22) * 0.08;
      // Ride into the wind (right → left); only slide with wind when blown over
      const cycleSpeed = cycleState === "ride" ? 0.7 : cycleState === "wobble" ? 0.35 : 0.12;
      const cycleX =
        cycleState === "down"
          ? pathLeft + 40 + ((frame * 1.8) % (pathSpan * 0.7))
          : pathRight - 30 - ((frame * cycleSpeed) % (pathSpan * 0.65));

      drawCycle(cycleX, ground + 2, 0.92, cycleLean, cycleState, frame * 0.2);
      if (width > 420) {
        drawCycle(
          cycleX - 70,
          ground + 3,
          0.78,
          cycleLean * 1.15,
          cycleState === "ride" && speed > 16 ? "wobble" : cycleState,
          frame * 0.22 + 1,
        );
      }

      // Flying debris at higher winds
      const wantDebris = speed >= 32 ? Math.min(18, Math.floor((speed - 28) / 4)) : 0;
      while (debrisRef.current.length < wantDebris) {
        debrisRef.current.push(spawnDebris(width, ground, speed));
      }
      while (debrisRef.current.length > wantDebris) debrisRef.current.pop();

      for (const d of debrisRef.current) {
        d.x += d.vx * (0.8 + intensity);
        d.y += d.vy + Math.sin(frame * 0.08 + d.x * 0.02) * 0.4;
        d.rot += d.spin;
        if (d.x > width + 40 || d.y > height + 20) {
          Object.assign(d, spawnDebris(width, ground, speed));
        }
        drawDebrisItem(d);
      }

      // Rain + flood: drizzle → sheets of rain, puddles → island under water
      const rain = speed < 14 ? 0 : Math.min(1, (speed - 14) / 55);
      const flood = speed < 26 ? 0 : Math.min(1, (speed - 26) / 48);
      const floodTop = ground + 6 - flood * 52;

      if (flood > 0.02) {
        // Rising flood sheet over sand and lower walls
        const floodGrad = ctx.createLinearGradient(0, floodTop, 0, height);
        floodGrad.addColorStop(0, `rgba(40, 110, 140, ${0.35 + flood * 0.35})`);
        floodGrad.addColorStop(0.45, `rgba(25, 85, 115, ${0.45 + flood * 0.3})`);
        floodGrad.addColorStop(1, `rgba(12, 50, 75, ${0.55 + flood * 0.25})`);
        ctx.fillStyle = floodGrad;
        ctx.beginPath();
        ctx.moveTo(0, floodTop + Math.sin(frame * 0.05) * (1 + flood * 3));
        for (let x = 0; x <= width; x += 12) {
          const y =
            floodTop +
            Math.sin(x * 0.03 + frame * 0.06) * (2 + flood * 4) +
            Math.sin(x * 0.01 + frame * 0.03) * flood * 3;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fill();

        // Flood surface glints
        ctx.strokeStyle = `rgba(200, 230, 255, ${0.15 + flood * 0.25})`;
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 2 + Math.floor(flood * 3); i++) {
          const wy = floodTop + 8 + i * 10;
          ctx.beginPath();
          for (let x = 0; x <= width; x += 14) {
            const y = wy + Math.sin(x * 0.05 + frame * 0.08 + i) * (2 + flood * 3);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }

        // Floating junk on the flood
        if (flood > 0.35) {
          for (let i = 0; i < Math.floor(flood * 6); i++) {
            const fx = ((frame * (0.6 + i * 0.2) + i * 110) % (width + 40)) - 20;
            const fy = floodTop + 10 + (i % 3) * 8 + Math.sin(frame * 0.05 + i) * 3;
            ctx.fillStyle = i % 2 === 0 ? "rgba(196, 74, 42, 0.7)" : "rgba(90, 70, 50, 0.65)";
            ctx.save();
            ctx.translate(fx, fy);
            ctx.rotate(Math.sin(frame * 0.04 + i) * 0.3);
            ctx.fillRect(-6, -2, 12 + (i % 3) * 4, 3);
            ctx.restore();
          }
        }
      } else if (rain > 0.15) {
        // Early puddles on the sand before full flood
        ctx.fillStyle = `rgba(50, 120, 150, ${0.15 + rain * 0.2})`;
        for (let i = 0; i < 5; i++) {
          const px = width * (0.2 + i * 0.15);
          const py = ground + 4;
          ctx.beginPath();
          ctx.ellipse(px, py, 18 + i * 4 + rain * 10, 4 + rain * 3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Rain — light drizzle to torrential sheets
      if (rain > 0.02) {
        const rainCount = Math.floor(25 + rain * 180);
        const slant = 3 + rain * 14;
        const len = 5 + rain * 16;
        ctx.lineWidth = rain > 0.6 ? 1.35 : 1;
        for (let r = 0; r < rainCount; r++) {
          const rx = ((r * 47 + frame * (3 + rain * 12)) % (width + 50)) - 25;
          const ry = ((r * 91 + frame * (7 + rain * 16)) % (Math.max(floodTop, ground) + 30)) - 15;
          const alpha = 0.1 + rain * 0.35 + (r % 5) * 0.02;
          ctx.strokeStyle = `rgba(190, 220, 245, ${Math.min(0.55, alpha)})`;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx + slant, ry + len);
          ctx.stroke();
        }

        // Splash rings where rain hits flood / ground
        if (rain > 0.25) {
          ctx.strokeStyle = `rgba(200, 230, 255, ${0.12 + rain * 0.2})`;
          ctx.lineWidth = 1;
          const splashY = flood > 0.02 ? floodTop + 4 : ground + 2;
          for (let i = 0; i < Math.floor(6 + rain * 14); i++) {
            const sx = ((i * 73 + frame * 5) % width);
            const phase = (frame * 0.2 + i) % 1;
            ctx.beginPath();
            ctx.ellipse(sx, splashY, 3 + phase * 8, 1.2 + phase * 2, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // Lightning bolt + branches
      if (boltAlpha > 0.05 && boltPath.length > 1) {
        strokeBolt(boltPath, boltAlpha, 3.2);
        for (const branch of boltBranches) strokeBolt(branch, boltAlpha * 0.75, 1.8);
      }

      // Thunder flash wash over the whole island
      if (flashing || boltAlpha > 0.2) {
        const flash = flashing ? flashStrength : boltAlpha * 0.35;
        ctx.fillStyle = `rgba(210, 230, 255, ${flash * 0.55})`;
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = `rgba(255, 255, 255, ${flash * 0.12})`;
        ctx.fillRect(0, Math.min(ground, floodTop) - 4, width, 10);
      }

      raf = window.requestAnimationFrame(draw);
    };

    resize();
    const observer = new ResizeObserver(resize);
    if (canvas.parentElement) observer.observe(canvas.parentElement);
    raf = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return (
    <section className="animate-fade">
      <p className="text-[11px] uppercase tracking-[0.18em] text-[color:var(--accent)]">
        Feel the force
      </p>
      <h2 className="mt-2 font-[family-name:var(--font-display)] text-[1.75rem] text-[color:var(--ink)] sm:text-4xl">
        What wind does to an island
      </h2>
      <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-[color:var(--muted)] sm:text-[15px]">
        Drag the slider and watch rain build, floods rise, people struggle, boats heel, roofs lift,
        branches snap, and thunder crack. A cartoon guide to storm force — not a forecast for any
        one place.
      </p>

      <div className="mt-6 overflow-hidden rounded-2xl border border-[#24385f] bg-[#07101f] sm:rounded-3xl">
        <div className="relative h-[280px] sm:h-[340px]">
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />
          <div className="absolute left-4 top-4 max-w-[15rem] sm:left-6 sm:top-6">
            <p className="text-[10px] uppercase tracking-[0.16em] text-[#8fa4c8]">Wind now</p>
            <p className="mt-2 font-[family-name:var(--font-display)] text-4xl leading-none text-[color:var(--ink)] sm:text-5xl">
              {Math.round(mph)}
              <span className="ml-2 text-base text-[color:var(--muted)]">mph</span>
            </p>
            <p className="mt-1 text-sm text-[color:var(--muted)]">{Math.round(kmh)} km/h</p>
            <p
              className={`mt-3 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                damage.tone === "ok"
                  ? "bg-teal-400/15 text-teal-200"
                  : damage.tone === "warn"
                    ? "bg-amber-400/15 text-amber-200"
                    : "bg-[color:var(--accent-soft)] text-[color:var(--accent)]"
              }`}
            >
              {band.scene}
            </p>
          </div>
        </div>

        <div className="border-t border-[#24385f] px-4 py-5 sm:px-6 sm:py-6">
          <div className="mb-4">
            <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
              People · bikes · island
            </p>
            <div className="mt-2 grid grid-cols-5 gap-1.5">
              {["Easy walk", "Lean / wobble", "Hard / tip", "Down", "Impossible"].map((label, index) => {
                const active = damage.score === index + 1;
                return (
                  <div
                    key={label}
                    className={`rounded-xl px-1.5 py-2 text-center text-[10px] sm:text-[11px] ${
                      active
                        ? "bg-[color:var(--accent)] font-semibold text-[#1a0b04]"
                        : "bg-white/[0.04] text-[color:var(--muted)]"
                    }`}
                  >
                    {label}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {BANDS.map((item) => {
              const active = item.id === band.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMph(Math.round((item.minMph + Math.min(item.maxMph, 90)) / 2))}
                  className={`rounded-full px-3 py-1.5 text-xs transition ${
                    active
                      ? "bg-[color:var(--accent)] text-[#1a0b04]"
                      : "border border-white/10 text-[color:var(--muted)] hover:border-white/20 hover:text-[color:var(--ink)]"
                  }`}
                >
                  {item.short}
                </button>
              );
            })}
          </div>

          <label className="mt-5 block">
            <span className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
              Set force
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={mph}
              onChange={(event) => setMph(Number(event.target.value))}
              className="wind-range mt-3 w-full"
              aria-valuetext={`${mph} mph, ${band.scene}`}
            />
            <div className="mt-2 flex justify-between text-[11px] text-[color:var(--muted)]">
              {MARKS.map((mark) => (
                <button
                  key={mark}
                  type="button"
                  onClick={() => setMph(mark)}
                  className={mark === 39 ? "text-[color:var(--accent)]" : "hover:text-[color:var(--ink)]"}
                >
                  {mark}
                </button>
              ))}
            </div>
          </label>

          <div className="mt-6 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
                What the island shows
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[color:var(--ink)]">{band.effect}</p>
              <p className="mt-3 text-xs text-[color:var(--muted)]">
                {formatWindBoth(kmh)}. From about 39 mph (~63 km/h), walking and cycling outdoors
                become nearly impossible — and roofs start to fly.
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-[color:var(--muted)]">
                Practical impacts
              </p>
              <ul className="mt-2 space-y-2">
                {band.impacts.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-sm text-[color:var(--ink)]"
                  >
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--accent)]" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
