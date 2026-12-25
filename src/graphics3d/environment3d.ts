// Procedural 3D lighting, fog, scrolling textures, and pooled stage architecture
// for Outbreak Survivors ('highway' and 'hospital').

import * as THREE from 'three';
import type { StageId } from '../game/types';
import {
  type ActionLightAllocator,
  HOSPITAL_CORRIDOR_HALF_Z,
  HOSPITAL_WALL_Z,
} from './constants3d';

const HIGHWAY_BAY_LENGTH = 22;
const HIGHWAY_BAY_COUNT = 9; // 198m total span along X
const HIGHWAY_ROAD_WIDTH = 30; // z in [-15, +15]
const OUTER_GROUND_SIZE = 220;
const OUTER_TILE_WORLD = 20;

const HOSPITAL_BAY_LENGTH = 8;
const HOSPITAL_BAY_COUNT = 21; // 168m total span along X
const HOSPITAL_FLOOR_WIDTH = 32; // slightly wider than corridor walls at +-14.4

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

export class Environment3D implements ActionLightAllocator {
  private readonly scene: THREE.Scene;
  private readonly fog: THREE.FogExp2;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly playerHaloLight: THREE.PointLight;
  private readonly actionLights: THREE.PointLight[] = [];
  private actionLightCount = 0;

  // Two subtle dedicated flickering hospital strobe lights (don't steal action light pool!)
  private readonly hospitalStrobeRed: THREE.PointLight;
  private readonly hospitalStrobeGreen: THREE.PointLight;

  private readonly highwayGroup = new THREE.Group();
  private readonly hospitalGroup = new THREE.Group();

  private readonly highwayRoadMesh: THREE.Mesh;
  private readonly highwayOuterMesh: THREE.Mesh;
  private readonly highwayOuterTex: THREE.CanvasTexture;
  private readonly highwayBays: HighwayBay[] = [];

  private readonly hospitalFloorMesh: THREE.Mesh;
  private readonly hospitalBackingMesh: THREE.Mesh;
  private readonly hospitalBays: HospitalBay[] = [];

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
    const isMobile =
      (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches)) ||
      (typeof navigator !== 'undefined' && /Android|Mobile/i.test(navigator.userAgent));
    const shadowSize = isMobile ? 1024 : 2048;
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

    // 5. Dedicated subtle flickering emergency lights for hospital corridor
    this.hospitalStrobeRed = new THREE.PointLight(0xef4444, 0, 15, 1.25);
    this.hospitalStrobeGreen = new THREE.PointLight(0x22c55e, 0, 14, 1.25);
    this.scene.add(this.hospitalStrobeRed);
    this.scene.add(this.hospitalStrobeGreen);

    // Build shared textures
    const roadTex = buildHighwayRoadTexture(maxAniso);
    const outerTex = buildOuterWastelandTexture(maxAniso);
    const hospFloorTex = buildHospitalFloorTexture(maxAniso);
    const hospWallTex = buildHospitalWallTexture(maxAniso);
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

  public setStage(stageId: StageId): void {
    this.currentStage = stageId;
    const isHighway = stageId === 'highway';
    this.highwayGroup.visible = isHighway;
    this.hospitalGroup.visible = !isHighway;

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

    if (isHighway) {
      this.hospitalStrobeRed.intensity = 0;
      this.hospitalStrobeGreen.intensity = 0;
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
    } else {
      this.updateHospital(camWorldX, t);
    }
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

  public dispose(): void {
    this.scene.remove(this.moonLight);
    this.scene.remove(this.moonLight.target);
    this.scene.remove(this.hemiLight);
    this.scene.remove(this.playerHaloLight);
    this.scene.remove(this.hospitalStrobeRed);
    this.scene.remove(this.hospitalStrobeGreen);
    for (const pl of this.actionLights) {
      this.scene.remove(pl);
    }
    this.scene.remove(this.highwayGroup);
    this.scene.remove(this.hospitalGroup);

    for (const g of this.geometriesToDispose) g.dispose();
    for (const m of this.materialsToDispose) m.dispose();
    for (const t of this.texturesToDispose) t.dispose();
  }
}
