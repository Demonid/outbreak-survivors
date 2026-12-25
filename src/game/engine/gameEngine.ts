import { evaluateAchievements, isWeaponUnlocked } from '../data/achievements';
import { getCharacterById } from '../data/characters';
import { getEnemyById } from '../data/enemies';
import { getPassiveById, PASSIVE_IDS } from '../data/passives';
import { getUpgradeById } from '../data/upgrades';
import { DIFFICULTIES, getStageById, getStageScrapMultiplier, getXpForNextLevel } from '../data/waves';
import {
  BASE_WEAPON_IDS,
  getEvolutionForPassive,
  getEvolutionForWeapon,
  getWeaponById,
} from '../data/weapons';
import type {
  AchievementId,
  BarrelEntity,
  BaseWeaponId,
  CharacterId,
  ChestReward,
  DamageNumber,
  DangerTelegraph,
  DashGhost,
  DifficultyId,
  EnemyEntity,
  EngineCallbacks,
  FloorDecal,
  GamePhase,
  HudState,
  LevelUpOption,
  Particle,
  PassiveId,
  PassiveInstance,
  PickupEntity,
  PickupType,
  PlayerEntity,
  PlayerStats,
  ProjectileEntity,
  RenderState,
  RunModifiers,
  RunSummary,
  SaveData,
  StageId,
  SupplyBeaconEntity,
  TouchJoystickState,
  UpgradeId,
  WeaponId,
  WeaponInstance,
} from '../types';
import { EnemySystem, getStageBounds } from './enemySystem';
import { SpatialHash } from './spatialHash';
import { WeaponSystem } from './weaponSystem';

const BASE_MOVE_SPEED = 205;
const BASE_MAGNET_RADIUS = 88;
const MAX_WEAPONS = 6;
const MAX_PASSIVES = 6;
const MAX_XP_GEMS = 240;

const ALL_UPGRADE_IDS: UpgradeId[] = [
  'might',
  'armor',
  'maxHp',
  'regen',
  'cooldown',
  'magnet',
  'growth',
  'greed',
  'luck',
  'moveSpeed',
  'revive',
  'amount',
];

function createEmptyPlayer(characterId: CharacterId): PlayerEntity {
  return {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facingX: 1,
    facingY: 0,
    radius: 14,
    invulnTimer: 0,
    walkAnim: 0,
    hitFlash: 0,
    level: 1,
    xp: 0,
    xpToNext: getXpForNextLevel(1),
    stats: {
      maxHp: 100,
      hp: 100,
      regen: 0,
      armor: 0,
      moveSpeed: 1,
      might: 1,
      area: 1,
      projectileSpeed: 1,
      duration: 1,
      cooldown: 1,
      amount: 0,
      magnet: 1,
      growth: 1,
      greed: 1,
      luck: 0,
      revives: 0,
    },
    weapons: [],
    passives: [],
    characterId,
    rerollsLeft: 2,
    revivesLeft: 0,
    dashCooldown: 0,
    dashMaxCooldown: 4.5,
    dashTimer: 0,
    comboCount: 0,
    comboTimer: 0,
    comboTier: 0,
  };
}

export class GameEngine {
  private callbacks: EngineCallbacks;
  private phase: GamePhase = 'menu';
  private stageId: StageId = 'highway';
  private difficultyId: DifficultyId = 'normal';
  private modifiers: RunModifiers = { turbo: false, endless: false };
  private endlessWave = 1;
  private characterId: CharacterId = 'elena';
  private lastSave: SaveData | null = null;

  private uidCounter = 1;
  private elapsedSec = 0;
  private targetDurationSec = 900;
  private kills = 0;
  private scrapEarned = 0;
  private bossesKilled = 0;
  private chestsOpened = 0;
  private evolutionsCount = 0;
  private maxWeaponLevel = 1;
  private maxCombo = 0;
  private beaconsCaptured = 0;
  private beaconSpawnTimer = 90;
  private beaconTickAccum = 0;
  private dashDirX = 1;
  private dashDirY = 0;
  private dashGhostTimer = 0;
  private levelUpFlash = 0;
  private emittedAchievements = new Set<AchievementId>();
  private achievementCheckTimer = 1.5;
  private muted = false;
  private pendingLevelUps = 0;
  private currentLevelUpOptions: LevelUpOption[] = [];
  private regenAccum = 0;

  private cameraX = 0;
  private cameraY = 0;
  private viewportHalfW = 640;
  private viewportHalfH = 360;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private empFlash = 0;
  private cryoTimer = 0;
  private waveAlert = '';
  private waveAlertTimer = 0;
  private hudThrottleTimer = 0;
  private xpChimeTimer = 0;

  private player: PlayerEntity = createEmptyPlayer('elena');
  private enemies: EnemyEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private pickups: PickupEntity[] = [];
  private barrels: BarrelEntity[] = [];
  private damageNumbers: DamageNumber[] = [];
  private particles: Particle[] = [];
  private decals: FloorDecal[] = [];
  private supplyBeacon: SupplyBeaconEntity | null = null;
  private telegraphs: DangerTelegraph[] = [];
  private dashGhosts: DashGhost[] = [];

  private enemyHash = new SpatialHash<EnemyEntity>(96);
  private weaponSystem = new WeaponSystem();
  private enemySystem = new EnemySystem();

  private keys = new Set<string>();
  private joystick: TouchJoystickState | null = null;
  private gamepadMoveX = 0;
  private gamepadMoveY = 0;
  private lastSummary: RunSummary | null = null;
  // Track Elena's level-10 might bonus count so recomputing stats stays exact
  private lastWeaponDmgBackup = new Map<WeaponId, number>();

  constructor(callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
    this.exposeReadOnlyInspector();
  }

  private nextUid = (): number => {
    return this.uidCounter++;
  };

  private exposeReadOnlyInspector(): void {
    try {
      const w = window as unknown as Record<string, unknown>;
      Object.defineProperty(w, '__OUTBREAK_STATE__', {
        configurable: true,
        enumerable: false,
        get: () => ({
          phase: this.phase,
          stageId: this.stageId,
          difficultyId: this.difficultyId,
          characterId: this.characterId,
          revivesLeft: this.player.revivesLeft,
          bossesKilled: this.bossesKilled,
          chestsOpened: this.chestsOpened,
          evolutionsCount: this.evolutionsCount,
          dashCooldown: Math.round(this.player.dashCooldown * 100) / 100,
          comboCount: this.player.comboCount,
          comboTier: this.player.comboTier,
          maxCombo: this.maxCombo,
          beaconsCaptured: this.beaconsCaptured,
          beaconActive: Boolean(this.supplyBeacon),
          endlessWave: this.endlessWave,
          modifiers: { ...this.modifiers },
          elapsedSec: Math.round(this.elapsedSec * 100) / 100,
          level: this.player.level,
          xp: Math.round(this.player.xp),
          xpToNext: this.player.xpToNext,
          hp: Math.round(this.player.stats.hp),
          maxHp: Math.round(this.player.stats.maxHp),
          kills: this.kills,
          scrapEarned: this.scrapEarned,
          enemyCount: this.enemies.length,
          projectileCount: this.projectiles.length,
          pickupCount: this.pickups.length,
          playerX: Math.round(this.player.x),
          playerY: Math.round(this.player.y),
          weapons: this.player.weapons.map((wp) => ({
            id: wp.id,
            level: wp.level,
            evolved: wp.evolved,
            totalDamage: Math.round(wp.totalDamage),
          })),
          passives: this.player.passives.map((p) => ({ id: p.id, level: p.level })),
          levelUpOptions: this.currentLevelUpOptions.map((o) => ({
            kind: o.kind,
            id: o.id,
            name: o.name,
            level: o.level,
          })),
        }),
      });
    } catch {
      // Ignore if window is unavailable
    }
  }

  setViewportSize(width: number, height: number): void {
    if (Number.isFinite(width) && width > 100) {
      this.viewportHalfW = width * 0.5;
    }
    if (Number.isFinite(height) && height > 100) {
      this.viewportHalfH = height * 0.5;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  startRun(
    charId: CharacterId,
    stageId: StageId,
    saveData: SaveData,
    difficultyId: DifficultyId = 'normal',
    modifiers: RunModifiers = { turbo: false, endless: false }
  ): void {
    this.characterId = charId;
    this.stageId = stageId;
    this.difficultyId = difficultyId;
    this.modifiers = { turbo: Boolean(modifiers.turbo), endless: Boolean(modifiers.endless) };
    this.endlessWave = 1;
    this.lastSave = saveData;
    this.muted = saveData.muted;

    const stage = getStageById(stageId);
    const charDef = getCharacterById(charId);

    this.uidCounter = 1;
    this.elapsedSec = 0;
    this.targetDurationSec = this.modifiers.turbo ? 600 : stage.targetDurationSec;
    this.kills = 0;
    this.scrapEarned = 0;
    this.bossesKilled = 0;
    this.chestsOpened = 0;
    this.evolutionsCount = 0;
    this.maxWeaponLevel = 1;
    this.maxCombo = 0;
    this.beaconsCaptured = 0;
    this.beaconSpawnTimer = this.modifiers.turbo ? 60 : 90;
    this.beaconTickAccum = 0;
    this.dashDirX = 1;
    this.dashDirY = 0;
    this.dashGhostTimer = 0;
    this.levelUpFlash = 0;
    this.emittedAchievements = new Set<AchievementId>(saveData.unlockedAchievements ?? []);
    this.achievementCheckTimer = 1.5;
    this.pendingLevelUps = 0;
    this.currentLevelUpOptions = [];
    this.regenAccum = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.empFlash = 0;
    this.cryoTimer = 0;
    this.waveAlert = '';
    this.waveAlertTimer = 0;
    this.hudThrottleTimer = 0;
    this.xpChimeTimer = 0;
    this.lastSummary = null;
    this.lastWeaponDmgBackup.clear();

    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.barrels = [];
    this.damageNumbers = [];
    this.particles = [];
    this.decals = [];
    this.supplyBeacon = null;
    this.telegraphs = [];
    this.dashGhosts = [];
    this.enemyHash.clear();
    this.weaponSystem.reset();
    this.enemySystem.reset();
    this.keys.clear();
    this.gamepadMoveX = 0;
    this.gamepadMoveY = 0;

    // Initialize player entity
    this.player = createEmptyPlayer(charId);
    this.player.rerollsLeft = charDef.rerolls ?? 2;
    this.player.weapons.push({
      id: charDef.startingWeapon,
      level: 1,
      evolved: false,
      cooldownTimer: 0.2,
      totalDamage: 0,
    });

    this.recomputeStats(true);
    this.player.revivesLeft = Math.max(0, Math.floor(this.player.stats.revives));
    this.player.dashMaxCooldown = Math.max(1.2, 4.5 * Math.max(0.4, this.player.stats.cooldown));

    this.cameraX = 0;
    this.cameraY = 0;

    const bounds = getStageBounds(stageId);

    // Seed a couple of early barrels/crates near spawn for immediate visual interest
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const dist = 210 + Math.random() * 80;
      let bx = Math.cos(a) * dist;
      let by = Math.sin(a) * dist;
      if (bounds.halfX !== null) bx = Math.max(-bounds.halfX + 40, Math.min(bounds.halfX - 40, bx));
      if (bounds.halfY !== null) by = Math.max(-bounds.halfY + 40, Math.min(bounds.halfY - 40, by));
      this.barrels.push({
        uid: this.nextUid(),
        x: bx,
        y: by,
        hp: 10,
        maxHp: 10,
        hitFlash: 0,
        variant: i % 2 === 0 ? 'barrel' : 'crate',
      });
    }

    // Immediate opening wave so action begins right away
    const diff = DIFFICULTIES[difficultyId] ?? DIFFICULTIES.normal;
    const turboSpeed = this.modifiers.turbo ? 1.12 : 1.0;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const dist = 360 + Math.random() * 90;
      let ex = Math.cos(a) * dist;
      let ey = Math.sin(a) * dist;
      if (bounds.halfX !== null) ex = Math.max(-bounds.halfX + 32, Math.min(bounds.halfX - 32, ex));
      if (bounds.halfY !== null) ey = Math.max(-bounds.halfY + 32, Math.min(bounds.halfY - 32, ey));
      const def = getEnemyById('walker');
      const scaledHp = Math.round(def.hp * diff.enemyHpMult);
      this.enemies.push({
        uid: this.nextUid(),
        type: 'walker',
        x: ex,
        y: ey,
        vx: 0,
        vy: 0,
        radius: def.radius,
        hp: scaledHp,
        maxHp: scaledHp,
        speed: def.speed * diff.enemySpeedMult * turboSpeed,
        damage: Math.max(1, Math.round(def.damage * diff.enemyDamageMult)),
        xpValue: def.xpValue,
        knockbackResist: def.knockbackResist,
        isBoss: false,
        hitFlash: 0,
        freezeTimer: 0,
        walkAnim: Math.random() * Math.PI * 2,
        attackTimer: 0,
        dead: false,
      });
    }

    this.setPhase('playing');
    this.callbacks.onHudUpdate(this.getHudState());
  }

  restart(): void {
    this.gamepadMoveX = 0;
    this.gamepadMoveY = 0;
    if (!this.lastSave) return;
    this.startRun(this.characterId, this.stageId, this.lastSave, this.difficultyId, this.modifiers);
  }

  public triggerDash(): boolean {
    if (this.phase !== 'playing' || this.player.dashCooldown > 0 || this.player.dashTimer > 0) {
      return false;
    }

    this.player.dashMaxCooldown = Math.max(1.2, 4.5 * Math.max(0.4, this.player.stats.cooldown));
    this.player.dashCooldown = this.player.dashMaxCooldown;
    this.player.dashTimer = 0.26;
    this.player.invulnTimer = Math.max(this.player.invulnTimer, 0.32);
    this.dashGhostTimer = 0;

    // Pick dash direction from current movement or facing
    const mvMag = Math.hypot(this.player.vx, this.player.vy);
    if (mvMag > 20) {
      this.dashDirX = this.player.vx / mvMag;
      this.dashDirY = this.player.vy / mvMag;
    } else {
      const fMag = Math.hypot(this.player.facingX, this.player.facingY) || 1;
      this.dashDirX = this.player.facingX / fMag;
      this.dashDirY = this.player.facingY / fMag;
    }

    // Departure knockback pulse
    const pulseR = 95;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.dead) continue;
      const dx = e.x - this.player.x;
      const dy = e.y - this.player.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist <= pulseR) {
        const kb = (1 - Math.min(0.85, e.knockbackResist)) * 280;
        e.vx += (dx / dist) * kb;
        e.vy += (dy / dist) * kb;
      }
    }

    this.triggerScreenShake(2.6, 0.08);
    this.callbacks.onPlaySfx('dash');
    return true;
  }

  exitToMenu(): void {
    this.keys.clear();
    this.joystick = null;
    this.gamepadMoveX = 0;
    this.gamepadMoveY = 0;
    this.setPhase('menu');
  }

  pause(): void {
    if (this.phase === 'playing') {
      this.keys.clear();
      this.setPhase('paused');
    }
  }

  resume(): void {
    if (this.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  setInputKey(code: string, down: boolean): void {
    if (down) {
      this.keys.add(code);
    } else {
      this.keys.delete(code);
    }
  }

  setPointerJoystick(state: TouchJoystickState | null): void {
    this.joystick = state;
  }

  public setGamepadMove(x: number, y: number): void {
    const gx = Number.isFinite(x) ? x : 0;
    const gy = Number.isFinite(y) ? y : 0;
    const mag = Math.hypot(gx, gy);
    if (mag > 1) {
      this.gamepadMoveX = gx / mag;
      this.gamepadMoveY = gy / mag;
    } else {
      this.gamepadMoveX = gx;
      this.gamepadMoveY = gy;
    }
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.callbacks.onPhaseChange(phase);
  }

  private applyStatDelta(stats: PlayerStats, delta: Partial<Omit<PlayerStats, 'hp'>>, mult = 1): void {
    if (delta.maxHp) stats.maxHp += delta.maxHp * mult;
    if (delta.regen) stats.regen += delta.regen * mult;
    if (delta.armor) stats.armor += delta.armor * mult;
    if (delta.moveSpeed) stats.moveSpeed += delta.moveSpeed * mult;
    if (delta.might) stats.might += delta.might * mult;
    if (delta.area) stats.area += delta.area * mult;
    if (delta.projectileSpeed) stats.projectileSpeed += delta.projectileSpeed * mult;
    if (delta.duration) stats.duration += delta.duration * mult;
    if (delta.cooldown) stats.cooldown += delta.cooldown * mult;
    if (delta.amount) stats.amount += delta.amount * mult;
    if (delta.magnet) stats.magnet += delta.magnet * mult;
    if (delta.growth) stats.growth += delta.growth * mult;
    if (delta.greed) stats.greed += delta.greed * mult;
    if (delta.luck) stats.luck += delta.luck * mult;
    if (delta.revives) stats.revives += delta.revives * mult;
  }

  private recomputeStats(fillHp = false): void {
    const prevMaxHp = this.player.stats.maxHp;
    const prevHp = this.player.stats.hp;
    const charDef = getCharacterById(this.characterId);

    const stats: PlayerStats = {
      maxHp: charDef.stats.maxHp ?? 100,
      hp: prevHp,
      regen: charDef.stats.regen ?? 0,
      armor: charDef.stats.armor ?? 0,
      moveSpeed: 1 + (charDef.stats.moveSpeed ?? 0),
      might: 1 + (charDef.stats.might ?? 0),
      area: 1 + (charDef.stats.area ?? 0),
      projectileSpeed: 1 + (charDef.stats.projectileSpeed ?? 0),
      duration: 1 + (charDef.stats.duration ?? 0),
      cooldown: 1 + (charDef.stats.cooldown ?? 0),
      amount: charDef.stats.amount ?? 0,
      magnet: 1 + (charDef.stats.magnet ?? 0),
      growth: 1 + (charDef.stats.growth ?? 0),
      greed: 1 + (charDef.stats.greed ?? 0),
      luck: charDef.stats.luck ?? 0,
      revives: charDef.stats.revives ?? 0,
    };

    // Elena's signature passive perk: +10% Might every 10 levels
    if (this.characterId === 'elena') {
      stats.might += Math.floor(this.player.level / 10) * 0.1;
    }

    // Apply permanent meta-upgrades from save data
    if (this.lastSave) {
      for (const id of ALL_UPGRADE_IDS) {
        const lvl = this.lastSave.upgrades[id] ?? 0;
        if (lvl > 0) {
          const def = getUpgradeById(id);
          this.applyStatDelta(stats, def.perLevel, lvl);
        }
      }
    }

    // Apply owned passive items
    for (let i = 0; i < this.player.passives.length; i++) {
      const p = this.player.passives[i];
      const def = getPassiveById(p.id);
      this.applyStatDelta(stats, def.perLevel, p.level);
    }

    // Clamp sensible floors
    stats.maxHp = Math.max(40, Math.round(stats.maxHp));
    stats.cooldown = Math.max(0.25, stats.cooldown);
    stats.moveSpeed = Math.max(0.5, stats.moveSpeed);
    stats.might = Math.max(0.5, stats.might);
    stats.area = Math.max(0.5, stats.area);
    stats.projectileSpeed = Math.max(0.5, stats.projectileSpeed);
    stats.duration = Math.max(0.5, stats.duration);
    stats.magnet = Math.max(0.5, stats.magnet);
    stats.growth = Math.max(0.5, stats.growth);
    stats.greed = Math.max(0.5, stats.greed);

    if (fillHp) {
      stats.hp = stats.maxHp;
    } else {
      const hpBonus = Math.max(0, stats.maxHp - prevMaxHp);
      stats.hp = Math.min(stats.maxHp, prevHp + hpBonus);
    }

    this.player.stats = stats;
  }

  update(rawDt: number): void {
    if (this.phase !== 'playing') return;
    const dt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0), 0.05) : 0;
    if (dt <= 0) return;

    const clockMult = this.modifiers.turbo ? 1.45 : 1.0;
    this.elapsedSec += dt * clockMult;

    // Timers
    if (this.player.invulnTimer > 0) this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);
    if (this.player.hitFlash > 0) this.player.hitFlash = Math.max(0, this.player.hitFlash - dt);
    if (this.player.dashCooldown > 0) this.player.dashCooldown = Math.max(0, this.player.dashCooldown - dt);
    if (this.player.dashTimer > 0) this.player.dashTimer = Math.max(0, this.player.dashTimer - dt);
    if (this.levelUpFlash > 0) this.levelUpFlash = Math.max(0, this.levelUpFlash - dt * 1.35);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.empFlash > 0) this.empFlash = Math.max(0, this.empFlash - dt * 2.4);
    if (this.cryoTimer > 0) this.cryoTimer = Math.max(0, this.cryoTimer - dt);
    if (this.xpChimeTimer > 0) this.xpChimeTimer = Math.max(0, this.xpChimeTimer - dt);
    if (this.waveAlertTimer > 0) {
      this.waveAlertTimer = Math.max(0, this.waveAlertTimer - dt);
      if (this.waveAlertTimer <= 0) this.waveAlert = '';
    }

    // Combo decay timer
    if (this.player.comboTimer > 0) {
      this.player.comboTimer -= dt;
      if (this.player.comboTimer <= 0) {
        this.player.comboCount = 0;
        this.player.comboTier = 0;
        this.player.comboTimer = 0;
      }
    }

    // Passive HP regeneration
    if (this.player.stats.regen > 0 && this.player.stats.hp < this.player.stats.maxHp) {
      this.regenAccum += this.player.stats.regen * dt;
      if (this.regenAccum >= 1) {
        const whole = Math.floor(this.regenAccum);
        this.regenAccum -= whole;
        this.healPlayer(whole, false);
      }
    }

    // 1. Player movement
    this.updatePlayerMovement(dt);

    // 2. Smooth camera follow
    this.cameraX += (this.player.x - this.cameraX) * Math.min(1, dt * 10);
    this.cameraY += (this.player.y - this.cameraY) * Math.min(1, dt * 10);

    // 3. Enemy spawning, spatial hash rebuild, AI & separation, enemy projectiles
    this.enemySystem.update(dt, {
      stageId: this.stageId,
      difficultyId: this.difficultyId,
      modifiers: this.modifiers,
      endlessWave: this.endlessWave,
      elapsedSec: this.elapsedSec,
      player: this.player,
      enemies: this.enemies,
      barrels: this.barrels,
      projectiles: this.projectiles,
      particles: this.particles,
      decals: this.decals,
      telegraphs: this.telegraphs,
      enemyHash: this.enemyHash,
      viewportHalfW: this.viewportHalfW,
      viewportHalfH: this.viewportHalfH,
      nextUid: this.nextUid,
      onHurtPlayer: this.hurtPlayer,
      onWaveAlert: this.triggerWaveAlert,
      onPlaySfx: this.callbacks.onPlaySfx,
      onScreenShake: this.triggerScreenShake,
    });

    // 4. Weapons & player projectiles
    this.weaponSystem.update(dt, {
      player: this.player,
      enemies: this.enemies,
      barrels: this.barrels,
      projectiles: this.projectiles,
      damageNumbers: this.damageNumbers,
      particles: this.particles,
      decals: this.decals,
      enemyHash: this.enemyHash,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      viewportHalfW: this.viewportHalfW,
      viewportHalfH: this.viewportHalfH,
      nextUid: this.nextUid,
      onDamageEnemy: this.damageEnemy,
      onDamageBarrel: this.damageBarrel,
      onHealPlayer: this.healPlayer,
      onPlaySfx: this.callbacks.onPlaySfx,
      onScreenShake: this.triggerScreenShake,
    });

    // 5. Pickups magnetism & collection (+ XP clumping)
    this.updatePickups(dt);

    // 5b. Supply Beacon spawning & capture
    this.updateSupplyBeacon(dt);

    // 6. Floating damage numbers, particles, telegraphs & dash ghosts
    this.updateVisualEffects(dt);
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      this.telegraphs[i].life -= dt;
      if (this.telegraphs[i].life <= 0) this.telegraphs.splice(i, 1);
    }
    for (let i = this.dashGhosts.length - 1; i >= 0; i--) {
      this.dashGhosts[i].life -= dt;
      if (this.dashGhosts[i].life <= 0) this.dashGhosts.splice(i, 1);
    }

    // 7. Process queued level-up if still alive & playing
    if (this.phase === 'playing' && this.pendingLevelUps > 0) {
      this.openLevelUpModal();
    }

    // 8. Throttled HUD updates (~15 Hz)
    this.hudThrottleTimer -= dt;
    if (this.hudThrottleTimer <= 0) {
      this.hudThrottleTimer = 0.066;
      this.callbacks.onHudUpdate(this.getHudState());
    }

    // 9. Periodic live achievement unlock check (~0.66 Hz)
    this.achievementCheckTimer -= dt;
    if (this.achievementCheckTimer <= 0) {
      this.achievementCheckTimer = 1.5;
      this.checkLiveAchievements();
    }
  }

  private updateSupplyBeacon(dt: number): void {
    if (!this.supplyBeacon) {
      this.beaconSpawnTimer -= dt;
      if (this.beaconSpawnTimer <= 0) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 240 + Math.random() * 80;
        let bx = this.player.x + Math.cos(angle) * dist;
        let by = this.player.y + Math.sin(angle) * dist;
        const bounds = getStageBounds(this.stageId);
        if (bounds.halfX !== null) bx = Math.max(-bounds.halfX + 60, Math.min(bounds.halfX - 60, bx));
        if (bounds.halfY !== null) by = Math.max(-bounds.halfY + 60, Math.min(bounds.halfY - 60, by));
        this.supplyBeacon = {
          uid: this.nextUid(),
          x: bx,
          y: by,
          radius: 92,
          progress: 0,
          duration: 5.0,
          active: true,
          completed: false,
        };
        this.beaconTickAccum = 0;
        this.triggerWaveAlert('¡BALIZA DE SUMINISTROS DETECTADA!');
      }
      return;
    }

    const b = this.supplyBeacon;
    const dist = Math.hypot(this.player.x - b.x, this.player.y - b.y);
    if (dist <= b.radius) {
      b.progress = Math.min(b.duration, b.progress + dt);
      this.beaconTickAccum += dt;
      if (this.beaconTickAccum >= 1.0) {
        this.beaconTickAccum -= 1.0;
        this.callbacks.onPlaySfx('beaconTick');
      }
      if (b.progress >= b.duration) {
        b.completed = true;
        b.active = false;
        this.beaconsCaptured += 1;
        this.spawnPickup('chest', b.x, b.y, 1);
        this.spawnPickup('medkit', b.x + 28, b.y, 30);
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          this.spawnPickup('xp_medium', b.x + Math.cos(a) * 38, b.y + Math.sin(a) * 38, 6);
        }
        const diffMult = (DIFFICULTIES[this.difficultyId] ?? DIFFICULTIES.normal).scrapMult;
        const turboMult = this.modifiers.turbo ? 1.2 : 1.0;
        this.scrapEarned += Math.round(35 * this.player.stats.greed * getStageScrapMultiplier(this.stageId) * diffMult * turboMult);
        this.callbacks.onPlaySfx('beaconCapture');
        this.triggerScreenShake(5.0, 0.22);
        this.triggerWaveAlert('¡BALIZA CAPTURADA — SUMINISTROS ENTREGADOS!');
        this.supplyBeacon = null;
        this.beaconSpawnTimer = this.modifiers.turbo ? 100 : 150;
        this.checkLiveAchievements();
      }
    }
  }

  private checkLiveAchievements(): void {
    if (!this.lastSave || !this.callbacks.onAchievementUnlocked) return;
    const simulated: SaveData = {
      ...this.lastSave,
      unlockedAchievements: Array.from(this.emittedAchievements),
      totalKills: this.lastSave.totalKills + this.kills,
      totalChestsOpened: this.lastSave.totalChestsOpened + this.chestsOpened,
      bossesKilled: this.lastSave.bossesKilled + this.bossesKilled,
      maxLevelReached: Math.max(this.lastSave.maxLevelReached, this.player.level),
      maxWeaponLevelReached: Math.max(this.lastSave.maxWeaponLevelReached, this.maxWeaponLevel),
      evolutionsCount: this.lastSave.evolutionsCount + this.evolutionsCount,
      totalScrapEarned: this.lastSave.totalScrapEarned + this.scrapEarned,
      maxSurvivalSec: Math.max(this.lastSave.maxSurvivalSec, this.elapsedSec),
      beaconsCaptured: this.lastSave.beaconsCaptured + this.beaconsCaptured,
      maxCombo: Math.max(this.lastSave.maxCombo, this.maxCombo),
    };
    const { newlyUnlocked } = evaluateAchievements(simulated);
    for (const notice of newlyUnlocked) {
      if (this.emittedAchievements.has(notice.id)) continue;
      this.emittedAchievements.add(notice.id);
      this.callbacks.onAchievementUnlocked(notice);
    }
  }

  private updatePlayerMovement(dt: number): void {
    let mx = 0;
    let my = 0;

    const comboSpeedMult =
      this.player.comboTier >= 3 ? 1.16 : this.player.comboTier >= 2 ? 1.1 : 1.0;
    const turboSpeedMult = this.modifiers.turbo ? 1.12 : 1.0;
    const baseSpeed = BASE_MOVE_SPEED * this.player.stats.moveSpeed * comboSpeedMult * turboSpeedMult;

    if (this.player.dashTimer > 0) {
      mx = this.dashDirX * 2.8;
      my = this.dashDirY * 2.8;
      this.dashGhostTimer -= dt;
      if (this.dashGhostTimer <= 0) {
        this.dashGhostTimer = 0.045;
        this.dashGhosts.push({
          x: this.player.x,
          y: this.player.y,
          facingX: this.dashDirX,
          facingY: this.dashDirY,
          life: 0.28,
          maxLife: 0.28,
          color: this.characterId === 'kira' ? '#a855f7' : '#38bdf8',
        });
      }
    } else if (this.joystick && this.joystick.active) {
      // Priority: active touch joystick > analog gamepad > keyboard (normalized diagonal)
      const dx = this.joystick.curX - this.joystick.originX;
      const dy = this.joystick.curY - this.joystick.originY;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        const clamped = Math.min(1, dist / 52);
        mx = (dx / dist) * clamped;
        my = (dy / dist) * clamped;
      }
    } else if (Math.hypot(this.gamepadMoveX, this.gamepadMoveY) > 0.01) {
      // Preserve smooth analog speed (0..1) without normalizing up to 1
      mx = this.gamepadMoveX;
      my = this.gamepadMoveY;
    } else {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
      if (mx !== 0 && my !== 0) {
        const inv = 1 / Math.SQRT2;
        mx *= inv;
        my *= inv;
      }
    }

    this.player.vx = mx * baseSpeed;
    this.player.vy = my * baseSpeed;
    this.player.x += this.player.vx * dt;
    this.player.y += this.player.vy * dt;

    const bounds = getStageBounds(this.stageId);
    if (bounds.halfX !== null) {
      this.player.x = Math.max(
        -bounds.halfX + this.player.radius,
        Math.min(bounds.halfX - this.player.radius, this.player.x)
      );
    }
    if (bounds.halfY !== null) {
      this.player.y = Math.max(
        -bounds.halfY + this.player.radius,
        Math.min(bounds.halfY - this.player.radius, this.player.y)
      );
    }

    if (Math.abs(mx) > 0.05 || Math.abs(my) > 0.05) {
      const len = Math.hypot(mx, my) || 1;
      this.player.facingX = mx / len;
      this.player.facingY = my / len;
      this.player.walkAnim += dt * 10;
    }
  }

  private triggerScreenShake = (intensity: number, duration: number): void => {
    if (intensity >= this.shakeIntensity || this.shakeTimer <= 0) {
      this.shakeIntensity = intensity;
      this.shakeTimer = Math.max(this.shakeTimer, duration);
    }
  };

  private triggerWaveAlert = (text: string): void => {
    this.waveAlert = text;
    this.waveAlertTimer = 3.2;
    this.callbacks.onWaveAlert?.(text);
  };

  private healPlayer = (amount: number, showNumber = true): void => {
    if (amount <= 0 || this.phase !== 'playing') return;
    const prev = this.player.stats.hp;
    this.player.stats.hp = Math.min(this.player.stats.maxHp, prev + amount);
    const actual = Math.round(this.player.stats.hp - prev);
    if (showNumber && actual > 0 && this.damageNumbers.length < 140) {
      this.damageNumbers.push({
        x: this.player.x + (Math.random() - 0.5) * 18,
        y: this.player.y - 22,
        vy: -42,
        text: `+${actual}`,
        color: '#4ade80',
        life: 0.65,
        maxLife: 0.65,
        scale: 1.0,
      });
    }
  };

  private hurtPlayer = (rawDamage: number): void => {
    if (this.player.invulnTimer > 0 || this.phase !== 'playing') return;
    const mitigated = Math.max(1, Math.round(rawDamage - this.player.stats.armor));
    this.player.stats.hp = Math.max(0, this.player.stats.hp - mitigated);
    this.player.invulnTimer = 0.55;
    this.player.hitFlash = 0.22;
    this.triggerScreenShake(5.5, 0.2);
    this.callbacks.onPlaySfx('playerHurt');

    if (this.damageNumbers.length < 140) {
      this.damageNumbers.push({
        x: this.player.x,
        y: this.player.y - 24,
        vy: -55,
        text: `-${mitigated}`,
        color: '#f87171',
        life: 0.7,
        maxLife: 0.7,
        scale: 1.15,
      });
    }

    if (this.player.stats.hp <= 0) {
      if (this.player.revivesLeft > 0) {
        this.player.revivesLeft -= 1;
        this.player.stats.hp = Math.max(1, Math.round(this.player.stats.maxHp * 0.5));
        this.player.invulnTimer = 2.5;
        this.empFlash = 1.0;
        this.triggerScreenShake(9.0, 0.35);
        this.triggerWaveAlert('¡DESFIBRILADOR ACTIVADO!');
        this.callbacks.onPlaySfx('emp');
        const blastR = 230;
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (e.dead) continue;
          const dx = e.x - this.player.x;
          const dy = e.y - this.player.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist <= blastR) {
            const kb = (1 - Math.min(0.85, e.knockbackResist)) * 420;
            e.vx += (dx / dist) * kb;
            e.vy += (dy / dist) * kb;
            if (!e.isBoss) {
              e.hp -= 60;
              e.hitFlash = 0.2;
              if (e.hp <= 0) this.killEnemy(e, false);
            }
          }
        }
        if (this.damageNumbers.length < 140) {
          this.damageNumbers.push({
            x: this.player.x,
            y: this.player.y - 36,
            vy: -48,
            text: `+${Math.round(this.player.stats.hp)}`,
            color: '#38bdf8',
            life: 0.9,
            maxLife: 0.9,
            scale: 1.35,
          });
        }
        return;
      }
      this.finishRun(false);
    }
  };

  private damageEnemy = (
    enemy: EnemyEntity,
    rawDamage: number,
    isCrit: boolean,
    weapon: WeaponInstance,
    kbX: number,
    kbY: number
  ): void => {
    if (enemy.dead) return;
    const dmg = Math.max(1, Math.round(rawDamage));
    enemy.hp -= dmg;
    enemy.hitFlash = 0.11;
    weapon.totalDamage += dmg;

    // Apply knockback resisted by heavy enemies & bosses
    const kbMult = Math.max(0, 1 - enemy.knockbackResist);
    enemy.vx += kbX * kbMult;
    enemy.vy += kbY * kbMult;

    if (this.damageNumbers.length < 130) {
      this.damageNumbers.push({
        x: enemy.x + (Math.random() - 0.5) * 14,
        y: enemy.y - enemy.radius - 4,
        vy: isCrit ? -68 : -46,
        text: String(dmg),
        color: isCrit ? '#facc15' : '#f8fafc',
        life: isCrit ? 0.62 : 0.45,
        maxLife: isCrit ? 0.62 : 0.45,
        scale: isCrit ? 1.25 : 0.92,
      });
    }

    if (enemy.hp <= 0) {
      this.killEnemy(enemy, true);
    }
  };

  private killEnemy(enemy: EnemyEntity, allowExplosion: boolean): void {
    if (enemy.dead) return;
    enemy.dead = true;
    this.kills += 1;
    if (enemy.isBoss) this.bossesKilled += 1;

    // Kill-Streak / Frenzy Combo
    this.player.comboCount += 1;
    this.player.comboTimer = 4.0;
    if (this.player.comboCount > this.maxCombo) this.maxCombo = this.player.comboCount;
    const prevTier = this.player.comboTier;
    const nextTier: 0 | 1 | 2 | 3 =
      this.player.comboCount >= 100
        ? 3
        : this.player.comboCount >= 50
        ? 2
        : this.player.comboCount >= 25
        ? 1
        : 0;
    if (nextTier > prevTier) {
      this.player.comboTier = nextTier;
      this.callbacks.onPlaySfx('comboTier');
      if (nextTier >= 2) {
        this.triggerWaveAlert(nextTier === 3 ? '¡FRENESÍ MÁXIMO x100!' : '¡RACHA LETAL x50!');
      }
    }

    // Blood decal
    this.decals.push({
      x: enemy.x,
      y: enemy.y,
      radius: enemy.isBoss ? 28 : 9 + Math.random() * 6,
      color: enemy.type === 'bloater' || enemy.type === 'spitter' ? '#4d7c0f' : '#7f1d1d',
      alpha: enemy.isBoss ? 0.65 : 0.42,
      kind: 'blood',
    });
    if (this.decals.length > 180) {
      this.decals.splice(0, this.decals.length - 180);
    }

    // Death particle burst
    if (this.particles.length < 340) {
      const pCount = enemy.isBoss ? 24 : 5;
      const pColor =
        enemy.type === 'spitter' || enemy.type === 'bloater' ? '#84cc16' : '#dc2626';
      for (let i = 0; i < pCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * (enemy.isBoss ? 190 : 105);
        this.particles.push({
          x: enemy.x,
          y: enemy.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: enemy.isBoss ? 5 : 3,
          color: pColor,
          life: 0.28 + Math.random() * 0.2,
          maxLife: 0.48,
        });
      }
    }

    // Bloater toxic explosion
    if (allowExplosion && enemy.type === 'bloater') {
      this.enemySystem.triggerBloaterExplosion(enemy, {
        stageId: this.stageId,
        difficultyId: this.difficultyId,
        modifiers: this.modifiers,
        endlessWave: this.endlessWave,
        elapsedSec: this.elapsedSec,
        player: this.player,
        enemies: this.enemies,
        barrels: this.barrels,
        projectiles: this.projectiles,
        particles: this.particles,
        decals: this.decals,
        telegraphs: this.telegraphs,
        enemyHash: this.enemyHash,
        viewportHalfW: this.viewportHalfW,
        viewportHalfH: this.viewportHalfH,
        nextUid: this.nextUid,
        onHurtPlayer: this.hurtPlayer,
        onWaveAlert: this.triggerWaveAlert,
        onPlaySfx: this.callbacks.onPlaySfx,
        onScreenShake: this.triggerScreenShake,
      });
    }

    // Drops
    if (enemy.type === 'patient_zero') {
      if (this.modifiers.endless) {
        this.endlessWave += 1;
        this.spawnPickup('chest', enemy.x, enemy.y, 1);
        this.spawnPickup('xp_mega', enemy.x + 24, enemy.y, 65);
        this.triggerWaveAlert(`¡MODO INFINITO — OLEADA ${this.endlessWave}!`);
        this.triggerScreenShake(8, 0.35);
        this.callbacks.onPlaySfx('chestJackpot');
        return;
      }
      this.callbacks.onPlaySfx('victory');
      this.finishRun(true);
      return;
    }

    if (enemy.type === 'butcher_boss') {
      this.spawnPickup('chest', enemy.x, enemy.y, 1);
      this.spawnPickup('xp_large', enemy.x + 18, enemy.y, Math.max(25, enemy.xpValue));
      this.spawnPickup('scrap', enemy.x - 18, enemy.y, 20);
      this.triggerScreenShake(7, 0.3);
      this.triggerWaveAlert('¡COFRE DE SUMINISTROS!');
      this.callbacks.onPlaySfx('kill');
      return;
    }

    // Regular XP gem drop
    const xpVal = enemy.xpValue;
    const gemType: PickupType =
      xpVal >= 12 ? 'xp_large' : xpVal >= 5 ? 'xp_medium' : 'xp_small';
    this.spawnPickup(gemType, enemy.x, enemy.y, xpVal);

    // Small chance for scrap drop from enemies
    if (Math.random() < 0.045 + this.player.stats.luck * 0.04) {
      this.spawnPickup('scrap', enemy.x + (Math.random() - 0.5) * 14, enemy.y + (Math.random() - 0.5) * 14, 3);
    }

    this.clumpXpGemsIfNeeded();
    this.callbacks.onPlaySfx('kill');
  }

  private damageBarrel = (barrel: BarrelEntity, damage: number): void => {
    if (barrel.hp <= 0) return;
    barrel.hp -= damage;
    barrel.hitFlash = 0.14;
    if (barrel.hp <= 0) {
      this.callbacks.onPlaySfx('barrelBreak');
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * Math.PI * 2;
        this.particles.push({
          x: barrel.x,
          y: barrel.y,
          vx: Math.cos(a) * (60 + Math.random() * 90),
          vy: Math.sin(a) * (60 + Math.random() * 90),
          size: 4,
          color: barrel.variant === 'barrel' ? '#ef4444' : '#d97706',
          life: 0.3,
          maxLife: 0.3,
        });
      }

      // Weighted drop table influenced by luck
      const luck = this.player.stats.luck;
      const roll = Math.random();
      if (roll < 0.24) {
        this.spawnPickup('medkit', barrel.x, barrel.y, 30);
      } else if (roll < 0.34 + luck * 0.05) {
        this.spawnPickup('magnet_vac', barrel.x, barrel.y, 1);
      } else if (roll < 0.42 + luck * 0.04) {
        this.spawnPickup('cryo_grenade', barrel.x, barrel.y, 8);
      } else if (roll < 0.49 + luck * 0.04) {
        this.spawnPickup('emp_bomb', barrel.x, barrel.y, 1);
      } else {
        this.spawnPickup('scrap', barrel.x, barrel.y, 8 + Math.floor(Math.random() * 8));
      }

      const idx = this.barrels.indexOf(barrel);
      if (idx >= 0) this.barrels.splice(idx, 1);
    }
  };

  private spawnPickup(type: PickupType, x: number, y: number, value: number): void {
    this.pickups.push({
      uid: this.nextUid(),
      type,
      x,
      y,
      value,
      magnetized: false,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private isXpPickup(type: PickupType): boolean {
    return (
      type === 'xp_small' ||
      type === 'xp_medium' ||
      type === 'xp_large' ||
      type === 'xp_mega'
    );
  }

  /**
   * Keeps late-game gem counts crisp at 60 FPS by merging the farthest unmagnetized
   * XP gems into a single high-value `xp_mega` gem whenever > 240 gems exist.
   */
  private clumpXpGemsIfNeeded(): void {
    let xpCount = 0;
    for (let i = 0; i < this.pickups.length; i++) {
      if (this.isXpPickup(this.pickups[i].type)) xpCount++;
    }
    if (xpCount <= MAX_XP_GEMS) return;

    const candidates: Array<{ idx: number; distSq: number }> = [];
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (!this.isXpPickup(p.type) || p.magnetized) continue;
      const dx = p.x - this.player.x;
      const dy = p.y - this.player.y;
      candidates.push({ idx: i, distSq: dx * dx + dy * dy });
    }
    if (candidates.length < 18) return;

    candidates.sort((a, b) => b.distSq - a.distSq);
    const mergeCount = Math.min(28, candidates.length - 10);
    const toMerge = candidates.slice(0, mergeCount);
    const anchor = this.pickups[toMerge[0].idx];
    let totalXp = 0;
    const removeIndices = new Set<number>();

    for (let i = 0; i < toMerge.length; i++) {
      const idx = toMerge[i].idx;
      totalXp += this.pickups[idx].value;
      removeIndices.add(idx);
    }

    const ax = anchor.x;
    const ay = anchor.y;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      if (removeIndices.has(i)) this.pickups.splice(i, 1);
    }
    this.spawnPickup('xp_mega', ax, ay, totalXp);
  }

  private updatePickups(dt: number): void {
    const magnetRadius = BASE_MAGNET_RADIUS * this.player.stats.magnet;
    const magnetSq = magnetRadius * magnetRadius;

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.bobPhase += dt * 4;

      const dx = this.player.x - p.x;
      const dy = this.player.y - p.y;
      const distSq = dx * dx + dy * dy;

      // Chests and floor gadgets don't pull from far away unless collected directly
      const isMagnetizable = this.isXpPickup(p.type) || p.type === 'scrap';
      if (isMagnetizable && !p.magnetized && distSq <= magnetSq) {
        p.magnetized = true;
      }

      if (p.magnetized) {
        const dist = Math.sqrt(distSq) || 1;
        const pullSpeed = Math.min(680, 320 + (1 - Math.min(1, dist / 600)) * 320);
        p.x += (dx / dist) * pullSpeed * dt;
        p.y += (dy / dist) * pullSpeed * dt;
      }

      const collectR = p.type === 'chest' ? 28 : 22;
      if (distSq <= collectR * collectR) {
        this.pickups.splice(i, 1);
        this.collectPickup(p);
        if (this.phase !== 'playing') return;
      }
    }
  }

  private collectPickup(p: PickupEntity): void {
    switch (p.type) {
      case 'xp_small':
      case 'xp_medium':
      case 'xp_large':
      case 'xp_mega': {
        const turboXpMult = this.modifiers.turbo ? 1.35 : 1.0;
        const gain = p.value * this.player.stats.growth * turboXpMult;
        this.player.xp += gain;
        while (this.player.xp >= this.player.xpToNext) {
          this.player.xp -= this.player.xpToNext;
          this.player.level += 1;
          this.player.xpToNext = getXpForNextLevel(this.player.level);
          this.pendingLevelUps += 1;
          this.levelUpFlash = 0.85;
          // Elena gets +10% might every 10 levels
          if (this.characterId === 'elena' && this.player.level % 10 === 0) {
            this.recomputeStats(false);
            this.triggerWaveAlert(`¡PERK DE ELENA: +10% DAÑO!`);
          }
        }
        if (this.xpChimeTimer <= 0) {
          this.xpChimeTimer = 0.04;
          this.callbacks.onPlaySfx('xp');
        }
        break;
      }
      case 'scrap': {
        const diffMult = (DIFFICULTIES[this.difficultyId] ?? DIFFICULTIES.normal).scrapMult;
        const turboScrapMult = this.modifiers.turbo ? 1.2 : 1.0;
        const mult = this.player.stats.greed * getStageScrapMultiplier(this.stageId) * diffMult * turboScrapMult;
        const amount = Math.max(1, Math.round(p.value * mult));
        this.scrapEarned += amount;
        this.callbacks.onPlaySfx('pickupScrap');
        break;
      }
      case 'medkit': {
        this.healPlayer(30, true);
        this.callbacks.onPlaySfx('heal');
        break;
      }
      case 'magnet_vac': {
        for (let i = 0; i < this.pickups.length; i++) {
          const other = this.pickups[i];
          if (this.isXpPickup(other.type) || other.type === 'scrap') {
            other.magnetized = true;
          }
        }
        this.triggerWaveAlert('¡IMÁN TOTAL ACTIVADO!');
        this.callbacks.onPlaySfx('emp');
        break;
      }
      case 'emp_bomb': {
        this.empFlash = 1.0;
        this.triggerScreenShake(8, 0.35);
        this.callbacks.onPlaySfx('emp');
        this.triggerWaveAlert('¡DETONACIÓN EMP!');
        const minX = this.cameraX - this.viewportHalfW - 40;
        const maxX = this.cameraX + this.viewportHalfW + 40;
        const minY = this.cameraY - this.viewportHalfH - 40;
        const maxY = this.cameraY + this.viewportHalfH + 40;
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (!e.dead && !e.isBoss && e.x >= minX && e.x <= maxX && e.y >= minY && e.y <= maxY) {
            this.killEnemy(e, false);
          }
        }
        break;
      }
      case 'cryo_grenade': {
        this.cryoTimer = 8.0;
        this.callbacks.onPlaySfx('cryo');
        this.triggerWaveAlert('¡CONGELACIÓN CRIO (8s)!');
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (!e.dead) {
            e.freezeTimer = Math.max(e.freezeTimer, e.isBoss ? 3.0 : 8.0);
          }
        }
        break;
      }
      case 'chest': {
        this.openChest();
        break;
      }
    }
  }

  private updateVisualEffects(dt: number): void {
    for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
      const d = this.damageNumbers[i];
      d.life -= dt;
      d.y += d.vy * dt;
      d.vy *= 0.92;
      if (d.life <= 0) this.damageNumbers.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.gravity) pt.vy += pt.gravity * dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }

  // ─────────────────────────────────────────────
  // LEVEL-UP SYSTEM
  // ─────────────────────────────────────────────
  private openLevelUpModal(): void {
    this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
    this.currentLevelUpOptions = this.generateLevelUpOptions();
    this.keys.clear();
    this.callbacks.onPlaySfx('levelUp');
    this.setPhase('levelup');
    this.callbacks.onLevelUp(this.currentLevelUpOptions, this.player.rerollsLeft);
  }

  private generateLevelUpOptions(): LevelUpOption[] {
    const ownedWeapons = new Map<WeaponId, WeaponInstance>();
    for (const w of this.player.weapons) ownedWeapons.set(w.id, w);

    const ownedPassives = new Map<PassiveId, PassiveInstance>();
    for (const p of this.player.passives) ownedPassives.set(p.id, p);

    interface PoolEntry {
      option: LevelUpOption;
      weight: number;
    }

    const pool: PoolEntry[] = [];

    // 1. Upgradeable owned weapons
    for (const w of this.player.weapons) {
      if (w.evolved) continue;
      const def = getWeaponById(w.id);
      if (w.level >= def.maxLevel) continue;
      const nextLv = def.levels[w.level]; // w.level is 1-indexed, so index w.level is next level
      const recipe = getEvolutionForWeapon(w.id);
      const evolveHint = recipe
        ? `EVOLUCIONA CON ${getPassiveById(recipe.passive).name.toUpperCase()}`
        : undefined;
      pool.push({
        weight: 2.3 + (ownedPassives.has(recipe?.passive as PassiveId) ? 1.2 : 0),
        option: {
          kind: 'weapon',
          id: w.id,
          name: def.name,
          description: nextLv ? nextLv.levelDesc : def.description,
          isNew: false,
          level: w.level + 1,
          evolveHint,
          iconKey: def.iconKey,
        },
      });
    }

    // 2. New base weapons (if weapon slots available & unlocked)
    if (this.player.weapons.length < MAX_WEAPONS) {
      for (const id of BASE_WEAPON_IDS) {
        if (ownedWeapons.has(id)) continue;
        if (this.lastSave && !isWeaponUnlocked(id, this.lastSave)) continue;
        // Don't re-offer base weapon if player already owns its evolved version
        const recipe = getEvolutionForWeapon(id);
        if (recipe && ownedWeapons.has(recipe.evolvedWeapon)) continue;
        const def = getWeaponById(id);
        const evolveHint = recipe
          ? `EVOLUCIONA CON ${getPassiveById(recipe.passive).name.toUpperCase()}`
          : undefined;
        pool.push({
          weight: ownedPassives.has(recipe?.passive as PassiveId) ? 2.1 : 1.5,
          option: {
            kind: 'weapon',
            id,
            name: def.name,
            description: def.levels[0]?.levelDesc ?? def.description,
            isNew: true,
            level: 1,
            evolveHint,
            iconKey: def.iconKey,
          },
        });
      }
    }

    // 3. Upgradeable owned passives
    for (const p of this.player.passives) {
      const def = getPassiveById(p.id);
      if (p.level >= def.maxLevel) continue;
      const recipe = getEvolutionForPassive(p.id);
      const evolveHint = recipe
        ? `EVOLUCIONA CON ${getWeaponById(recipe.baseWeapon).name.toUpperCase()}`
        : undefined;
      pool.push({
        weight: 1.9,
        option: {
          kind: 'passive',
          id: p.id,
          name: def.name,
          description: def.description,
          isNew: false,
          level: p.level + 1,
          evolveHint,
          iconKey: def.iconKey,
        },
      });
    }

    // 4. New passives (if passive slots available)
    if (this.player.passives.length < MAX_PASSIVES) {
      for (const id of PASSIVE_IDS) {
        if (ownedPassives.has(id)) continue;
        const def = getPassiveById(id);
        const recipe = getEvolutionForPassive(id);
        const hasMatchWeapon = recipe ? ownedWeapons.has(recipe.baseWeapon) : false;
        const evolveHint = recipe
          ? `EVOLUCIONA CON ${getWeaponById(recipe.baseWeapon).name.toUpperCase()}`
          : undefined;
        pool.push({
          weight: hasMatchWeapon ? 2.8 : 1.35,
          option: {
            kind: 'passive',
            id,
            name: def.name,
            description: def.description,
            isNew: true,
            level: 1,
            evolveHint,
            iconKey: def.iconKey,
          },
        });
      }
    }

    // Pick up to 3 options (4th bonus slot on high luck!)
    const targetCount = Math.random() < Math.min(0.45, this.player.stats.luck * 0.5) ? 4 : 3;
    const picked: LevelUpOption[] = [];

    while (picked.length < targetCount && pool.length > 0) {
      let totalWeight = 0;
      for (const entry of pool) totalWeight += entry.weight;
      let r = Math.random() * totalWeight;
      let pickIdx = 0;
      for (let i = 0; i < pool.length; i++) {
        r -= pool[i].weight;
        if (r <= 0) {
          pickIdx = i;
          break;
        }
      }
      picked.push(pool[pickIdx].option);
      pool.splice(pickIdx, 1);
    }

    // Fallback when fully maxed
    if (picked.length === 0) {
      picked.push({
        kind: 'heal',
        id: 'medkit',
        name: 'Botiquín de Emergencia',
        description: 'Restaura +35 PV inmediatamente.',
        isNew: false,
        level: 1,
        iconKey: 'medkit',
      });
      picked.push({
        kind: 'scrap',
        id: 'scrap',
        name: 'Chatarra Táctica',
        description: 'Obtienes +35 de Chatarra para la Armería.',
        isNew: false,
        level: 1,
        iconKey: 'scrap',
      });
    }

    return picked;
  }

  selectLevelUpOption(index: number): void {
    if (this.phase !== 'levelup') return;
    const option = this.currentLevelUpOptions[index];
    if (!option) return;

    if (option.kind === 'weapon') {
      const wid = option.id as WeaponId;
      const existing = this.player.weapons.find((w) => w.id === wid);
      if (existing) {
        const def = getWeaponById(wid);
        existing.level = Math.min(def.maxLevel, existing.level + 1);
        this.maxWeaponLevel = Math.max(this.maxWeaponLevel, existing.level);
      } else if (this.player.weapons.length < MAX_WEAPONS) {
        this.player.weapons.push({
          id: wid,
          level: 1,
          evolved: false,
          cooldownTimer: 0.15,
          totalDamage: 0,
        });
      }
    } else if (option.kind === 'passive') {
      const pid = option.id as PassiveId;
      const existing = this.player.passives.find((p) => p.id === pid);
      if (existing) {
        const def = getPassiveById(pid);
        existing.level = Math.min(def.maxLevel, existing.level + 1);
      } else if (this.player.passives.length < MAX_PASSIVES) {
        this.player.passives.push({ id: pid, level: 1 });
      }
      this.recomputeStats(false);
    } else if (option.kind === 'heal') {
      this.healPlayer(35, true);
      this.callbacks.onPlaySfx('heal');
    } else if (option.kind === 'scrap') {
      this.scrapEarned += 35;
      this.callbacks.onPlaySfx('pickupScrap');
    }

    this.callbacks.onPlaySfx('uiClick');

    if (this.pendingLevelUps > 0) {
      this.openLevelUpModal();
    } else {
      this.setPhase('playing');
      this.callbacks.onHudUpdate(this.getHudState());
    }
  }

  rerollLevelUp(): void {
    if (this.phase !== 'levelup' || this.player.rerollsLeft <= 0) return;
    this.player.rerollsLeft -= 1;
    this.currentLevelUpOptions = this.generateLevelUpOptions();
    this.callbacks.onPlaySfx('uiClick');
    this.callbacks.onLevelUp(this.currentLevelUpOptions, this.player.rerollsLeft);
  }

  // ─────────────────────────────────────────────
  // SUPPLY CHEST ROULETTE & EVOLUTIONS
  // ─────────────────────────────────────────────
  private openChest(): void {
    this.keys.clear();
    this.chestsOpened += 1;
    const rewards = this.rollChestRewards();
    this.checkLiveAchievements();
    this.setPhase('chest');
    this.callbacks.onChestOpen(rewards);
    this.callbacks.onHudUpdate(this.getHudState());
  }

  private rollChestRewards(): ChestReward[] {
    const rewards: ChestReward[] = [];
    const ownedPassiveIds = new Set(this.player.passives.map((p) => p.id));

    // 1. ALWAYS prioritize any eligible weapon evolution!
    for (const w of this.player.weapons) {
      if (w.evolved) continue;
      const baseDef = getWeaponById(w.id);
      if (w.level < baseDef.maxLevel) continue;
      const recipe = getEvolutionForWeapon(w.id as BaseWeaponId);
      if (!recipe) continue;
      if (!ownedPassiveIds.has(recipe.passive)) continue;

      const evoDef = getWeaponById(recipe.evolvedWeapon);
      const prevDamage = w.totalDamage;
      // Evolve weapon in place!
      w.id = recipe.evolvedWeapon;
      w.level = 1;
      w.evolved = true;
      w.cooldownTimer = 0.05;
      w.totalDamage = prevDamage;
      this.evolutionsCount += 1;

      // Clean out any leftover temporary saws when evolving to shredder_ring
      if (recipe.evolvedWeapon === 'shredder_ring') {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
          if (this.projectiles[i].weaponId === 'saws') {
            this.projectiles.splice(i, 1);
          }
        }
      }
      // Clean out chlorine aura when evolving to bio_plague
      if (recipe.evolvedWeapon === 'bio_plague') {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
          if (this.projectiles[i].weaponId === 'chlorine') {
            this.projectiles.splice(i, 1);
          }
        }
      }
      // Clean out base turret drones when evolving to railgun_drone
      if (recipe.evolvedWeapon === 'railgun_drone') {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
          if (this.projectiles[i].weaponId === 'turret') {
            this.projectiles.splice(i, 1);
          }
        }
      }

      rewards.push({
        kind: 'evolution',
        id: evoDef.id,
        name: evoDef.name,
        description: evoDef.description,
        isEvolution: true,
        iconKey: evoDef.iconKey,
      });
      this.callbacks.onPlaySfx('evolution');
      break;
    }

    // 2. Roll 1, 3, or 5 item upgrades weighted by luck
    const luck = this.player.stats.luck;
    const roll = Math.random();
    const targetCount =
      rewards.length > 0
        ? 1 // Evolution chest already gives the huge payoff!
        : roll < 0.06 + luck * 0.08
        ? 5
        : roll < 0.28 + luck * 0.16
        ? 3
        : 1;

    let upgradesGiven = 0;
    while (upgradesGiven < targetCount) {
      const upgradeableWeapons = this.player.weapons.filter(
        (w) => !w.evolved && w.level < getWeaponById(w.id).maxLevel
      );
      const upgradeablePassives = this.player.passives.filter(
        (p) => p.level < getPassiveById(p.id).maxLevel
      );

      if (upgradeableWeapons.length === 0 && upgradeablePassives.length === 0) break;

      const pickWeapon =
        upgradeableWeapons.length > 0 &&
        (upgradeablePassives.length === 0 || Math.random() < 0.6);

      if (pickWeapon) {
        const w = upgradeableWeapons[Math.floor(Math.random() * upgradeableWeapons.length)];
        const def = getWeaponById(w.id);
        w.level += 1;
        this.maxWeaponLevel = Math.max(this.maxWeaponLevel, w.level);
        const lvDesc = def.levels[w.level - 1]?.levelDesc ?? def.description;
        rewards.push({
          kind: 'weapon_upgrade',
          id: w.id,
          name: `${def.name} (NV ${w.level})`,
          description: lvDesc,
          isEvolution: false,
          iconKey: def.iconKey,
        });
      } else {
        const p = upgradeablePassives[Math.floor(Math.random() * upgradeablePassives.length)];
        const def = getPassiveById(p.id);
        p.level += 1;
        this.recomputeStats(false);
        rewards.push({
          kind: 'passive_upgrade',
          id: p.id,
          name: `${def.name} (NV ${p.level})`,
          description: def.description,
          isEvolution: false,
          iconKey: def.iconKey,
        });
      }
      upgradesGiven++;
    }

    // 3. Always include bonus scrap
    const diffMult = (DIFFICULTIES[this.difficultyId] ?? DIFFICULTIES.normal).scrapMult;
    const bonusScrap = Math.round(
      (25 + upgradesGiven * 12 + (rewards.some((r) => r.isEvolution) ? 30 : 0)) *
        this.player.stats.greed *
        getStageScrapMultiplier(this.stageId) *
        diffMult
    );
    this.scrapEarned += bonusScrap;
    rewards.push({
      kind: 'scrap',
      id: 'scrap',
      name: `+${bonusScrap} Chatarra`,
      description: 'Botín del cofre militar.',
      isEvolution: false,
      amount: bonusScrap,
      iconKey: 'scrap',
    });

    if (!rewards.some((r) => r.isEvolution)) {
      this.callbacks.onPlaySfx('chestJackpot');
    }

    return rewards;
  }

  finishChest(): void {
    if (this.phase !== 'chest') return;
    if (this.pendingLevelUps > 0) {
      this.openLevelUpModal();
    } else {
      this.setPhase('playing');
      this.callbacks.onHudUpdate(this.getHudState());
    }
  }

  // ─────────────────────────────────────────────
  // RUN COMPLETION & SNAPSHOTS
  // ─────────────────────────────────────────────
  private finishRun(victory: boolean): void {
    if (this.phase === 'gameover' || this.phase === 'victory') return;
    this.keys.clear();

    const safeTime = Math.max(1, this.elapsedSec);
    const weaponStats = this.player.weapons
      .map((w) => {
        const def = getWeaponById(w.id);
        return {
          id: w.id,
          name: def.name,
          level: w.level,
          evolved: w.evolved,
          totalDamage: Math.round(w.totalDamage),
          dps: Math.round(w.totalDamage / safeTime),
        };
      })
      .sort((a, b) => b.totalDamage - a.totalDamage);

    const prevBest = this.lastSave?.bestTime[this.stageId] ?? 0;
    const summary: RunSummary = {
      victory,
      stageId: this.stageId,
      difficultyId: this.difficultyId,
      characterId: this.characterId,
      elapsedSec: this.elapsedSec,
      level: this.player.level,
      kills: this.kills,
      scrapEarned: this.scrapEarned,
      bossesKilled: this.bossesKilled,
      chestsOpened: this.chestsOpened,
      evolutionsCount: this.evolutionsCount,
      maxWeaponLevel: this.maxWeaponLevel,
      modifiers: { ...this.modifiers },
      maxCombo: this.maxCombo,
      beaconsCaptured: this.beaconsCaptured,
      weaponStats,
      newRecord: this.elapsedSec > prevBest,
      unlockedCharacters: [],
      newlyUnlockedAchievements: [],
    };
    this.lastSummary = summary;

    this.callbacks.onPlaySfx(victory ? 'victory' : 'gameOver');
    this.setPhase(victory ? 'victory' : 'gameover');
    this.callbacks.onGameOver(summary);
  }

  getRenderState(): RenderState {
    return {
      stageId: this.stageId,
      elapsedSec: this.elapsedSec,
      targetDurationSec: this.targetDurationSec,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      shakeTimer: this.shakeTimer,
      shakeIntensity: this.shakeIntensity,
      empFlash: this.empFlash,
      cryoTimer: this.cryoTimer,
      levelUpFlash: this.levelUpFlash,
      modifiers: { ...this.modifiers },
      player: this.player,
      enemies: this.enemies,
      projectiles: this.projectiles,
      pickups: this.pickups,
      barrels: this.barrels,
      damageNumbers: this.damageNumbers,
      particles: this.particles,
      decals: this.decals,
      activeBoss: this.enemySystem.getActiveBoss(),
      supplyBeacon: this.supplyBeacon,
      telegraphs: this.telegraphs,
      dashGhosts: this.dashGhosts,
      touchJoystick: this.joystick ?? undefined,
    };
  }

  getHudState(): HudState {
    const boss = this.enemySystem.getActiveBoss();
    return {
      elapsedSec: this.elapsedSec,
      targetDurationSec: this.targetDurationSec,
      level: this.player.level,
      xp: this.player.xp,
      xpToNext: this.player.xpToNext,
      hp: Math.ceil(this.player.stats.hp),
      maxHp: Math.round(this.player.stats.maxHp),
      kills: this.kills,
      scrap: this.scrapEarned,
      weapons: this.player.weapons.map((w) => ({ ...w })),
      passives: this.player.passives.map((p) => ({ ...p })),
      activeBoss: boss
        ? {
            name: boss.label ?? getEnemyById(boss.type).name,
            hp: Math.max(0, Math.ceil(boss.hp)),
            maxHp: Math.max(1, Math.ceil(boss.maxHp)),
          }
        : undefined,
      waveAlert: this.waveAlert || undefined,
      muted: this.muted,
      dashCooldown: this.player.dashCooldown,
      dashMaxCooldown: this.player.dashMaxCooldown,
      comboCount: this.player.comboCount,
      comboTimer: this.player.comboTimer,
      comboTier: this.player.comboTier,
      beaconProgress: this.supplyBeacon
        ? Math.min(1, this.supplyBeacon.progress / Math.max(0.01, this.supplyBeacon.duration))
        : undefined,
      modifiers: { ...this.modifiers },
      endlessWave: this.modifiers.endless ? this.endlessWave : undefined,
    };
  }

  getRunSummary(): RunSummary | null {
    return this.lastSummary;
  }

  getPauseStats(): {
    stats: PlayerStats;
    weapons: WeaponInstance[];
    passives: PassiveInstance[];
    level: number;
    kills: number;
    elapsedSec: number;
    characterId: CharacterId;
    stageId: StageId;
  } {
    return {
      stats: { ...this.player.stats },
      weapons: this.player.weapons.map((w) => ({ ...w })),
      passives: this.player.passives.map((p) => ({ ...p })),
      level: this.player.level,
      kills: this.kills,
      elapsedSec: this.elapsedSec,
      characterId: this.characterId,
      stageId: this.stageId,
    };
  }
}
