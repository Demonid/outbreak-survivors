// Transparent 2D Canvas overlay projected from the Three.js 3D camera.
// Draws razor-sharp floating damage numbers, world-space HP bars, off-screen chest arrows,
// vignette, EMP flash, cryo frost tint, and virtual touch joystick.

import * as THREE from 'three';
import type { PickupEntity, RenderState } from '../game/types';
import type { SpriteAtlas } from '../graphics/spriteAtlas';
import { toWorldX, toWorldZ } from './constants3d';

interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

export class Overlay2D {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly atlas: SpriteAtlas;
  private readonly projVec = new THREE.Vector3();

  private width = 1280;
  private height = 720;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement, atlas: SpriteAtlas) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D overlay canvas context');
    }
    this.ctx = ctx;
    this.atlas = atlas;
    this.resize();
  }

  public resize(width?: number, height?: number): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(width ?? (rect.width || window.innerWidth)));
    const h = Math.max(1, Math.floor(height ?? (rect.height || window.innerHeight)));
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  public render(state: RenderState, camera: THREE.PerspectiveCamera): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.clearRect(0, 0, w, h);

    // 1. Subtle atmospheric vignette, cryo tint, and EMP flash behind HUD text
    this.drawAtmosphericOverlays(ctx, state, w, h);

    // 2. Micro HP bars for damaged non-boss enemies
    this.drawEnemyHpBars(ctx, state, camera, w, h);

    // 3. World-space player HP bar
    this.drawPlayerHpBar(ctx, state, camera);

    // 4. Active boss world-space mini HP bar + golden chevron
    if (state.activeBoss && !state.activeBoss.dead) {
      this.drawBossWorldBar(ctx, state, camera);
    }

    // 5. Floating damage numbers projected from 3D world space
    this.drawDamageNumbers(ctx, state, camera, w, h);

    // 6. Pulsing off-screen directional arrows pointing to unclaimed Supply Chests & Beacons
    this.drawOffscreenChestArrows(ctx, state.pickups, camera, w, h, state.elapsedSec);
    if (state.supplyBeacon && state.supplyBeacon.active && !state.supplyBeacon.completed) {
      this.drawOffscreenBeaconArrow(ctx, state.supplyBeacon, camera, w, h, state.elapsedSec);
    }

    // 7. Tactical Radar Minimap
    this.drawTacticalRadar(ctx, state, w, h);

    // 8. Virtual touch joystick
    if (state.touchJoystick?.active) {
      this.drawTouchJoystick(ctx, state.touchJoystick);
    }
  }

  private project(wx: number, wy: number, wz: number, camera: THREE.PerspectiveCamera): ProjectedPoint {
    this.projVec.set(wx, wy, wz).project(camera);
    if (this.projVec.z < -1 || this.projVec.z > 1) {
      return { x: 0, y: 0, visible: false };
    }
    return {
      x: (this.projVec.x * 0.5 + 0.5) * this.width,
      y: (-this.projVec.y * 0.5 + 0.5) * this.height,
      visible: true,
    };
  }

  private drawPlayerHpBar(ctx: CanvasRenderingContext2D, state: RenderState, camera: THREE.PerspectiveCamera): void {
    const px = toWorldX(state.player.x);
    const pz = toWorldZ(state.player.y);
    const pt = this.project(px, 0.15, pz + 0.9, camera);
    if (!pt.visible) return;

    const bw = 46;
    const bh = 6;
    const bx = Math.round(pt.x - bw / 2);
    const by = Math.round(pt.y);
    const pct = Math.max(0, Math.min(1, state.player.stats.hp / Math.max(1, state.player.stats.maxHp)));

    ctx.fillStyle = 'rgba(8, 10, 14, 0.88)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = pct > 0.55 ? '#84cc16' : pct > 0.28 ? '#f59e0b' : '#dc2626';
    ctx.fillRect(bx, by, Math.round(bw * pct), bh);
  }

  private drawBossWorldBar(ctx: CanvasRenderingContext2D, state: RenderState, camera: THREE.PerspectiveCamera): void {
    const boss = state.activeBoss!;
    const bxWorld = toWorldX(boss.x);
    const bzWorld = toWorldZ(boss.y);
    const height = boss.type === 'patient_zero' ? 4.0 : 3.2;
    const pt = this.project(bxWorld, height, bzWorld, camera);
    if (!pt.visible) return;

    const bw = 72;
    const bh = 7;
    const x = Math.round(pt.x - bw / 2);
    const y = Math.round(pt.y);
    const pct = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));

    // Small floating golden crown
    const pulse = Math.abs(Math.sin(state.elapsedSec * 4.5)) * 3;
    const cy = y - 6 - pulse;
    const cx = pt.x;
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy);
    ctx.lineTo(cx - 10, cy - 8);
    ctx.lineTo(cx - 4, cy - 4);
    ctx.lineTo(cx, cy - 10);
    ctx.lineTo(cx + 4, cy - 4);
    ctx.lineTo(cx + 10, cy - 8);
    ctx.lineTo(cx + 8, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(8, 10, 14, 0.9)';
    ctx.fillRect(x - 1, y - 1, bw + 2, bh + 2);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(x, y, bw, bh);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(x, y, Math.round(bw * pct), bh);
  }

  private drawEnemyHpBars(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    camera: THREE.PerspectiveCamera,
    w: number,
    h: number
  ): void {
    let drawn = 0;
    for (let i = 0; i < state.enemies.length && drawn < 60; i++) {
      const e = state.enemies[i];
      if (e.dead || e.isBoss || e.hp >= e.maxHp) continue;
      const eHeight = e.type === 'brute' ? 2.4 : e.type === 'bloater' ? 2.0 : e.type === 'hound' ? 1.15 : 1.85;
      const pt = this.project(toWorldX(e.x), eHeight, toWorldZ(e.y), camera);
      if (!pt.visible || pt.x < -30 || pt.x > w + 30 || pt.y < -30 || pt.y > h + 30) continue;

      const bw = e.type === 'brute' || e.type === 'bloater' ? 32 : 24;
      const bh = 3.5;
      const pct = Math.max(0, e.hp / Math.max(1, e.maxHp));
      const x = pt.x - bw / 2;
      const y = pt.y;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.fillRect(x - 1, y - 1, bw + 2, bh + 2);
      ctx.fillStyle = e.freezeTimer > 0 ? '#38bdf8' : '#dc2626';
      ctx.fillRect(x, y, bw * pct, bh);
      drawn++;
    }
  }

  private drawDamageNumbers(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    camera: THREE.PerspectiveCamera,
    w: number,
    h: number
  ): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < state.damageNumbers.length; i++) {
      const n = state.damageNumbers[i];
      const lifeRatio = Math.max(0, n.life / Math.max(0.01, n.maxLife));
      const rise = (1 - lifeRatio) * 1.4;
      const pt = this.project(toWorldX(n.x), 1.65 + rise, toWorldZ(n.y), camera);
      if (!pt.visible || pt.x < -50 || pt.x > w + 50 || pt.y < -50 || pt.y > h + 50) continue;

      const size = Math.round(14 * n.scale);
      ctx.save();
      ctx.globalAlpha = Math.min(1, lifeRatio * 1.55);
      ctx.font = `700 ${size}px "Chakra Petch", "Press Start 2P", monospace`;
      ctx.lineWidth = 3.8;
      ctx.strokeStyle = 'rgba(6, 8, 12, 0.94)';
      ctx.strokeText(n.text, pt.x, pt.y);
      ctx.fillStyle = n.color;
      ctx.fillText(n.text, pt.x, pt.y);
      ctx.restore();
    }
  }

  private drawOffscreenChestArrows(
    ctx: CanvasRenderingContext2D,
    pickups: PickupEntity[],
    camera: THREE.PerspectiveCamera,
    w: number,
    h: number,
    elapsedSec: number
  ): void {
    const pad = 44;
    const cx = w / 2;
    const cy = h / 2;
    const chestSprite = this.atlas.getPickupSprite('chest');

    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (p.type !== 'chest') continue;

      this.projVec.set(toWorldX(p.x), 0.7, toWorldZ(p.y)).project(camera);
      let sx = (this.projVec.x * 0.5 + 0.5) * w;
      let sy = (-this.projVec.y * 0.5 + 0.5) * h;

      // Flip vector cleanly if chest is behind camera plane
      if (this.projVec.z > 1) {
        sx = w - sx;
        sy = h - sy;
      }

      if (this.projVec.z >= -1 && this.projVec.z <= 1 && sx >= pad && sx <= w - pad && sy >= pad && sy <= h - pad) {
        continue;
      }

      const ang = Math.atan2(sy - cy, sx - cx);
      const maxX = cx - pad;
      const maxY = cy - pad - 18;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const t = Math.min(
        Math.abs(cos) > 0.001 ? maxX / Math.abs(cos) : Infinity,
        Math.abs(sin) > 0.001 ? maxY / Math.abs(sin) : Infinity
      );
      const ax = cx + cos * t;
      const ay = cy + sin * t;
      const pulse = 0.88 + Math.sin(elapsedSec * 9) * 0.12;

      ctx.save();
      ctx.translate(ax, ay);
      ctx.scale(pulse, pulse);

      ctx.fillStyle = 'rgba(12, 14, 20, 0.9)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(chestSprite, -11, -9, 22, 18);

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

  private drawAtmosphericOverlays(
    ctx: CanvasRenderingContext2D,
    state: RenderState,
    w: number,
    h: number
  ): void {
    // Subtle dark radial vignette framing the 3D scene
    const rOuter = Math.max(w, h) * 0.74;
    const vig = ctx.createRadialGradient(w / 2, h / 2, rOuter * 0.45, w / 2, h / 2, rOuter);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, state.stageId === 'hospital' ? 'rgba(5, 11, 14, 0.56)' : 'rgba(6, 9, 14, 0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Cryo ice-blue frost border
    if (state.cryoTimer > 0) {
      const a = Math.min(0.24, state.cryoTimer * 0.08);
      ctx.fillStyle = `rgba(56, 189, 248, ${a * 0.6})`;
      ctx.fillRect(0, 0, w, h);

      const frost = ctx.createRadialGradient(w / 2, h / 2, rOuter * 0.34, w / 2, h / 2, rOuter);
      frost.addColorStop(0, 'rgba(186, 230, 253, 0)');
      frost.addColorStop(1, `rgba(125, 211, 252, ${a * 1.65})`);
      ctx.fillStyle = frost;
      ctx.fillRect(0, 0, w, h);
    }

    // EMP bright flash
    if (state.empFlash > 0) {
      ctx.fillStyle = `rgba(224, 242, 254, ${Math.min(0.82, state.empFlash)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private drawOffscreenBeaconArrow(
    ctx: CanvasRenderingContext2D,
    beacon: NonNullable<RenderState['supplyBeacon']>,
    camera: THREE.PerspectiveCamera,
    w: number,
    h: number,
    elapsedSec: number
  ): void {
    const pad = 44;
    const cx = w / 2;
    const cy = h / 2;

    this.projVec.set(toWorldX(beacon.x), 1.0, toWorldZ(beacon.y)).project(camera);
    let sx = (this.projVec.x * 0.5 + 0.5) * w;
    let sy = (-this.projVec.y * 0.5 + 0.5) * h;
    if (this.projVec.z > 1) {
      sx = w - sx;
      sy = h - sy;
    }
    if (this.projVec.z >= -1 && this.projVec.z <= 1 && sx >= pad && sx <= w - pad && sy >= pad && sy <= h - pad) {
      return;
    }

    const ang = Math.atan2(sy - cy, sx - cx);
    const maxX = cx - pad;
    const maxY = cy - pad - 18;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const t = Math.min(
      Math.abs(cos) > 0.001 ? maxX / Math.abs(cos) : Infinity,
      Math.abs(sin) > 0.001 ? maxY / Math.abs(sin) : Infinity
    );
    const ax = cx + cos * t;
    const ay = cy + sin * t;
    const pulse = 0.88 + Math.sin(elapsedSec * 10) * 0.12;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(8, 20, 30, 0.9)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Small beacon tower glyph
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-2, -6, 4, 13);
    ctx.beginPath();
    ctx.arc(0, -6, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(ang);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(27, 0);
    ctx.lineTo(19, -6);
    ctx.lineTo(19, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawTacticalRadar(ctx: CanvasRenderingContext2D, state: RenderState, w: number, h: number): void {
    // Only draw radar during active runs with entities or clear viewport
    if (state.enemies.length === 0 && state.elapsedSec === 0) return;

    const isMobilePortrait = w < 640;
    const isShortLandscape = h <= 500;
    const size = isMobilePortrait ? 78 : isShortLandscape ? 80 : 112;
    const r = size / 2;
    const cx = isMobilePortrait ? w - r - 10 : isShortLandscape ? w - r - 12 : w - r - 16;
    let cy = isMobilePortrait ? 184 + r : isShortLandscape ? 88 + r : h - r - 52;
    if (isMobilePortrait || isShortLandscape) {
      const topRightEl = document.querySelector('.hud-top-right');
      if (topRightEl) {
        const rect = topRightEl.getBoundingClientRect();
        if (rect.height > 0) {
          cy = Math.max(cy, Math.ceil(rect.bottom) + 12 + r);
        }
      }
    }
    const radarRange = 640; // px world radius mapped onto radar circle
    const scale = (r - 4) / radarRange;

    ctx.save();
    ctx.translate(cx, cy);

    // Translucent dark-glass backing + crisp clip
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 12, 18, 0.72)';
    ctx.fill();
    ctx.save();
    ctx.clip();

    // Concentric tactical grid rings + crosshair
    ctx.strokeStyle = 'rgba(132, 204, 22, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.moveTo(0, -r);
    ctx.lineTo(0, r);
    ctx.stroke();

    // Rotating subtle sweep sector
    const sweep = (state.elapsedSec * 2.1) % (Math.PI * 2);
    ctx.fillStyle = 'rgba(132, 204, 22, 0.11)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, sweep - 0.55, sweep);
    ctx.closePath();
    ctx.fill();

    const px = state.player.x;
    const py = state.player.y;

    // Enemy dots (capped for crisp 60 FPS)
    const step = state.enemies.length > 120 ? Math.ceil(state.enemies.length / 120) : 1;
    for (let i = 0; i < state.enemies.length; i += step) {
      const e = state.enemies[i];
      if (e.dead || e.isBoss) continue;
      const dx = (e.x - px) * scale;
      const dy = (e.y - py) * scale;
      if (dx * dx + dy * dy > (r - 2) * (r - 2)) continue;
      ctx.fillStyle = e.type === 'stalker' ? 'rgba(192, 132, 252, 0.85)' : e.type === 'necro' ? 'rgba(16, 185, 129, 0.9)' : 'rgba(239, 68, 68, 0.78)';
      ctx.fillRect(dx - 1.2, dy - 1.2, 2.4, 2.4);
    }

    // Active bosses (large pulsing crimson diamond/dot, clamped to edge if far)
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead || !e.isBoss) continue;
      let dx = (e.x - px) * scale;
      let dy = (e.y - py) * scale;
      const d = Math.hypot(dx, dy);
      if (d > r - 5) {
        dx = (dx / d) * (r - 5);
        dy = (dy / d) * (r - 5);
      }
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(dx, dy, 3.8 + Math.sin(state.elapsedSec * 9) * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Supply chests (pulsing gold)
    for (let i = 0; i < state.pickups.length; i++) {
      const p = state.pickups[i];
      if (p.type !== 'chest') continue;
      let dx = (p.x - px) * scale;
      let dy = (p.y - py) * scale;
      const d = Math.hypot(dx, dy);
      if (d > r - 5) {
        dx = (dx / d) * (r - 5);
        dy = (dy / d) * (r - 5);
      }
      ctx.fillStyle = '#facc15';
      ctx.fillRect(dx - 2.5, dy - 2.5, 5, 5);
    }

    // Active supply beacon (pulsing cyan)
    if (state.supplyBeacon && state.supplyBeacon.active && !state.supplyBeacon.completed) {
      let dx = (state.supplyBeacon.x - px) * scale;
      let dy = (state.supplyBeacon.y - py) * scale;
      const d = Math.hypot(dx, dy);
      if (d > r - 5) {
        dx = (dx / d) * (r - 5);
        dy = (dy / d) * (r - 5);
      }
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(dx, dy, 4 + Math.sin(state.elapsedSec * 8) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(dx, dy, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player arrow at center
    const fAng = Math.atan2(state.player.facingY, state.player.facingX);
    ctx.save();
    ctx.rotate(fAng);
    ctx.fillStyle = '#a3e635';
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-4, -3.2);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore(); // exit clip

    // Outer tactical rim
    ctx.strokeStyle = 'rgba(132, 204, 22, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawTouchJoystick(
    ctx: CanvasRenderingContext2D,
    joy: NonNullable<RenderState['touchJoystick']>
  ): void {
    const baseR = 54;
    const dx = joy.curX - joy.originX;
    const dy = joy.curY - joy.originY;
    const dist = Math.hypot(dx, dy);
    const angle = dist > 0.01 ? Math.atan2(dy, dx) : 0;
    const clamped = Math.min(dist, baseR);
    const tx = dist > 0.01 ? joy.originX + Math.cos(angle) * clamped : joy.originX;
    const ty = dist > 0.01 ? joy.originY + Math.sin(angle) * clamped : joy.originY;
    const intensity = Math.min(1, dist / baseR);

    ctx.save();

    // Dark-glass translucent outer base ring
    const baseGrad = ctx.createRadialGradient(joy.originX, joy.originY, baseR * 0.15, joy.originX, joy.originY, baseR);
    baseGrad.addColorStop(0, 'rgba(12, 16, 22, 0.22)');
    baseGrad.addColorStop(1, 'rgba(12, 16, 22, 0.52)');
    ctx.fillStyle = baseGrad;
    ctx.beginPath();
    ctx.arc(joy.originX, joy.originY, baseR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(226, 232, 240, 0.26)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 4 subtle biohazard compass tick marks
    ctx.strokeStyle = 'rgba(132, 204, 22, 0.42)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(joy.originX + Math.cos(a) * (baseR - 8), joy.originY + Math.sin(a) * (baseR - 8));
      ctx.lineTo(joy.originX + Math.cos(a) * (baseR + 2), joy.originY + Math.sin(a) * (baseR + 2));
      ctx.stroke();
    }

    // Glowing directional arc toward thumb angle
    if (intensity > 0.12) {
      ctx.strokeStyle = `rgba(132, 204, 22, ${0.4 + intensity * 0.55})`;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(joy.originX, joy.originY, baseR, angle - 0.55, angle + 0.55);
      ctx.stroke();

      // Subtle connecting stem line from center to knob
      ctx.strokeStyle = `rgba(163, 230, 53, ${0.22 + intensity * 0.35})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(joy.originX, joy.originY);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }

    // Crisp glowing thumb knob
    ctx.shadowColor = 'rgba(132, 204, 22, 0.65)';
    ctx.shadowBlur = 10;
    const knobGrad = ctx.createRadialGradient(tx - 4, ty - 4, 2, tx, ty, 20);
    knobGrad.addColorStop(0, 'rgba(217, 249, 157, 0.92)');
    knobGrad.addColorStop(0.55, 'rgba(132, 204, 22, 0.82)');
    knobGrad.addColorStop(1, 'rgba(77, 124, 15, 0.85)');
    ctx.fillStyle = knobGrad;
    ctx.strokeStyle = 'rgba(247, 254, 231, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}
