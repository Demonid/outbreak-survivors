// HiDPI Canvas 2D renderer for Outbreak Survivors.
// Crisp pixel-art rendering with Y-sorting, procedural stages, weapon VFX, and overlays.

import type {
  BarrelEntity,
  EnemyEntity,
  FloorDecal,
  PickupEntity,
  PlayerEntity,
  ProjectileEntity,
  RenderState,
  StageId,
} from '../game/types';
import type { SpriteAtlas } from './spriteAtlas';

interface DrawableItem {
  y: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

// Fast deterministic integer hash for procedural ground details
function hash2i(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}

const HOSPITAL_WALL_Y = 360;
const HOSPITAL_PLAY_HALF_H = 340;

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly atlas: SpriteAtlas;
  private width = 1280;
  private height = 720;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement, atlas: SpriteAtlas) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = ctx;
    this.atlas = atlas;
    this.resize();
  }

  public resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(1, Math.floor(rect.height || window.innerHeight));
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // CRITICAL: Always restore nearest-neighbor scaling after resize
    this.ctx.imageSmoothingEnabled = false;
  }

  public getViewportSize(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  public render(state: RenderState): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Camera + decaying screen shake
    let shakeX = 0;
    let shakeY = 0;
    if (state.shakeTimer > 0 && state.shakeIntensity > 0) {
      const mag = state.shakeIntensity * Math.min(1, state.shakeTimer * 4);
      shakeX = (Math.random() * 2 - 1) * mag;
      shakeY = (Math.random() * 2 - 1) * mag;
    }

    const camLeft = state.cameraX - w / 2 + shakeX;
    const camTop = state.cameraY - h / 2 + shakeY;

    // 1. Procedural stage floor
    this.drawBackground(ctx, state.stageId, camLeft, camTop, w, h, state.elapsedSec);

    ctx.save();
    ctx.translate(-camLeft, -camTop);

    // 2. Floor decals (blood & scorch marks)
    this.drawDecals(ctx, state.decals, camLeft, camTop, w, h);

    // 3. Ground-level weapon VFX (bio aura pulses, fire zones, warning rings, telegraphs, beacon)
    this.drawGroundProjectiles(ctx, state.projectiles, state.elapsedSec, camLeft, camTop, w, h);
    this.drawEnemyGroundMarkers(ctx, state.enemies, state.elapsedSec, camLeft, camTop, w, h);
    this.drawTelegraphs(ctx, state.telegraphs);
    if (state.supplyBeacon && state.supplyBeacon.active && !state.supplyBeacon.completed) {
      this.drawSupplyBeacon(ctx, state.supplyBeacon, state.elapsedSec);
    }

    // 4. Y-sorted entities (pickups, barrels, enemies, player)
    const drawables: DrawableItem[] = [];
    const margin = 80;

    for (let i = 0; i < state.pickups.length; i++) {
      const p = state.pickups[i];
      if (p.x < camLeft - margin || p.x > camLeft + w + margin || p.y < camTop - margin || p.y > camTop + h + margin) {
        continue;
      }
      drawables.push({
        y: p.y,
        draw: (c) => this.drawPickup(c, p, state.elapsedSec),
      });
    }

    for (let i = 0; i < state.barrels.length; i++) {
      const b = state.barrels[i];
      if (b.x < camLeft - margin || b.x > camLeft + w + margin || b.y < camTop - margin || b.y > camTop + h + margin) {
        continue;
      }
      drawables.push({
        y: b.y,
        draw: (c) => this.drawBarrel(c, b),
      });
    }

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;
      if (e.x < camLeft - 110 || e.x > camLeft + w + 110 || e.y < camTop - 110 || e.y > camTop + h + 110) {
        continue;
      }
      drawables.push({
        y: e.y,
        draw: (c) => this.drawEnemy(c, e, state.elapsedSec),
      });
    }

    drawables.push({
      y: state.player.y,
      draw: (c) => this.drawPlayer(c, state.player, state.elapsedSec),
    });

    drawables.sort((a, b) => a.y - b.y);
    for (let i = 0; i < drawables.length; i++) {
      drawables[i].draw(ctx);
    }

    // 5. Elevated weapon VFX (slashes, bullets, knives, saws, lightning, bottles, acid)
    this.drawAirProjectiles(ctx, state.projectiles, state.player, state.elapsedSec, camLeft, camTop, w, h);

    // 6. Particles
    this.drawParticles(ctx, state.particles, camLeft, camTop, w, h);

    // 7. Corridor concrete wall caps drawn over edge bleed
    if (state.stageId === 'hospital' || state.stageId === 'subway' || state.stageId === 'biolab') {
      this.drawHospitalWallCaps(ctx, camLeft, w, state.stageId);
    }

    // 8. World-space player HP bar + enemy mini HP bars
    this.drawPlayerHpBar(ctx, state.player);
    this.drawEnemyMiniHpBars(ctx, state.enemies, camLeft, camTop, w, h);

    // 9. Floating damage numbers
    this.drawDamageNumbers(ctx, state.damageNumbers);

    ctx.restore(); // exit world space

    // 10. Screen-space overlays (off-screen chest arrows, vignette, cryo, EMP flash, joystick)
    this.drawOffscreenChestArrows(ctx, state.pickups, camLeft, camTop, w, h, state.elapsedSec);
    this.drawAtmosphericOverlays(ctx, state, w, h);

    if (state.touchJoystick?.active) {
      this.drawTouchJoystick(ctx, state.touchJoystick);
    }

    ctx.restore();
  }

  // --- Stage Backgrounds ---

  private drawBackground(
    ctx: CanvasRenderingContext2D,
    stageId: StageId,
    camLeft: number,
    camTop: number,
    w: number,
    h: number,
    elapsedSec: number
  ): void {
    if (stageId === 'highway') {
      this.drawHighwayBackground(ctx, camLeft, camTop, w, h);
    } else if (stageId === 'subway') {
      this.drawCorridorBackground(ctx, camLeft, camTop, w, h, 295, '#19222b', '#141c24', 'rgba(56, 189, 248, 0.2)', '#070c12', 'subway');
    } else if (stageId === 'biolab') {
      this.drawCorridorBackground(ctx, camLeft, camTop, w, h, 420, '#182420', '#131d19', 'rgba(132, 204, 22, 0.24)', '#060d0a', 'biolab');
    } else if (stageId === 'rooftop') {
      this.drawRooftopBackground(ctx, camLeft, camTop, w, h);
    } else {
      this.drawHospitalBackground(ctx, camLeft, camTop, w, h, elapsedSec);
    }
  }

  private drawRooftopBackground(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    // Deep night skyline void
    ctx.fillStyle = '#090c16';
    ctx.fillRect(0, 0, w, h);

    // Concrete helipad slab [-520..520, -400..400]
    const x0 = -520 - camLeft;
    const y0 = -400 - camTop;
    ctx.fillStyle = '#252a34';
    ctx.fillRect(x0, y0, 1040, 800);

    // Perimeter parapet + yellow hazard border
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 6;
    ctx.strokeRect(x0 + 6, y0 + 6, 1028, 788);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 10;
    ctx.strokeRect(x0 - 5, y0 - 5, 1050, 810);

    // Painted yellow helipad circle & giant 'H'
    const cx = -camLeft;
    const cy = -camTop;
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, 180, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.65)';
    ctx.fillRect(cx - 72, cy - 88, 28, 176);
    ctx.fillRect(cx + 44, cy - 88, 28, 176);
    ctx.fillRect(cx - 56, cy - 16, 112, 32);
    ctx.restore();
  }

  private drawTelegraphs(ctx: CanvasRenderingContext2D, telegraphs: RenderState['telegraphs']): void {
    for (let i = 0; i < telegraphs.length; i++) {
      const t = telegraphs[i];
      const prog = 1 - Math.max(0, t.life / Math.max(0.01, t.maxLife));
      ctx.save();
      if (t.kind === 'line' && t.angle !== undefined && t.length !== undefined) {
        ctx.translate(t.x, t.y);
        ctx.rotate(t.angle);
        ctx.globalAlpha = 0.22 + prog * 0.25;
        ctx.fillStyle = t.color;
        ctx.fillRect(0, -t.radius, t.length, t.radius * 2);
        ctx.strokeStyle = t.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(0, -t.radius, t.length, t.radius * 2);
      } else {
        ctx.globalAlpha = 0.16 + prog * 0.22;
        ctx.fillStyle = t.color;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = t.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.radius * Math.max(0.15, prog), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawSupplyBeacon(
    ctx: CanvasRenderingContext2D,
    beacon: NonNullable<RenderState['supplyBeacon']>,
    elapsedSec: number
  ): void {
    const pct = Math.max(0, Math.min(1, beacon.progress / Math.max(0.01, beacon.duration)));
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.beginPath();
    ctx.arc(beacon.x, beacon.y, beacon.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -elapsedSec * 40;
    ctx.beginPath();
    ctx.arc(beacon.x, beacon.y, beacon.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Filling progress arc
    if (pct > 0) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(beacon.x, beacon.y, beacon.radius - 4, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    }

    // Center beacon pillar dot
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(beacon.x, beacon.y, 12 + Math.sin(elapsedSec * 6) * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawCorridorBackground(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number,
    halfH: number,
    tileA: string,
    tileB: string,
    stripeColor: string,
    bgColor: string,
    kind: 'subway' | 'biolab'
  ): void {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);

    const tileSize = 48;
    const startX = Math.floor(camLeft / tileSize) - 1;
    const endX = Math.ceil((camLeft + w) / tileSize) + 1;
    const minTileY = Math.floor(-halfH / tileSize) - 1;
    const maxTileY = Math.ceil(halfH / tileSize) + 1;

    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const worldY = ty * tileSize;
      if (worldY + tileSize < -halfH - 24 || worldY > halfH + 24) continue;
      const sy = worldY - camTop;

      for (let tx = startX; tx <= endX; tx++) {
        const sx = tx * tileSize - camLeft;
        const checker = ((tx + ty) & 1) === 0;
        ctx.fillStyle = checker ? tileA : tileB;
        ctx.fillRect(sx, sy, tileSize, tileSize);

        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, tileSize - 1, tileSize - 1);

        if (kind === 'subway' && Math.abs(worldY + tileSize / 2) < 90 && (tx & 1) === 0) {
          ctx.fillStyle = 'rgba(120, 113, 108, 0.25)';
          ctx.fillRect(sx + 16, sy + 4, 10, tileSize - 8);
        }
        if (kind === 'biolab' && (hash2i(tx, ty) % 11 === 0)) {
          ctx.fillStyle = 'rgba(132, 204, 22, 0.08)';
          ctx.fillRect(sx + 6, sy + 6, tileSize - 12, tileSize - 12);
        }
      }
    }

    if (kind === 'subway') {
      // Twin steel railway track lines
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.fillRect(0, -34 - camTop, w, 4);
      ctx.fillRect(0, 30 - camTop, w, 4);
    }

    const centerY = -camTop;
    ctx.fillStyle = stripeColor;
    ctx.fillRect(0, centerY - 2, w, 4);
  }

  private drawHighwayBackground(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    const tileSize = 64;
    const startX = Math.floor(camLeft / tileSize) - 1;
    const endX = Math.ceil((camLeft + w) / tileSize) + 1;
    const startY = Math.floor(camTop / tileSize) - 1;
    const endY = Math.ceil((camTop + h) / tileSize) + 1;

    // Base dark cracked asphalt
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, w, h);

    for (let ty = startY; ty <= endY; ty++) {
      const worldY = ty * tileSize;
      const sy = worldY - camTop;

      // Subtle repeating multi-lane highway bands vertically (every 960px a new avenue segment)
      const bandY = ((worldY % 960) + 960) % 960;
      const isDirtShoulder = bandY < 128 || bandY >= 832;
      const isCurb = (bandY >= 128 && bandY < 148) || (bandY >= 812 && bandY < 832);
      const isCenterLane = bandY >= 448 && bandY < 512;

      for (let tx = startX; tx <= endX; tx++) {
        const sx = tx * tileSize - camLeft;
        const n = hash2i(tx, ty);

        if (isDirtShoulder) {
          ctx.fillStyle = n % 3 === 0 ? '#1d1c16' : n % 3 === 1 ? '#222018' : '#1a1914';
          ctx.fillRect(sx, sy, tileSize + 1, tileSize + 1);
          // Occasional dry scrub / pebbles
          if (n % 7 === 0) {
            ctx.fillStyle = '#312f22';
            ctx.fillRect(sx + (n % 36) + 8, sy + ((n >> 5) % 36) + 8, 6, 4);
          }
          if (n % 11 === 0) {
            ctx.fillStyle = '#2d3720';
            ctx.fillRect(sx + (n % 40) + 6, sy + ((n >> 7) % 40) + 6, 4, 6);
          }
        } else {
          // Asphalt tone variation
          const shade = n % 4;
          ctx.fillStyle = shade === 0 ? '#191c22' : shade === 1 ? '#1d2027' : shade === 2 ? '#16191e' : '#1b1e25';
          ctx.fillRect(sx, sy, tileSize + 1, tileSize + 1);

          // Fine asphalt grain specks
          ctx.fillStyle = 'rgba(255,255,255,0.03)';
          ctx.fillRect(sx + (n % 50) + 4, sy + ((n >> 4) % 50) + 4, 2, 2);
          ctx.fillRect(sx + ((n >> 8) % 52) + 4, sy + ((n >> 12) % 52) + 4, 2, 2);

          // Procedural cracks
          if (n % 5 === 0) {
            ctx.strokeStyle = 'rgba(8,9,12,0.7)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            const cx = sx + (n % 34) + 10;
            const cy = sy + ((n >> 6) % 34) + 10;
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + 12, cy + ((n & 1) ? 8 : -7));
            ctx.lineTo(cx + 22, cy + ((n & 2) ? 2 : 12));
            ctx.stroke();
          }

          // Tire skid mark streaks
          if (n % 13 === 0) {
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.fillRect(sx + 6, sy + 20, 44, 4);
            ctx.fillRect(sx + 6, sy + 32, 44, 4);
          }

          // Yellow dashed center divider
          if (isCenterLane && ((tx & 1) === 0)) {
            ctx.fillStyle = 'rgba(234, 179, 8, 0.58)';
            ctx.fillRect(sx + 8, sy + 28, 44, 6);
            ctx.fillStyle = 'rgba(24, 26, 31, 0.45)';
            ctx.fillRect(sx + 22, sy + 28, 5, 6); // wear gap
          }

          // Subtle white lane divider lines
          if ((bandY >= 256 && bandY < 320) || (bandY >= 640 && bandY < 704)) {
            if (tx % 3 === 0) {
              ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
              ctx.fillRect(sx + 10, sy + 30, 38, 3);
            }
          }
        }

        // Shoulder concrete curbs with weathered yellow/black caution segments
        if (isCurb) {
          const cy = bandY < 200 ? sy : sy;
          ctx.fillStyle = (tx % 2 === 0) ? '#3b3f47' : '#30343b';
          ctx.fillRect(sx, cy, tileSize + 1, 20);
          if (tx % 4 === 0) {
            ctx.fillStyle = 'rgba(245, 158, 11, 0.32)';
            ctx.fillRect(sx + 4, cy + 4, tileSize - 8, 10);
          }
        }
      }
    }
  }

  private drawHospitalBackground(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number,
    _elapsedSec: number
  ): void {
    // Deep dark abyss outside the hospital corridor
    ctx.fillStyle = '#090b0f';
    ctx.fillRect(0, 0, w, h);

    const tileSize = 48;
    const startX = Math.floor(camLeft / tileSize) - 1;
    const endX = Math.ceil((camLeft + w) / tileSize) + 1;
    const minTileY = Math.floor(-HOSPITAL_WALL_Y / tileSize) - 1;
    const maxTileY = Math.ceil(HOSPITAL_WALL_Y / tileSize) + 1;

    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const worldY = ty * tileSize;
      if (worldY + tileSize < -HOSPITAL_WALL_Y || worldY > HOSPITAL_WALL_Y) continue;
      const sy = worldY - camTop;

      for (let tx = startX; tx <= endX; tx++) {
        const sx = tx * tileSize - camLeft;
        const checker = ((tx + ty) & 1) === 0;
        const n = hash2i(tx, ty);

        // Stained muted hospital ceramic tile
        if (checker) {
          ctx.fillStyle = n % 6 === 0 ? '#273036' : '#2c353c';
        } else {
          ctx.fillStyle = n % 6 === 0 ? '#1d2429' : '#21292f';
        }
        ctx.fillRect(sx, sy, tileSize, tileSize);

        // Grout border
        ctx.strokeStyle = 'rgba(10, 14, 18, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, tileSize - 1, tileSize - 1);

        // Occasional grime, scuff, or cracked tile
        if (n % 9 === 0) {
          ctx.fillStyle = 'rgba(70, 52, 42, 0.24)';
          ctx.beginPath();
          ctx.arc(sx + 18 + (n % 14), sy + 18 + ((n >> 3) % 14), 8 + (n % 7), 0, Math.PI * 2);
          ctx.fill();
        }
        if (n % 13 === 0) {
          ctx.strokeStyle = 'rgba(12, 16, 20, 0.65)';
          ctx.beginPath();
          ctx.moveTo(sx + 6, sy + 8);
          ctx.lineTo(sx + 24, sy + 26);
          ctx.lineTo(sx + 38, sy + 22);
          ctx.stroke();
        }
        if (n % 17 === 0) {
          // Subtle faded crimson bio-drag stain
          ctx.fillStyle = 'rgba(127, 29, 29, 0.16)';
          ctx.fillRect(sx + 8, sy + 14, 28, 12);
        }
      }
    }

    // Biohazard corridor center stripe
    const centerY = -camTop;
    if (centerY > -30 && centerY < h + 30) {
      ctx.fillStyle = 'rgba(132, 204, 22, 0.08)';
      ctx.fillRect(0, centerY - 12, w, 24);
      ctx.fillStyle = 'rgba(132, 204, 22, 0.18)';
      ctx.fillRect(0, centerY - 1, w, 2);
    }

    // Soft ambient shadow hugging top & bottom corridor walls
    const topWallBottom = -HOSPITAL_PLAY_HALF_H - camTop;
    if (topWallBottom > -40 && topWallBottom < h) {
      const grad = ctx.createLinearGradient(0, topWallBottom, 0, topWallBottom + 36);
      grad.addColorStop(0, 'rgba(0,0,0,0.65)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, topWallBottom, w, 36);
    }
    const botWallTop = HOSPITAL_PLAY_HALF_H - camTop;
    if (botWallTop > 0 && botWallTop < h + 40) {
      const grad = ctx.createLinearGradient(0, botWallTop - 36, 0, botWallTop);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.65)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, botWallTop - 36, w, 36);
    }
  }

  private drawHospitalWallCaps(ctx: CanvasRenderingContext2D, camLeft: number, w: number, stageId: StageId = 'hospital'): void {
    const wallLeft = Math.floor(camLeft / 64) * 64 - 64;
    const wallRight = camLeft + w + 128;
    const wallThickness = 90;
    const halfH = stageId === 'subway' ? 295 : stageId === 'biolab' ? 420 : HOSPITAL_PLAY_HALF_H;
    const accent = stageId === 'subway' ? 'rgba(56, 189, 248, 0.35)' : stageId === 'biolab' ? 'rgba(132, 204, 22, 0.35)' : 'rgba(245, 158, 11, 0.35)';

    // Top concrete wall
    const topY = -halfH - wallThickness;
    ctx.fillStyle = '#151920';
    ctx.fillRect(wallLeft, topY, wallRight - wallLeft, wallThickness);
    ctx.fillStyle = '#28303b';
    ctx.fillRect(wallLeft, -halfH - 18, wallRight - wallLeft, 18);
    // Hazard stripes along wall base
    for (let x = wallLeft; x < wallRight; x += 64) {
      ctx.fillStyle = accent;
      ctx.fillRect(x, -halfH - 6, 30, 5);
      // Wall pillar seam
      ctx.fillStyle = '#0e1116';
      ctx.fillRect(x, topY, 3, wallThickness);
    }
    ctx.fillStyle = '#090b0f';
    ctx.fillRect(wallLeft, -halfH - 1, wallRight - wallLeft, 2);

    // Bottom concrete wall
    const botY = halfH;
    ctx.fillStyle = '#151920';
    ctx.fillRect(wallLeft, botY, wallRight - wallLeft, wallThickness);
    ctx.fillStyle = '#232a34';
    ctx.fillRect(wallLeft, botY, wallRight - wallLeft, 14);
    for (let x = wallLeft; x < wallRight; x += 64) {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.32)';
      ctx.fillRect(x + 12, botY + 3, 26, 4);
      ctx.fillStyle = '#0e1116';
      ctx.fillRect(x, botY, 3, wallThickness);
    }
  }

  // --- Decals ---

  private drawDecals(
    ctx: CanvasRenderingContext2D,
    decals: FloorDecal[],
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (let i = 0; i < decals.length; i++) {
      const d = decals[i];
      if (d.x + d.radius < camLeft || d.x - d.radius > camLeft + w || d.y + d.radius < camTop || d.y - d.radius > camTop + h) {
        continue;
      }
      ctx.save();
      ctx.globalAlpha = d.alpha;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.radius, d.radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      if (d.kind === 'blood') {
        ctx.globalAlpha = d.alpha * 0.7;
        ctx.beginPath();
        ctx.arc(d.x + d.radius * 0.35, d.y - d.radius * 0.15, d.radius * 0.32, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#0b0c0e';
        ctx.globalAlpha = d.alpha * 0.65;
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, d.radius * 0.55, d.radius * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // --- Ground Projectiles & Enemy Markers ---

  private drawGroundProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: ProjectileEntity[],
    elapsedSec: number,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      const pad = p.radius + 32;
      if (p.x < camLeft - pad || p.x > camLeft + w + pad || p.y < camTop - pad || p.y > camTop + h + pad) {
        continue;
      }

      if (p.kind === 'aura_pulse') {
        const isPlague = p.weaponId === 'bio_plague';
        const pulse = 0.92 + Math.sin(elapsedSec * 7 + p.uid) * 0.08;
        const r = p.radius * pulse;
        ctx.save();
        const grad = ctx.createRadialGradient(p.x, p.y, r * 0.25, p.x, p.y, r);
        if (isPlague) {
          grad.addColorStop(0, 'rgba(168, 85, 247, 0.05)');
          grad.addColorStop(0.6, 'rgba(220, 38, 38, 0.16)');
          grad.addColorStop(0.88, 'rgba(132, 204, 22, 0.34)');
          grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
        } else {
          grad.addColorStop(0, 'rgba(132, 204, 22, 0.03)');
          grad.addColorStop(0.68, 'rgba(132, 204, 22, 0.16)');
          grad.addColorStop(0.92, 'rgba(163, 230, 53, 0.34)');
          grad.addColorStop(1, 'rgba(132, 204, 22, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isPlague ? 'rgba(232, 121, 249, 0.55)' : 'rgba(163, 230, 53, 0.48)';
        ctx.lineWidth = isPlague ? 2.5 : 2;
        ctx.setLineDash(isPlague ? [12, 8] : [8, 10]);
        ctx.lineDashOffset = -elapsedSec * 36;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.94, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'fire_zone') {
        const isNapalm = p.weaponId === 'napalm_hell';
        const fade = Math.min(1, p.life / 0.45);
        const r = p.radius;
        ctx.save();
        ctx.globalAlpha = 0.85 * fade;

        // Glowing pool gradient
        const grad = ctx.createRadialGradient(p.x, p.y, r * 0.1, p.x, p.y, r);
        if (isNapalm) {
          grad.addColorStop(0, 'rgba(224, 242, 254, 0.6)');
          grad.addColorStop(0.45, 'rgba(56, 189, 248, 0.42)');
          grad.addColorStop(0.85, 'rgba(2, 132, 199, 0.25)');
          grad.addColorStop(1, 'rgba(2, 132, 199, 0)');
        } else {
          grad.addColorStop(0, 'rgba(254, 240, 138, 0.58)');
          grad.addColorStop(0.45, 'rgba(249, 115, 22, 0.42)');
          grad.addColorStop(0.85, 'rgba(220, 38, 38, 0.24)');
          grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r, r * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Bubbling animated flame tongues inside the zone
        const tongues = isNapalm ? 8 : 6;
        for (let t = 0; t < tongues; t++) {
          const ang = (t / tongues) * Math.PI * 2 + elapsedSec * 1.4;
          const dist = r * (0.28 + ((t * 37) % 10) * 0.045);
          const fx = p.x + Math.cos(ang) * dist;
          const fy = p.y + Math.sin(ang) * dist * 0.72;
          const fSize = 6 + Math.sin(elapsedSec * 14 + t * 2.1 + p.uid) * 3;
          ctx.fillStyle = isNapalm ? (t % 2 === 0 ? '#7dd3fc' : '#f0f9ff') : (t % 2 === 0 ? '#fb923c' : '#fde047');
          ctx.beginPath();
          ctx.arc(fx, fy - Math.abs(Math.sin(elapsedSec * 10 + t)) * 6, Math.max(2, fSize), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  private drawEnemyGroundMarkers(
    ctx: CanvasRenderingContext2D,
    enemies: EnemyEntity[],
    elapsedSec: number,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      if (e.x < camLeft - 100 || e.x > camLeft + w + 100 || e.y < camTop - 100 || e.y > camTop + h + 100) {
        continue;
      }

      if (e.isBoss) {
        // Thick pulsing golden-crimson boss ring
        const pulse = 1 + Math.sin(elapsedSec * 6) * 0.1;
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y + e.radius * 0.45, e.radius * 1.18 * pulse, e.radius * 0.56 * pulse, 0, 0, Math.PI * 2);
        ctx.stroke();

        const glow = ctx.createRadialGradient(e.x, e.y + e.radius * 0.3, 4, e.x, e.y + e.radius * 0.3, e.radius * 1.7);
        glow.addColorStop(0, 'rgba(250, 204, 21, 0.25)');
        glow.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(e.x, e.y + e.radius * 0.3, e.radius * 1.7, e.radius * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (e.type === 'bloater') {
        // Toxic warning ring around bloaters
        const pulse = 0.85 + Math.sin(elapsedSec * 8 + e.uid) * 0.15;
        ctx.save();
        ctx.strokeStyle = 'rgba(163, 230, 53, 0.36)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius * 2.1 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // --- Y-Sorted Entities ---

  private drawPlayer(ctx: CanvasRenderingContext2D, player: PlayerEntity, _elapsedSec: number): void {
    const frame: 0 | 1 = Math.floor(player.walkAnim) % 2 === 0 ? 0 : 1;
    const sprite = this.atlas.getPlayerSprite(player.characterId, frame, player.hitFlash > 0);
    const scale = 2.05;
    const dw = Math.round(sprite.width * scale);
    const dh = Math.round(sprite.height * scale);

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + 13, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Invulnerability flicker
    ctx.save();
    if (player.invulnTimer > 0 && Math.floor(player.invulnTimer * 18) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    const flip = player.facingX < -0.05;
    ctx.translate(Math.round(player.x), Math.round(player.y - 4));
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -Math.round(dw / 2), -Math.round(dh / 2), dw, dh);
    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: EnemyEntity, elapsedSec: number): void {
    const frame: 0 | 1 = Math.floor(e.walkAnim) % 2 === 0 ? 0 : 1;
    const sprite = this.atlas.getEnemySprite(e.type, frame, e.hitFlash > 0);
    const scale = e.isBoss ? 2.55 : e.type === 'brute' || e.type === 'bloater' ? 2.15 : 2.0;
    const dw = Math.round(sprite.width * scale);
    const dh = Math.round(sprite.height * scale);

    // Shadow
    const shadowW = e.isBoss ? e.radius * 1.05 : e.radius * 0.9;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + e.radius * 0.55, shadowW, shadowW * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(Math.round(e.x), Math.round(e.y - e.radius * 0.15));
    if (e.vx < -4) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -Math.round(dw / 2), -Math.round(dh / 2), dw, dh);

    // Frozen cryo overlay
    if (e.freezeTimer > 0) {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-Math.round(dw * 0.35), -Math.round(dh * 0.42), Math.round(dw * 0.7), Math.round(dh * 0.84));
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-Math.round(dw * 0.35), -Math.round(dh * 0.42), Math.round(dw * 0.7), Math.round(dh * 0.84));
    }
    ctx.restore();

    // Golden floating crown above bosses
    if (e.isBoss) {
      const cy = Math.round(e.y - dh * 0.58 - Math.abs(Math.sin(elapsedSec * 4)) * 4);
      const cx = Math.round(e.x);
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy);
      ctx.lineTo(cx - 12, cy - 10);
      ctx.lineTo(cx - 5, cy - 5);
      ctx.lineTo(cx, cy - 12);
      ctx.lineTo(cx + 5, cy - 5);
      ctx.lineTo(cx + 12, cy - 10);
      ctx.lineTo(cx + 10, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawPickup(ctx: CanvasRenderingContext2D, p: PickupEntity, elapsedSec: number): void {
    const sprite = this.atlas.getPickupSprite(p.type);
    const isChest = p.type === 'chest';
    const isMega = p.type === 'xp_mega';
    const scale = isChest ? 2.4 : isMega ? 2.1 : p.type === 'medkit' || p.type === 'emp_bomb' || p.type === 'cryo_grenade' || p.type === 'magnet_vac' ? 1.9 : 1.65;
    const bob = Math.sin(elapsedSec * (isChest ? 4.5 : 5.5) + p.bobPhase) * (isChest ? 4 : 2.5);
    const dw = Math.round(sprite.width * scale);
    const dh = Math.round(sprite.height * scale);

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 8, isChest ? 15 : 8, isChest ? 6 : 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing aura for chest & special pickups
    if (isChest) {
      const pulse = 0.85 + Math.sin(elapsedSec * 7) * 0.15;
      const g = ctx.createRadialGradient(p.x, p.y - 4 + bob, 4, p.x, p.y - 4 + bob, 42 * pulse);
      g.addColorStop(0, 'rgba(250, 204, 21, 0.65)');
      g.addColorStop(0.5, 'rgba(245, 158, 11, 0.25)');
      g.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 4 + bob, 42 * pulse, 0, Math.PI * 2);
      ctx.fill();
    } else if (isMega || p.type === 'emp_bomb' || p.type === 'cryo_grenade') {
      const col = isMega ? 'rgba(232, 121, 249, 0.45)' : 'rgba(56, 189, 248, 0.45)';
      const g = ctx.createRadialGradient(p.x, p.y + bob, 2, p.x, p.y + bob, 20);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y + bob, 20, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.drawImage(sprite, Math.round(p.x - dw / 2), Math.round(p.y - dh / 2 + bob - (isChest ? 4 : 0)), dw, dh);
  }

  private drawBarrel(ctx: CanvasRenderingContext2D, b: BarrelEntity): void {
    const sprite = this.atlas.getBarrelSprite(b.variant, b.hitFlash > 0);
    const scale = 2.1;
    const dw = Math.round(sprite.width * scale);
    const dh = Math.round(sprite.height * scale);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 12, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(sprite, Math.round(b.x - dw / 2), Math.round(b.y - dh / 2 - 2), dw, dh);
  }

  // --- Elevated Weapon VFX ---

  private drawAirProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: ProjectileEntity[],
    player: PlayerEntity,
    elapsedSec: number,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (p.kind === 'aura_pulse' || p.kind === 'fire_zone') continue;

      if (p.kind !== 'lightning') {
        const pad = p.radius + 60;
        if (p.x < camLeft - pad || p.x > camLeft + w + pad || p.y < camTop - pad || p.y > camTop + h + pad) {
          continue;
        }
      }

      switch (p.kind) {
        case 'slash': {
          const isBlood = p.weaponId === 'bloodsaw';
          const ratio = Math.max(0, p.life / Math.max(0.01, p.maxLife));
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.globalAlpha = Math.min(1, ratio * 1.4);

          const arcSpan = isBlood ? Math.PI * 1.25 : Math.PI * 0.92;
          const r = p.radius;
          ctx.strokeStyle = isBlood ? '#dc2626' : '#f8fafc';
          ctx.lineWidth = (isBlood ? 18 : 12) * ratio + 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.72, -arcSpan / 2, arcSpan / 2);
          ctx.stroke();

          // Bright leading inner edge
          ctx.strokeStyle = isBlood ? '#fecaca' : '#cbd5e1';
          ctx.lineWidth = Math.max(2, 5 * ratio);
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.8, -arcSpan * 0.42, arcSpan * 0.42);
          ctx.stroke();
          ctx.restore();
          break;
        }

        case 'bullet': {
          const isVec = p.weaponId === 'vector';
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          // Luminous tracer tail
          ctx.fillStyle = isVec ? 'rgba(250, 204, 21, 0.45)' : 'rgba(251, 191, 36, 0.35)';
          ctx.fillRect(-18, -2.5, 18, 5);
          ctx.fillStyle = isVec ? '#fde047' : '#fbbf24';
          ctx.fillRect(-6, -2, 12, 4);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, -1, 7, 2);
          ctx.restore();
          break;
        }

        case 'knife': {
          const isNeedle = p.weaponId === 'needlestorm';
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          // Speed streak
          ctx.fillStyle = isNeedle ? 'rgba(56, 189, 248, 0.45)' : 'rgba(226, 232, 240, 0.35)';
          ctx.fillRect(-18, -1.5, 14, 3);
          // Blade
          ctx.fillStyle = isNeedle ? '#38bdf8' : '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(11, 0);
          ctx.lineTo(-4, -3.5);
          ctx.lineTo(-4, 3.5);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#475569';
          ctx.fillRect(-9, -1.5, 5, 3);
          ctx.restore();
          break;
        }

        case 'pellet': {
          const isShrap = p.weaponId === 'shrapnel_cannon';
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.fillStyle = isShrap ? 'rgba(249, 115, 22, 0.55)' : 'rgba(253, 224, 71, 0.42)';
          ctx.fillRect(-12, -2, 12, 4);
          ctx.fillStyle = isShrap ? '#fef08a' : '#f8fafc';
          ctx.beginPath();
          ctx.arc(0, 0, isShrap ? 4 : 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'molotov_bottle': {
          const prog = 1 - Math.max(0, p.life / Math.max(0.01, p.maxLife));
          const arcLift = Math.sin(prog * Math.PI) * 58;
          ctx.save();
          ctx.translate(p.x, p.y - arcLift);
          ctx.rotate(elapsedSec * 12 + p.uid);
          ctx.fillStyle = p.weaponId === 'napalm_hell' ? '#0ea5e9' : '#65a30d';
          ctx.fillRect(-4, -6, 8, 12);
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(0, -8, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          // Ground shadow below arc
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + 4, 6, 3, 0, 0, Math.PI * 2);
          ctx.fill();
          break;
        }

        case 'saw': {
          const isShredder = p.weaponId === 'shredder_ring';
          const r = Math.max(10, p.radius);
          ctx.save();
          ctx.translate(p.x, p.y);
          // Blazing ring for evolved Shredder Ring
          if (isShredder) {
            ctx.strokeStyle = 'rgba(249, 115, 22, 0.78)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.rotate(elapsedSec * (isShredder ? 18 : 13) + p.uid);
          const teeth = 8;
          ctx.fillStyle = isShredder ? '#facc15' : '#cbd5e1';
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let t = 0; t < teeth * 2; t++) {
            const ang = (t / (teeth * 2)) * Math.PI * 2;
            const tr = t % 2 === 0 ? r : r * 0.68;
            const tx = Math.cos(ang) * tr;
            const ty = Math.sin(ang) * tr;
            if (t === 0) ctx.moveTo(tx, ty);
            else ctx.lineTo(tx, ty);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Center hub
          ctx.fillStyle = isShredder ? '#dc2626' : '#475569';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'lightning': {
          const isEmp = p.weaponId === 'emp_storm';
          const alpha = Math.min(1, p.life / Math.max(0.01, p.maxLife));
          const sx = p.targetX !== undefined ? p.targetX : player.x;
          const sy = p.targetY !== undefined ? p.targetY : player.y - 10;
          const ex = p.x;
          const ey = p.y;
          const segs = 7;

          ctx.save();
          ctx.globalAlpha = alpha;
          const drawBolt = (color: string, lineW: number): void => {
            ctx.strokeStyle = color;
            ctx.lineWidth = lineW;
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            for (let s = 1; s < segs; s++) {
              const t = s / segs;
              const j = (Math.random() - 0.5) * 26;
              ctx.lineTo(sx + (ex - sx) * t + j, sy + (ey - sy) * t + j);
            }
            ctx.lineTo(ex, ey);
            ctx.stroke();
          };
          drawBolt(isEmp ? 'rgba(6, 182, 212, 0.72)' : 'rgba(56, 189, 248, 0.68)', isEmp ? 9 : 6);
          drawBolt('#e0f2fe', isEmp ? 3.5 : 2.5);

          // Impact spark burst
          ctx.fillStyle = isEmp ? '#fde047' : '#ffffff';
          ctx.beginPath();
          ctx.arc(ex, ey, (isEmp ? 12 : 8) * alpha, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'enemy_acid': {
          ctx.save();
          ctx.fillStyle = 'rgba(132, 204, 22, 0.35)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * 1.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#a3e635';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(p.x - 2, p.y - 2, p.radius * 0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'flame': {
          const isHell = p.weaponId === 'hellstorm_jet';
          const alpha = Math.max(0.15, p.life / Math.max(0.01, p.maxLife));
          ctx.save();
          ctx.globalAlpha = alpha * 0.85;
          const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.radius);
          if (isHell) {
            grad.addColorStop(0, '#f0f9ff');
            grad.addColorStop(0.45, '#38bdf8');
            grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
          } else {
            grad.addColorStop(0, '#fef08a');
            grad.addColorStop(0.5, '#f97316');
            grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'boomerang': {
          const isVortex = p.weaponId === 'vortex_glaive';
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(elapsedSec * 16 + p.uid);
          ctx.strokeStyle = isVortex ? '#38bdf8' : '#e2e8f0';
          ctx.lineWidth = isVortex ? 5 : 4;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(8, p.radius * 0.8), 0, Math.PI * 1.65);
          ctx.stroke();
          ctx.fillStyle = isVortex ? '#c084fc' : '#facc15';
          ctx.beginPath();
          ctx.arc(0, 0, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'turret_drone': {
          const isRail = p.weaponId === 'railgun_drone';
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = isRail ? '#38bdf8' : '#facc15';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isRail ? '#e0f2fe' : '#fde047';
          ctx.beginPath();
          ctx.arc(0, 0, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'rail_beam': {
          const alpha = Math.min(1, p.life / Math.max(0.01, p.maxLife));
          const sx = p.targetX !== undefined ? p.targetX : player.x;
          const sy = p.targetY !== undefined ? p.targetY : player.y;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
          ctx.lineWidth = 10 * alpha + 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          ctx.strokeStyle = '#f0f9ff';
          ctx.lineWidth = 3 * alpha + 1;
          ctx.stroke();
          ctx.restore();
          break;
        }

        case 'grenade': {
          const prog = 1 - Math.max(0, p.life / Math.max(0.01, p.maxLife));
          const lift = Math.sin(prog * Math.PI) * 44;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.3)';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + 4, 6, 3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#4d7c0f';
          ctx.beginPath();
          ctx.arc(p.x, p.y - lift, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = Math.floor(elapsedSec * 14) % 2 === 0 ? '#ef4444' : '#fde047';
          ctx.beginPath();
          ctx.arc(p.x + 2, p.y - lift - 2, 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'nuke_strike': {
          const ratio = 1 - Math.max(0, p.life / Math.max(0.01, p.maxLife));
          const r = Math.max(12, p.radius * (0.35 + ratio * 0.85));
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - ratio * 0.85);
          const g = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, r);
          g.addColorStop(0, 'rgba(255, 251, 235, 0.92)');
          g.addColorStop(0.5, 'rgba(249, 115, 22, 0.55)');
          g.addColorStop(1, 'rgba(220, 38, 38, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          break;
        }
      }
    }
  }

  // --- Particles ---

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    particles: RenderState['particles'],
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      if (pt.x < camLeft - 20 || pt.x > camLeft + w + 20 || pt.y < camTop - 20 || pt.y > camTop + h + 20) {
        continue;
      }
      const alpha = Math.max(0, pt.life / Math.max(0.01, pt.maxLife));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      const s = pt.size * (0.55 + alpha * 0.45);
      ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // --- World-Space HP Bars ---

  private drawPlayerHpBar(ctx: CanvasRenderingContext2D, player: PlayerEntity): void {
    const bw = 42;
    const bh = 6;
    const bx = Math.round(player.x - bw / 2);
    const by = Math.round(player.y + 18);
    const pct = Math.max(0, Math.min(1, player.stats.hp / Math.max(1, player.stats.maxHp)));

    ctx.fillStyle = 'rgba(10, 12, 16, 0.85)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = pct > 0.55 ? '#84cc16' : pct > 0.28 ? '#f59e0b' : '#dc2626';
    ctx.fillRect(bx, by, Math.round(bw * pct), bh);
  }

  private drawEnemyMiniHpBars(
    ctx: CanvasRenderingContext2D,
    enemies: EnemyEntity[],
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead || e.isBoss || e.hp >= e.maxHp) continue;
      if (e.x < camLeft - 40 || e.x > camLeft + w + 40 || e.y < camTop - 40 || e.y > camTop + h + 40) {
        continue;
      }
      const bw = Math.max(22, e.radius * 1.6);
      const bh = 3.5;
      const bx = e.x - bw / 2;
      const by = e.y - e.radius - 14;
      const pct = Math.max(0, e.hp / Math.max(1, e.maxHp));
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(bx, by, bw * pct, bh);
    }
  }

  // --- Floating Damage Numbers ---

  private drawDamageNumbers(ctx: CanvasRenderingContext2D, numbers: RenderState['damageNumbers']): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < numbers.length; i++) {
      const n = numbers[i];
      const alpha = Math.max(0, n.life / Math.max(0.01, n.maxLife));
      const size = Math.round(13 * n.scale);
      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha * 1.45);
      ctx.font = `700 ${size}px "Chakra Petch", "Press Start 2P", monospace`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(9, 11, 15, 0.92)';
      ctx.strokeText(n.text, n.x, n.y);
      ctx.fillStyle = n.color;
      ctx.fillText(n.text, n.x, n.y);
      ctx.restore();
    }
  }

  // --- Off-Screen Chest Arrows ---

  private drawOffscreenChestArrows(
    ctx: CanvasRenderingContext2D,
    pickups: PickupEntity[],
    camLeft: number,
    camTop: number,
    w: number,
    h: number,
    elapsedSec: number
  ): void {
    const pad = 42;
    const cx = w / 2;
    const cy = h / 2;
    const chestSprite = this.atlas.getPickupSprite('chest');

    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (p.type !== 'chest') continue;
      const sx = p.x - camLeft;
      const sy = p.y - camTop;
      if (sx >= pad && sx <= w - pad && sy >= pad && sy <= h - pad) continue;

      const ang = Math.atan2(sy - cy, sx - cx);
      const maxX = cx - pad;
      const maxY = cy - pad - 16;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const t = Math.min(
        Math.abs(cos) > 0.001 ? maxX / Math.abs(cos) : Infinity,
        Math.abs(sin) > 0.001 ? maxY / Math.abs(sin) : Infinity
      );
      const ax = cx + cos * t;
      const ay = cy + sin * t;
      const pulse = 0.85 + Math.sin(elapsedSec * 9) * 0.15;

      ctx.save();
      ctx.translate(ax, ay);
      ctx.scale(pulse, pulse);

      // Glowing golden badge
      ctx.fillStyle = 'rgba(15, 17, 22, 0.88)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny chest icon inside badge
      ctx.drawImage(chestSprite, -11, -9, 22, 18);

      // Outward arrow chevron
      ctx.rotate(ang);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(20, -6);
      ctx.lineTo(20, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // --- Vignette, Cryo, EMP ---

  private drawAtmosphericOverlays(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    w: number,
    h: number
  ): void {
    // Dark atmospheric radial vignette
    const rOuter = Math.max(w, h) * 0.72;
    const vig = ctx.createRadialGradient(w / 2, h / 2, rOuter * 0.42, w / 2, h / 2, rOuter);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, state.stageId === 'hospital' ? 'rgba(6, 12, 18, 0.62)' : 'rgba(10, 8, 6, 0.56)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Cryo ice-blue frost tint
    if (state.cryoTimer > 0) {
      const a = Math.min(0.28, state.cryoTimer * 0.08);
      ctx.fillStyle = `rgba(56, 189, 248, ${a})`;
      ctx.fillRect(0, 0, w, h);

      const frost = ctx.createRadialGradient(w / 2, h / 2, rOuter * 0.35, w / 2, h / 2, rOuter);
      frost.addColorStop(0, 'rgba(186, 230, 253, 0)');
      frost.addColorStop(1, `rgba(125, 211, 252, ${a * 1.4})`);
      ctx.fillStyle = frost;
      ctx.fillRect(0, 0, w, h);
    }

    // EMP white-cyan blast flash
    if (state.empFlash > 0) {
      const a = Math.min(0.85, state.empFlash);
      ctx.fillStyle = `rgba(224, 242, 254, ${a})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // --- Touch Joystick ---

  private drawTouchJoystick(
    ctx: CanvasRenderingContext2D,
    joy: NonNullable<RenderState['touchJoystick']>
  ): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(joy.originX, joy.originY, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const dx = joy.curX - joy.originX;
    const dy = joy.curY - joy.originY;
    const dist = Math.hypot(dx, dy);
    const maxR = 36;
    const tx = dist > maxR ? joy.originX + (dx / dist) * maxR : joy.curX;
    const ty = dist > maxR ? joy.originY + (dy / dist) * maxR : joy.curY;

    ctx.fillStyle = 'rgba(132, 204, 22, 0.6)';
    ctx.strokeStyle = 'rgba(236, 252, 203, 0.8)';
    ctx.beginPath();
    ctx.arc(tx, ty, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
