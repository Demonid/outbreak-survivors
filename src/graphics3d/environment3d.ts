// Procedural 3D lighting, fog, scrolling textures, weather particles, and pooled stage architecture
// for Outbreak Survivors ('highway', 'hospital', 'subway', 'biolab', and 'rooftop').

import * as THREE from 'three';
import type { GraphicsQuality, StageId } from '../game/types';
import {
  type ActionLightAllocator,
  BIOLAB_CORRIDOR_HALF_Z,
  BIOLAB_WALL_Z,
  HOSPITAL_CORRIDOR_HALF_Z,
  HOSPITAL_WALL_Z,
  ROOFTOP_RAIL_X,
  ROOFTOP_RAIL_Z,
  SUBWAY_CORRIDOR_HALF_Z,
  SUBWAY_WALL_Z,
} from './constants3d';

const WEATHER_COUNT = 160;
const WEATHER_SPAN_X = 44;
const WEATHER_SPAN_Y = 14;
const WEATHER_SPAN_Z = 34;

const HIGHWAY_BAY_LENGTH = 22;
const HIGHWAY_BAY_COUNT = 9; // 198m total span along X
const HIGHWAY_ROAD_WIDTH = 30; // z in [-15, +15]
const OUTER_GROUND_SIZE = 220;
const OUTER_TILE_WORLD = 20;

const HOSPITAL_BAY_LENGTH = 8;
const HOSPITAL_BAY_COUNT = 21; // 168m total span along X
const HOSPITAL_FLOOR_WIDTH = 32; // slightly wider than corridor walls at +-14.4

const SUBWAY_BAY_LENGTH = 8;
const SUBWAY_BAY_COUNT = 21; // 168m total span along X
const SUBWAY_FLOOR_WIDTH = 28; // z in [-14, +14] around narrow +-12.6 tunnel walls

const BIOLAB_BAY_LENGTH = 8;
const BIOLAB_BAY_COUNT = 21; // 168m total span along X
const BIOLAB_FLOOR_WIDTH = 38; // z in [-19, +19] around +-17.6 containment walls

const ACTION_LIGHT_POOL_SIZE = 6;

const STAGE_FOG_CONFIG: Record<
  StageId,
  {
    color: number;
    density: number;
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    moonColor: number;
    moonIntensity: number;
  }
> = {
  highway: {
    color: 0x0e1520,
    density: 0.0105,
    hemiSky: 0x5678a6,
    hemiGround: 0x222b36,
    hemiIntensity: 1.32,
    moonColor: 0xa6c8f5,
    moonIntensity: 2.28,
  },
  hospital: {
    color: 0x0f1b19,
    density: 0.0125,
    hemiSky: 0x4d7874,
    hemiGround: 0x1e2927,
    hemiIntensity: 1.26,
    moonColor: 0x9ad0ce,
    moonIntensity: 2.15,
  },
  subway: {
    color: 0x09131c,
    density: 0.012,
    hemiSky: 0x4e7aa0,
    hemiGround: 0x1b2430,
    hemiIntensity: 1.26,
    moonColor: 0x93c5fd,
    moonIntensity: 2.18,
  },
  biolab: {
    color: 0x091612,
    density: 0.011,
    hemiSky: 0x417a69,
    hemiGround: 0x172621,
    hemiIntensity: 1.28,
    moonColor: 0x86efac,
    moonIntensity: 2.12,
  },
  rooftop: {
    color: 0x0b0e18,
    density: 0.0095,
    hemiSky: 0x5c6f9c,
    hemiGround: 0x26232c,
    hemiIntensity: 1.36,
    moonColor: 0xb6ccf8,
    moonIntensity: 2.32,
  },
};

const WEATHER_STYLE: Record<StageId, { color: number; size: number; vy: number; drift: number }> = {
  highway: { color: 0xfb923c, size: 0.24, vy: 1.35, drift: 0.9 }, // rising orange ash embers
  rooftop: { color: 0xf97316, size: 0.28, vy: 2.1, drift: 1.4 }, // swirling burning rooftop embers
  hospital: { color: 0x86efac, size: 0.22, vy: 0.35, drift: 0.45 }, // drifting toxic bio-spores
  biolab: { color: 0x4ade80, size: 0.24, vy: 0.42, drift: 0.5 }, // floating bio-lab spores
  subway: { color: 0x7dd3fc, size: 0.2, vy: 0.18, drift: 0.65 }, // cool cyan tunnel dust motes
};

interface HighwayBay {
  group: THREE.Group;
  bayIndex: number;
  lampMaterials: THREE.MeshBasicMaterial[];
  coneMaterials: THREE.MeshBasicMaterial[];
  poolMaterials: THREE.MeshBasicMaterial[];
  pylonGroup: THREE.Group;
  debrisGroup: THREE.Group;
  ruinsGroup: THREE.Group;
  manholeMesh: THREE.Mesh;
  debrisSlots: THREE.Mesh[];
  ruinBlocks: THREE.Mesh[];
}

interface HospitalBay {
  group: THREE.Group;
  bayIndex: number;
  strobeMat: THREE.MeshBasicMaterial;
  strobeGlowMat: THREE.MeshBasicMaterial;
  strobeSouthMat: THREE.MeshBasicMaterial;
  isGreen: boolean;
  propNorthGurney: THREE.Group;
  propNorthCabinet: THREE.Group;
  propSouthDebris: THREE.Group;
}

interface SubwayBay {
  group: THREE.Group;
  bayIndex: number;
  solidNorthWall: THREE.Mesh;
  alcoveBackWall: THREE.Mesh;
  carGroup: THREE.Group;
  carWindowMat: THREE.MeshBasicMaterial;
  stripMat: THREE.MeshBasicMaterial;
  stripGlowMat: THREE.MeshBasicMaterial;
  southStripMat: THREE.MeshBasicMaterial;
}

interface BiolabBay {
  group: THREE.Group;
  bayIndex: number;
  vatCoreMat: THREE.MeshBasicMaterial;
  vatGlowMat: THREE.MeshBasicMaterial;
  beaconMat: THREE.MeshBasicMaterial;
  beaconSouthMat: THREE.MeshBasicMaterial;
  vatGroup: THREE.Group;
}

/** Deterministic pseudo-random in [0, 1) keyed on integer coordinates. */
function hash2(a: number, b: number): number {
  let n = Math.imul(a, 374761393) + Math.imul(b, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function makeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
  isColor: boolean,
  clampT = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildHighwayRoadTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 1024;
  const { canvas, ctx } = makeCanvas(W, H);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(512, 512);

  // Base dark asphalt (lifted slightly so moonlight & shadows read cleanly)
  ctx.fillStyle = '#262d37';
  ctx.fillRect(0, 0, W, H);
  rCtx.fillStyle = '#c8c8c8'; // rough matte asphalt baseline
  rCtx.fillRect(0, 0, 512, 512);

  // Shoulder strips (slightly darker weathered concrete/gravel)
  const shoulderPx = Math.floor(H * 0.065);
  ctx.fillStyle = '#1c222a';
  ctx.fillRect(0, 0, W, shoulderPx);
  ctx.fillRect(0, H - shoulderPx, W, shoulderPx);

  // Subtle horizontal tire wear bands across the 4 lanes
  const laneCenters = [0.19, 0.36, 0.64, 0.81];
  for (const lc of laneCenters) {
    for (const offset of [-0.032, 0.032]) {
      const y = (lc + offset) * H;
      const g = ctx.createLinearGradient(0, y - 22, 0, y + 22);
      g.addColorStop(0, 'rgba(8, 10, 14, 0)');
      g.addColorStop(0.5, 'rgba(8, 10, 14, 0.32)');
      g.addColorStop(1, 'rgba(8, 10, 14, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y - 22, W, 44);

      // Slightly smoother worn rubber tracks
      const ry = (lc + offset) * 512;
      const rg = rCtx.createLinearGradient(0, ry - 12, 0, ry + 12);
      rg.addColorStop(0, 'rgba(130, 130, 130, 0)');
      rg.addColorStop(0.5, 'rgba(125, 125, 125, 0.45)');
      rg.addColorStop(1, 'rgba(130, 130, 130, 0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(0, ry - 12, 512, 24);
    }
  }

  // Aggregate mineral speckle grain
  for (let i = 0; i < 11000; i++) {
    const x = hash2(i, 11) * W;
    const y = hash2(i, 29) * H;
    const bright = hash2(i, 47) > 0.46;
    const sz = hash2(i, 61) > 0.82 ? 2.2 : 1.2;
    ctx.fillStyle = bright
      ? `rgba(110, 120, 135, ${(0.04 + hash2(i, 73) * 0.08).toFixed(3)})`
      : `rgba(6, 8, 12, ${(0.08 + hash2(i, 89) * 0.14).toFixed(3)})`;
    ctx.fillRect(x, y, sz, sz);
  }

  // Subtle oil stains & damp puddles
  for (let i = 0; i < 14; i++) {
    const ox = hash2(i, 103) * W;
    const oy = (0.1 + hash2(i, 127) * 0.8) * H;
    const rx = 26 + hash2(i, 149) * 72;
    const ry = 14 + hash2(i, 163) * 34;

    const grad = ctx.createRadialGradient(ox, oy, 2, ox, oy, rx);
    grad.addColorStop(0, 'rgba(6, 8, 11, 0.48)');
    grad.addColorStop(0.6, 'rgba(12, 16, 22, 0.24)');
    grad.addColorStop(1, 'rgba(12, 16, 22, 0)');
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(1, ry / rx);
    ctx.translate(-ox, -oy);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(ox, oy, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Glossy oil stain reflection in roughness map
    const rGrad = rCtx.createRadialGradient(ox * 0.5, oy * 0.5, 2, ox * 0.5, oy * 0.5, rx * 0.5);
    rGrad.addColorStop(0, 'rgba(65, 65, 65, 0.85)');
    rGrad.addColorStop(1, 'rgba(180, 180, 180, 0)');
    rCtx.save();
    rCtx.translate(ox * 0.5, oy * 0.5);
    rCtx.scale(1, ry / rx);
    rCtx.translate(-ox * 0.5, -oy * 0.5);
    rCtx.fillStyle = rGrad;
    rCtx.beginPath();
    rCtx.arc(ox * 0.5, oy * 0.5, rx * 0.5, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  }

  // Asphalt cracks
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 24; i++) {
    let cx = hash2(i, 211) * W;
    let cy = hash2(i, 227) * H;
    const steps = 4 + Math.floor(hash2(i, 241) * 5);
    ctx.strokeStyle = 'rgba(7, 9, 12, 0.72)';
    ctx.lineWidth = 1.6 + hash2(i, 257) * 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < steps; s++) {
      cx += (hash2(i * 19 + s, 271) - 0.5) * 65;
      cy += (hash2(i * 23 + s, 283) - 0.5) * 48;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();

    // Faint crack rim highlight
    ctx.strokeStyle = 'rgba(92, 102, 118, 0.14)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Crisp weathered white lane edge stripes
  const drawWeatheredStripe = (y: number, h: number, x0: number, x1: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x0, y - h * 0.5, x1 - x0, h);
    // Paint chip specks
    for (let k = 0; k < Math.floor((x1 - x0) * 0.16); k++) {
      const px = x0 + hash2(k, Math.floor(y * 3 + x0)) * (x1 - x0);
      const py = y - h * 0.5 + hash2(k, Math.floor(y * 7 + x1)) * h;
      ctx.fillStyle = 'rgba(29, 34, 42, 0.55)';
      ctx.fillRect(px, py, 2 + hash2(k, 331) * 5, 1.5 + hash2(k, 349) * 3);
    }
  };

  drawWeatheredStripe(H * 0.088, 12, 0, W, 'rgba(203, 213, 225, 0.62)');
  drawWeatheredStripe(H * 0.912, 12, 0, W, 'rgba(203, 213, 225, 0.62)');

  // Dashed pale secondary lane dividers
  for (let d = 0; d < 4; d++) {
    const x0 = d * (W / 4) + 34;
    const x1 = x0 + 132;
    drawWeatheredStripe(H * 0.275, 9, x0, x1, 'rgba(190, 200, 214, 0.44)');
    drawWeatheredStripe(H * 0.725, 9, x0, x1, 'rgba(190, 200, 214, 0.44)');
  }

  // Double dashed/broken amber-yellow center quarantine divider
  for (let d = 0; d < 4; d++) {
    const x0 = d * (W / 4) + 22;
    const x1 = x0 + 168;
    drawWeatheredStripe(H * 0.488, 11, x0, x1, 'rgba(234, 179, 8, 0.78)');
    drawWeatheredStripe(H * 0.512, 11, x0, x1, 'rgba(234, 179, 8, 0.78)');
  }

  // Subtle grime band near both road edges
  const topGrime = ctx.createLinearGradient(0, 0, 0, H * 0.14);
  topGrime.addColorStop(0, 'rgba(6, 9, 13, 0.62)');
  topGrime.addColorStop(1, 'rgba(6, 9, 13, 0)');
  ctx.fillStyle = topGrime;
  ctx.fillRect(0, 0, W, H * 0.14);

  const botGrime = ctx.createLinearGradient(0, H, 0, H * 0.86);
  botGrime.addColorStop(0, 'rgba(6, 9, 13, 0.62)');
  botGrime.addColorStop(1, 'rgba(6, 9, 13, 0)');
  ctx.fillStyle = botGrime;
  ctx.fillRect(0, H * 0.86, W, H * 0.14);

  return {
    map: makeTexture(canvas, HIGHWAY_BAY_COUNT, 1, anisotropy, true, true),
    roughnessMap: makeTexture(rCanvas, HIGHWAY_BAY_COUNT, 1, anisotropy, false, true),
  };
}

function buildOuterWastelandTexture(anisotropy: number): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = makeCanvas(S, S);
  ctx.fillStyle = '#1a2028';
  ctx.fillRect(0, 0, S, S);

  // Subtle concrete slab grid
  ctx.strokeStyle = 'rgba(7, 9, 12, 0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const p = (i * S) / 4;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(S, p);
    ctx.stroke();
  }

  // Grit & sparse dusty moss
  for (let i = 0; i < 4200; i++) {
    const x = hash2(i, 401) * S;
    const y = hash2(i, 419) * S;
    const r = hash2(i, 433);
    if (r > 0.96) {
      ctx.fillStyle = 'rgba(42, 56, 38, 0.25)';
      ctx.fillRect(x, y, 3, 3);
    } else if (r > 0.5) {
      ctx.fillStyle = 'rgba(75, 86, 100, 0.08)';
      ctx.fillRect(x, y, 1.5, 1.5);
    } else {
      ctx.fillStyle = 'rgba(4, 6, 9, 0.22)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }

  // Cracks
  ctx.strokeStyle = 'rgba(5, 7, 10, 0.65)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 12; i++) {
    let cx = hash2(i, 457) * S;
    let cy = hash2(i, 463) * S;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 4; s++) {
      cx += (hash2(i * 13 + s, 479) - 0.5) * 44;
      cy += (hash2(i * 17 + s, 491) - 0.5) * 44;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  const repeat = OUTER_GROUND_SIZE / OUTER_TILE_WORLD;
  return makeTexture(canvas, repeat, repeat, anisotropy, true, false);
}

function buildHospitalFloorTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 1024;
  const { canvas, ctx } = makeCanvas(S, S);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(512, 512);

  const tiles = 8;
  const tilePx = S / tiles;
  const rTilePx = 512 / tiles;

  // Base dark grout
  ctx.fillStyle = '#111819';
  ctx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, 512, 512);

  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const isLight = (gx + gy) % 2 === 0;
      const jitter = (hash2(gx + 10, gy + 20) - 0.5) * 10;

      // Eerie dark-slate & muted clinical-ivory checkerboard for strong figure-ground contrast
      const baseR = (isLight ? 66 : 30) + jitter;
      const baseG = (isLight ? 77 : 39) + jitter;
      const baseB = (isLight ? 74 : 42) + jitter;
      ctx.fillStyle = `rgb(${Math.round(baseR)}, ${Math.round(baseG)}, ${Math.round(baseB)})`;
      const x = gx * tilePx + 3;
      const y = gy * tilePx + 3;
      const w = tilePx - 6;
      ctx.fillRect(x, y, w, w);

      // Subtle inner tile sheen bevel
      ctx.strokeStyle = isLight ? 'rgba(160, 180, 175, 0.14)' : 'rgba(95, 120, 124, 0.10)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, w - 4, w - 4);

      // Roughness per tile (clinical tiles slightly semi-glossy)
      const rv = isLight ? 115 + Math.round(jitter * 2) : 138 + Math.round(jitter * 2);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(gx * rTilePx + 2, gy * rTilePx + 2, rTilePx - 4, rTilePx - 4);

      // Occasional cracked corner tile
      if (hash2(gx + 55, gy + 99) > 0.84) {
        ctx.strokeStyle = 'rgba(12, 16, 17, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + w * hash2(gx, gy + 1), y + 4);
        ctx.lineTo(x + w * 0.45, y + w * 0.55);
        ctx.lineTo(x + w - 4, y + w * hash2(gx + 3, gy));
        ctx.stroke();
      }
    }
  }

  // Subtle grime & dried hospital stains
  for (let i = 0; i < 22; i++) {
    const sx = hash2(i, 601) * S;
    const sy = hash2(i, 617) * S;
    const rad = 28 + hash2(i, 631) * 76;
    const isRust = hash2(i, 647) > 0.72;
    const g = ctx.createRadialGradient(sx, sy, 3, sx, sy, rad);
    if (isRust) {
      g.addColorStop(0, 'rgba(68, 28, 24, 0.28)');
      g.addColorStop(0.55, 'rgba(42, 24, 22, 0.12)');
      g.addColorStop(1, 'rgba(42, 24, 22, 0)');
    } else {
      g.addColorStop(0, 'rgba(14, 22, 20, 0.34)');
      g.addColorStop(1, 'rgba(14, 22, 20, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scuff speckles
  for (let i = 0; i < 4200; i++) {
    const x = hash2(i, 701) * S;
    const y = hash2(i, 719) * S;
    ctx.fillStyle = hash2(i, 733) > 0.5 ? 'rgba(10, 14, 15, 0.14)' : 'rgba(130, 150, 145, 0.05)';
    ctx.fillRect(x, y, 2, 1.5);
  }

  const repeatX = HOSPITAL_BAY_COUNT; // 1 tile texture per 8m bay!
  const repeatY = HOSPITAL_FLOOR_WIDTH / HOSPITAL_BAY_LENGTH; // 4 repeats across 32m
  return {
    map: makeTexture(canvas, repeatX, repeatY, anisotropy, true, false),
    roughnessMap: makeTexture(rCanvas, repeatX, repeatY, anisotropy, false, false),
  };
}

function buildHospitalWallTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);

  // Upper stained concrete
  ctx.fillStyle = '#252d30';
  ctx.fillRect(0, 0, W, H * 0.56);

  // Vertical water drip grime from top
  for (let i = 0; i < 24; i++) {
    const dx = hash2(i, 811) * W;
    const len = 35 + hash2(i, 823) * 110;
    const g = ctx.createLinearGradient(dx, 0, dx, len);
    g.addColorStop(0, 'rgba(10, 15, 14, 0.55)');
    g.addColorStop(1, 'rgba(10, 15, 14, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(dx, 0, 4 + hash2(i, 839) * 10, len);
  }

  // Hazard quarantine stripe band mid-wall
  const bandY = Math.floor(H * 0.52);
  const bandH = 20;
  ctx.fillStyle = '#14191b';
  ctx.fillRect(0, bandY - 3, W, bandH + 6);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bandY, W, bandH);
  ctx.clip();
  ctx.fillStyle = '#ca8a04';
  ctx.fillRect(0, bandY, W, bandH);
  ctx.fillStyle = '#111517';
  for (let x = -bandH; x < W + bandH; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, bandY + bandH);
    ctx.lineTo(x + 14, bandY + bandH);
    ctx.lineTo(x + 28, bandY);
    ctx.lineTo(x + 14, bandY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Lower glazed green-slate ceramic hospital dado tiles
  const dadoY = bandY + bandH + 3;
  ctx.fillStyle = '#2d3e3f';
  ctx.fillRect(0, dadoY, W, H - dadoY);

  ctx.strokeStyle = 'rgba(12, 18, 19, 0.72)';
  ctx.lineWidth = 2;
  const tw = 32;
  const th = 26;
  for (let x = 0; x <= W; x += tw) {
    ctx.beginPath();
    ctx.moveTo(x, dadoY);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = dadoY; y <= H; y += th) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Bottom dirt darkening
  const bot = ctx.createLinearGradient(0, H - 36, 0, H);
  bot.addColorStop(0, 'rgba(8, 12, 11, 0)');
  bot.addColorStop(1, 'rgba(8, 12, 11, 0.72)');
  ctx.fillStyle = bot;
  ctx.fillRect(0, H - 36, W, 36);

  return makeTexture(canvas, 2, 1, anisotropy, true, true);
}

function buildHazardStripeTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 256;
  const H = 64;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.fillStyle = '#1b1f24';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ca8a04';
  for (let x = -H; x < W + H; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + 24, H);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 24, 0);
    ctx.closePath();
    ctx.fill();
  }
  // Subtle grime
  ctx.fillStyle = 'rgba(10, 12, 14, 0.42)';
  ctx.fillRect(0, 0, W, H);
  return makeTexture(canvas, 2, 1, anisotropy, true, true);
}

function buildGlowDiscTexture(): THREE.CanvasTexture {
  const S = 256;
  const { canvas, ctx } = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(S * 0.5, S * 0.5, 0, S * 0.5, S * 0.5, S * 0.48);
  g.addColorStop(0.0, 'rgba(255, 240, 200, 0.92)');
  g.addColorStop(0.22, 'rgba(255, 218, 150, 0.55)');
  g.addColorStop(0.48, 'rgba(255, 192, 108, 0.22)');
  g.addColorStop(0.76, 'rgba(255, 175, 85, 0.06)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildLightConeTexture(): THREE.CanvasTexture {
  const W = 64;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  // UV top (y=0) is cone apex near lamp head; bottom (y=H) fades strictly to zero so no hard polygon rim exists.
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.0, 'rgba(255, 224, 155, 0.0)');
  g.addColorStop(0.08, 'rgba(255, 220, 145, 0.72)');
  g.addColorStop(0.32, 'rgba(255, 196, 110, 0.34)');
  g.addColorStop(0.68, 'rgba(255, 175, 82, 0.09)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildSubwayFloorTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const W = 1024;
  const H = 1024;
  const { canvas, ctx } = makeCanvas(W, H);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(512, 512);

  // Outer concrete station platforms (top/bottom edges) + sunken dark ballast railbed (center)
  ctx.fillStyle = '#252e38';
  ctx.fillRect(0, 0, W, H);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, 512, 512);

  const bedTop = Math.floor(H * 0.25);
  const bedBot = Math.floor(H * 0.75);
  ctx.fillStyle = '#171d24';
  ctx.fillRect(0, bedTop, W, bedBot - bedTop);

  // Concrete platform slab joints
  ctx.strokeStyle = 'rgba(10, 15, 22, 0.65)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= W; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, bedTop);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, bedBot);
    ctx.lineTo(x, H);
    ctx.stroke();
  }

  // Yellow tactile safety platform edges flanking the tracks
  ctx.fillStyle = '#b48a12';
  ctx.fillRect(0, bedTop - 20, W, 16);
  ctx.fillRect(0, bedBot + 4, W, 16);
  ctx.fillStyle = 'rgba(18, 22, 28, 0.45)';
  for (let x = 0; x < W; x += 16) {
    ctx.fillRect(x, bedTop - 20, 4, 16);
    ctx.fillRect(x, bedBot + 4, 4, 16);
  }

  // Gravel ballast stones inside track bed
  for (let i = 0; i < 6500; i++) {
    const x = hash2(i, 907) * W;
    const y = bedTop + hash2(i, 919) * (bedBot - bedTop);
    const bright = hash2(i, 929) > 0.48;
    ctx.fillStyle = bright
      ? `rgba(88, 104, 122, ${(0.08 + hash2(i, 937) * 0.14).toFixed(3)})`
      : `rgba(8, 12, 18, ${(0.18 + hash2(i, 947) * 0.22).toFixed(3)})`;
    ctx.fillRect(x, y, 3, 2.5);
  }

  // Dual railway tracks: weathered wooden sleepers + twin steel rails
  const tracks = [H * 0.38, H * 0.62];
  for (const ty of tracks) {
    const sleeperH = 148;
    for (let x = 14; x < W; x += 64) {
      const shade = Math.round(38 + (hash2(x, Math.round(ty)) - 0.5) * 14);
      ctx.fillStyle = `rgb(${shade + 10}, ${shade}, ${shade - 6})`;
      ctx.fillRect(x, ty - sleeperH * 0.5, 22, sleeperH);
      ctx.fillStyle = 'rgba(8, 10, 14, 0.45)';
      ctx.fillRect(x + 20, ty - sleeperH * 0.5, 4, sleeperH);
    }

    // Twin steel rails (glossy highlights in roughness map)
    for (const ro of [-46, 46]) {
      const ry = ty + ro;
      ctx.fillStyle = '#363f4a';
      ctx.fillRect(0, ry - 8, W, 16);
      ctx.fillStyle = '#8fa3b8';
      ctx.fillRect(0, ry - 4, W, 5);
      ctx.fillStyle = '#1f2630';
      ctx.fillRect(0, ry + 3, W, 4);

      const rry = (ry / H) * 512;
      rCtx.fillStyle = '#4a4a4a';
      rCtx.fillRect(0, rry - 4, 512, 8);
    }
  }

  // Concrete damp grime & rust stains
  for (let i = 0; i < 16; i++) {
    const sx = hash2(i, 967) * W;
    const sy = hash2(i, 977) * H;
    const rad = 28 + hash2(i, 983) * 68;
    const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
    if (hash2(i, 991) > 0.58) {
      g.addColorStop(0, 'rgba(66, 38, 22, 0.32)');
      g.addColorStop(1, 'rgba(66, 38, 22, 0)');
    } else {
      g.addColorStop(0, 'rgba(10, 18, 28, 0.36)');
      g.addColorStop(1, 'rgba(10, 18, 28, 0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: makeTexture(canvas, SUBWAY_BAY_COUNT, 1, anisotropy, true, true),
    roughnessMap: makeTexture(rCanvas, SUBWAY_BAY_COUNT, 1, anisotropy, false, true),
  };
}

function buildSubwayWallTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);

  ctx.fillStyle = '#25313c';
  ctx.fillRect(0, 0, W, H);

  // Grimy rectangular metro ceramic tiles
  ctx.strokeStyle = 'rgba(11, 17, 24, 0.72)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= W; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Subtle cyan/blue transit stripe band
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 108, W, 28);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 106, W, 4);
  ctx.fillRect(0, 134, W, 4);

  // Vertical soot & damp water streaks
  for (let i = 0; i < 20; i++) {
    const dx = hash2(i, 1009) * W;
    const len = 40 + hash2(i, 1013) * 140;
    const g = ctx.createLinearGradient(dx, 0, dx, len);
    g.addColorStop(0, 'rgba(6, 11, 18, 0.62)');
    g.addColorStop(1, 'rgba(6, 11, 18, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(dx, 0, 5 + hash2(i, 1019) * 14, len);
  }

  // Bottom grime darkening
  const bot = ctx.createLinearGradient(0, H - 48, 0, H);
  bot.addColorStop(0, 'rgba(6, 10, 15, 0)');
  bot.addColorStop(1, 'rgba(6, 10, 15, 0.8)');
  ctx.fillStyle = bot;
  ctx.fillRect(0, H - 48, W, 48);

  return makeTexture(canvas, 2, 1, anisotropy, true, true);
}

function buildBiolabFloorTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 1024;
  const { canvas, ctx } = makeCanvas(S, S);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(512, 512);

  // Base industrial dark-steel plate
  ctx.fillStyle = '#1b2624';
  ctx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#9a9a9a';
  rCtx.fillRect(0, 0, 512, 512);

  // Steel grate sub-grid pattern
  const cells = 8;
  const cellPx = S / cells;
  for (let gx = 0; gx < cells; gx++) {
    for (let gy = 0; gy < cells; gy++) {
      const x = gx * cellPx;
      const y = gy * cellPx;
      const isGrate = (gx + gy) % 3 === 0;
      if (isGrate) {
        ctx.fillStyle = '#101817';
        ctx.fillRect(x + 6, y + 6, cellPx - 12, cellPx - 12);
        // Subtle glowing bio-green conduit running beneath open grates
        if (gy === 2 || gy === 5) {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.24)';
          ctx.fillRect(x + 6, y + cellPx * 0.42, cellPx - 12, 18);
          ctx.fillStyle = 'rgba(134, 239, 172, 0.34)';
          ctx.fillRect(x + 6, y + cellPx * 0.46, cellPx - 12, 6);
        }
        // Grate steel crossbars
        ctx.fillStyle = '#2b3a37';
        for (let bx = x + 12; bx < x + cellPx - 10; bx += 18) {
          ctx.fillRect(bx, y + 6, 6, cellPx - 12);
        }
        for (let by = y + 14; by < y + cellPx - 10; by += 26) {
          ctx.fillRect(x + 6, by, cellPx - 12, 5);
        }
      } else {
        const jitter = (hash2(gx + 3, gy + 7) - 0.5) * 10;
        ctx.fillStyle = `rgb(${Math.round(35 + jitter)}, ${Math.round(48 + jitter)}, ${Math.round(45 + jitter)})`;
        ctx.fillRect(x + 4, y + 4, cellPx - 8, cellPx - 8);
        // Corner rivets
        ctx.fillStyle = '#4e635f';
        for (const rx of [x + 12, x + cellPx - 16]) {
          for (const ry of [y + 12, y + cellPx - 16]) {
            ctx.fillRect(rx, ry, 5, 5);
          }
        }
        // Glossy metallic plate sheen in roughness map
        const rx = Math.round(x * 0.5);
        const ry = Math.round(y * 0.5);
        rCtx.fillStyle = '#6f6f6f';
        rCtx.fillRect(rx + 2, ry + 2, Math.round(cellPx * 0.5) - 4, Math.round(cellPx * 0.5) - 4);
      }
      ctx.strokeStyle = '#0d1413';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 2, y + 2, cellPx - 4, cellPx - 4);
    }
  }

  // Faint longitudinal bio-green coolant pipe seam across entire floor
  for (const py of [S * 0.25, S * 0.75]) {
    ctx.fillStyle = 'rgba(22, 163, 74, 0.22)';
    ctx.fillRect(0, py - 10, S, 20);
    ctx.fillStyle = 'rgba(134, 239, 172, 0.35)';
    ctx.fillRect(0, py - 3, S, 6);
  }

  // Subtle dried spills & scuffs
  for (let i = 0; i < 16; i++) {
    const sx = hash2(i, 1103) * S;
    const sy = hash2(i, 1117) * S;
    const rad = 26 + hash2(i, 1123) * 62;
    const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, rad);
    g.addColorStop(0, hash2(i, 1129) > 0.45 ? 'rgba(34, 197, 94, 0.16)' : 'rgba(8, 12, 11, 0.32)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const repeatY = BIOLAB_FLOOR_WIDTH / BIOLAB_BAY_LENGTH;
  return {
    map: makeTexture(canvas, BIOLAB_BAY_COUNT, repeatY, anisotropy, true, false),
    roughnessMap: makeTexture(rCanvas, BIOLAB_BAY_COUNT, repeatY, anisotropy, false, false),
  };
}

function buildBiolabWallTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);

  ctx.fillStyle = '#1f2b29';
  ctx.fillRect(0, 0, W, H);

  // Heavy bulkhead panels
  for (let x = 0; x < W; x += 128) {
    ctx.fillStyle = '#263432';
    ctx.fillRect(x + 6, 8, 116, H - 16);
    ctx.strokeStyle = '#0f1716';
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 6, 8, 116, H - 16);
    // Faint backlit emerald slit near top
    ctx.fillStyle = 'rgba(74, 222, 128, 0.38)';
    ctx.fillRect(x + 28, 30, 72, 6);
  }

  // Quarantine hazard stripe band
  const bandY = 148;
  const bandH = 22;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bandY, W, bandH);
  ctx.clip();
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, bandY, W, bandH);
  ctx.fillStyle = '#111817';
  for (let x = -bandH; x < W + bandH; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, bandY + bandH);
    ctx.lineTo(x + 14, bandY + bandH);
    ctx.lineTo(x + 28, bandY);
    ctx.lineTo(x + 14, bandY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  return makeTexture(canvas, 2, 1, anisotropy, true, true);
}

function buildRooftopPadTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 1024;
  const { canvas, ctx } = makeCanvas(S, S);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(512, 512);

  // Weathered rooftop concrete slab
  ctx.fillStyle = '#2d333d';
  ctx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, 512, 512);

  // Concrete expansion joint grid
  ctx.strokeStyle = 'rgba(14, 17, 23, 0.58)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 8; i++) {
    const p = (i * S) / 8;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, S);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(S, p);
    ctx.stroke();
  }

  // Mineral aggregate speckle
  for (let i = 0; i < 9500; i++) {
    const x = hash2(i, 1511) * S;
    const y = hash2(i, 1523) * S;
    ctx.fillStyle =
      hash2(i, 1531) > 0.48
        ? `rgba(118, 128, 144, ${(0.05 + hash2(i, 1543) * 0.08).toFixed(3)})`
        : `rgba(10, 12, 18, ${(0.08 + hash2(i, 1553) * 0.14).toFixed(3)})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Bold perimeter white/yellow safety frame
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.52)';
  ctx.lineWidth = 10;
  ctx.strokeRect(48, 48, S - 96, S - 96);

  // Bold painted yellow landing circle
  ctx.save();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.arc(S * 0.5, S * 0.5, 310, 0, Math.PI * 2);
  ctx.stroke();

  // Giant weathered helipad 'H'
  ctx.fillStyle = 'rgba(250, 204, 21, 0.88)';
  ctx.fillRect(S * 0.5 - 125, S * 0.5 - 155, 58, 310);
  ctx.fillRect(S * 0.5 + 67, S * 0.5 - 155, 58, 310);
  ctx.fillRect(S * 0.5 - 125, S * 0.5 - 29, 250, 58);

  // Slight dark chipped wear across paint
  for (let i = 0; i < 650; i++) {
    const px = 140 + hash2(i, 1601) * (S - 280);
    const py = 140 + hash2(i, 1607) * (S - 280);
    ctx.fillStyle = 'rgba(45, 51, 61, 0.55)';
    ctx.fillRect(px, py, 4 + hash2(i, 1613) * 14, 3 + hash2(i, 1619) * 8);
  }
  ctx.restore();

  // Subtle dark soot & scorch smudges (heaviest near NW helicopter wreck!)
  const smudges: Array<[number, number, number]> = [
    [160, 140, 240],
    [290, 210, 150],
    [760, 680, 170],
    [520, 480, 140],
  ];
  for (const [sx, sy, rad] of smudges) {
    const g = ctx.createRadialGradient(sx, sy, 10, sx, sy, rad);
    g.addColorStop(0, 'rgba(10, 10, 14, 0.55)');
    g.addColorStop(0.55, 'rgba(18, 16, 18, 0.22)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
    ctx.fill();

    const rg = rCtx.createRadialGradient(sx * 0.5, sy * 0.5, 4, sx * 0.5, sy * 0.5, rad * 0.5);
    rg.addColorStop(0, 'rgba(90, 90, 90, 0.7)');
    rg.addColorStop(1, 'rgba(200, 200, 200, 0)');
    rCtx.fillStyle = rg;
    rCtx.beginPath();
    rCtx.arc(sx * 0.5, sy * 0.5, rad * 0.5, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Cracks
  ctx.strokeStyle = 'rgba(12, 14, 18, 0.72)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 18; i++) {
    let cx = hash2(i, 1657) * S;
    let cy = hash2(i, 1663) * S;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (hash2(i * 11 + s, 1669) - 0.5) * 68;
      cy += (hash2(i * 17 + s, 1693) - 0.5) * 68;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  return {
    map: makeTexture(canvas, 1, 1, anisotropy, true, true),
    roughnessMap: makeTexture(rCanvas, 1, 1, anisotropy, false, true),
  };
}

function buildSkyscraperWindowTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.fillStyle = '#0f1422';
  ctx.fillRect(0, 0, W, H);
  for (let y = 16; y < H - 16; y += 22) {
    for (let x = 14; x < W - 14; x += 24) {
      const lit = hash2(x * 3, y * 7);
      if (lit > 0.76) {
        ctx.fillStyle = lit > 0.9 ? 'rgba(253, 224, 71, 0.72)' : 'rgba(186, 230, 253, 0.42)';
        ctx.fillRect(x, y, 12, 11);
      } else if (lit > 0.68) {
        ctx.fillStyle = 'rgba(248, 113, 113, 0.42)';
        ctx.fillRect(x, y, 12, 11);
      } else {
        ctx.fillStyle = 'rgba(20, 28, 44, 0.85)';
        ctx.fillRect(x, y, 12, 11);
      }
    }
  }
  return makeTexture(canvas, 1, 2, anisotropy, true, false);
}

function buildWeatherParticleTexture(): THREE.CanvasTexture {
  const S = 64;
  const { canvas, ctx } = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(S * 0.5, S * 0.5, 0, S * 0.5, S * 0.5, S * 0.48);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.42, 'rgba(255, 255, 255, 0.55)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class Environment3D implements ActionLightAllocator {
  private readonly scene: THREE.Scene;
  private readonly fog: THREE.FogExp2;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly playerHaloLight: THREE.PointLight;
  private readonly actionLights: THREE.PointLight[] = [];
  private actionLightCount = 0;

  // Dedicated subtle flickering lights for indoor/rooftop stages (don't steal action light pool!)
  private readonly hospitalStrobeRed: THREE.PointLight;
  private readonly hospitalStrobeGreen: THREE.PointLight;
  private readonly subwayCyanLightA: THREE.PointLight;
  private readonly subwayCyanLightB: THREE.PointLight;
  private readonly biolabGreenLight: THREE.PointLight;
  private readonly biolabRedLight: THREE.PointLight;
  private readonly rooftopFireLight: THREE.PointLight;

  private readonly highwayGroup = new THREE.Group();
  private readonly hospitalGroup = new THREE.Group();
  private readonly subwayGroup = new THREE.Group();
  private readonly biolabGroup = new THREE.Group();
  private readonly rooftopGroup = new THREE.Group();

  private readonly highwayRoadMesh: THREE.Mesh;
  private readonly highwayOuterMesh: THREE.Mesh;
  private readonly highwayOuterTex: THREE.CanvasTexture;
  private readonly highwayBays: HighwayBay[] = [];

  private readonly hospitalFloorMesh: THREE.Mesh;
  private readonly hospitalBackingMesh: THREE.Mesh;
  private readonly hospitalBays: HospitalBay[] = [];

  private readonly subwayFloorMesh: THREE.Mesh;
  private readonly subwayBackingMesh: THREE.Mesh;
  private readonly subwayBays: SubwayBay[] = [];

  private readonly biolabFloorMesh: THREE.Mesh;
  private readonly biolabBackingMesh: THREE.Mesh;
  private readonly biolabBays: BiolabBay[] = [];

  // Rooftop dynamic accents
  private readonly rooftopBeaconMats: THREE.MeshBasicMaterial[] = [];
  private readonly rooftopFireCones: THREE.Mesh[] = [];
  private readonly rooftopFireGlowMat: THREE.MeshBasicMaterial;

  // Atmospheric 3D weather particle field
  private readonly weatherPoints: THREE.Points;
  private readonly weatherGeo: THREE.BufferGeometry;
  private readonly weatherMat: THREE.PointsMaterial;
  private readonly weatherPositions: Float32Array;
  private readonly weatherSeeds: Float32Array;
  private lastWeatherTime = 0;

  private readonly isMobile: boolean;
  private quality: GraphicsQuality = 'high';

  private readonly geometriesToDispose: THREE.BufferGeometry[] = [];
  private readonly materialsToDispose: THREE.Material[] = [];
  private readonly texturesToDispose: THREE.Texture[] = [];

  private currentStage: StageId = 'highway';

  constructor(scene: THREE.Scene, webglRenderer: THREE.WebGLRenderer) {
    this.scene = scene;
    const maxAniso = Math.min(8, webglRenderer.capabilities.getMaxAnisotropy?.() || 4);

    // Fog
    this.fog = new THREE.FogExp2(STAGE_FOG_CONFIG.highway.color, STAGE_FOG_CONFIG.highway.density);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(STAGE_FOG_CONFIG.highway.color);

    // 1. Directional Moonlight with crisp ±28m shadow frustum following the camera
    this.moonLight = new THREE.DirectionalLight(
      STAGE_FOG_CONFIG.highway.moonColor,
      STAGE_FOG_CONFIG.highway.moonIntensity
    );
    this.isMobile =
      (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches)) ||
      (typeof navigator !== 'undefined' && /Android|Mobile/i.test(navigator.userAgent));
    const shadowSize = this.isMobile ? 1024 : 2048;
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.moonLight.shadow.camera.left = -28;
    this.moonLight.shadow.camera.right = 28;
    this.moonLight.shadow.camera.top = 28;
    this.moonLight.shadow.camera.bottom = -28;
    this.moonLight.shadow.camera.near = 2;
    this.moonLight.shadow.camera.far = 96;
    this.moonLight.shadow.bias = -0.00045;
    this.moonLight.shadow.normalBias = 0.04;
    this.moonLight.position.set(18, 36, 14);
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);

    // 2. Hemisphere Ambient
    this.hemiLight = new THREE.HemisphereLight(
      STAGE_FOG_CONFIG.highway.hemiSky,
      STAGE_FOG_CONFIG.highway.hemiGround,
      STAGE_FOG_CONFIG.highway.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    // 3. Survivor warm-white tactical halo PointLight
    this.playerHaloLight = new THREE.PointLight(0xffe8c6, 7.8, 19, 1.15);
    this.playerHaloLight.position.set(0, 3.2, 0);
    this.scene.add(this.playerHaloLight);

    // 4. Reusable pool of 6 dynamic action PointLights
    for (let i = 0; i < ACTION_LIGHT_POOL_SIZE; i++) {
      const pl = new THREE.PointLight(0xffffff, 0, 12, 1.2);
      pl.castShadow = false;
      this.actionLights.push(pl);
      this.scene.add(pl);
    }

    // 5. Dedicated subtle flickering lights for indoor & rooftop stages
    this.hospitalStrobeRed = new THREE.PointLight(0xef4444, 0, 15, 1.25);
    this.hospitalStrobeGreen = new THREE.PointLight(0x22c55e, 0, 14, 1.25);
    this.subwayCyanLightA = new THREE.PointLight(0x67e8f9, 0, 16, 1.25);
    this.subwayCyanLightB = new THREE.PointLight(0x38bdf8, 0, 16, 1.25);
    this.biolabGreenLight = new THREE.PointLight(0x4ade80, 0, 18, 1.2);
    this.biolabRedLight = new THREE.PointLight(0xef4444, 0, 15, 1.25);
    this.rooftopFireLight = new THREE.PointLight(0xf97316, 0, 22, 1.2);
    this.scene.add(this.hospitalStrobeRed);
    this.scene.add(this.hospitalStrobeGreen);
    this.scene.add(this.subwayCyanLightA);
    this.scene.add(this.subwayCyanLightB);
    this.scene.add(this.biolabGreenLight);
    this.scene.add(this.biolabRedLight);
    this.scene.add(this.rooftopFireLight);

    // Build shared textures
    const roadTex = buildHighwayRoadTexture(maxAniso);
    const outerTex = buildOuterWastelandTexture(maxAniso);
    const hospFloorTex = buildHospitalFloorTexture(maxAniso);
    const hospWallTex = buildHospitalWallTexture(maxAniso);
    const subwayFloorTex = buildSubwayFloorTexture(maxAniso);
    const subwayWallTex = buildSubwayWallTexture(maxAniso);
    const biolabFloorTex = buildBiolabFloorTexture(maxAniso);
    const biolabWallTex = buildBiolabWallTexture(maxAniso);
    const rooftopPadTex = buildRooftopPadTexture(maxAniso);
    const skylineWinTex = buildSkyscraperWindowTexture(maxAniso);
    const weatherTex = buildWeatherParticleTexture();
    const hazardTex = buildHazardStripeTexture(maxAniso);
    const glowDiscTex = buildGlowDiscTexture();
    const lightConeTex = buildLightConeTexture();

    this.highwayOuterTex = outerTex;
    this.texturesToDispose.push(
      roadTex.map,
      roadTex.roughnessMap,
      outerTex,
      hospFloorTex.map,
      hospFloorTex.roughnessMap,
      hospWallTex,
      subwayFloorTex.map,
      subwayFloorTex.roughnessMap,
      subwayWallTex,
      biolabFloorTex.map,
      biolabFloorTex.roughnessMap,
      biolabWallTex,
      rooftopPadTex.map,
      rooftopPadTex.roughnessMap,
      skylineWinTex,
      weatherTex,
      hazardTex,
      glowDiscTex,
      lightConeTex
    );

    // --- HIGHWAY STAGE ---
    const roadGeo = new THREE.PlaneGeometry(HIGHWAY_BAY_LENGTH * HIGHWAY_BAY_COUNT, HIGHWAY_ROAD_WIDTH);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex.map,
      roughnessMap: roadTex.roughnessMap,
      roughness: 0.9,
      metalness: 0.08,
    });
    this.highwayRoadMesh = new THREE.Mesh(roadGeo, roadMat);
    this.highwayRoadMesh.position.y = 0.0;
    this.highwayRoadMesh.receiveShadow = true;
    this.highwayGroup.add(this.highwayRoadMesh);
    this.geometriesToDispose.push(roadGeo);
    this.materialsToDispose.push(roadMat);

    const outerGeo = new THREE.PlaneGeometry(OUTER_GROUND_SIZE, OUTER_GROUND_SIZE);
    outerGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshStandardMaterial({
      map: outerTex,
      roughness: 0.96,
      metalness: 0.04,
    });
    this.highwayOuterMesh = new THREE.Mesh(outerGeo, outerMat);
    this.highwayOuterMesh.position.y = -0.02;
    this.highwayOuterMesh.receiveShadow = true;
    this.highwayGroup.add(this.highwayOuterMesh);
    this.geometriesToDispose.push(outerGeo);
    this.materialsToDispose.push(outerMat);

    this.buildHighwayBays(hazardTex, glowDiscTex, lightConeTex);
    this.scene.add(this.highwayGroup);

    // --- HOSPITAL STAGE ---
    const hospFloorGeo = new THREE.PlaneGeometry(
      HOSPITAL_BAY_LENGTH * HOSPITAL_BAY_COUNT,
      HOSPITAL_FLOOR_WIDTH
    );
    hospFloorGeo.rotateX(-Math.PI / 2);
    const hospFloorMat = new THREE.MeshStandardMaterial({
      map: hospFloorTex.map,
      roughnessMap: hospFloorTex.roughnessMap,
      roughness: 0.82,
      metalness: 0.12,
    });
    this.hospitalFloorMesh = new THREE.Mesh(hospFloorGeo, hospFloorMat);
    this.hospitalFloorMesh.position.y = 0.0;
    this.hospitalFloorMesh.receiveShadow = true;
    this.hospitalGroup.add(this.hospitalFloorMesh);
    this.geometriesToDispose.push(hospFloorGeo);
    this.materialsToDispose.push(hospFloorMat);

    const backingGeo = new THREE.PlaneGeometry(OUTER_GROUND_SIZE, OUTER_GROUND_SIZE);
    backingGeo.rotateX(-Math.PI / 2);
    const backingMat = new THREE.MeshBasicMaterial({ color: 0x050908 });
    this.hospitalBackingMesh = new THREE.Mesh(backingGeo, backingMat);
    this.hospitalBackingMesh.position.y = -0.06;
    this.hospitalGroup.add(this.hospitalBackingMesh);
    this.geometriesToDispose.push(backingGeo);
    this.materialsToDispose.push(backingMat);

    this.buildHospitalBays(hospWallTex, hazardTex, glowDiscTex);
    this.scene.add(this.hospitalGroup);

    // --- SUBWAY STAGE ---
    const subwayFloorGeo = new THREE.PlaneGeometry(
      SUBWAY_BAY_LENGTH * SUBWAY_BAY_COUNT,
      SUBWAY_FLOOR_WIDTH
    );
    subwayFloorGeo.rotateX(-Math.PI / 2);
    const subwayFloorMat = new THREE.MeshStandardMaterial({
      map: subwayFloorTex.map,
      roughnessMap: subwayFloorTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.14,
    });
    this.subwayFloorMesh = new THREE.Mesh(subwayFloorGeo, subwayFloorMat);
    this.subwayFloorMesh.position.y = 0.0;
    this.subwayFloorMesh.receiveShadow = true;
    this.subwayGroup.add(this.subwayFloorMesh);
    this.geometriesToDispose.push(subwayFloorGeo);
    this.materialsToDispose.push(subwayFloorMat);

    const subwayBackingGeo = new THREE.PlaneGeometry(OUTER_GROUND_SIZE, OUTER_GROUND_SIZE);
    subwayBackingGeo.rotateX(-Math.PI / 2);
    const subwayBackingMat = new THREE.MeshBasicMaterial({ color: 0x050a10 });
    this.subwayBackingMesh = new THREE.Mesh(subwayBackingGeo, subwayBackingMat);
    this.subwayBackingMesh.position.y = -0.06;
    this.subwayGroup.add(this.subwayBackingMesh);
    this.geometriesToDispose.push(subwayBackingGeo);
    this.materialsToDispose.push(subwayBackingMat);

    this.buildSubwayBays(subwayWallTex, glowDiscTex);
    this.scene.add(this.subwayGroup);

    // --- BIOLAB STAGE ---
    const biolabFloorGeo = new THREE.PlaneGeometry(
      BIOLAB_BAY_LENGTH * BIOLAB_BAY_COUNT,
      BIOLAB_FLOOR_WIDTH
    );
    biolabFloorGeo.rotateX(-Math.PI / 2);
    const biolabFloorMat = new THREE.MeshStandardMaterial({
      map: biolabFloorTex.map,
      roughnessMap: biolabFloorTex.roughnessMap,
      roughness: 0.72,
      metalness: 0.28,
    });
    this.biolabFloorMesh = new THREE.Mesh(biolabFloorGeo, biolabFloorMat);
    this.biolabFloorMesh.position.y = 0.0;
    this.biolabFloorMesh.receiveShadow = true;
    this.biolabGroup.add(this.biolabFloorMesh);
    this.geometriesToDispose.push(biolabFloorGeo);
    this.materialsToDispose.push(biolabFloorMat);

    const biolabBackingGeo = new THREE.PlaneGeometry(OUTER_GROUND_SIZE, OUTER_GROUND_SIZE);
    biolabBackingGeo.rotateX(-Math.PI / 2);
    const biolabBackingMat = new THREE.MeshBasicMaterial({ color: 0x040b09 });
    this.biolabBackingMesh = new THREE.Mesh(biolabBackingGeo, biolabBackingMat);
    this.biolabBackingMesh.position.y = -0.06;
    this.biolabGroup.add(this.biolabBackingMesh);
    this.geometriesToDispose.push(biolabBackingGeo);
    this.materialsToDispose.push(biolabBackingMat);

    this.buildBiolabBays(biolabWallTex, hazardTex, glowDiscTex);
    this.scene.add(this.biolabGroup);

    // --- ROOFTOP HELIPAD STAGE ---
    this.rooftopFireGlowMat = new THREE.MeshBasicMaterial({
      map: glowDiscTex,
      color: 0xf97316,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.materialsToDispose.push(this.rooftopFireGlowMat);
    this.buildRooftop(rooftopPadTex, skylineWinTex, hazardTex);
    this.scene.add(this.rooftopGroup);

    // --- ATMOSPHERIC 3D WEATHER PARTICLE FIELD ---
    this.weatherPositions = new Float32Array(WEATHER_COUNT * 3);
    this.weatherSeeds = new Float32Array(WEATHER_COUNT);
    for (let i = 0; i < WEATHER_COUNT; i++) {
      this.weatherPositions[i * 3] = (hash2(i, 1801) - 0.5) * WEATHER_SPAN_X;
      this.weatherPositions[i * 3 + 1] = 0.4 + hash2(i, 1811) * WEATHER_SPAN_Y;
      this.weatherPositions[i * 3 + 2] = (hash2(i, 1823) - 0.5) * WEATHER_SPAN_Z;
      this.weatherSeeds[i] = hash2(i, 1831) * Math.PI * 2;
    }
    this.weatherGeo = new THREE.BufferGeometry();
    this.weatherGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherMat = new THREE.PointsMaterial({
      map: weatherTex,
      color: WEATHER_STYLE.highway.color,
      size: WEATHER_STYLE.highway.size,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.weatherPoints = new THREE.Points(this.weatherGeo, this.weatherMat);
    this.weatherPoints.frustumCulled = false;
    this.scene.add(this.weatherPoints);
    this.geometriesToDispose.push(this.weatherGeo);
    this.materialsToDispose.push(this.weatherMat);

    this.setStage('highway');
  }

  private buildHighwayBays(
    hazardTex: THREE.CanvasTexture,
    glowDiscTex: THREE.CanvasTexture,
    lightConeTex: THREE.CanvasTexture
  ): void {
    // Shared geometries & materials for pooled highway architecture
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.18, 7.2, 6);
    const plinthGeo = new THREE.BoxGeometry(0.68, 0.55, 0.68);
    const armGeo = new THREE.BoxGeometry(0.16, 0.14, 2.6);
    const housingGeo = new THREE.BoxGeometry(0.56, 0.22, 1.05);
    const lampFaceGeo = new THREE.PlaneGeometry(0.46, 0.9);
    lampFaceGeo.rotateX(Math.PI / 2);

    const coneGeo = new THREE.ConeGeometry(4.2, 6.9, 24, 1, true);
    const poolGeo = new THREE.PlaneGeometry(11.6, 11.6);
    poolGeo.rotateX(-Math.PI / 2);

    const barrierGeo = new THREE.BoxGeometry(3.6, 0.95, 0.72);
    const barrierStripeGeo = new THREE.BoxGeometry(3.64, 0.24, 0.75);
    const pylonBaseGeo = new THREE.BoxGeometry(0.48, 0.08, 0.48);
    const pylonConeGeo = new THREE.ConeGeometry(0.2, 0.76, 6);
    const pylonCollarGeo = new THREE.CylinderGeometry(0.11, 0.145, 0.16, 6);

    const manholeGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.03, 12);
    const debrisGeo = new THREE.BoxGeometry(1, 0.16, 0.6);
    const ruinGeo = new THREE.BoxGeometry(1, 1, 1);

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x262d36,
      roughness: 0.55,
      metalness: 0.68,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x4b535d,
      roughness: 0.92,
      metalness: 0.05,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.8,
      metalness: 0.1,
    });
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0x7c2d12,
      emissiveIntensity: 0.5,
      roughness: 0.55,
      metalness: 0.05,
    });
    const pylonGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const manholeMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      roughness: 0.7,
      metalness: 0.78,
    });
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0x373f49,
      roughness: 0.9,
      metalness: 0.12,
    });
    const ruinMat = new THREE.MeshStandardMaterial({
      color: 0x141a24,
      roughness: 0.95,
      metalness: 0.06,
    });

    this.geometriesToDispose.push(
      poleGeo,
      plinthGeo,
      armGeo,
      housingGeo,
      lampFaceGeo,
      coneGeo,
      poolGeo,
      barrierGeo,
      barrierStripeGeo,
      pylonBaseGeo,
      pylonConeGeo,
      pylonCollarGeo,
      manholeGeo,
      debrisGeo,
      ruinGeo
    );
    this.materialsToDispose.push(
      steelMat,
      concreteMat,
      hazardMat,
      pylonMat,
      pylonGlowMat,
      manholeMat,
      debrisMat,
      ruinMat
    );

    for (let i = 0; i < HIGHWAY_BAY_COUNT; i++) {
      const group = new THREE.Group();
      const lampMaterials: THREE.MeshBasicMaterial[] = [];
      const coneMaterials: THREE.MeshBasicMaterial[] = [];
      const poolMaterials: THREE.MeshBasicMaterial[] = [];

      // Streetlights at z = -14.2 and z = +14.2
      for (const side of [-1, 1] as const) {
        const lampMat = new THREE.MeshBasicMaterial({ color: 0xffc66d });
        const coneMat = new THREE.MeshBasicMaterial({
          map: lightConeTex,
          color: 0xffb347,
          transparent: true,
          opacity: 0.14,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const poolMat = new THREE.MeshBasicMaterial({
          map: glowDiscTex,
          color: 0xffb857,
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        lampMaterials.push(lampMat);
        coneMaterials.push(coneMat);
        poolMaterials.push(poolMat);
        this.materialsToDispose.push(lampMat, coneMat, poolMat);

        const poleGroup = new THREE.Group();
        poleGroup.position.set(0, 0, side * 14.2);

        const plinth = new THREE.Mesh(plinthGeo, concreteMat);
        plinth.position.y = 0.275;
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        poleGroup.add(plinth);

        const pole = new THREE.Mesh(poleGeo, steelMat);
        pole.position.y = 3.85;
        pole.castShadow = true;
        poleGroup.add(pole);

        const inward = -side;
        const arm = new THREE.Mesh(armGeo, steelMat);
        arm.position.set(0, 7.38, inward * 1.2);
        arm.castShadow = true;
        poleGroup.add(arm);

        const housing = new THREE.Mesh(housingGeo, steelMat);
        housing.position.set(0, 7.28, inward * 2.35);
        poleGroup.add(housing);

        const lampFace = new THREE.Mesh(lampFaceGeo, lampMat);
        lampFace.position.set(0, 7.16, inward * 2.35);
        poleGroup.add(lampFace);

        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(0, 3.62, inward * 2.35);
        poleGroup.add(cone);

        const pool = new THREE.Mesh(poolGeo, poolMat);
        pool.position.set(0, 0.02, inward * 2.35);
        poleGroup.add(pool);

        group.add(poleGroup);
      }

      // Quarantine jersey barriers & caution pylons along both shoulders
      const pylonGroup = new THREE.Group();
      for (const side of [-1, 1] as const) {
        const zShoulder = side * 14.1;
        for (const offset of [-6.8, 6.8]) {
          const barrier = new THREE.Mesh(barrierGeo, concreteMat);
          barrier.position.set(offset, 0.475, zShoulder);
          barrier.castShadow = true;
          barrier.receiveShadow = true;
          pylonGroup.add(barrier);

          const stripe = new THREE.Mesh(barrierStripeGeo, hazardMat);
          stripe.position.set(offset, 0.72, zShoulder);
          pylonGroup.add(stripe);
        }

        for (const offset of [-9.4, -4.1, 4.2, 9.5]) {
          const pBase = new THREE.Mesh(pylonBaseGeo, steelMat);
          pBase.position.set(offset, 0.04, zShoulder - side * 0.75);
          pylonGroup.add(pBase);

          const pCone = new THREE.Mesh(pylonConeGeo, pylonMat);
          pCone.position.set(offset, 0.44, zShoulder - side * 0.75);
          pCone.castShadow = true;
          pylonGroup.add(pCone);

          const pCollar = new THREE.Mesh(pylonCollarGeo, pylonGlowMat);
          pCollar.position.set(offset, 0.52, zShoulder - side * 0.75);
          pylonGroup.add(pCollar);
        }
      }
      group.add(pylonGroup);

      // Flat road manhole & weathered debris slots (positioned deterministically per bayIndex)
      const debrisGroup = new THREE.Group();
      const manholeMesh = new THREE.Mesh(manholeGeo, manholeMat);
      manholeMesh.position.y = 0.015;
      manholeMesh.receiveShadow = true;
      debrisGroup.add(manholeMesh);

      const debrisSlots: THREE.Mesh[] = [];
      for (let d = 0; d < 4; d++) {
        const m = new THREE.Mesh(debrisGeo, debrisMat);
        m.receiveShadow = true;
        debrisGroup.add(m);
        debrisSlots.push(m);
      }
      group.add(debrisGroup);

      // Ruined background silhouettes beyond highway shoulders for deep atmospheric parallax
      const ruinsGroup = new THREE.Group();
      const ruinBlocks: THREE.Mesh[] = [];
      for (let r = 0; r < 6; r++) {
        const m = new THREE.Mesh(ruinGeo, ruinMat);
        ruinsGroup.add(m);
        ruinBlocks.push(m);
      }
      group.add(ruinsGroup);

      this.highwayGroup.add(group);
      this.highwayBays.push({
        group,
        bayIndex: Number.NaN,
        lampMaterials,
        coneMaterials,
        poolMaterials,
        pylonGroup,
        debrisGroup,
        ruinsGroup,
        manholeMesh,
        debrisSlots,
        ruinBlocks,
      });
    }
  }

  private configureHighwayBay(bay: HighwayBay, bayIndex: number): void {
    bay.bayIndex = bayIndex;
    bay.group.position.set(bayIndex * HIGHWAY_BAY_LENGTH, 0, 0);

    // Deterministic manhole position on the road
    const showManhole = hash2(bayIndex, 13) > 0.25;
    bay.manholeMesh.visible = showManhole;
    if (showManhole) {
      bay.manholeMesh.position.set(
        (hash2(bayIndex, 17) - 0.5) * 14,
        0.015,
        (hash2(bayIndex, 23) - 0.5) * 16
      );
    }

    // Scattered flat concrete/asphalt debris chunks
    for (let d = 0; d < bay.debrisSlots.length; d++) {
      const m = bay.debrisSlots[d];
      const active = hash2(bayIndex * 7 + d, 31) > 0.32;
      m.visible = active;
      if (active) {
        const sx = 0.4 + hash2(bayIndex, 41 + d * 5) * 0.9;
        const sz = 0.35 + hash2(bayIndex, 43 + d * 5) * 0.85;
        m.scale.set(sx, 0.5 + hash2(bayIndex, 47 + d) * 0.7, sz);
        m.position.set(
          (hash2(bayIndex, 53 + d * 3) - 0.5) * 19,
          0.04,
          (hash2(bayIndex, 59 + d * 3) > 0.5 ? 1 : -1) * (4.5 + hash2(bayIndex, 67 + d) * 8.2)
        );
        m.rotation.y = hash2(bayIndex, 71 + d) * Math.PI;
      }
    }

    // Ruined distant building hulks beyond shoulders
    for (let r = 0; r < bay.ruinBlocks.length; r++) {
      const m = bay.ruinBlocks[r];
      const side = r < 3 ? -1 : 1;
      const localIdx = r % 3;
      const h = 4.5 + hash2(bayIndex * 11 + r, 91) * 12;
      const w = 3.8 + hash2(bayIndex * 13 + r, 97) * 5.6;
      const d = 3.5 + hash2(bayIndex * 17 + r, 101) * 5.5;
      m.scale.set(w, h, d);
      m.position.set(
        -7.2 + localIdx * 7.2 + (hash2(bayIndex, 107 + r) - 0.5) * 2.5,
        h * 0.5 - 0.3,
        side * (23 + hash2(bayIndex, 113 + r) * 13)
      );
      m.visible = hash2(bayIndex * 5 + r, 127) > 0.14;
    }
  }

  private buildHospitalBays(
    wallTex: THREE.CanvasTexture,
    hazardTex: THREE.CanvasTexture,
    glowDiscTex: THREE.CanvasTexture
  ): void {
    const northWallGeo = new THREE.BoxGeometry(HOSPITAL_BAY_LENGTH, 3.25, 0.78);
    const southWallGeo = new THREE.BoxGeometry(HOSPITAL_BAY_LENGTH, 1.02, 0.8);
    const southCapGeo = new THREE.BoxGeometry(HOSPITAL_BAY_LENGTH + 0.04, 0.14, 0.92);
    const northCapGeo = new THREE.BoxGeometry(HOSPITAL_BAY_LENGTH + 0.04, 0.18, 0.92);
    const pillarNorthGeo = new THREE.BoxGeometry(0.76, 3.45, 0.62);
    const pillarSouthGeo = new THREE.BoxGeometry(0.78, 1.24, 0.68);
    const floorStripGeo = new THREE.PlaneGeometry(HOSPITAL_BAY_LENGTH, 0.68);
    floorStripGeo.rotateX(-Math.PI / 2);

    const pipeGeo = new THREE.CylinderGeometry(0.11, 0.11, HOSPITAL_BAY_LENGTH, 6);
    pipeGeo.rotateZ(Math.PI / 2);

    const strobeHousingGeo = new THREE.BoxGeometry(0.95, 0.28, 0.24);
    const strobeLensGeo = new THREE.BoxGeometry(0.76, 0.16, 0.14);
    const strobeWashGeo = new THREE.PlaneGeometry(5.2, 4.4);
    const southLightBarGeo = new THREE.BoxGeometry(1.1, 0.08, 0.12);

    // Gurney & cabinet props tucked tightly against wall edges (outside playable +-13.6m corridor)
    const gurneyFrameGeo = new THREE.BoxGeometry(2.05, 0.14, 0.62);
    const gurneyMattressGeo = new THREE.BoxGeometry(1.88, 0.18, 0.54);
    const gurneyLegGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.62, 6);
    const cabinetGeo = new THREE.BoxGeometry(1.15, 1.75, 0.56);
    const cabinetDoorGeo = new THREE.BoxGeometry(0.5, 1.55, 0.04);
    const southDebrisGeo = new THREE.BoxGeometry(1.5, 0.62, 0.55);

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.88,
      metalness: 0.08,
    });
    const southWallMat = new THREE.MeshStandardMaterial({
      color: 0x222c2e,
      roughness: 0.9,
      metalness: 0.08,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x101617,
      roughness: 0.82,
      metalness: 0.35,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x333f42,
      roughness: 0.85,
      metalness: 0.16,
    });
    const pipeMat = new THREE.MeshStandardMaterial({
      color: 0x4b555a,
      roughness: 0.5,
      metalness: 0.72,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.86,
      metalness: 0.08,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.45,
      metalness: 0.72,
    });
    const mattressMat = new THREE.MeshStandardMaterial({
      color: 0x8fa39b,
      roughness: 0.92,
      metalness: 0.02,
    });
    const cabinetMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d4c,
      roughness: 0.62,
      metalness: 0.42,
    });
    const strobeHousingMat = new THREE.MeshStandardMaterial({
      color: 0x161b1e,
      roughness: 0.6,
      metalness: 0.6,
    });

    this.geometriesToDispose.push(
      northWallGeo,
      southWallGeo,
      southCapGeo,
      northCapGeo,
      pillarNorthGeo,
      pillarSouthGeo,
      floorStripGeo,
      pipeGeo,
      strobeHousingGeo,
      strobeLensGeo,
      strobeWashGeo,
      southLightBarGeo,
      gurneyFrameGeo,
      gurneyMattressGeo,
      gurneyLegGeo,
      cabinetGeo,
      cabinetDoorGeo,
      southDebrisGeo
    );
    this.materialsToDispose.push(
      wallMat,
      southWallMat,
      capMat,
      pillarMat,
      pipeMat,
      hazardMat,
      steelMat,
      mattressMat,
      cabinetMat,
      strobeHousingMat
    );

    const northFaceZ = -HOSPITAL_WALL_Z;
    const southFaceZ = HOSPITAL_WALL_Z;

    for (let i = 0; i < HOSPITAL_BAY_COUNT; i++) {
      const group = new THREE.Group();

      // North full-height tiled concrete wall
      const nWall = new THREE.Mesh(northWallGeo, wallMat);
      nWall.position.set(0, 1.625, northFaceZ - 0.39);
      nWall.castShadow = true;
      nWall.receiveShadow = true;
      group.add(nWall);

      const nCap = new THREE.Mesh(northCapGeo, capMat);
      nCap.position.set(0, 3.3, northFaceZ - 0.39);
      group.add(nCap);

      const nPillar = new THREE.Mesh(pillarNorthGeo, pillarMat);
      nPillar.position.set(-HOSPITAL_BAY_LENGTH * 0.5, 1.725, northFaceZ - 0.08);
      nPillar.castShadow = true;
      nPillar.receiveShadow = true;
      group.add(nPillar);

      const nPipe = new THREE.Mesh(pipeGeo, pipeMat);
      nPipe.position.set(0, 2.86, northFaceZ + 0.14);
      group.add(nPipe);

      // South architectural cutaway wall (solid & thick, low enough to never hide players at +13.6m!)
      const sWall = new THREE.Mesh(southWallGeo, southWallMat);
      sWall.position.set(0, 0.51, southFaceZ + 0.4);
      sWall.castShadow = true;
      sWall.receiveShadow = true;
      group.add(sWall);

      const sCap = new THREE.Mesh(southCapGeo, capMat);
      sCap.position.set(0, 1.07, southFaceZ + 0.4);
      group.add(sCap);

      const sPillar = new THREE.Mesh(pillarSouthGeo, pillarMat);
      sPillar.position.set(-HOSPITAL_BAY_LENGTH * 0.5, 0.62, southFaceZ + 0.12);
      sPillar.castShadow = true;
      sPillar.receiveShadow = true;
      group.add(sPillar);

      // Subtle floor hazard warning strips right outside the [-13.6, +13.6] playable boundary
      const nStrip = new THREE.Mesh(floorStripGeo, hazardMat);
      nStrip.position.set(0, 0.012, -(HOSPITAL_CORRIDOR_HALF_Z + 0.4));
      nStrip.receiveShadow = true;
      group.add(nStrip);

      const sStrip = new THREE.Mesh(floorStripGeo, hazardMat);
      sStrip.position.set(0, 0.012, HOSPITAL_CORRIDOR_HALF_Z + 0.4);
      sStrip.receiveShadow = true;
      group.add(sStrip);

      // Emergency strobe box on north wall + subtle inner edge indicator bar on south wall
      const strobeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const strobeSouthMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const strobeGlowMat = new THREE.MeshBasicMaterial({
        map: glowDiscTex,
        color: 0xef4444,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.materialsToDispose.push(strobeMat, strobeSouthMat, strobeGlowMat);

      const sHousing = new THREE.Mesh(strobeHousingGeo, strobeHousingMat);
      sHousing.position.set(0, 2.48, northFaceZ + 0.12);
      group.add(sHousing);

      const sLens = new THREE.Mesh(strobeLensGeo, strobeMat);
      sLens.position.set(0, 2.48, northFaceZ + 0.22);
      group.add(sLens);

      // Floor light-wash pool beneath north emergency strobe
      const sWash = new THREE.Mesh(strobeWashGeo, strobeGlowMat);
      sWash.rotation.x = -Math.PI / 2;
      sWash.position.set(0, 0.018, northFaceZ + 2.2);
      group.add(sWash);

      // Low glowing bar on south cutaway inner edge
      const southBar = new THREE.Mesh(southLightBarGeo, strobeSouthMat);
      southBar.position.set(0, 0.88, southFaceZ - 0.02);
      group.add(southBar);

      // Overturned hospital gurney tucked tightly outside playable boundary (z ~ -14.08)
      const propNorthGurney = new THREE.Group();
      const gFrame = new THREE.Mesh(gurneyFrameGeo, steelMat);
      gFrame.position.y = 0.65;
      gFrame.castShadow = true;
      propNorthGurney.add(gFrame);
      const gMatt = new THREE.Mesh(gurneyMattressGeo, mattressMat);
      gMatt.position.y = 0.8;
      gMatt.castShadow = true;
      propNorthGurney.add(gMatt);
      for (const lx of [-0.78, 0.78]) {
        for (const lz of [-0.22, 0.22]) {
          const leg = new THREE.Mesh(gurneyLegGeo, steelMat);
          leg.position.set(lx, 0.31, lz);
          propNorthGurney.add(leg);
        }
      }
      propNorthGurney.position.set(-1.6, 0, northFaceZ + 0.35);
      propNorthGurney.rotation.x = 0.55; // tipped slightly against wall
      group.add(propNorthGurney);

      // Overturned medical filing cabinet tucked against north wall
      const propNorthCabinet = new THREE.Group();
      const cabBody = new THREE.Mesh(cabinetGeo, cabinetMat);
      cabBody.position.y = 0.875;
      cabBody.castShadow = true;
      cabBody.receiveShadow = true;
      propNorthCabinet.add(cabBody);
      for (const dx of [-0.27, 0.27]) {
        const door = new THREE.Mesh(cabinetDoorGeo, pillarMat);
        door.position.set(dx, 0.875, 0.29);
        propNorthCabinet.add(door);
      }
      propNorthCabinet.position.set(2.2, 0, northFaceZ + 0.28);
      group.add(propNorthCabinet);

      // Low overturned debris tucked outside south playable boundary
      const propSouthDebris = new THREE.Group();
      const sBox = new THREE.Mesh(southDebrisGeo, cabinetMat);
      sBox.position.y = 0.31;
      sBox.castShadow = true;
      propSouthDebris.add(sBox);
      propSouthDebris.position.set(1.2, 0, southFaceZ - 0.28);
      group.add(propSouthDebris);

      this.hospitalGroup.add(group);
      this.hospitalBays.push({
        group,
        bayIndex: Number.NaN,
        strobeMat,
        strobeGlowMat,
        strobeSouthMat,
        isGreen: i % 2 === 0,
        propNorthGurney,
        propNorthCabinet,
        propSouthDebris,
      });
    }
  }

  private configureHospitalBay(bay: HospitalBay, bayIndex: number): void {
    bay.bayIndex = bayIndex;
    bay.group.position.set(bayIndex * HOSPITAL_BAY_LENGTH, 0, 0);

    bay.isGreen = Math.abs(bayIndex) % 2 === 1;
    const baseHex = bay.isGreen ? 0x22c55e : 0xef4444;
    bay.strobeMat.color.setHex(baseHex);
    bay.strobeGlowMat.color.setHex(baseHex);
    bay.strobeSouthMat.color.setHex(baseHex);

    // Deterministic overturned props pressed tightly against wall edges
    bay.propNorthGurney.visible = hash2(bayIndex, 503) > 0.42;
    bay.propNorthGurney.position.x = (hash2(bayIndex, 509) - 0.5) * 3.0;
    bay.propNorthGurney.rotation.y = (hash2(bayIndex, 521) - 0.5) * 0.14;

    bay.propNorthCabinet.visible = hash2(bayIndex, 541) > 0.35;
    bay.propNorthCabinet.position.x = (hash2(bayIndex, 547) - 0.5) * 4.2;
    bay.propNorthCabinet.rotation.z = hash2(bayIndex, 557) > 0.72 ? 0.12 : 0;

    bay.propSouthDebris.visible = hash2(bayIndex, 563) > 0.58;
    bay.propSouthDebris.position.x = (hash2(bayIndex, 571) - 0.5) * 4.5;
    bay.propSouthDebris.rotation.y = (hash2(bayIndex, 577) - 0.5) * 0.16;
  }

  private buildSubwayBays(wallTex: THREE.CanvasTexture, glowDiscTex: THREE.CanvasTexture): void {
    const northWallGeo = new THREE.BoxGeometry(SUBWAY_BAY_LENGTH, 3.35, 0.8);
    const southWallGeo = new THREE.BoxGeometry(SUBWAY_BAY_LENGTH, 1.0, 0.8);
    const capGeo = new THREE.BoxGeometry(SUBWAY_BAY_LENGTH + 0.04, 0.16, 0.94);
    const ribNorthGeo = new THREE.BoxGeometry(0.84, 3.5, 0.72);
    const ribSouthGeo = new THREE.BoxGeometry(0.84, 1.22, 0.68);
    const beamLipGeo = new THREE.BoxGeometry(SUBWAY_BAY_LENGTH, 0.24, 0.55);

    const stripHousingGeo = new THREE.BoxGeometry(2.6, 0.16, 0.2);
    const stripTubeGeo = new THREE.BoxGeometry(2.35, 0.08, 0.12);
    const stripWashGeo = new THREE.PlaneGeometry(6.4, 5.2);
    const southStripGeo = new THREE.BoxGeometry(1.5, 0.08, 0.1);

    // Abandoned rusted subway car shell parked in north recessed alcove bays
    const carBodyGeo = new THREE.BoxGeometry(6.4, 2.35, 2.25);
    const carRoofGeo = new THREE.BoxGeometry(6.5, 0.24, 2.1);
    const carStripeGeo = new THREE.BoxGeometry(6.44, 0.28, 2.29);
    const carWindowGeo = new THREE.BoxGeometry(0.88, 0.62, 0.08);
    const carWheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.26, 8);
    carWheelGeo.rotateX(Math.PI / 2);

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.88,
      metalness: 0.1,
    });
    const southWallMat = new THREE.MeshStandardMaterial({
      color: 0x1e2833,
      roughness: 0.92,
      metalness: 0.08,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x0d131a,
      roughness: 0.85,
      metalness: 0.32,
    });
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x2d3a47,
      roughness: 0.86,
      metalness: 0.2,
    });
    const carRustMat = new THREE.MeshStandardMaterial({
      color: 0x4b3b34,
      roughness: 0.88,
      metalness: 0.42,
    });
    const carRoofMat = new THREE.MeshStandardMaterial({
      color: 0x2c353d,
      roughness: 0.78,
      metalness: 0.52,
    });
    const carStripeMat = new THREE.MeshStandardMaterial({
      color: 0x0e7490,
      roughness: 0.65,
      metalness: 0.2,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x141a22,
      roughness: 0.6,
      metalness: 0.7,
    });

    this.geometriesToDispose.push(
      northWallGeo,
      southWallGeo,
      capGeo,
      ribNorthGeo,
      ribSouthGeo,
      beamLipGeo,
      stripHousingGeo,
      stripTubeGeo,
      stripWashGeo,
      southStripGeo,
      carBodyGeo,
      carRoofGeo,
      carStripeGeo,
      carWindowGeo,
      carWheelGeo
    );
    this.materialsToDispose.push(
      wallMat,
      southWallMat,
      capMat,
      ribMat,
      carRustMat,
      carRoofMat,
      carStripeMat,
      darkMetalMat
    );

    const northFaceZ = -SUBWAY_WALL_Z;
    const southFaceZ = SUBWAY_WALL_Z;

    for (let i = 0; i < SUBWAY_BAY_COUNT; i++) {
      const group = new THREE.Group();

      // North tunnel wall (moves back behind alcove when abandoned car shell is active)
      const solidNorthWall = new THREE.Mesh(northWallGeo, wallMat);
      solidNorthWall.position.set(0, 1.675, northFaceZ - 0.4);
      solidNorthWall.castShadow = true;
      solidNorthWall.receiveShadow = true;
      group.add(solidNorthWall);

      const alcoveBackWall = new THREE.Mesh(northWallGeo, southWallMat);
      alcoveBackWall.position.set(0, 1.675, northFaceZ - 3.6);
      alcoveBackWall.receiveShadow = true;
      group.add(alcoveBackWall);

      const nCap = new THREE.Mesh(capGeo, capMat);
      nCap.position.set(0, 3.38, northFaceZ - 0.4);
      group.add(nCap);

      const nBeam = new THREE.Mesh(beamLipGeo, ribMat);
      nBeam.position.set(0, 3.22, northFaceZ + 0.14);
      group.add(nBeam);

      const nRib = new THREE.Mesh(ribNorthGeo, ribMat);
      nRib.position.set(-SUBWAY_BAY_LENGTH * 0.5, 1.75, northFaceZ - 0.08);
      nRib.castShadow = true;
      nRib.receiveShadow = true;
      group.add(nRib);

      // South cutaway tunnel parapet (low profile so players at +11.8m are never hidden!)
      const sWall = new THREE.Mesh(southWallGeo, southWallMat);
      sWall.position.set(0, 0.5, southFaceZ + 0.4);
      sWall.castShadow = true;
      sWall.receiveShadow = true;
      group.add(sWall);

      const sCap = new THREE.Mesh(capGeo, capMat);
      sCap.position.set(0, 1.04, southFaceZ + 0.4);
      group.add(sCap);

      const sRib = new THREE.Mesh(ribSouthGeo, ribMat);
      sRib.position.set(-SUBWAY_BAY_LENGTH * 0.5, 0.61, southFaceZ + 0.12);
      sRib.castShadow = true;
      sRib.receiveShadow = true;
      group.add(sRib);

      // Cold cyan/ice-blue fluorescent tunnel strip lights
      const stripMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
      const southStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const stripGlowMat = new THREE.MeshBasicMaterial({
        map: glowDiscTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const carWindowMat = new THREE.MeshBasicMaterial({ color: 0x1c2530 });
      this.materialsToDispose.push(stripMat, southStripMat, stripGlowMat, carWindowMat);

      const sHousing = new THREE.Mesh(stripHousingGeo, darkMetalMat);
      sHousing.position.set(0, 2.74, northFaceZ + 0.16);
      group.add(sHousing);

      const sTube = new THREE.Mesh(stripTubeGeo, stripMat);
      sTube.position.set(0, 2.72, northFaceZ + 0.25);
      group.add(sTube);

      const sWash = new THREE.Mesh(stripWashGeo, stripGlowMat);
      sWash.rotation.x = -Math.PI / 2;
      sWash.position.set(0, 0.018, northFaceZ + 2.6);
      group.add(sWash);

      const southBar = new THREE.Mesh(southStripGeo, southStripMat);
      southBar.position.set(0, 0.86, southFaceZ - 0.02);
      group.add(southBar);

      // Rusted abandoned subway car shell sitting outside playable corridor inside north siding alcove
      const carGroup = new THREE.Group();
      const body = new THREE.Mesh(carBodyGeo, carRustMat);
      body.position.y = 1.48;
      body.castShadow = true;
      body.receiveShadow = true;
      carGroup.add(body);
      const roof = new THREE.Mesh(carRoofGeo, carRoofMat);
      roof.position.y = 2.72;
      carGroup.add(roof);
      const stripe = new THREE.Mesh(carStripeGeo, carStripeMat);
      stripe.position.y = 1.1;
      carGroup.add(stripe);
      for (const wx of [-2.1, -0.7, 0.7, 2.1]) {
        const win = new THREE.Mesh(carWindowGeo, carWindowMat);
        win.position.set(wx, 1.78, 1.14);
        carGroup.add(win);
      }
      for (const wx of [-2.0, -1.1, 1.1, 2.0]) {
        const wheel = new THREE.Mesh(carWheelGeo, darkMetalMat);
        wheel.position.set(wx, 0.32, 0.96);
        carGroup.add(wheel);
      }
      carGroup.position.set(0, 0, northFaceZ - 1.75);
      group.add(carGroup);

      this.subwayGroup.add(group);
      this.subwayBays.push({
        group,
        bayIndex: Number.NaN,
        solidNorthWall,
        alcoveBackWall,
        carGroup,
        carWindowMat,
        stripMat,
        stripGlowMat,
        southStripMat,
      });
    }
  }

  private configureSubwayBay(bay: SubwayBay, bayIndex: number): void {
    bay.bayIndex = bayIndex;
    bay.group.position.set(bayIndex * SUBWAY_BAY_LENGTH, 0, 0);

    const hasCar = hash2(bayIndex, 1301) > 0.56;
    bay.carGroup.visible = hasCar;
    bay.solidNorthWall.visible = !hasCar;
    bay.alcoveBackWall.visible = hasCar;
    if (hasCar) {
      bay.carGroup.rotation.z = (hash2(bayIndex, 1307) - 0.5) * 0.04;
      const litCar = hash2(bayIndex, 1319) > 0.65;
      bay.carWindowMat.color.setHex(litCar ? 0x6b4f2a : 0x111923);
    }
  }

  private buildBiolabBays(
    wallTex: THREE.CanvasTexture,
    hazardTex: THREE.CanvasTexture,
    glowDiscTex: THREE.CanvasTexture
  ): void {
    const northWallGeo = new THREE.BoxGeometry(BIOLAB_BAY_LENGTH, 3.45, 0.82);
    const southWallGeo = new THREE.BoxGeometry(BIOLAB_BAY_LENGTH, 1.05, 0.82);
    const capGeo = new THREE.BoxGeometry(BIOLAB_BAY_LENGTH + 0.04, 0.16, 0.98);
    const pillarNorthGeo = new THREE.BoxGeometry(0.82, 3.6, 0.72);
    const pillarSouthGeo = new THREE.BoxGeometry(0.82, 1.24, 0.68);
    const floorStripGeo = new THREE.PlaneGeometry(BIOLAB_BAY_LENGTH, 0.68);
    floorStripGeo.rotateX(-Math.PI / 2);

    const coolantPipeGeo = new THREE.CylinderGeometry(0.14, 0.14, BIOLAB_BAY_LENGTH, 8);
    coolantPipeGeo.rotateZ(Math.PI / 2);

    // Cylindrical glass bio-vat nestled cleanly outside playable [-16.8, +16.8] corridor
    const vatBaseGeo = new THREE.CylinderGeometry(0.56, 0.62, 0.42, 14);
    const vatCapGeo = new THREE.CylinderGeometry(0.6, 0.56, 0.34, 14);
    const vatGlassGeo = new THREE.CylinderGeometry(0.5, 0.5, 2.15, 16);
    const vatCoreGeo = new THREE.CylinderGeometry(0.32, 0.32, 1.92, 12);
    const vatWashGeo = new THREE.PlaneGeometry(6.2, 5.2);

    const beaconBaseGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.18, 10);
    const beaconDomeGeo = new THREE.SphereGeometry(0.16, 10, 8);
    const southBeaconBarGeo = new THREE.BoxGeometry(1.1, 0.09, 0.12);

    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.74,
      metalness: 0.34,
    });
    const southWallMat = new THREE.MeshStandardMaterial({
      color: 0x1b2725,
      roughness: 0.78,
      metalness: 0.32,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x0d1514,
      roughness: 0.72,
      metalness: 0.48,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x2c3b38,
      roughness: 0.68,
      metalness: 0.45,
    });
    const pipeMat = new THREE.MeshStandardMaterial({
      color: 0x166534,
      emissive: 0x14532d,
      emissiveIntensity: 0.42,
      roughness: 0.42,
      metalness: 0.6,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.85,
      metalness: 0.1,
    });
    const vatGlassMat = new THREE.MeshStandardMaterial({
      color: 0x86efac,
      transparent: true,
      opacity: 0.26,
      roughness: 0.18,
      metalness: 0.15,
      depthWrite: false,
    });

    this.geometriesToDispose.push(
      northWallGeo,
      southWallGeo,
      capGeo,
      pillarNorthGeo,
      pillarSouthGeo,
      floorStripGeo,
      coolantPipeGeo,
      vatBaseGeo,
      vatCapGeo,
      vatGlassGeo,
      vatCoreGeo,
      vatWashGeo,
      beaconBaseGeo,
      beaconDomeGeo,
      southBeaconBarGeo
    );
    this.materialsToDispose.push(
      wallMat,
      southWallMat,
      capMat,
      pillarMat,
      pipeMat,
      hazardMat,
      vatGlassMat
    );

    const northFaceZ = -BIOLAB_WALL_Z;
    const southFaceZ = BIOLAB_WALL_Z;

    for (let i = 0; i < BIOLAB_BAY_COUNT; i++) {
      const group = new THREE.Group();

      // North containment bulkhead wall
      const nWall = new THREE.Mesh(northWallGeo, wallMat);
      nWall.position.set(0, 1.725, northFaceZ - 0.41);
      nWall.castShadow = true;
      nWall.receiveShadow = true;
      group.add(nWall);

      const nCap = new THREE.Mesh(capGeo, capMat);
      nCap.position.set(0, 3.48, northFaceZ - 0.41);
      group.add(nCap);

      const nPillar = new THREE.Mesh(pillarNorthGeo, pillarMat);
      nPillar.position.set(-BIOLAB_BAY_LENGTH * 0.5, 1.8, northFaceZ - 0.08);
      nPillar.castShadow = true;
      nPillar.receiveShadow = true;
      group.add(nPillar);

      const nPipe = new THREE.Mesh(coolantPipeGeo, pipeMat);
      nPipe.position.set(0, 3.05, northFaceZ + 0.18);
      group.add(nPipe);

      // South cutaway containment parapet (low so players hugging +16.8m stay visible!)
      const sWall = new THREE.Mesh(southWallGeo, southWallMat);
      sWall.position.set(0, 0.525, southFaceZ + 0.41);
      sWall.castShadow = true;
      sWall.receiveShadow = true;
      group.add(sWall);

      const sCap = new THREE.Mesh(capGeo, capMat);
      sCap.position.set(0, 1.09, southFaceZ + 0.41);
      group.add(sCap);

      const sPillar = new THREE.Mesh(pillarSouthGeo, pillarMat);
      sPillar.position.set(-BIOLAB_BAY_LENGTH * 0.5, 0.62, southFaceZ + 0.12);
      sPillar.castShadow = true;
      sPillar.receiveShadow = true;
      group.add(sPillar);

      // Perimeter hazard warning floor strips right outside playable [-16.8, +16.8]
      const nStrip = new THREE.Mesh(floorStripGeo, hazardMat);
      nStrip.position.set(0, 0.012, -(BIOLAB_CORRIDOR_HALF_Z + 0.4));
      nStrip.receiveShadow = true;
      group.add(nStrip);

      const sStrip = new THREE.Mesh(floorStripGeo, hazardMat);
      sStrip.position.set(0, 0.012, BIOLAB_CORRIDOR_HALF_Z + 0.4);
      sStrip.receiveShadow = true;
      group.add(sStrip);

      // Per-bay pulsing emissive materials for bio-vat & crimson lockdown beacon
      const vatCoreMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const vatGlowMat = new THREE.MeshBasicMaterial({
        map: glowDiscTex,
        color: 0x22c55e,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const beaconSouthMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      this.materialsToDispose.push(vatCoreMat, vatGlowMat, beaconMat, beaconSouthMat);

      // Glowing glass cylindrical bio-vat centered at z = -17.35 (strictly clear of -16.8 playable edge!)
      const vatGroup = new THREE.Group();
      const vBase = new THREE.Mesh(vatBaseGeo, capMat);
      vBase.position.y = 0.21;
      vBase.castShadow = true;
      vatGroup.add(vBase);

      const vCore = new THREE.Mesh(vatCoreGeo, vatCoreMat);
      vCore.position.y = 1.42;
      vatGroup.add(vCore);

      const vGlass = new THREE.Mesh(vatGlassGeo, vatGlassMat);
      vGlass.position.y = 1.42;
      vatGroup.add(vGlass);

      const vCap = new THREE.Mesh(vatCapGeo, capMat);
      vCap.position.y = 2.62;
      vatGroup.add(vCap);

      const vWash = new THREE.Mesh(vatWashGeo, vatGlowMat);
      vWash.rotation.x = -Math.PI / 2;
      vWash.position.set(0, 0.018, 2.2);
      vatGroup.add(vWash);

      vatGroup.position.set(0, 0, northFaceZ + 0.14);
      group.add(vatGroup);

      // Pulsing crimson lockdown emergency beacon atop north pillar + low south indicator bar
      const bBase = new THREE.Mesh(beaconBaseGeo, capMat);
      bBase.position.set(-BIOLAB_BAY_LENGTH * 0.5, 3.68, northFaceZ + 0.06);
      group.add(bBase);
      const bDome = new THREE.Mesh(beaconDomeGeo, beaconMat);
      bDome.position.set(-BIOLAB_BAY_LENGTH * 0.5, 3.82, northFaceZ + 0.06);
      group.add(bDome);

      const southBar = new THREE.Mesh(southBeaconBarGeo, beaconSouthMat);
      southBar.position.set(0, 0.88, southFaceZ - 0.02);
      group.add(southBar);

      this.biolabGroup.add(group);
      this.biolabBays.push({
        group,
        bayIndex: Number.NaN,
        vatCoreMat,
        vatGlowMat,
        beaconMat,
        beaconSouthMat,
        vatGroup,
      });
    }
  }

  private configureBiolabBay(bay: BiolabBay, bayIndex: number): void {
    bay.bayIndex = bayIndex;
    bay.group.position.set(bayIndex * BIOLAB_BAY_LENGTH, 0, 0);
    bay.vatGroup.visible = hash2(bayIndex, 1409) > 0.22;
    bay.vatGroup.position.x = (hash2(bayIndex, 1423) - 0.5) * 2.4;
  }

  private buildRooftop(
    padTex: { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture },
    skylineWinTex: THREE.CanvasTexture,
    hazardTex: THREE.CanvasTexture
  ): void {
    const padW = ROOFTOP_RAIL_X * 2;
    const padD = ROOFTOP_RAIL_Z * 2;

    // Helipad concrete deck
    const deckGeo = new THREE.PlaneGeometry(padW, padD);
    deckGeo.rotateX(-Math.PI / 2);
    const deckMat = new THREE.MeshStandardMaterial({
      map: padTex.map,
      roughnessMap: padTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.08,
    });
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.receiveShadow = true;
    this.rooftopGroup.add(deckMesh);

    // Building core dropping down into twilight abyss
    const towerGeo = new THREE.BoxGeometry(padW + 0.6, 22, padD + 0.6);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x161b26,
      roughness: 0.9,
      metalness: 0.14,
    });
    const towerMesh = new THREE.Mesh(towerGeo, towerMat);
    towerMesh.position.y = -11.02;
    towerMesh.receiveShadow = true;
    this.rooftopGroup.add(towerMesh);

    // Perimeter concrete parapets (south side low cutaway so camera never obscures player!)
    const parapetH_Full = 0.95;
    const parapetH_South = 0.42;
    const parapetThick = 0.64;

    const northParGeo = new THREE.BoxGeometry(padW + parapetThick * 2, parapetH_Full, parapetThick);
    const sideParGeo = new THREE.BoxGeometry(parapetThick, parapetH_Full, padD);
    const southParGeo = new THREE.BoxGeometry(padW + parapetThick * 2, parapetH_South, parapetThick);
    const hazardMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.82,
      metalness: 0.1,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x3b424f,
      roughness: 0.88,
      metalness: 0.1,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.45,
      metalness: 0.72,
    });

    const nPar = new THREE.Mesh(northParGeo, concreteMat);
    nPar.position.set(0, parapetH_Full * 0.5, -ROOFTOP_RAIL_Z - parapetThick * 0.5);
    nPar.castShadow = true;
    nPar.receiveShadow = true;
    this.rooftopGroup.add(nPar);

    const sPar = new THREE.Mesh(southParGeo, concreteMat);
    sPar.position.set(0, parapetH_South * 0.5, ROOFTOP_RAIL_Z + parapetThick * 0.5);
    sPar.receiveShadow = true;
    this.rooftopGroup.add(sPar);

    const wPar = new THREE.Mesh(sideParGeo, concreteMat);
    wPar.position.set(-ROOFTOP_RAIL_X - parapetThick * 0.5, parapetH_Full * 0.5, 0);
    wPar.castShadow = true;
    wPar.receiveShadow = true;
    this.rooftopGroup.add(wPar);

    const ePar = new THREE.Mesh(sideParGeo, concreteMat);
    ePar.position.set(ROOFTOP_RAIL_X + parapetThick * 0.5, parapetH_Full * 0.5, 0);
    ePar.castShadow = true;
    ePar.receiveShadow = true;
    this.rooftopGroup.add(ePar);

    // Hazard warning trim strips along north/south edges
    const trimLongGeo = new THREE.BoxGeometry(padW, 0.12, 0.18);
    const nTrim = new THREE.Mesh(trimLongGeo, hazardMat);
    nTrim.position.set(0, 0.06, -ROOFTOP_RAIL_Z + 0.06);
    this.rooftopGroup.add(nTrim);
    const sTrim = new THREE.Mesh(trimLongGeo, hazardMat);
    sTrim.position.set(0, 0.06, ROOFTOP_RAIL_Z - 0.06);
    this.rooftopGroup.add(sTrim);

    // Steel top safety rail & posts along north, west, east
    const nRailBarGeo = new THREE.BoxGeometry(padW + 0.4, 0.09, 0.09);
    const nRailBar = new THREE.Mesh(nRailBarGeo, railMat);
    nRailBar.position.set(0, 1.48, -ROOFTOP_RAIL_Z - 0.3);
    this.rooftopGroup.add(nRailBar);

    const sideRailBarGeo = new THREE.BoxGeometry(0.09, 0.09, padD + 0.4);
    for (const sx of [-1, 1] as const) {
      const bar = new THREE.Mesh(sideRailBarGeo, railMat);
      bar.position.set(sx * (ROOFTOP_RAIL_X + 0.3), 1.48, 0);
      this.rooftopGroup.add(bar);
    }

    const postGeo = new THREE.BoxGeometry(0.11, 0.62, 0.11);
    for (let x = -20; x <= 20; x += 5) {
      const post = new THREE.Mesh(postGeo, railMat);
      post.position.set(x, 1.2, -ROOFTOP_RAIL_Z - 0.3);
      this.rooftopGroup.add(post);
    }
    for (let z = -15; z <= 15; z += 5) {
      for (const sx of [-1, 1] as const) {
        const post = new THREE.Mesh(postGeo, railMat);
        post.position.set(sx * (ROOFTOP_RAIL_X + 0.3), 1.2, z);
        this.rooftopGroup.add(post);
      }
    }

    // 4 Blinking Crimson Aviation Corner Beacons
    const beaconPedGeo = new THREE.CylinderGeometry(0.24, 0.32, 0.65, 8);
    const beaconOrbGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const corners: Array<[number, number]> = [
      [-ROOFTOP_RAIL_X + 0.35, -ROOFTOP_RAIL_Z + 0.35],
      [ROOFTOP_RAIL_X - 0.35, -ROOFTOP_RAIL_Z + 0.35],
      [-ROOFTOP_RAIL_X + 0.35, ROOFTOP_RAIL_Z - 0.35],
      [ROOFTOP_RAIL_X - 0.35, ROOFTOP_RAIL_Z - 0.35],
    ];
    for (const [cx, cz] of corners) {
      const ped = new THREE.Mesh(beaconPedGeo, concreteMat);
      ped.position.set(cx, 0.325, cz);
      ped.castShadow = true;
      this.rooftopGroup.add(ped);

      const bMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      this.rooftopBeaconMats.push(bMat);
      this.materialsToDispose.push(bMat);

      const orb = new THREE.Mesh(beaconOrbGeo, bMat);
      orb.position.set(cx, 0.82, cz);
      this.rooftopGroup.add(orb);
    }

    // Downed burning helicopter wreckage perched on north-west outrigger slab outside playable rail
    const wreckMat = new THREE.MeshStandardMaterial({
      color: 0x1f242b,
      roughness: 0.78,
      metalness: 0.55,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x384659,
      roughness: 0.25,
      metalness: 0.65,
    });
    const heliGroup = new THREE.Group();
    const hullGeo = new THREE.BoxGeometry(5.6, 2.0, 2.2);
    const noseGeo = new THREE.BoxGeometry(2.0, 1.4, 1.9);
    const tailGeo = new THREE.BoxGeometry(5.2, 0.65, 0.65);
    const finGeo = new THREE.BoxGeometry(0.95, 1.8, 0.28);
    const mastGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.0, 6);
    const bladeGeo = new THREE.BoxGeometry(9.6, 0.1, 0.36);

    const ledgeGeo = new THREE.BoxGeometry(14, 1.6, 7);
    const ledge = new THREE.Mesh(ledgeGeo, concreteMat);
    ledge.position.set(-12, -0.8, -ROOFTOP_RAIL_Z - 4.1);
    this.rooftopGroup.add(ledge);

    const hull = new THREE.Mesh(hullGeo, wreckMat);
    hull.position.set(0, 1.0, 0);
    hull.castShadow = true;
    heliGroup.add(hull);
    const nose = new THREE.Mesh(noseGeo, canopyMat);
    nose.position.set(3.4, 0.8, 0);
    heliGroup.add(nose);
    const tail = new THREE.Mesh(tailGeo, wreckMat);
    tail.position.set(-5.0, 1.25, 0);
    tail.rotation.z = -0.14;
    heliGroup.add(tail);
    const fin = new THREE.Mesh(finGeo, wreckMat);
    fin.position.set(-7.2, 2.0, 0);
    heliGroup.add(fin);
    const mast = new THREE.Mesh(mastGeo, railMat);
    mast.position.set(0.2, 2.35, 0);
    heliGroup.add(mast);
    const bladeA = new THREE.Mesh(bladeGeo, wreckMat);
    bladeA.position.set(0.2, 2.8, 0);
    bladeA.rotation.y = 0.45;
    bladeA.rotation.z = 0.12;
    heliGroup.add(bladeA);
    const bladeB = new THREE.Mesh(bladeGeo, wreckMat);
    bladeB.position.set(0.2, 2.8, 0);
    bladeB.rotation.y = 0.45 + Math.PI / 2;
    bladeB.rotation.x = -0.16;
    heliGroup.add(bladeB);

    // Flickering fire cones over downed helicopter
    const fireConeGeo = new THREE.ConeGeometry(1.1, 3.2, 8);
    const fireOffsets: Array<[number, number, number, number]> = [
      [0.8, 2.2, 0.0, 0xf97316],
      [-0.4, 2.0, 0.5, 0xfacc15],
      [1.8, 1.9, -0.4, 0xef4444],
      [-1.5, 1.7, 0.2, 0xfb923c],
    ];
    for (const [fx, fy, fz, fHex] of fireOffsets) {
      const fMat = new THREE.MeshBasicMaterial({
        color: fHex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.materialsToDispose.push(fMat);
      const cone = new THREE.Mesh(fireConeGeo, fMat);
      cone.position.set(fx, fy, fz);
      heliGroup.add(cone);
      this.rooftopFireCones.push(cone);
    }

    const fireGlowGeo = new THREE.PlaneGeometry(14, 14);
    fireGlowGeo.rotateX(-Math.PI / 2);
    const fireGlow = new THREE.Mesh(fireGlowGeo, this.rooftopFireGlowMat);
    fireGlow.position.set(0.6, 0.12, 3.2);
    heliGroup.add(fireGlow);

    heliGroup.position.set(-12, 0, -ROOFTOP_RAIL_Z - 3.6);
    heliGroup.rotation.y = 0.28;
    heliGroup.rotation.z = -0.14;
    this.rooftopGroup.add(heliGroup);

    // Distant night skyline skyscrapers with lit windows framing the abyss
    const skyGeo = new THREE.BoxGeometry(1, 1, 1);
    const skyMat = new THREE.MeshStandardMaterial({
      color: 0x161c2e,
      emissive: 0x0b1224,
      emissiveMap: skylineWinTex,
      emissiveIntensity: 0.85,
      map: skylineWinTex,
      roughness: 0.85,
      metalness: 0.2,
    });
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2 + (hash2(i, 1901) - 0.5) * 0.12;
      const dist = 42 + hash2(i, 1913) * 26;
      const w = 6 + hash2(i, 1931) * 9;
      const d = 6 + hash2(i, 1933) * 9;
      const h = 24 + hash2(i, 1949) * 34;
      const b = new THREE.Mesh(skyGeo, skyMat);
      b.scale.set(w, h, d);
      b.position.set(Math.cos(angle) * dist, h * 0.5 - 28, Math.sin(angle) * dist);
      this.rooftopGroup.add(b);
    }

    this.geometriesToDispose.push(
      deckGeo,
      towerGeo,
      northParGeo,
      sideParGeo,
      southParGeo,
      trimLongGeo,
      nRailBarGeo,
      sideRailBarGeo,
      postGeo,
      beaconPedGeo,
      beaconOrbGeo,
      hullGeo,
      noseGeo,
      tailGeo,
      finGeo,
      mastGeo,
      bladeGeo,
      ledgeGeo,
      fireConeGeo,
      fireGlowGeo,
      skyGeo
    );
    this.materialsToDispose.push(
      deckMat,
      towerMat,
      hazardMat,
      concreteMat,
      railMat,
      wreckMat,
      canopyMat,
      skyMat
    );
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    if (quality === 'low') {
      this.moonLight.castShadow = false;
      this.weatherPoints.visible = false;
      return;
    }

    this.moonLight.castShadow = true;
    const targetSize = quality === 'high' ? (this.isMobile ? 1024 : 2048) : 1024;
    if (this.moonLight.shadow.mapSize.x !== targetSize) {
      this.moonLight.shadow.mapSize.set(targetSize, targetSize);
      this.moonLight.shadow.map?.dispose();
      this.moonLight.shadow.map = null;
    }

    this.weatherPoints.visible = true;
    this.weatherGeo.setDrawRange(0, quality === 'high' ? WEATHER_COUNT : Math.floor(WEATHER_COUNT * 0.5));
  }

  public setStage(stageId: StageId): void {
    this.currentStage = stageId;
    this.highwayGroup.visible = stageId === 'highway';
    this.hospitalGroup.visible = stageId === 'hospital';
    this.subwayGroup.visible = stageId === 'subway';
    this.biolabGroup.visible = stageId === 'biolab';
    this.rooftopGroup.visible = stageId === 'rooftop';

    const cfg = STAGE_FOG_CONFIG[stageId];
    this.fog.color.setHex(cfg.color);
    this.fog.density = cfg.density;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(cfg.color);
    } else {
      this.scene.background = new THREE.Color(cfg.color);
    }

    this.hemiLight.color.setHex(cfg.hemiSky);
    this.hemiLight.groundColor.setHex(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;
    this.moonLight.color.setHex(cfg.moonColor);
    this.moonLight.intensity = cfg.moonIntensity;

    // Retune atmospheric weather field palette for the active stage
    const wStyle = WEATHER_STYLE[stageId];
    this.weatherMat.color.setHex(wStyle.color);
    this.weatherMat.size = wStyle.size;

    if (stageId !== 'hospital') {
      this.hospitalStrobeRed.intensity = 0;
      this.hospitalStrobeGreen.intensity = 0;
    }
    if (stageId !== 'subway') {
      this.subwayCyanLightA.intensity = 0;
      this.subwayCyanLightB.intensity = 0;
    }
    if (stageId !== 'biolab') {
      this.biolabGreenLight.intensity = 0;
      this.biolabRedLight.intensity = 0;
    }
    if (stageId !== 'rooftop') {
      this.rooftopFireLight.intensity = 0;
    }
  }

  public resetActionLights(): void {
    this.actionLightCount = 0;
    for (let i = 0; i < this.actionLights.length; i++) {
      this.actionLights[i].intensity = 0;
    }
  }

  public allocateActionLight(
    x: number,
    y: number,
    z: number,
    color: number,
    intensity: number,
    distance: number
  ): void {
    if (intensity <= 0.01) return;

    let slot: THREE.PointLight | null = null;
    if (this.actionLightCount < this.actionLights.length) {
      slot = this.actionLights[this.actionLightCount++];
    } else {
      // Replace the weakest active dynamic light if the new flash is brighter
      let weakest = this.actionLights[0];
      for (let i = 1; i < this.actionLights.length; i++) {
        if (this.actionLights[i].intensity < weakest.intensity) {
          weakest = this.actionLights[i];
        }
      }
      if (intensity > weakest.intensity) {
        slot = weakest;
      }
    }

    if (!slot) return;
    slot.position.set(x, y, z);
    slot.color.setHex(color);
    slot.intensity = Math.min(intensity, 80);
    slot.distance = Math.max(2, distance);
  }

  public update(
    stageId: StageId,
    camWorldX: number,
    camWorldZ: number,
    elapsedSec: number
  ): void {
    if (stageId !== this.currentStage) {
      this.setStage(stageId);
    }

    // Use real wall-clock time on the idle menu backdrop so strobes/lamps stay alive
    const t = elapsedSec > 0 ? elapsedSec : performance.now() * 0.001;

    // Follow camera with directional moonlight & shadow frustum
    this.moonLight.position.set(camWorldX + 18, 36, camWorldZ + 14);
    this.moonLight.target.position.set(camWorldX, 0, camWorldZ);
    this.moonLight.target.updateMatrixWorld();

    // Survivor warm-white tactical halo follows player/camera focal point
    this.playerHaloLight.position.set(camWorldX, 3.2, camWorldZ);

    if (stageId === 'highway') {
      this.updateHighway(camWorldX, camWorldZ, t);
    } else if (stageId === 'hospital') {
      this.updateHospital(camWorldX, t);
    } else if (stageId === 'subway') {
      this.updateSubway(camWorldX, t);
    } else if (stageId === 'biolab') {
      this.updateBiolab(camWorldX, t);
    } else {
      this.updateRooftop(t);
    }

    this.updateWeather(stageId, camWorldX, camWorldZ, t);
  }

  private updateWeather(stageId: StageId, camWorldX: number, camWorldZ: number, t: number): void {
    if (this.quality === 'low') return;
    const rawDt = t - this.lastWeatherTime;
    this.lastWeatherTime = t;
    const dt = rawDt > 0 && rawDt < 0.2 ? rawDt : 0.016;

    const wStyle = WEATHER_STYLE[stageId];
    const activeCount = this.quality === 'high' ? WEATHER_COUNT : Math.floor(WEATHER_COUNT * 0.5);
    const halfX = WEATHER_SPAN_X * 0.5;
    const halfZ = WEATHER_SPAN_Z * 0.5;
    const minX = camWorldX - halfX;
    const maxX = camWorldX + halfX;
    const minZ = camWorldZ - halfZ;
    const maxZ = camWorldZ + halfZ;

    const pos = this.weatherPositions;
    for (let i = 0; i < activeCount; i++) {
      const idx = i * 3;
      const seed = this.weatherSeeds[i];
      let x = pos[idx] + Math.sin(t * 0.9 + seed) * wStyle.drift * dt;
      let y = pos[idx + 1] + wStyle.vy * dt;
      let z = pos[idx + 2] + Math.cos(t * 0.7 + seed * 1.3) * wStyle.drift * 0.7 * dt;

      if (y > WEATHER_SPAN_Y) y -= WEATHER_SPAN_Y - 0.35;
      if (x < minX) x += WEATHER_SPAN_X;
      else if (x > maxX) x -= WEATHER_SPAN_X;
      if (z < minZ) z += WEATHER_SPAN_Z;
      else if (z > maxZ) z -= WEATHER_SPAN_Z;

      pos[idx] = x;
      pos[idx + 1] = y;
      pos[idx + 2] = z;
    }

    const attr = this.weatherGeo.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private updateRooftop(t: number): void {
    // 4 synchronized blinking crimson aviation beacons
    const blink = Math.sin(t * 4.2) > 0.25 ? 1.0 : 0.14;
    for (let i = 0; i < this.rooftopBeaconMats.length; i++) {
      this.rooftopBeaconMats[i].color.setRGB(0.98 * blink, 0.16 * blink, 0.16 * blink);
    }

    // Flickering helicopter fire cones & warm fire glow onto NW helipad deck
    const firePulse = 0.8 + 0.2 * Math.sin(t * 14.5) * Math.sin(t * 7.3);
    for (let i = 0; i < this.rooftopFireCones.length; i++) {
      const c = this.rooftopFireCones[i];
      const f = 0.78 + 0.32 * Math.sin(t * (11 + i * 3.1) + i * 1.7);
      c.scale.set(0.88 + 0.18 * f, f, 0.88 + 0.18 * f);
      c.rotation.y = t * (i % 2 === 0 ? 1.8 : -1.5) + i;
    }
    this.rooftopFireGlowMat.opacity = 0.3 + 0.22 * firePulse;
    this.rooftopFireLight.position.set(-10.5, 4.2, -ROOFTOP_RAIL_Z - 1.6);
    this.rooftopFireLight.intensity = 9.5 * firePulse;
  }

  private updateHighway(camWorldX: number, camWorldZ: number, t: number): void {
    // Snap road strip to multiples of HIGHWAY_BAY_LENGTH so dashes & cracks never jump
    const centerBay = Math.round(camWorldX / HIGHWAY_BAY_LENGTH);
    const snapX = centerBay * HIGHWAY_BAY_LENGTH;
    this.highwayRoadMesh.position.x = snapX;

    // Scroll infinite outer ground seamlessly with exact UV offset
    this.highwayOuterMesh.position.x = camWorldX;
    this.highwayOuterMesh.position.z = camWorldZ;
    this.highwayOuterTex.offset.x = camWorldX / OUTER_TILE_WORLD;
    this.highwayOuterTex.offset.y = -camWorldZ / OUTER_TILE_WORLD;

    const half = Math.floor(HIGHWAY_BAY_COUNT / 2);
    for (let i = 0; i < HIGHWAY_BAY_COUNT; i++) {
      const bay = this.highwayBays[i];
      const targetBay = centerBay - half + i;
      if (bay.bayIndex !== targetBay) {
        this.configureHighwayBay(bay, targetBay);
      }

      // Subtle atmospheric flicker on occasional sodium streetlights
      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const seed = hash2(targetBay, sideIdx * 19 + 5);
        let flicker = 1.0;
        if (seed > 0.78) {
          const wave = Math.sin(t * (7 + seed * 9) + targetBay * 2.1) * Math.sin(t * 23 + sideIdx);
          flicker = wave > 0.65 ? 0.35 : 0.92;
        }
        bay.lampMaterials[sideIdx].color.setRGB(1.0 * flicker, 0.77 * flicker, 0.43 * flicker);
        bay.coneMaterials[sideIdx].opacity = 0.14 * flicker;
        bay.poolMaterials[sideIdx].opacity = 0.36 * flicker;
      }
    }
  }

  private updateHospital(camWorldX: number, t: number): void {
    const centerBay = Math.round(camWorldX / HOSPITAL_BAY_LENGTH);
    const snapX = centerBay * HOSPITAL_BAY_LENGTH;

    this.hospitalFloorMesh.position.x = snapX;
    this.hospitalBackingMesh.position.x = camWorldX;

    const half = Math.floor(HOSPITAL_BAY_COUNT / 2);
    let nearestRedX = snapX;
    let nearestGreenX = snapX + HOSPITAL_BAY_LENGTH;
    let redPulse = 0;
    let greenPulse = 0;

    for (let i = 0; i < HOSPITAL_BAY_COUNT; i++) {
      const bay = this.hospitalBays[i];
      const targetBay = centerBay - half + i;
      if (bay.bayIndex !== targetBay) {
        this.configureHospitalBay(bay, targetBay);
      }

      const phase = t * (bay.isGreen ? 2.4 : 4.2) + targetBay * 1.37;
      let pulse: number;
      if (bay.isGreen) {
        // Toxic bio-green slow eerie throb with occasional glitch dip
        pulse = 0.52 + 0.38 * Math.sin(phase) + (Math.sin(t * 17 + targetBay) > 0.92 ? -0.35 : 0);
      } else {
        // Crimson emergency strobe double-pulse flicker
        const s = Math.sin(phase);
        pulse = s > 0.35 ? 1.0 : s > -0.1 ? 0.22 : 0.45;
        if (Math.sin(t * 19 + targetBay * 3.1) > 0.94) pulse = 0.1;
      }
      pulse = Math.max(0.12, Math.min(1.0, pulse));

      if (bay.isGreen) {
        bay.strobeMat.color.setRGB(0.13 * pulse, 0.92 * pulse, 0.42 * pulse);
        bay.strobeSouthMat.color.setRGB(0.13 * pulse, 0.78 * pulse, 0.38 * pulse);
        bay.strobeGlowMat.opacity = 0.18 + 0.24 * pulse;
        if (Math.abs(targetBay - centerBay) <= 1) {
          nearestGreenX = targetBay * HOSPITAL_BAY_LENGTH;
          greenPulse = pulse;
        }
      } else {
        bay.strobeMat.color.setRGB(0.98 * pulse, 0.24 * pulse, 0.24 * pulse);
        bay.strobeSouthMat.color.setRGB(0.88 * pulse, 0.2 * pulse, 0.2 * pulse);
        bay.strobeGlowMat.opacity = 0.16 + 0.26 * pulse;
        if (Math.abs(targetBay - centerBay) <= 1) {
          nearestRedX = targetBay * HOSPITAL_BAY_LENGTH;
          redPulse = pulse;
        }
      }
    }

    // Track nearest emergency strobe pair with real dynamic wall wash lights
    this.hospitalStrobeRed.position.set(nearestRedX, 2.3, -HOSPITAL_WALL_Z + 1.4);
    this.hospitalStrobeRed.intensity = redPulse * 5.2;

    this.hospitalStrobeGreen.position.set(nearestGreenX, 2.3, -HOSPITAL_WALL_Z + 1.4);
    this.hospitalStrobeGreen.intensity = greenPulse * 4.4;
  }

  private updateSubway(camWorldX: number, t: number): void {
    const centerBay = Math.round(camWorldX / SUBWAY_BAY_LENGTH);
    const snapX = centerBay * SUBWAY_BAY_LENGTH;

    this.subwayFloorMesh.position.x = snapX;
    this.subwayBackingMesh.position.x = camWorldX;

    const half = Math.floor(SUBWAY_BAY_COUNT / 2);
    let nearestAX = snapX;
    let nearestBX = snapX + SUBWAY_BAY_LENGTH;
    let pulseA = 0.7;
    let pulseB = 0.7;

    for (let i = 0; i < SUBWAY_BAY_COUNT; i++) {
      const bay = this.subwayBays[i];
      const targetBay = centerBay - half + i;
      if (bay.bayIndex !== targetBay) {
        this.configureSubwayBay(bay, targetBay);
      }

      // Cold fluorescent flicker (mostly steady cool cyan with occasional ballast buzz)
      const seed = hash2(targetBay, 1361);
      let flicker = 0.88 + 0.08 * Math.sin(t * 3.1 + targetBay);
      if (seed > 0.64) {
        const w = Math.sin(t * (11 + seed * 14) + targetBay * 2.7) * Math.sin(t * 27 + seed * 9);
        if (w > 0.68) flicker = 0.25;
      }
      flicker = Math.max(0.2, Math.min(1.0, flicker));

      bay.stripMat.color.setRGB(0.42 * flicker, 0.9 * flicker, 1.0 * flicker);
      bay.southStripMat.color.setRGB(0.22 * flicker, 0.74 * flicker, 0.96 * flicker);
      bay.stripGlowMat.opacity = 0.16 + 0.22 * flicker;

      if (targetBay === centerBay) {
        nearestAX = targetBay * SUBWAY_BAY_LENGTH;
        pulseA = flicker;
      } else if (targetBay === centerBay + 1) {
        nearestBX = targetBay * SUBWAY_BAY_LENGTH;
        pulseB = flicker;
      }
    }

    this.subwayCyanLightA.position.set(nearestAX, 2.6, -SUBWAY_WALL_Z + 1.8);
    this.subwayCyanLightA.intensity = pulseA * 5.4;

    this.subwayCyanLightB.position.set(nearestBX, 2.6, -SUBWAY_WALL_Z + 1.8);
    this.subwayCyanLightB.intensity = pulseB * 4.6;
  }

  private updateBiolab(camWorldX: number, t: number): void {
    const centerBay = Math.round(camWorldX / BIOLAB_BAY_LENGTH);
    const snapX = centerBay * BIOLAB_BAY_LENGTH;

    this.biolabFloorMesh.position.x = snapX;
    this.biolabBackingMesh.position.x = camWorldX;

    const half = Math.floor(BIOLAB_BAY_COUNT / 2);
    let greenX = snapX;
    let redX = snapX + BIOLAB_BAY_LENGTH;
    let greenPulse = 0.75;
    let redPulse = 0.5;

    for (let i = 0; i < BIOLAB_BAY_COUNT; i++) {
      const bay = this.biolabBays[i];
      const targetBay = centerBay - half + i;
      if (bay.bayIndex !== targetBay) {
        this.configureBiolabBay(bay, targetBay);
      }

      // Smooth breathing toxic-green bio-vat glow
      const vPulse = 0.68 + 0.3 * Math.sin(t * 2.2 + targetBay * 0.95);
      bay.vatCoreMat.color.setRGB(0.28 * vPulse, 0.96 * vPulse, 0.52 * vPulse);
      bay.vatGlowMat.opacity = 0.18 + 0.24 * vPulse;

      // Pulsing crimson containment lockdown beacon
      const bWave = Math.sin(t * 3.8 + targetBay * 1.45);
      const bPulse = bWave > 0.25 ? 1.0 : 0.2;
      bay.beaconMat.color.setRGB(0.98 * bPulse, 0.2 * bPulse, 0.2 * bPulse);
      bay.beaconSouthMat.color.setRGB(0.88 * bPulse, 0.18 * bPulse, 0.18 * bPulse);

      if (targetBay === centerBay) {
        greenX = targetBay * BIOLAB_BAY_LENGTH;
        greenPulse = vPulse;
      } else if (targetBay === centerBay + 1) {
        redX = targetBay * BIOLAB_BAY_LENGTH;
        redPulse = bPulse;
      }
    }

    this.biolabGreenLight.position.set(greenX, 2.1, -BIOLAB_WALL_Z + 1.9);
    this.biolabGreenLight.intensity = greenPulse * 6.0;

    this.biolabRedLight.position.set(redX, 3.3, -BIOLAB_WALL_Z + 1.8);
    this.biolabRedLight.intensity = redPulse * 5.0;
  }

  public dispose(): void {
    this.scene.remove(this.moonLight);
    this.scene.remove(this.moonLight.target);
    this.scene.remove(this.hemiLight);
    this.scene.remove(this.playerHaloLight);
    this.scene.remove(this.hospitalStrobeRed);
    this.scene.remove(this.hospitalStrobeGreen);
    this.scene.remove(this.subwayCyanLightA);
    this.scene.remove(this.subwayCyanLightB);
    this.scene.remove(this.biolabGreenLight);
    this.scene.remove(this.biolabRedLight);
    this.scene.remove(this.rooftopFireLight);
    this.scene.remove(this.weatherPoints);
    for (const pl of this.actionLights) {
      this.scene.remove(pl);
    }
    this.scene.remove(this.highwayGroup);
    this.scene.remove(this.hospitalGroup);
    this.scene.remove(this.subwayGroup);
    this.scene.remove(this.biolabGroup);
    this.scene.remove(this.rooftopGroup);

    for (const g of this.geometriesToDispose) g.dispose();
    for (const m of this.materialsToDispose) m.dispose();
    for (const t of this.texturesToDispose) t.dispose();
  }
}
