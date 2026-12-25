import { getEnemyById } from '../data/enemies';
import { DIFFICULTIES, getStageById } from '../data/waves';
import type {
  BarrelEntity,
  DifficultyId,
  EnemyEntity,
  EnemyTypeId,
  FloorDecal,
  Particle,
  PlayerEntity,
  ProjectileEntity,
  StageId,
  WaveDef,
} from '../types';
import { SpatialHash } from './spatialHash';

export interface EnemySystemContext {
  stageId: StageId;
  difficultyId: DifficultyId;
  elapsedSec: number;
  player: PlayerEntity;
  enemies: EnemyEntity[];
  barrels: BarrelEntity[];
  projectiles: ProjectileEntity[];
  particles: Particle[];
  decals: FloorDecal[];
  enemyHash: SpatialHash<EnemyEntity>;
  viewportHalfW: number;
  viewportHalfH: number;
  nextUid: () => number;
  onHurtPlayer: (rawDamage: number) => void;
  onWaveAlert: (text: string) => void;
  onPlaySfx: (name: string) => void;
  onScreenShake: (intensity: number, duration: number) => void;
}

const MAX_ACTIVE_ENEMIES = 380;
const SPAWN_MARGIN = 110;
const DESPAWN_DIST = 1180;
const MAX_BARRELS = 10;

export function getStageCorridorHalfY(stageId: StageId): number | null {
  switch (stageId) {
    case 'hospital':
      return 340;
    case 'subway':
      return 295;
    case 'biolab':
      return 420;
    default:
      return null;
  }
}

export class EnemySystem {
  private spawnTimer = 0.25;
  private barrelTimer = 3.5;
  private triggeredBossWaves = new Set<number>();
  private triggeredBurstWaves = new Set<number>();
  private finalBossSpawned = false;
  private sepBuf: EnemyEntity[] = [];
  private activeBossRef: EnemyEntity | null = null;
  private miniBossSchedule = [150, 300, 450, 600, 750]; // 2:30, 5:00, 7:30, 10:00, 12:30
  private triggeredMiniBossTimes = new Set<number>();
  private ringSchedule = [240, 480, 660, 780]; // 4:00, 8:00, 11:00, 13:00
  private triggeredRings = new Set<number>();

  reset(): void {
    this.spawnTimer = 0.25;
    this.barrelTimer = 3.0;
    this.triggeredBossWaves.clear();
    this.triggeredBurstWaves.clear();
    this.triggeredMiniBossTimes.clear();
    this.triggeredRings.clear();
    this.finalBossSpawned = false;
    this.activeBossRef = null;
  }

  getActiveBoss(): EnemyEntity | null {
    if (this.activeBossRef && this.activeBossRef.dead) {
      this.activeBossRef = null;
    }
    return this.activeBossRef;
  }

  update(dt: number, ctx: EnemySystemContext): void {
    const stage = getStageById(ctx.stageId);
    const diff = DIFFICULTIES[ctx.difficultyId] ?? DIFFICULTIES.normal;
    const waveIdx = this.findWaveIndex(stage.waves, ctx.elapsedSec);
    const wave = stage.waves[waveIdx];

    // 1. Regular wave spawning
    if (wave) {
      this.updateWaveEvents(waveIdx, wave, ctx);

      const cap = Math.min(MAX_ACTIVE_ENEMIES, wave.maxEnemies || MAX_ACTIVE_ENEMIES);
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = Math.max(0.09, wave.spawnInterval * diff.spawnRateMult);
        if (ctx.enemies.length < cap) {
          // Spawn a small cluster when interval is low or enemy count is far below cap
          const deficit = cap - ctx.enemies.length;
          const batch = deficit > 60 ? 3 : deficit > 25 ? 2 : 1;
          for (let i = 0; i < batch; i++) {
            const type = this.pickWeightedType(wave);
            this.spawnEnemyAroundPlayer(type, wave, ctx);
          }
        }
      }
    }

    // Safety guarantee: ensure mini-bosses and final boss always spawn even if wave defs differ
    for (const t of this.miniBossSchedule) {
      if (ctx.elapsedSec >= t && !this.triggeredMiniBossTimes.has(t)) {
        this.triggeredMiniBossTimes.add(t);
        const waveHasBoss = stage.waves.some(
          (w) =>
            w.bossSpawn &&
            w.bossSpawn.type === 'butcher_boss' &&
            Math.abs(w.startSec - t) <= 15
        );
        if (!waveHasBoss) {
          this.spawnBoss('butcher_boss', 'El Carnicero Hazmat', ctx);
        }
      }
    }

    // Safety guarantee: encirclement rings at min 4, 8, 11, 13
    for (const t of this.ringSchedule) {
      if (ctx.elapsedSec >= t && !this.triggeredRings.has(t)) {
        this.triggeredRings.add(t);
        const waveHasRing = stage.waves.some(
          (w) => w.hordeBurst && Math.abs(w.startSec - t) <= 15
        );
        if (!waveHasRing) {
          this.spawnEncirclementRing(t >= 660 ? 'runner' : 'walker', 22, ctx);
          ctx.onWaveAlert('¡OLEADA DE CERCO!');
        }
      }
    }

    // Safety guarantee: final boss at 15:00
    if (ctx.elapsedSec >= stage.targetDurationSec && !this.finalBossSpawned) {
      this.finalBossSpawned = true;
      this.spawnBoss('patient_zero', 'Paciente Cero', ctx);
    }

    // 2. Destructible barrels / crates spawning
    this.updateBarrels(dt, ctx);

    // 3. Rebuild spatial hash and update enemy AI + soft separation + attacks
    this.updateEnemies(dt, ctx);

    // 4. Update enemy acid projectiles
    this.updateEnemyProjectiles(dt, ctx);
  }

  private findWaveIndex(waves: WaveDef[], elapsedSec: number): number {
    for (let i = 0; i < waves.length; i++) {
      if (elapsedSec >= waves[i].startSec && elapsedSec < waves[i].endSec) {
        return i;
      }
    }
    return waves.length - 1;
  }

  private updateWaveEvents(waveIdx: number, wave: WaveDef, ctx: EnemySystemContext): void {
    if (wave.bossSpawn && !this.triggeredBossWaves.has(waveIdx)) {
      this.triggeredBossWaves.add(waveIdx);
      const count = wave.bossSpawn.count ?? 1;
      for (let i = 0; i < count; i++) {
        const b = this.spawnBoss(wave.bossSpawn.type, wave.bossSpawn.label, ctx);
        if (wave.bossSpawn.type === 'patient_zero') {
          this.finalBossSpawned = true;
        }
        if (b && wave.bossSpawn.type === 'butcher_boss') {
          this.triggeredMiniBossTimes.add(
            this.miniBossSchedule.find((t) => Math.abs(t - wave.startSec) <= 15) ?? wave.startSec
          );
        }
      }
    }

    if (wave.hordeBurst && !this.triggeredBurstWaves.has(waveIdx)) {
      this.triggeredBurstWaves.add(waveIdx);
      const burst = wave.hordeBurst;
      if (burst.type === 'hound') {
        this.spawnHoundPack(burst.count, ctx);
      } else {
        this.spawnEncirclementRing(burst.type, burst.count, ctx);
      }
      if (burst.label) {
        ctx.onWaveAlert(burst.label);
      }
      // Mark matching ringSchedule entry as handled
      const nearRing = this.ringSchedule.find((t) => Math.abs(t - wave.startSec) <= 15);
      if (nearRing !== undefined) this.triggeredRings.add(nearRing);
    }
  }

  private pickWeightedType(wave: WaveDef): EnemyTypeId {
    const pool = wave.enemies;
    if (!pool || pool.length === 0) return 'walker';
    let total = 0;
    for (let i = 0; i < pool.length; i++) total += pool[i].weight;
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) return pool[i].type;
    }
    return pool[pool.length - 1].type;
  }

  private computeScaledHp(baseHp: number, ctx: EnemySystemContext, waveScale = 1): number {
    const diff = DIFFICULTIES[ctx.difficultyId] ?? DIFFICULTIES.normal;
    const elapsedMin = ctx.elapsedSec / 60;
    const mult =
      (1 + elapsedMin * 0.22 + Math.max(0, elapsedMin - 7) * 0.14) *
      (1 + ctx.player.level * 0.04) *
      diff.enemyHpMult *
      waveScale;
    return Math.round(baseHp * mult);
  }

  private clampToStage(x: number, y: number, radius: number, stageId: StageId): { x: number; y: number } {
    const halfY = getStageCorridorHalfY(stageId);
    if (halfY !== null) {
      const clampedY = Math.max(-halfY + radius, Math.min(halfY - radius, y));
      return { x, y: clampedY };
    }
    return { x, y };
  }

  private getSpawnPosition(ctx: EnemySystemContext, forcedAngle?: number): { x: number; y: number } {
    const rx = Math.max(460, ctx.viewportHalfW + SPAWN_MARGIN);
    const ry = Math.max(320, ctx.viewportHalfH + SPAWN_MARGIN);
    const halfY = getStageCorridorHalfY(ctx.stageId);
    if (halfY !== null) {
      // Spawn predominantly from left/right ends of corridor stages
      const side =
        forcedAngle !== undefined
          ? Math.cos(forcedAngle) >= 0
            ? 1
            : -1
          : Math.random() < 0.5
          ? -1
          : 1;
      const x = ctx.player.x + side * (rx + Math.random() * 110);
      const y = -halfY + 26 + Math.random() * (halfY * 2 - 52);
      return { x, y };
    }
    const angle = forcedAngle ?? Math.random() * Math.PI * 2;
    const x = ctx.player.x + Math.cos(angle) * (rx + Math.random() * 70);
    const y = ctx.player.y + Math.sin(angle) * (ry + Math.random() * 70);
    return { x, y };
  }

  private createEnemy(
    type: EnemyTypeId,
    x: number,
    y: number,
    ctx: EnemySystemContext,
    wave?: WaveDef,
    label?: string
  ): EnemyEntity {
    const def = getEnemyById(type);
    const diff = DIFFICULTIES[ctx.difficultyId] ?? DIFFICULTIES.normal;
    const clamped = this.clampToStage(x, y, def.radius, ctx.stageId);
    const hp = this.computeScaledHp(def.hp, ctx, wave?.hpScale ?? 1);
    const speed = def.speed * (wave?.speedScale ?? 1) * diff.enemySpeedMult;
    const damage = Math.max(1, Math.round(def.damage * diff.enemyDamageMult));

    const enemy: EnemyEntity = {
      uid: ctx.nextUid(),
      type,
      x: clamped.x,
      y: clamped.y,
      vx: 0,
      vy: 0,
      radius: def.radius,
      hp,
      maxHp: hp,
      speed,
      damage,
      xpValue: def.xpValue,
      knockbackResist: def.knockbackResist,
      isBoss: def.isBoss,
      hitFlash: 0,
      freezeTimer: 0,
      walkAnim: Math.random() * Math.PI * 2,
      attackTimer:
        type === 'spitter'
          ? 1.8 + Math.random() * 1.4
          : type === 'patient_zero'
          ? 3.2
          : type === 'butcher_boss'
          ? 4.0
          : 0,
      dead: false,
      label: label ?? (def.isBoss ? def.name : undefined),
    };
    return enemy;
  }

  private spawnEnemyAroundPlayer(type: EnemyTypeId, wave: WaveDef, ctx: EnemySystemContext): void {
    const pos = this.getSpawnPosition(ctx);
    ctx.enemies.push(this.createEnemy(type, pos.x, pos.y, ctx, wave));
  }

  private spawnBoss(type: EnemyTypeId, label: string, ctx: EnemySystemContext): EnemyEntity {
    const angle = Math.atan2(ctx.player.facingY, ctx.player.facingX);
    const pos = this.getSpawnPosition(ctx, angle);
    const boss = this.createEnemy(type, pos.x, pos.y, ctx, undefined, label);
    ctx.enemies.push(boss);
    this.activeBossRef = boss;
    ctx.onWaveAlert(`¡${label.toUpperCase()}!`);
    ctx.onPlaySfx('bossAlert');
    ctx.onScreenShake(6, 0.35);
    return boss;
  }

  private spawnHoundPack(count: number, ctx: EnemySystemContext): void {
    const dirAngle = Math.random() * Math.PI * 2;
    const basePos = this.getSpawnPosition(ctx, dirAngle);
    for (let i = 0; i < count; i++) {
      const jitterX = (Math.random() - 0.5) * 140;
      const jitterY = (Math.random() - 0.5) * 140;
      ctx.enemies.push(this.createEnemy('hound', basePos.x + jitterX, basePos.y + jitterY, ctx));
    }
  }

  private spawnEncirclementRing(type: EnemyTypeId, count: number, ctx: EnemySystemContext): void {
    const rx = Math.max(430, ctx.viewportHalfW + 50);
    const ry = Math.max(300, ctx.viewportHalfH + 50);
    const halfY = getStageCorridorHalfY(ctx.stageId);
    for (let i = 0; i < count; i++) {
      let x: number;
      let y: number;
      if (halfY !== null) {
        const side = i % 2 === 0 ? -1 : 1;
        const lane = Math.floor(i / 2) / Math.max(1, count / 2);
        x = ctx.player.x + side * (rx + (Math.random() - 0.5) * 80);
        y = -halfY + 32 + lane * (halfY * 2 - 64);
      } else {
        const a = (i / count) * Math.PI * 2;
        x = ctx.player.x + Math.cos(a) * rx;
        y = ctx.player.y + Math.sin(a) * ry;
      }
      ctx.enemies.push(this.createEnemy(type, x, y, ctx));
    }
  }

  private updateBarrels(dt: number, ctx: EnemySystemContext): void {
    // Prune very far barrels
    for (let i = ctx.barrels.length - 1; i >= 0; i--) {
      const b = ctx.barrels[i];
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
      if (Math.hypot(b.x - ctx.player.x, b.y - ctx.player.y) > DESPAWN_DIST) {
        ctx.barrels.splice(i, 1);
      }
    }

    this.barrelTimer -= dt;
    if (this.barrelTimer <= 0) {
      this.barrelTimer = 4.5 + Math.random() * 2.5;
      if (ctx.barrels.length < MAX_BARRELS) {
        const pos = this.getSpawnPosition(ctx);
        const clamped = this.clampToStage(pos.x, pos.y, 18, ctx.stageId);
        ctx.barrels.push({
          uid: ctx.nextUid(),
          x: clamped.x,
          y: clamped.y,
          hp: 10,
          maxHp: 10,
          hitFlash: 0,
          variant: Math.random() < 0.55 ? 'barrel' : 'crate',
        });
      }
    }
  }

  private updateEnemies(dt: number, ctx: EnemySystemContext): void {
    const { player, enemies, enemyHash } = ctx;

    // Populate spatial hash once per frame for separation & weapon hits
    enemyHash.clear();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.dead) enemyHash.insert(e);
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.dead) {
        enemies.splice(i, 1);
        continue;
      }

      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      const dxToP = player.x - e.x;
      const dyToP = player.y - e.y;
      const distSq = dxToP * dxToP + dyToP * dyToP;

      // Recycle far non-boss enemies ahead of the player
      if (!e.isBoss && distSq > DESPAWN_DIST * DESPAWN_DIST) {
        const pos = this.getSpawnPosition(ctx);
        const clamped = this.clampToStage(pos.x, pos.y, e.radius, ctx.stageId);
        e.x = clamped.x;
        e.y = clamped.y;
        continue;
      }

      const dist = Math.sqrt(distSq) || 1;

      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        // Frozen enemies gently damp knockback velocity and don't chase or attack
        e.vx *= Math.pow(0.05, dt);
        e.vy *= Math.pow(0.05, dt);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      } else {
        let dirX = dxToP / dist;
        let dirY = dyToP / dist;
        let moveFactor = 1;

        // Spitter keeps mid-distance and spits acid
        if (e.type === 'spitter') {
          if (dist < 260) {
            moveFactor = 0.15;
          } else if (dist < 320) {
            moveFactor = 0.4;
          }
          e.attackTimer -= dt;
          if (e.attackTimer <= 0 && dist < 520) {
            e.attackTimer = 3.0 + Math.random() * 1.1;
            const acidSpeed = 235;
            ctx.projectiles.push({
              uid: ctx.nextUid(),
              weaponId: 'chlorine', // Visual placeholder only (kind === 'enemy_acid')
              x: e.x,
              y: e.y,
              vx: dirX * acidSpeed,
              vy: dirY * acidSpeed,
              radius: 8,
              damage: e.damage,
              pierce: 1,
              life: 2.4,
              maxLife: 2.4,
              hitSet: new Set<number>(),
              kind: 'enemy_acid',
              angle: Math.atan2(dirY, dirX),
              color: '#a3e635',
              knockback: 0,
            });
          }
        }

        // Boss polish: Butcher Hazmat brief rush charge
        if (e.type === 'butcher_boss') {
          e.attackTimer -= dt;
          if (e.attackTimer <= 0 && dist < 440) {
            e.attackTimer = 4.6;
            e.vx += dirX * 260;
            e.vy += dirY * 260;
            ctx.onScreenShake(3.2, 0.14);
          }
        }

        // Boss polish: Patient Zero periodic radial 8-way acid burst
        if (e.type === 'patient_zero') {
          e.attackTimer -= dt;
          if (e.attackTimer <= 0) {
            e.attackTimer = 3.8;
            const acidSpeed = 240;
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * Math.PI * 2 + this.elapsedOrAnim(e);
              ctx.projectiles.push({
                uid: ctx.nextUid(),
                weaponId: 'chlorine',
                x: e.x,
                y: e.y,
                vx: Math.cos(a) * acidSpeed,
                vy: Math.sin(a) * acidSpeed,
                radius: 10,
                damage: Math.max(1, Math.round(e.damage * 0.72)),
                pierce: 1,
                life: 3.0,
                maxLife: 3.0,
                hitSet: new Set<number>(),
                kind: 'enemy_acid',
                angle: a,
                color: '#ef4444',
                knockback: 0,
              });
            }
            ctx.onScreenShake(4.0, 0.18);
          }
        }

        // Soft separation from neighbors so hordes look dense without stacking into 1 pixel
        let sepX = 0;
        let sepY = 0;
        enemyHash.queryRadius(e.x, e.y, e.radius * 2.1, this.sepBuf);
        const maxChecks = 8;
        let checked = 0;
        for (let j = 0; j < this.sepBuf.length && checked < maxChecks; j++) {
          const other = this.sepBuf[j];
          if (other === e || other.dead) continue;
          const sx = e.x - other.x;
          const sy = e.y - other.y;
          const minDist = e.radius + other.radius;
          const sd2 = sx * sx + sy * sy;
          if (sd2 > 0.01 && sd2 < minDist * minDist) {
            const sd = Math.sqrt(sd2);
            const push = (minDist - sd) / minDist;
            sepX += (sx / sd) * push * 1.6;
            sepY += (sy / sd) * push * 1.6;
            checked++;
          }
        }

        // Blend knockback velocity back to chase velocity
        const desiredVx = (dirX * moveFactor + sepX) * e.speed;
        const desiredVy = (dirY * moveFactor + sepY) * e.speed;
        const blend = Math.min(1, dt * 8);
        e.vx += (desiredVx - e.vx) * blend;
        e.vy += (desiredVy - e.vy) * blend;

        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.walkAnim += dt * (e.type === 'hound' || e.type === 'runner' ? 11 : 7);

        // Contact damage to player
        const contactR = e.radius + player.radius - 3;
        if (distSq <= contactR * contactR) {
          ctx.onHurtPlayer(e.damage);
        }
      }

      const halfY = getStageCorridorHalfY(ctx.stageId);
      if (halfY !== null) {
        e.y = Math.max(-halfY + e.radius, Math.min(halfY - e.radius, e.y));
      }
    }
  }

  private elapsedOrAnim(e: EnemyEntity): number {
    return (e.walkAnim * 0.25) % (Math.PI * 2);
  }

  private updateEnemyProjectiles(dt: number, ctx: EnemySystemContext): void {
    const { player, projectiles } = ctx;
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      if (p.kind !== 'enemy_acid') continue;

      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.life <= 0) {
        projectiles.splice(i, 1);
        continue;
      }

      const dx = p.x - player.x;
      const dy = p.y - player.y;
      const hitR = p.radius + player.radius - 2;
      if (dx * dx + dy * dy <= hitR * hitR) {
        ctx.onHurtPlayer(p.damage);
        ctx.particles.push({
          x: p.x,
          y: p.y,
          vx: (Math.random() - 0.5) * 60,
          vy: (Math.random() - 0.5) * 60,
          size: 4,
          color: '#a3e635',
          life: 0.25,
          maxLife: 0.25,
        });
        projectiles.splice(i, 1);
      }
    }
  }

  /**
   * Triggers bloater death toxic AoE explosion.
   */
  triggerBloaterExplosion(enemy: EnemyEntity, ctx: EnemySystemContext): void {
    const blastRadius = 82;
    ctx.decals.push({
      x: enemy.x,
      y: enemy.y,
      radius: blastRadius * 0.78,
      color: '#4d7c0f',
      alpha: 0.42,
      kind: 'scorch',
    });
    if (ctx.decals.length > 180) {
      ctx.decals.splice(0, ctx.decals.length - 180);
    }

    // Burst of toxic particles
    const count = 18;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 145;
      ctx.particles.push({
        x: enemy.x,
        y: enemy.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 4 + Math.random() * 4,
        color: i % 2 === 0 ? '#a3e635' : '#65a30d',
        life: 0.35 + Math.random() * 0.22,
        maxLife: 0.57,
      });
    }

    const dx = ctx.player.x - enemy.x;
    const dy = ctx.player.y - enemy.y;
    if (dx * dx + dy * dy <= blastRadius * blastRadius) {
      ctx.onHurtPlayer(Math.round(enemy.damage * 1.15));
    }
    ctx.onScreenShake(3.2, 0.14);
  }
}
