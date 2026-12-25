import { getWeaponById } from '../data/weapons';
import type {
  BarrelEntity,
  DamageNumber,
  EnemyEntity,
  FloorDecal,
  Particle,
  PlayerEntity,
  ProjectileEntity,
  WeaponInstance,
  WeaponLevelDef,
} from '../types';
import { SpatialHash } from './spatialHash';

export interface WeaponContext {
  player: PlayerEntity;
  enemies: EnemyEntity[];
  barrels: BarrelEntity[];
  projectiles: ProjectileEntity[];
  damageNumbers: DamageNumber[];
  particles: Particle[];
  decals: FloorDecal[];
  enemyHash: SpatialHash<EnemyEntity>;
  cameraX: number;
  cameraY: number;
  viewportHalfW: number;
  viewportHalfH: number;
  nextUid: () => number;
  onDamageEnemy: (enemy: EnemyEntity, damage: number, isCrit: boolean, weapon: WeaponInstance, knockbackX: number, knockbackY: number) => void;
  onDamageBarrel: (barrel: BarrelEntity, damage: number) => void;
  onHealPlayer: (amount: number, showNumber?: boolean) => void;
  onPlaySfx: (name: string) => void;
  onScreenShake: (intensity: number, duration: number) => void;
}

interface PendingLightning {
  delay: number;
  x: number;
  y: number;
  radius: number;
  damage: number;
  knockback: number;
  stunSec: number;
  weapon: WeaponInstance;
  color: string;
}

interface PendingNuke {
  delay: number;
  x: number;
  y: number;
  radius: number;
  damage: number;
  knockback: number;
  weapon: WeaponInstance;
  color: string;
}

interface BoomerangMeta {
  age: number;
  returned: boolean;
  returnSpeed: number;
  rehitTimer: number;
}

const DEFAULT_BASE_COLORS: Record<string, string> = {
  machete: '#e2e8f0',
  bloodsaw: '#ef4444',
  pistol: '#fde047',
  vector: '#facc15',
  knives: '#cbd5e1',
  needlestorm: '#e0f2fe',
  molotov: '#f97316',
  napalm_hell: '#38bdf8',
  saws: '#94a3b8',
  shredder_ring: '#fb923c',
  chlorine: '#84cc16',
  bio_plague: '#dc2626',
  tesla: '#67e8f9',
  emp_storm: '#38bdf8',
  shotgun: '#fbbf24',
  shrapnel_cannon: '#f97316',
  flamethrower: '#f97316',
  hellstorm_jet: '#38bdf8',
  boomerang: '#cbd5e1',
  vortex_glaive: '#a855f7',
  turret: '#f59e0b',
  railgun_drone: '#22d3ee',
  grenade: '#84cc16',
  orbital_nuke: '#ef4444',
};

export class WeaponSystem {
  // Periodic hit cooldowns for persistent projectiles (fire_zone, saw, aura_pulse)
  private rehitTimers = new Map<number, Map<number, number>>();
  // Pending delayed EMP second strikes
  private pendingStrikes: PendingLightning[] = [];
  // Pending delayed orbital nuke detonations
  private pendingNukes: PendingNuke[] = [];
  // Boomerang return state
  private boomerangMeta = new Map<number, BoomerangMeta>();
  // Per-drone fire timers
  private droneFireTimers = new Map<number, number>();
  // SFX throttling timers so rapid hits never clip Web Audio
  private sfxCooldowns = new Map<string, number>();
  // Reusable scratch buffer for spatial queries
  private queryBuf: EnemyEntity[] = [];
  // Track orbit base phase per weapon so permanent saws/drones rotate smoothly
  private orbitPhase = 0;

  reset(): void {
    this.rehitTimers.clear();
    this.pendingStrikes.length = 0;
    this.pendingNukes.length = 0;
    this.boomerangMeta.clear();
    this.droneFireTimers.clear();
    this.sfxCooldowns.clear();
    this.orbitPhase = 0;
  }

  private playThrottled(name: string, minInterval: number, ctx: WeaponContext): void {
    const t = this.sfxCooldowns.get(name) ?? 0;
    if (t <= 0) {
      this.sfxCooldowns.set(name, minInterval);
      ctx.onPlaySfx(name);
    }
  }

  private rollCrit(player: PlayerEntity, weaponId: string): { mult: number; isCrit: boolean } {
    let baseCrit = 0.06 + player.stats.luck * 0.08;
    if (weaponId === 'bloodsaw') baseCrit += 0.22;
    if (weaponId === 'vector' || weaponId === 'needlestorm') baseCrit += 0.08;
    if (weaponId === 'shrapnel_cannon' || weaponId === 'hellstorm_jet') baseCrit += 0.14;
    if (weaponId === 'railgun_drone' || weaponId === 'orbital_nuke') baseCrit += 0.18;
    const isCrit = Math.random() < Math.min(0.82, baseCrit);
    return { mult: isCrit ? (weaponId === 'bloodsaw' ? 2.1 : 1.75) : 1, isCrit };
  }

  private getEffectiveLevel(weapon: WeaponInstance): WeaponLevelDef {
    const def = getWeaponById(weapon.id);
    const idx = Math.max(0, Math.min(def.levels.length - 1, weapon.level - 1));
    return def.levels[idx];
  }

  private scaledDamage(base: number, player: PlayerEntity): number {
    return base * player.stats.might;
  }

  private scaledCooldown(base: number, player: PlayerEntity): number {
    const frenzyMult = player.comboTier >= 3 ? 0.78 : player.comboTier >= 2 ? 0.87 : 1;
    return Math.max(0.05, base * Math.max(0.25, player.stats.cooldown) * frenzyMult);
  }

  private scaledAmount(base: number, player: PlayerEntity): number {
    return Math.max(1, Math.round(base + player.stats.amount));
  }

  private scaledArea(base: number, player: PlayerEntity): number {
    return base * player.stats.area;
  }

  private scaledSpeed(base: number, player: PlayerEntity): number {
    return base * player.stats.projectileSpeed;
  }

  private scaledDuration(base: number, player: PlayerEntity): number {
    return base * player.stats.duration;
  }

  update(dt: number, ctx: WeaponContext): void {
    // Tick SFX throttles
    for (const [key, val] of this.sfxCooldowns) {
      const next = val - dt;
      if (next <= 0) this.sfxCooldowns.delete(key);
      else this.sfxCooldowns.set(key, next);
    }

    // Tick periodic re-hit cooldowns
    for (const [projUid, map] of this.rehitTimers) {
      for (const [enemyUid, timer] of map) {
        const next = timer - dt;
        if (next <= 0) map.delete(enemyUid);
        else map.set(enemyUid, next);
      }
      if (map.size === 0) {
        this.rehitTimers.delete(projUid);
      }
    }

    // Advance global orbit phase
    this.orbitPhase += dt;

    // Process pending delayed lightning strikes (emp_storm double strikes)
    this.updatePendingStrikes(dt, ctx);
    // Process pending delayed orbital nuke blasts
    this.updatePendingNukes(dt, ctx);

    // Tick & fire player weapons
    const { player } = ctx;
    for (let i = 0; i < player.weapons.length; i++) {
      const weapon = player.weapons[i];
      if (weapon.id === 'chlorine' || weapon.id === 'bio_plague') {
        this.maintainAura(weapon, ctx);
        continue;
      }
      if (weapon.id === 'shredder_ring') {
        this.maintainShredderRing(weapon, ctx);
        continue;
      }
      if (weapon.id === 'turret' || weapon.id === 'railgun_drone') {
        this.maintainDrones(weapon, dt, ctx);
        continue;
      }

      weapon.cooldownTimer -= dt;
      if (weapon.cooldownTimer <= 0) {
        const fired = this.fireWeapon(weapon, ctx);
        const lv = this.getEffectiveLevel(weapon);
        if (fired) {
          weapon.cooldownTimer = this.scaledCooldown(lv.cooldown, player);
        } else {
          // If no valid target yet (e.g. pistol/tesla), retry soon without wasting cooldown
          weapon.cooldownTimer = 0.12;
        }
      }
    }

    // Update all player projectiles and check collisions
    this.updateProjectiles(dt, ctx);
  }

  private updatePendingStrikes(dt: number, ctx: WeaponContext): void {
    for (let i = this.pendingStrikes.length - 1; i >= 0; i--) {
      const s = this.pendingStrikes[i];
      s.delay -= dt;
      if (s.delay <= 0) {
        this.pendingStrikes.splice(i, 1);
        this.executeLightningStrike(
          s.x,
          s.y,
          s.radius,
          s.damage,
          s.knockback,
          s.stunSec,
          s.weapon,
          s.color,
          ctx
        );
      }
    }
  }

  private updatePendingNukes(dt: number, ctx: WeaponContext): void {
    for (let i = this.pendingNukes.length - 1; i >= 0; i--) {
      const n = this.pendingNukes[i];
      n.delay -= dt;
      if (n.delay <= 0) {
        this.pendingNukes.splice(i, 1);
        this.executeExplosion(n.x, n.y, n.radius, n.damage, n.knockback, n.weapon, n.color, true, ctx);
      }
    }
  }

  private maintainDrones(weapon: WeaponInstance, dt: number, ctx: WeaponContext): void {
    const lv = this.getEffectiveLevel(weapon);
    const isEvolved = weapon.id === 'railgun_drone';
    const desiredCount = Math.min(6, this.scaledAmount(lv.amount, ctx.player));
    const orbitRadius = (isEvolved ? 74 : 62) * Math.min(1.4, Math.max(0.85, ctx.player.stats.area));
    const color = getWeaponById(weapon.id).color || DEFAULT_BASE_COLORS[weapon.id];

    const existing = ctx.projectiles.filter(
      (p) => p.kind === 'turret_drone' && p.weaponId === weapon.id
    );

    if (existing.length < desiredCount) {
      for (let i = existing.length; i < desiredCount; i++) {
        const uid = ctx.nextUid();
        const drone: ProjectileEntity = {
          uid,
          weaponId: weapon.id,
          x: ctx.player.x,
          y: ctx.player.y,
          vx: 0,
          vy: 0,
          radius: 12,
          damage: this.scaledDamage(lv.damage, ctx.player),
          pierce: 9999,
          life: 999,
          maxLife: 999,
          hitSet: new Set<number>(),
          kind: 'turret_drone',
          angle: 0,
          orbitAngle: (i / desiredCount) * Math.PI * 2,
          orbitRadius,
          color,
          knockback: lv.knockback,
        };
        existing.push(drone);
        ctx.projectiles.push(drone);
        this.droneFireTimers.set(uid, 0.15 + i * 0.18);
      }
    }

    const baseAngle = this.orbitPhase * (isEvolved ? 1.5 : 1.15);
    const fireCooldown = this.scaledCooldown(lv.cooldown, ctx.player);
    const maxRange = isEvolved ? 640 : 520;

    for (let i = 0; i < existing.length; i++) {
      const drone = existing[i];
      drone.orbitAngle = baseAngle + (i / existing.length) * Math.PI * 2;
      drone.orbitRadius = orbitRadius;
      drone.x = ctx.player.x + Math.cos(drone.orbitAngle) * orbitRadius;
      drone.y = ctx.player.y + Math.sin(drone.orbitAngle) * orbitRadius;
      drone.color = color;
      drone.life = 999;
      drone.maxLife = 999;

      let timer = (this.droneFireTimers.get(drone.uid) ?? 0.2) - dt;
      if (timer <= 0) {
        const target = ctx.enemyHash.findNearest(drone.x, drone.y, maxRange, (e) => !e.dead);
        if (target) {
          const angle = Math.atan2(target.y - drone.y, target.x - drone.x);
          drone.angle = angle;
          const damage = this.scaledDamage(lv.damage, ctx.player);
          if (isEvolved) {
            // Instant piercing cyan railgun beam from drone through enemy
            const beamLen = 620 * Math.min(1.5, Math.max(0.9, ctx.player.stats.area));
            const endX = drone.x + Math.cos(angle) * beamLen;
            const endY = drone.y + Math.sin(angle) * beamLen;
            ctx.projectiles.push({
              uid: ctx.nextUid(),
              weaponId: weapon.id,
              x: drone.x,
              y: drone.y,
              vx: 0,
              vy: 0,
              radius: 12 * ctx.player.stats.area,
              damage,
              pierce: 9999,
              life: 0.22,
              maxLife: 0.22,
              hitSet: new Set<number>(),
              kind: 'rail_beam',
              angle,
              color: '#22d3ee',
              knockback: lv.knockback,
              targetX: endX,
              targetY: endY,
            });
            this.damageAlongSegment(drone.x, drone.y, endX, endY, 16 * ctx.player.stats.area, damage, lv.knockback, weapon, ctx);
            this.spawnBurst(drone.x + Math.cos(angle) * 14, drone.y + Math.sin(angle) * 14, '#67e8f9', 4, 120, ctx);
            this.playThrottled('lightning', 0.14, ctx);
          } else {
            const speed = this.scaledSpeed(lv.speed || 620, ctx.player);
            ctx.projectiles.push({
              uid: ctx.nextUid(),
              weaponId: weapon.id,
              x: drone.x + Math.cos(angle) * 12,
              y: drone.y + Math.sin(angle) * 12,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              radius: 5.5 * ctx.player.stats.area,
              damage,
              pierce: lv.pierce,
              life: lv.duration || 1.1,
              maxLife: lv.duration || 1.1,
              hitSet: new Set<number>(),
              kind: 'bullet',
              angle,
              color: '#fbbf24',
              knockback: lv.knockback,
            });
            this.playThrottled('pistol', 0.11, ctx);
          }
          timer = fireCooldown;
        } else {
          timer = 0.15;
        }
      }
      this.droneFireTimers.set(drone.uid, timer);
    }
  }

  private damageAlongSegment(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    halfWidth: number,
    damage: number,
    knockback: number,
    weapon: WeaponInstance,
    ctx: WeaponContext
  ): void {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const lenSq = sx * sx + sy * sy || 1;
    const len = Math.sqrt(lenSq);
    const dirX = sx / len;
    const dirY = sy / len;

    for (let i = 0; i < ctx.enemies.length; i++) {
      const e = ctx.enemies[i];
      if (e.dead) continue;
      const t = Math.max(0, Math.min(1, ((e.x - x1) * sx + (e.y - y1) * sy) / lenSq));
      const px = x1 + sx * t;
      const py = y1 + sy * t;
      const dx = e.x - px;
      const dy = e.y - py;
      const hitR = halfWidth + e.radius;
      if (dx * dx + dy * dy <= hitR * hitR) {
        const { mult, isCrit } = this.rollCrit(ctx.player, weapon.id);
        ctx.onDamageEnemy(e, damage * mult, isCrit, weapon, dirX * knockback, dirY * knockback);
      }
    }

    for (let i = 0; i < ctx.barrels.length; i++) {
      const b = ctx.barrels[i];
      if (b.hp <= 0) continue;
      const t = Math.max(0, Math.min(1, ((b.x - x1) * sx + (b.y - y1) * sy) / lenSq));
      const px = x1 + sx * t;
      const py = y1 + sy * t;
      if (Math.hypot(b.x - px, b.y - py) <= halfWidth + 16) {
        ctx.onDamageBarrel(b, damage);
      }
    }
  }

  private maintainAura(weapon: WeaponInstance, ctx: WeaponContext): void {
    const lv = this.getEffectiveLevel(weapon);
    const radius = this.scaledArea(72 * lv.area, ctx.player);
    const color = getWeaponById(weapon.id).color || DEFAULT_BASE_COLORS[weapon.id];

    let aura = ctx.projectiles.find(
      (p) => p.kind === 'aura_pulse' && p.weaponId === weapon.id
    );
    if (!aura) {
      aura = {
        uid: ctx.nextUid(),
        weaponId: weapon.id,
        x: ctx.player.x,
        y: ctx.player.y,
        vx: 0,
        vy: 0,
        radius,
        damage: this.scaledDamage(lv.damage, ctx.player),
        pierce: 9999,
        life: 999,
        maxLife: 999,
        hitSet: new Set<number>(),
        kind: 'aura_pulse',
        angle: 0,
        color,
        knockback: lv.knockback,
      };
      ctx.projectiles.push(aura);
    } else {
      aura.x = ctx.player.x;
      aura.y = ctx.player.y;
      aura.radius = radius;
      aura.damage = this.scaledDamage(lv.damage, ctx.player);
      aura.knockback = lv.knockback;
      aura.color = color;
      aura.life = 999;
      aura.maxLife = 999;
    }
  }

  private maintainShredderRing(weapon: WeaponInstance, ctx: WeaponContext): void {
    const lv = this.getEffectiveLevel(weapon);
    const desiredCount = this.scaledAmount(lv.amount, ctx.player);
    const orbitRadius = this.scaledArea(88 * lv.area, ctx.player);
    const angularSpeed = lv.speed * ctx.player.stats.projectileSpeed;
    const damage = this.scaledDamage(lv.damage, ctx.player);
    const color = getWeaponById(weapon.id).color || DEFAULT_BASE_COLORS.shredder_ring;

    const existing = ctx.projectiles.filter(
      (p) => p.kind === 'saw' && p.weaponId === 'shredder_ring'
    );

    if (existing.length < desiredCount) {
      for (let i = existing.length; i < desiredCount; i++) {
        const saw: ProjectileEntity = {
          uid: ctx.nextUid(),
          weaponId: 'shredder_ring',
          x: ctx.player.x,
          y: ctx.player.y,
          vx: angularSpeed,
          vy: 0,
          radius: 19 * ctx.player.stats.area,
          damage,
          pierce: 9999,
          life: 999,
          maxLife: 999,
          hitSet: new Set<number>(),
          kind: 'saw',
          angle: 0,
          orbitAngle: (i / desiredCount) * Math.PI * 2,
          orbitRadius,
          color,
          knockback: lv.knockback,
        };
        existing.push(saw);
        ctx.projectiles.push(saw);
      }
    }

    // Re-distribute evenly and keep alive forever
    const baseAngle = this.orbitPhase * angularSpeed;
    for (let i = 0; i < existing.length; i++) {
      const saw = existing[i];
      saw.orbitAngle = baseAngle + (i / existing.length) * Math.PI * 2;
      saw.orbitRadius = orbitRadius;
      saw.vx = angularSpeed;
      saw.radius = 19 * ctx.player.stats.area;
      saw.damage = damage;
      saw.knockback = lv.knockback;
      saw.color = color;
      saw.life = 999;
      saw.maxLife = 999;
    }
  }

  private fireWeapon(weapon: WeaponInstance, ctx: WeaponContext): boolean {
    const lv = this.getEffectiveLevel(weapon);
    const color = getWeaponById(weapon.id).color || DEFAULT_BASE_COLORS[weapon.id] || '#ffffff';

    switch (weapon.id) {
      case 'machete':
      case 'bloodsaw':
        return this.fireSlash(weapon, lv, color, ctx);
      case 'pistol':
      case 'vector':
        return this.fireAutoGun(weapon, lv, color, ctx);
      case 'knives':
      case 'needlestorm':
        return this.fireKnives(weapon, lv, color, ctx);
      case 'molotov':
      case 'napalm_hell':
        return this.fireMolotov(weapon, lv, color, ctx);
      case 'saws':
        return this.fireSaws(weapon, lv, color, ctx);
      case 'tesla':
      case 'emp_storm':
        return this.fireLightning(weapon, lv, color, ctx);
      case 'shotgun':
      case 'shrapnel_cannon':
        return this.fireShotgun(weapon, lv, color, ctx);
      case 'flamethrower':
      case 'hellstorm_jet':
        return this.fireFlamethrower(weapon, lv, color, ctx);
      case 'boomerang':
      case 'vortex_glaive':
        return this.fireBoomerang(weapon, lv, color, ctx);
      case 'grenade':
        return this.fireGrenade(weapon, lv, color, ctx);
      case 'orbital_nuke':
        return this.fireOrbitalNuke(weapon, lv, color, ctx);
      default:
        return false;
    }
  }

  private fireFlamethrower(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const isEvolved = weapon.id === 'hellstorm_jet';
    const amount = Math.min(8, this.scaledAmount(lv.amount, player));
    const speed = this.scaledSpeed(lv.speed || (isEvolved ? 380 : 300), player);
    const damage = this.scaledDamage(lv.damage, player);
    const baseAngle = Math.atan2(player.facingY, player.facingX);
    const jets = isEvolved ? 2 : 1;

    for (let j = 0; j < jets; j++) {
      const jetAngle = isEvolved ? baseAngle + (j === 0 ? -0.22 : 0.22) : baseAngle;
      for (let i = 0; i < amount; i++) {
        const spread = (Math.random() - 0.5) * (isEvolved ? 0.55 : 0.42);
        const a = jetAngle + spread;
        const speedMult = 0.8 + Math.random() * 0.4;
        ctx.projectiles.push({
          uid: ctx.nextUid(),
          weaponId: weapon.id,
          x: player.x + Math.cos(jetAngle) * 18,
          y: player.y + Math.sin(jetAngle) * 18,
          vx: Math.cos(a) * speed * speedMult,
          vy: Math.sin(a) * speed * speedMult,
          radius: (isEvolved ? 22 : 16) * lv.area * player.stats.area,
          damage,
          pierce: lv.pierce,
          life: this.scaledDuration(lv.duration || 0.46, player) * (0.85 + Math.random() * 0.3),
          maxLife: this.scaledDuration(lv.duration || 0.46, player),
          hitSet: new Set<number>(),
          kind: 'flame',
          angle: a,
          color: isEvolved ? (i % 2 === 0 ? '#38bdf8' : '#fb923c') : color,
          knockback: lv.knockback,
        });
      }
    }

    this.playThrottled('molotov', isEvolved ? 0.14 : 0.18, ctx);
    return true;
  }

  private fireBoomerang(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const isEvolved = weapon.id === 'vortex_glaive';
    const amount = this.scaledAmount(lv.amount, player);
    const speed = this.scaledSpeed(lv.speed || (isEvolved ? 480 : 390), player);
    const damage = this.scaledDamage(lv.damage, player);
    const duration = this.scaledDuration(lv.duration || 1.65, player);

    const nearest = ctx.enemyHash.findNearest(player.x, player.y, 520, (e) => !e.dead);
    const baseAngle = nearest
      ? Math.atan2(nearest.y - player.y, nearest.x - player.x)
      : Math.atan2(player.facingY, player.facingX);

    for (let i = 0; i < amount; i++) {
      const spread = amount === 1 ? 0 : (i / amount) * Math.PI * 2;
      const a = isEvolved && amount >= 3 ? baseAngle + spread : baseAngle + (i - (amount - 1) * 0.5) * 0.36;
      const uid = ctx.nextUid();
      ctx.projectiles.push({
        uid,
        weaponId: weapon.id,
        x: player.x + Math.cos(a) * 18,
        y: player.y + Math.sin(a) * 18,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: (isEvolved ? 26 : 16) * lv.area * player.stats.area,
        damage,
        pierce: 9999,
        life: duration,
        maxLife: duration,
        hitSet: new Set<number>(),
        kind: 'boomerang',
        angle: 0,
        color,
        knockback: lv.knockback,
      });
      this.boomerangMeta.set(uid, {
        age: 0,
        returned: false,
        returnSpeed: speed * 1.15,
        rehitTimer: 0.28,
      });
    }

    this.playThrottled('knife', 0.14, ctx);
    return true;
  }

  private fireGrenade(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const amount = this.scaledAmount(lv.amount, player);
    const damage = this.scaledDamage(lv.damage, player);
    const flightTime = 0.58;

    ctx.enemyHash.queryRadius(player.x, player.y, 460, this.queryBuf);

    for (let i = 0; i < amount; i++) {
      let tx: number;
      let ty: number;
      if (this.queryBuf.length > 0 && Math.random() < 0.85) {
        const pick = this.queryBuf[Math.floor(Math.random() * this.queryBuf.length)];
        tx = pick.x + (Math.random() - 0.5) * 50;
        ty = pick.y + (Math.random() - 0.5) * 50;
      } else {
        const a = Math.atan2(player.facingY, player.facingX) + (Math.random() - 0.5) * 0.9;
        const dist = 160 + Math.random() * 170;
        tx = player.x + Math.cos(a) * dist;
        ty = player.y + Math.sin(a) * dist;
      }

      ctx.projectiles.push({
        uid: ctx.nextUid(),
        weaponId: weapon.id,
        x: player.x,
        y: player.y,
        vx: (tx - player.x) / flightTime,
        vy: (ty - player.y) / flightTime,
        radius: 10,
        damage,
        pierce: 9999,
        life: flightTime,
        maxLife: flightTime,
        hitSet: new Set<number>(),
        kind: 'grenade',
        angle: 0,
        color,
        knockback: lv.knockback,
        targetX: tx,
        targetY: ty,
      });
    }

    this.playThrottled('shotgun', 0.18, ctx);
    return true;
  }

  private fireOrbitalNuke(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const amount = Math.min(5, this.scaledAmount(lv.amount, player));
    const radius = this.scaledArea(135 * lv.area, player);
    const damage = this.scaledDamage(lv.damage, player);

    const minX = ctx.cameraX - ctx.viewportHalfW + 50;
    const maxX = ctx.cameraX + ctx.viewportHalfW - 50;
    const minY = ctx.cameraY - ctx.viewportHalfH + 50;
    const maxY = ctx.cameraY + ctx.viewportHalfH - 50;

    const candidates: EnemyEntity[] = [];
    for (let i = 0; i < ctx.enemies.length; i++) {
      const e = ctx.enemies[i];
      if (!e.dead && e.x >= minX && e.x <= maxX && e.y >= minY && e.y <= maxY) {
        candidates.push(e);
      }
    }
    if (candidates.length === 0) return false;

    for (let i = 0; i < amount; i++) {
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      const tx = pick.x + (Math.random() - 0.5) * 35;
      const ty = pick.y + (Math.random() - 0.5) * 35;
      const telegraphDelay = 0.28 + i * 0.12;

      ctx.projectiles.push({
        uid: ctx.nextUid(),
        weaponId: weapon.id,
        x: tx,
        y: ty,
        vx: 0,
        vy: 0,
        radius,
        damage,
        pierce: 9999,
        life: telegraphDelay + 0.55,
        maxLife: telegraphDelay + 0.55,
        hitSet: new Set<number>(),
        kind: 'nuke_strike',
        angle: 0,
        color,
        knockback: lv.knockback,
      });

      this.pendingNukes.push({
        delay: telegraphDelay,
        x: tx,
        y: ty,
        radius,
        damage,
        knockback: lv.knockback,
        weapon,
        color: '#fb923c',
      });
    }

    this.playThrottled('bossAlert', 0.5, ctx);
    return true;
  }

  private executeExplosion(
    x: number,
    y: number,
    radius: number,
    damage: number,
    knockback: number,
    weapon: WeaponInstance,
    color: string,
    isNuke: boolean,
    ctx: WeaponContext
  ): void {
    ctx.enemyHash.queryRadius(x, y, radius + 30, this.queryBuf);
    for (let i = 0; i < this.queryBuf.length; i++) {
      const e = this.queryBuf[i];
      if (e.dead) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      if (dx * dx + dy * dy > (radius + e.radius) * (radius + e.radius)) continue;
      const dist = Math.hypot(dx, dy) || 1;
      const { mult, isCrit } = this.rollCrit(ctx.player, weapon.id);
      ctx.onDamageEnemy(e, damage * mult, isCrit, weapon, (dx / dist) * knockback, (dy / dist) * knockback);
    }

    for (let i = 0; i < ctx.barrels.length; i++) {
      const b = ctx.barrels[i];
      if (b.hp > 0 && Math.hypot(b.x - x, b.y - y) <= radius + 20) {
        ctx.onDamageBarrel(b, damage);
      }
    }

    ctx.decals.push({
      x,
      y,
      radius: radius * (isNuke ? 0.72 : 0.65),
      color: '#1c1917',
      alpha: isNuke ? 0.55 : 0.44,
      kind: 'scorch',
    });
    if (ctx.decals.length > 180) ctx.decals.splice(0, ctx.decals.length - 180);

    this.spawnBurst(x, y, color, isNuke ? 22 : 12, isNuke ? 240 : 165, ctx);
    ctx.onScreenShake(isNuke ? 7.5 : 4.2, isNuke ? 0.28 : 0.16);
    this.playThrottled(isNuke ? 'emp' : 'shotgun', isNuke ? 0.16 : 0.12, ctx);
  }

  private fireSlash(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const isEvolved = weapon.id === 'bloodsaw';
    const amount = this.scaledAmount(lv.amount, player);
    const range = this.scaledArea(108 * lv.area, player);
    const damage = this.scaledDamage(lv.damage, player);
    const facingAngle = Math.atan2(player.facingY, player.facingX);
    const baseDir = player.facingX < -0.1 ? Math.PI : Math.abs(player.facingX) >= 0.1 ? 0 : facingAngle;

    for (let i = 0; i < amount; i++) {
      // Alternate front and back cleaves for classic Vampire Survivors whip/machete feel
      const side = i % 2 === 0 ? 0 : Math.PI;
      const row = Math.floor(i / 2);
      const yOffset = row === 0 ? 0 : (row % 2 === 1 ? -28 : 28) * Math.ceil(row / 2);
      const angle = baseDir + side;
      const offsetDist = range * (isEvolved ? 0.56 : 0.52);

      const proj: ProjectileEntity = {
        uid: ctx.nextUid(),
        weaponId: weapon.id,
        x: player.x + Math.cos(angle) * offsetDist,
        y: player.y + Math.sin(angle) * offsetDist + yOffset,
        vx: 0,
        vy: 0,
        radius: range * (isEvolved ? 0.62 : 0.5),
        damage,
        pierce: lv.pierce,
        life: lv.duration,
        maxLife: lv.duration,
        hitSet: new Set<number>(),
        kind: 'slash',
        angle,
        color,
        knockback: lv.knockback,
      };
      ctx.projectiles.push(proj);
    }

    this.playThrottled('slash', isEvolved ? 0.09 : 0.12, ctx);
    return true;
  }

  private fireAutoGun(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const isEvolved = weapon.id === 'vector';
    const maxRange = isEvolved ? 660 : 560;
    const nearest = ctx.enemyHash.findNearest(
      player.x,
      player.y,
      maxRange,
      (e) => !e.dead
    );
    if (!nearest) return false;

    const amount = this.scaledAmount(lv.amount, player);
    const speed = this.scaledSpeed(lv.speed, player);
    const damage = this.scaledDamage(lv.damage, player);
    const baseAngle = Math.atan2(nearest.y - player.y, nearest.x - player.x);
    const spreadStep = isEvolved ? 0.055 : 0.09;

    for (let i = 0; i < amount; i++) {
      const offset = amount === 1 ? 0 : (i - (amount - 1) * 0.5) * spreadStep;
      const a = baseAngle + offset + (Math.random() - 0.5) * (isEvolved ? 0.04 : 0.025);
      const proj: ProjectileEntity = {
        uid: ctx.nextUid(),
        weaponId: weapon.id,
        x: player.x + Math.cos(a) * 14,
        y: player.y + Math.sin(a) * 14,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: (isEvolved ? 7.5 : 6.5) * lv.area * player.stats.area,
        damage,
        pierce: lv.pierce,
        life: lv.duration,
        maxLife: lv.duration,
        hitSet: new Set<number>(),
        kind: 'bullet',
        angle: a,
        color,
        knockback: lv.knockback,
      };
      ctx.projectiles.push(proj);
    }

    // Subtle muzzle flash particles
    this.spawnBurst(
      player.x + Math.cos(baseAngle) * 18,
      player.y + Math.sin(baseAngle) * 18,
      isEvolved ? '#fde047' : '#fef08a',
      3,
      90,
      ctx
    );

    this.playThrottled('pistol', isEvolved ? 0.055 : 0.09, ctx);
    return true;
  }

  private fireKnives(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const isEvolved = weapon.id === 'needlestorm';
    const amount = this.scaledAmount(lv.amount, player);
    const speed = this.scaledSpeed(lv.speed, player);
    const damage = this.scaledDamage(lv.damage, player);
    const baseAngle = Math.atan2(player.facingY, player.facingX);
    const perpX = -Math.sin(baseAngle);
    const perpY = Math.cos(baseAngle);

    for (let i = 0; i < amount; i++) {
      const lateral = amount === 1 ? 0 : (i - (amount - 1) * 0.5) * (isEvolved ? 11 : 13);
      const spread = isEvolved ? (Math.random() - 0.5) * 0.08 : (i - (amount - 1) * 0.5) * 0.02;
      const a = baseAngle + spread;
      ctx.projectiles.push({
        uid: ctx.nextUid(),
        weaponId: weapon.id,
        x: player.x + Math.cos(baseAngle) * 14 + perpX * lateral,
        y: player.y + Math.sin(baseAngle) * 14 + perpY * lateral,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: (isEvolved ? 7.5 : 6.5) * lv.area * player.stats.area,
        damage,
        pierce: lv.pierce,
        life: lv.duration,
        maxLife: lv.duration,
        hitSet: new Set<number>(),
        kind: 'knife',
        angle: a,
        color,
        knockback: lv.knockback,
      });
    }

    this.playThrottled('knife', isEvolved ? 0.05 : 0.08, ctx);
    return true;
  }

  private fireMolotov(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const isEvolved = weapon.id === 'napalm_hell';
    const amount = this.scaledAmount(lv.amount, player);
    const damage = this.scaledDamage(lv.damage, player);
    const flightTime = isEvolved ? 0.42 : 0.52;

    // Gather nearby candidates so bottles land near zombies when possible
    ctx.enemyHash.queryRadius(player.x, player.y, 440, this.queryBuf);

    for (let i = 0; i < amount; i++) {
      let tx: number;
      let ty: number;
      if (this.queryBuf.length > 0 && Math.random() < 0.75) {
        const pick = this.queryBuf[Math.floor(Math.random() * this.queryBuf.length)];
        tx = pick.x + (Math.random() - 0.5) * 60;
        ty = pick.y + (Math.random() - 0.5) * 60;
      } else {
        const angle = (i / Math.max(1, amount)) * Math.PI * 2 + Math.random() * 0.9;
        const dist = 130 + Math.random() * 190;
        tx = player.x + Math.cos(angle) * dist;
        ty = player.y + Math.sin(angle) * dist;
      }

      ctx.projectiles.push({
        uid: ctx.nextUid(),
        weaponId: weapon.id,
        x: player.x,
        y: player.y,
        vx: (tx - player.x) / flightTime,
        vy: (ty - player.y) / flightTime,
        radius: 10,
        damage,
        pierce: lv.pierce,
        life: flightTime,
        maxLife: flightTime,
        hitSet: new Set<number>(),
        kind: 'molotov_bottle',
        angle: 0,
        color,
        knockback: lv.knockback,
        targetX: tx,
        targetY: ty,
      });
    }

    this.playThrottled('molotov', 0.16, ctx);
    return true;
  }

  private spawnFireZone(bottle: ProjectileEntity, weapon: WeaponInstance, ctx: WeaponContext): void {
    const lv = this.getEffectiveLevel(weapon);
    const isEvolved = weapon.id === 'napalm_hell';
    const radius = this.scaledArea(64 * lv.area, ctx.player);
    const duration = this.scaledDuration(lv.duration, ctx.player);
    const color = isEvolved ? '#38bdf8' : '#f97316';

    ctx.projectiles.push({
      uid: ctx.nextUid(),
      weaponId: weapon.id,
      x: bottle.x,
      y: bottle.y,
      vx: 0,
      vy: 0,
      radius,
      damage: this.scaledDamage(lv.damage, ctx.player),
      pierce: 9999,
      life: duration,
      maxLife: duration,
      hitSet: new Set<number>(),
      kind: 'fire_zone',
      angle: 0,
      color,
      knockback: lv.knockback,
    });

    // Add persistent scorch decal
    ctx.decals.push({
      x: bottle.x,
      y: bottle.y,
      radius: radius * 0.85,
      color: isEvolved ? '#0c4a6e' : '#1c1917',
      alpha: isEvolved ? 0.35 : 0.4,
      kind: 'scorch',
    });
    if (ctx.decals.length > 180) {
      ctx.decals.splice(0, ctx.decals.length - 180);
    }

    this.spawnBurst(bottle.x, bottle.y, color, isEvolved ? 14 : 10, 140, ctx);
    this.playThrottled('molotov', 0.14, ctx);
  }

  private fireSaws(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const amount = this.scaledAmount(lv.amount, player);
    const orbitRadius = this.scaledArea(88 * lv.area, player);
    const duration = this.scaledDuration(lv.duration, player);
    const angularSpeed = lv.speed * player.stats.projectileSpeed;
    const damage = this.scaledDamage(lv.damage, player);

    // Clear any stale temporary saws for this weapon before spawning fresh ring
    for (let i = ctx.projectiles.length - 1; i >= 0; i--) {
      const p = ctx.projectiles[i];
      if (p.kind === 'saw' && p.weaponId === 'saws') {
        this.rehitTimers.delete(p.uid);
        ctx.projectiles.splice(i, 1);
      }
    }

    for (let i = 0; i < amount; i++) {
      const orbitAngle = (i / amount) * Math.PI * 2;
      ctx.projectiles.push({
        uid: ctx.nextUid(),
        weaponId: weapon.id,
        x: player.x + Math.cos(orbitAngle) * orbitRadius,
        y: player.y + Math.sin(orbitAngle) * orbitRadius,
        vx: angularSpeed,
        vy: 0,
        radius: 16 * player.stats.area,
        damage,
        pierce: 9999,
        life: duration,
        maxLife: duration,
        hitSet: new Set<number>(),
        kind: 'saw',
        angle: 0,
        orbitAngle,
        orbitRadius,
        color,
        knockback: lv.knockback,
      });
    }

    this.playThrottled('knife', 0.18, ctx);
    return true;
  }

  private fireLightning(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const isEvolved = weapon.id === 'emp_storm';
    const amount = this.scaledAmount(lv.amount, player);
    const radius = this.scaledArea(66 * lv.area, player);
    const damage = this.scaledDamage(lv.damage, player);

    const minX = ctx.cameraX - ctx.viewportHalfW + 30;
    const maxX = ctx.cameraX + ctx.viewportHalfW - 30;
    const minY = ctx.cameraY - ctx.viewportHalfH + 30;
    const maxY = ctx.cameraY + ctx.viewportHalfH - 30;

    const candidates: EnemyEntity[] = [];
    for (let i = 0; i < ctx.enemies.length; i++) {
      const e = ctx.enemies[i];
      if (!e.dead && e.x >= minX && e.x <= maxX && e.y >= minY && e.y <= maxY) {
        candidates.push(e);
      }
    }

    if (candidates.length === 0) return false;

    for (let i = 0; i < amount; i++) {
      const idx = Math.floor(Math.random() * candidates.length);
      const target = candidates[idx];
      if (candidates.length > 1) candidates.splice(idx, 1);

      this.executeLightningStrike(
        target.x,
        target.y,
        radius,
        damage,
        lv.knockback,
        isEvolved ? 0.65 : 0.0,
        weapon,
        color,
        ctx
      );

      // EMP Storm hits the same spot a second time for double shock + stun
      if (isEvolved) {
        this.pendingStrikes.push({
          delay: 0.22,
          x: target.x,
          y: target.y,
          radius: radius * 1.12,
          damage: damage * 0.9,
          knockback: lv.knockback * 1.2,
          stunSec: 0.8,
          weapon,
          color: '#7dd3fc',
        });
      }
    }

    return true;
  }

  private executeLightningStrike(
    x: number,
    y: number,
    radius: number,
    damage: number,
    knockback: number,
    stunSec: number,
    weapon: WeaponInstance,
    color: string,
    ctx: WeaponContext
  ): void {
    // Visual lightning projectile
    ctx.projectiles.push({
      uid: ctx.nextUid(),
      weaponId: weapon.id,
      x,
      y,
      vx: 0,
      vy: 0,
      radius,
      damage,
      pierce: 9999,
      life: 0.22,
      maxLife: 0.22,
      hitSet: new Set<number>(),
      kind: 'lightning',
      angle: 0,
      color,
      knockback,
    });

    // Apply instant AoE damage
    ctx.enemyHash.queryRadius(x, y, radius, this.queryBuf);
    for (let i = 0; i < this.queryBuf.length; i++) {
      const enemy = this.queryBuf[i];
      if (enemy.dead) continue;
      const { mult, isCrit } = this.rollCrit(ctx.player, weapon.id);
      const dx = enemy.x - x;
      const dy = enemy.y - y;
      const dist = Math.hypot(dx, dy) || 1;
      const kbX = (dx / dist) * knockback;
      const kbY = (dy / dist) * knockback;
      if (stunSec > 0 && !enemy.isBoss) {
        enemy.freezeTimer = Math.max(enemy.freezeTimer, stunSec);
      } else if (stunSec > 0 && enemy.isBoss) {
        enemy.freezeTimer = Math.max(enemy.freezeTimer, stunSec * 0.25);
      }
      ctx.onDamageEnemy(enemy, damage * mult, isCrit, weapon, kbX, kbY);
    }

    // Damage barrels in lightning blast
    for (let i = 0; i < ctx.barrels.length; i++) {
      const b = ctx.barrels[i];
      if (b.hp > 0 && Math.hypot(b.x - x, b.y - y) <= radius + 16) {
        ctx.onDamageBarrel(b, damage);
      }
    }

    this.spawnBurst(x, y, color, 8, 170, ctx);
    ctx.onScreenShake(weapon.id === 'emp_storm' ? 4.5 : 2.5, 0.12);
    this.playThrottled('lightning', weapon.id === 'emp_storm' ? 0.1 : 0.14, ctx);
  }

  private fireShotgun(
    weapon: WeaponInstance,
    lv: WeaponLevelDef,
    color: string,
    ctx: WeaponContext
  ): boolean {
    const { player } = ctx;
    const isEvolved = weapon.id === 'shrapnel_cannon';
    const amount = this.scaledAmount(lv.amount, player);
    const speed = this.scaledSpeed(lv.speed, player);
    const damage = this.scaledDamage(lv.damage, player);
    const baseAngle = Math.atan2(player.facingY, player.facingX);

    if (isEvolved) {
      // 360-degree explosive shrapnel ring
      const pelletCount = Math.max(12, amount);
      for (let i = 0; i < pelletCount; i++) {
        const a = (i / pelletCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
        ctx.projectiles.push({
          uid: ctx.nextUid(),
          weaponId: weapon.id,
          x: player.x + Math.cos(a) * 16,
          y: player.y + Math.sin(a) * 16,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          radius: 8.5 * player.stats.area,
          damage,
          pierce: lv.pierce,
          life: lv.duration,
          maxLife: lv.duration,
          hitSet: new Set<number>(),
          kind: 'pellet',
          angle: a,
          color,
          knockback: lv.knockback,
        });
      }
      ctx.onScreenShake(4.0, 0.12);
      this.spawnBurst(player.x, player.y, '#fb923c', 12, 180, ctx);
    } else {
      // Wide buckshot spread in facing direction
      const spreadArc = 0.65 * Math.min(1.5, player.stats.area * 0.85 + 0.15);
      for (let i = 0; i < amount; i++) {
        const frac = amount === 1 ? 0 : i / (amount - 1) - 0.5;
        const a = baseAngle + frac * spreadArc + (Math.random() - 0.5) * 0.06;
        const speedJitter = 0.92 + Math.random() * 0.16;
        ctx.projectiles.push({
          uid: ctx.nextUid(),
          weaponId: weapon.id,
          x: player.x + Math.cos(a) * 16,
          y: player.y + Math.sin(a) * 16,
          vx: Math.cos(a) * speed * speedJitter,
          vy: Math.sin(a) * speed * speedJitter,
          radius: 6.5 * player.stats.area,
          damage,
          pierce: lv.pierce,
          life: lv.duration * (0.9 + Math.random() * 0.2),
          maxLife: lv.duration,
          hitSet: new Set<number>(),
          kind: 'pellet',
          angle: a,
          color,
          knockback: lv.knockback,
        });
      }
      ctx.onScreenShake(2.8, 0.09);
      this.spawnBurst(
        player.x + Math.cos(baseAngle) * 20,
        player.y + Math.sin(baseAngle) * 20,
        '#fde047',
        6,
        150,
        ctx
      );
    }

    this.playThrottled('shotgun', isEvolved ? 0.12 : 0.16, ctx);
    return true;
  }

  private updateProjectiles(dt: number, ctx: WeaponContext): void {
    const { player, projectiles } = ctx;

    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];

      // Skip enemy projectiles here — EnemySystem handles them
      if (p.kind === 'enemy_acid') continue;

      // Aura, shredder_ring, and turret_drone stay alive permanently
      if (
        p.kind !== 'aura_pulse' &&
        p.kind !== 'turret_drone' &&
        !(p.kind === 'saw' && p.weaponId === 'shredder_ring')
      ) {
        p.life -= dt;
      }

      // Skip drone collision updates — maintained directly by maintainDrones()
      if (p.kind === 'turret_drone') continue;

      // Movement by projectile kind
      if (p.kind === 'saw') {
        const radius = p.orbitRadius ?? 90;
        if (p.weaponId !== 'shredder_ring') {
          const angularSpeed = p.vx;
          p.orbitAngle = (p.orbitAngle ?? 0) + angularSpeed * dt;
        }
        p.x = player.x + Math.cos(p.orbitAngle ?? 0) * radius;
        p.y = player.y + Math.sin(p.orbitAngle ?? 0) * radius;
        p.angle += dt * 14;
      } else if (p.kind === 'boomerang') {
        const meta = this.boomerangMeta.get(p.uid);
        p.angle += dt * (p.weaponId === 'vortex_glaive' ? 20 : 14);
        if (meta) {
          meta.age += dt;
          if (!meta.returned && meta.age < p.maxLife * 0.42) {
            p.vx *= Math.pow(0.24, dt);
            p.vy *= Math.pow(0.24, dt);
            p.x += p.vx * dt;
            p.y += p.vy * dt;
          } else {
            if (!meta.returned) {
              meta.returned = true;
              p.hitSet.clear(); // Hits enemies a second time on return trip!
            }
            const dx = player.x - p.x;
            const dy = player.y - p.y;
            const dist = Math.hypot(dx, dy) || 1;
            p.vx = (dx / dist) * meta.returnSpeed;
            p.vy = (dy / dist) * meta.returnSpeed;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.weaponId === 'vortex_glaive') {
              meta.rehitTimer -= dt;
              if (meta.rehitTimer <= 0) {
                meta.rehitTimer = 0.22;
                p.hitSet.clear();
              }
            }
            if (dist < 22 && meta.age > p.maxLife * 0.52) {
              p.life = 0;
            }
          }
        } else {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
      } else if (p.kind === 'flame') {
        p.vx *= Math.pow(0.35, dt);
        p.vy *= Math.pow(0.35, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.radius += dt * (p.weaponId === 'hellstorm_jet' ? 28 : 20);
      } else if (p.kind === 'grenade') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle += dt * 9;
        if (p.life <= 0) {
          const weapon = player.weapons.find((w) => w.id === p.weaponId);
          if (weapon) {
            const lv = this.getEffectiveLevel(weapon);
            const radius = this.scaledArea(88 * lv.area, player);
            this.executeExplosion(
              p.x,
              p.y,
              radius,
              this.scaledDamage(lv.damage, player),
              lv.knockback,
              weapon,
              '#fb923c',
              false,
              ctx
            );
          }
          projectiles.splice(i, 1);
          continue;
        }
      } else if (p.kind === 'fire_zone') {
        // Napalm Hell slowly drifts toward the player to carve a safe moving moat
        if (p.weaponId === 'napalm_hell') {
          const dx = player.x - p.x;
          const dy = player.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 36) {
            const driftSpeed = 48;
            p.x += (dx / dist) * driftSpeed * dt;
            p.y += (dy / dist) * driftSpeed * dt;
          }
        }
        // Subtle ambient flame embers
        if (Math.random() < (p.weaponId === 'napalm_hell' ? 0.35 : 0.18)) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.random() * p.radius * 0.85;
          ctx.particles.push({
            x: p.x + Math.cos(ang) * r,
            y: p.y + Math.sin(ang) * r,
            vx: (Math.random() - 0.5) * 20,
            vy: -35 - Math.random() * 45,
            size: p.weaponId === 'napalm_hell' ? 4 : 3,
            color: p.weaponId === 'napalm_hell' ? '#7dd3fc' : '#fb923c',
            life: 0.35,
            maxLife: 0.35,
          });
        }
      } else if (p.kind === 'molotov_bottle') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle += dt * 10;
        if (p.life <= 0) {
          const weapon = player.weapons.find((w) => w.id === p.weaponId);
          if (weapon) {
            this.spawnFireZone(p, weapon, ctx);
          }
          projectiles.splice(i, 1);
          continue;
        }
      } else if (p.kind === 'slash') {
        // Slash follows player smoothly
        const offsetDist = p.radius * 0.9;
        p.x = player.x + Math.cos(p.angle) * offsetDist;
        p.y = player.y + Math.sin(p.angle) * offsetDist;
      } else if (p.kind === 'aura_pulse') {
        p.x = player.x;
        p.y = player.y;
      } else if (p.kind === 'lightning' || p.kind === 'rail_beam' || p.kind === 'nuke_strike') {
        // Visual only; damage already applied on strike / pending detonation
      } else {
        // Linear projectiles: bullet, knife, pellet
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      // Expired?
      if (p.life <= 0) {
        this.rehitTimers.delete(p.uid);
        this.boomerangMeta.delete(p.uid);
        projectiles.splice(i, 1);
        continue;
      }

      // Skip collision for visual-only or flying bottle/grenade
      if (
        p.kind === 'lightning' ||
        p.kind === 'rail_beam' ||
        p.kind === 'nuke_strike' ||
        p.kind === 'molotov_bottle' ||
        p.kind === 'grenade'
      ) {
        continue;
      }

      const weapon = player.weapons.find((w) => w.id === p.weaponId);
      if (!weapon) continue;

      const isPeriodic = p.kind === 'fire_zone' || p.kind === 'saw' || p.kind === 'aura_pulse';
      let rehitInterval = 0.36;
      if (p.kind === 'fire_zone') {
        rehitInterval = p.weaponId === 'napalm_hell' ? 0.2 : 0.38;
      } else if (p.kind === 'saw') {
        rehitInterval = p.weaponId === 'shredder_ring' ? 0.26 : 0.34;
      } else if (p.kind === 'aura_pulse') {
        const auraW = player.weapons.find((w) => w.id === p.weaponId);
        rehitInterval = auraW
          ? Math.max(0.22, this.getEffectiveLevel(auraW).cooldown * Math.max(0.45, player.stats.cooldown))
          : 0.42;
      }

      // Enemy collisions via spatial hash
      const searchR = p.radius + 46;
      ctx.enemyHash.queryRadius(p.x, p.y, searchR, this.queryBuf);
      let destroyed = false;

      for (let j = 0; j < this.queryBuf.length; j++) {
        const enemy = this.queryBuf[j];
        if (enemy.dead) continue;
        const dx = enemy.x - p.x;
        const dy = enemy.y - p.y;
        const hitR = p.radius + enemy.radius;
        if (dx * dx + dy * dy > hitR * hitR) continue;

        if (isPeriodic) {
          let map = this.rehitTimers.get(p.uid);
          if (map && map.has(enemy.uid)) continue;
          if (!map) {
            map = new Map<number, number>();
            this.rehitTimers.set(p.uid, map);
          }
          map.set(enemy.uid, rehitInterval);
        } else {
          if (p.hitSet.has(enemy.uid)) continue;
          p.hitSet.add(enemy.uid);
        }

        const { mult, isCrit } = this.rollCrit(player, weapon.id);
        const dist = Math.hypot(dx, dy) || 1;
        let kbX = 0;
        let kbY = 0;
        if (p.knockback > 0) {
          if (p.kind === 'bullet' || p.kind === 'knife' || p.kind === 'pellet') {
            const vDist = Math.hypot(p.vx, p.vy) || 1;
            kbX = (p.vx / vDist) * p.knockback;
            kbY = (p.vy / vDist) * p.knockback;
          } else {
            kbX = (dx / dist) * p.knockback;
            kbY = (dy / dist) * p.knockback;
          }
        }

        ctx.onDamageEnemy(enemy, p.damage * mult, isCrit, weapon, kbX, kbY);

        // Bloodsaw crit lifesteal: +2 HP on crit!
        if (weapon.id === 'bloodsaw' && isCrit) {
          ctx.onHealPlayer(2, true);
        }

        // Bio Plague life-drain chance on hit
        if (weapon.id === 'bio_plague' && Math.random() < 0.08) {
          ctx.onHealPlayer(1, false);
        }

        // Explosive shrapnel mini-burst
        if (weapon.id === 'shrapnel_cannon') {
          this.spawnBurst(enemy.x, enemy.y, '#fb923c', 4, 110, ctx);
        }

        this.playThrottled('hit', 0.055, ctx);

        if (!isPeriodic) {
          p.pierce -= 1;
          if (p.pierce <= 0) {
            destroyed = true;
            break;
          }
        }
      }

      // Check barrel/crate collisions
      if (!destroyed && ctx.barrels.length > 0) {
        for (let bIdx = 0; bIdx < ctx.barrels.length; bIdx++) {
          const b = ctx.barrels[bIdx];
          if (b.hp <= 0) continue;
          const dx = b.x - p.x;
          const dy = b.y - p.y;
          const hitR = p.radius + 18;
          if (dx * dx + dy * dy > hitR * hitR) continue;

          if (isPeriodic) {
            const key = -1000000 - b.uid;
            let map = this.rehitTimers.get(p.uid);
            if (map && map.has(key)) continue;
            if (!map) {
              map = new Map<number, number>();
              this.rehitTimers.set(p.uid, map);
            }
            map.set(key, rehitInterval);
          } else {
            const key = -1000000 - b.uid;
            if (p.hitSet.has(key)) continue;
            p.hitSet.add(key);
          }

          ctx.onDamageBarrel(b, p.damage);
          if (!isPeriodic) {
            p.pierce -= 1;
            if (p.pierce <= 0) {
              destroyed = true;
              break;
            }
          }
        }
      }

      if (destroyed) {
        this.rehitTimers.delete(p.uid);
        projectiles.splice(i, 1);
      }
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    ctx: WeaponContext
  ): void {
    if (ctx.particles.length > 360) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.7);
      ctx.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 2.5 + Math.random() * 2.5,
        color,
        life: 0.18 + Math.random() * 0.18,
        maxLife: 0.36,
      });
    }
  }
}
