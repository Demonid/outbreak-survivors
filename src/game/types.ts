export type StageId = 'highway' | 'hospital' | 'subway' | 'biolab' | 'rooftop';

export type DifficultyId = 'normal' | 'hard' | 'nightmare';

export type CharacterId = 'elena' | 'marcus' | 'lin' | 'rico' | 'viktor' | 'kira';

export type GraphicsQuality = 'high' | 'medium' | 'low';

export interface RunModifiers {
  turbo: boolean;
  endless: boolean;
}

export type BaseWeaponId =
  | 'machete'
  | 'pistol'
  | 'knives'
  | 'molotov'
  | 'saws'
  | 'chlorine'
  | 'tesla'
  | 'shotgun'
  | 'flamethrower'
  | 'boomerang'
  | 'turret'
  | 'grenade';

export type EvolvedWeaponId =
  | 'bloodsaw'
  | 'vector'
  | 'needlestorm'
  | 'napalm_hell'
  | 'shredder_ring'
  | 'bio_plague'
  | 'emp_storm'
  | 'shrapnel_cannon'
  | 'hellstorm_jet'
  | 'vortex_glaive'
  | 'railgun_drone'
  | 'orbital_nuke';

export type WeaponId = BaseWeaponId | EvolvedWeaponId;

export type PassiveId =
  | 'hollow_ammo'
  | 'adrenaline'
  | 'napalm_tank'
  | 'double_mag'
  | 'lithium_battery'
  | 'rifled_barrel'
  | 'med_pouch'
  | 'regen_serum'
  | 'magnet'
  | 'combat_boots'
  | 'survival_guide'
  | 'crit_scope';

export type EnemyTypeId =
  | 'walker'
  | 'runner'
  | 'brute'
  | 'spitter'
  | 'bloater'
  | 'hound'
  | 'stalker'
  | 'necro'
  | 'butcher_boss'
  | 'patient_zero';

export type PickupType =
  | 'xp_small'
  | 'xp_medium'
  | 'xp_large'
  | 'xp_mega'
  | 'scrap'
  | 'medkit'
  | 'magnet_vac'
  | 'emp_bomb'
  | 'cryo_grenade'
  | 'chest';

export type UpgradeId =
  | 'might'
  | 'armor'
  | 'maxHp'
  | 'regen'
  | 'cooldown'
  | 'magnet'
  | 'growth'
  | 'greed'
  | 'luck'
  | 'moveSpeed'
  | 'revive'
  | 'amount';

export type AchievementId =
  | 'first_blood'
  | 'relentless'
  | 'pyromaniac'
  | 'subway_access'
  | 'tenacious'
  | 'boss_hunter'
  | 'field_engineer'
  | 'chaos_alchemist'
  | 'near_death'
  | 'scrap_hoarder'
  | 'nightmare_mode'
  | 'outbreak_veteran'
  | 'beacon_runner'
  | 'combo_master'
  | 'rooftop_escape';

export type GamePhase =
  | 'menu'
  | 'cutscene'
  | 'playing'
  | 'levelup'
  | 'chest'
  | 'paused'
  | 'gameover'
  | 'victory';

export type StorySpeakerId = CharacterId | 'command' | 'patient_zero';

export type StoryEmotion = 'neutral' | 'alert' | 'angry' | 'smirk' | 'shock' | 'radio';

export interface StoryLine {
  speaker: StorySpeakerId;
  speakerName: string;
  roleTag?: string;
  side: 'left' | 'right';
  emotion: StoryEmotion;
  text: string;
  shout?: string;
  shake?: boolean;
  flash?: boolean;
  accentColor?: string;
}

export interface StoryScene {
  id: string;
  chapterTag: string;
  title: string;
  stageId: StageId;
  lines: StoryLine[];
}

export interface BossRadioCallout {
  speaker: StorySpeakerId;
  speakerName: string;
  emotion: StoryEmotion;
  text: string;
}

export interface PlayerStats {
  maxHp: number;
  hp: number;
  regen: number;
  armor: number;
  moveSpeed: number;
  might: number;
  area: number;
  projectileSpeed: number;
  duration: number;
  cooldown: number;
  amount: number;
  magnet: number;
  growth: number;
  greed: number;
  luck: number;
  revives: number;
}

export interface WeaponInstance {
  id: WeaponId;
  level: number;
  evolved: boolean;
  cooldownTimer: number;
  totalDamage: number;
}

export interface PassiveInstance {
  id: PassiveId;
  level: number;
}

export interface PlayerEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
  radius: number;
  invulnTimer: number;
  walkAnim: number;
  hitFlash: number;
  level: number;
  xp: number;
  xpToNext: number;
  stats: PlayerStats;
  weapons: WeaponInstance[];
  passives: PassiveInstance[];
  characterId: CharacterId;
  rerollsLeft: number;
  revivesLeft: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  dashTimer: number;
  comboCount: number;
  comboTimer: number;
  comboTier: 0 | 1 | 2 | 3;
}

export interface EnemyEntity {
  uid: number;
  type: EnemyTypeId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  xpValue: number;
  knockbackResist: number;
  isBoss: boolean;
  hitFlash: number;
  freezeTimer: number;
  walkAnim: number;
  attackTimer: number;
  dead: boolean;
  label?: string;
}

export type ProjectileKind =
  | 'slash'
  | 'bullet'
  | 'knife'
  | 'molotov_bottle'
  | 'fire_zone'
  | 'saw'
  | 'aura_pulse'
  | 'lightning'
  | 'pellet'
  | 'enemy_acid'
  | 'flame'
  | 'boomerang'
  | 'turret_drone'
  | 'rail_beam'
  | 'grenade'
  | 'nuke_strike';

export interface ProjectileEntity {
  uid: number;
  weaponId: WeaponId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  pierce: number;
  life: number;
  maxLife: number;
  hitSet: Set<number>;
  kind: ProjectileKind;
  angle: number;
  orbitAngle?: number;
  orbitRadius?: number;
  color: string;
  isCrit?: boolean;
  knockback: number;
  targetX?: number;
  targetY?: number;
}

export interface PickupEntity {
  uid: number;
  type: PickupType;
  x: number;
  y: number;
  value: number;
  magnetized: boolean;
  bobPhase: number;
}

export interface BarrelEntity {
  uid: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  variant: 'barrel' | 'crate';
}

export interface DamageNumber {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity?: number;
}

export interface FloorDecal {
  x: number;
  y: number;
  radius: number;
  color: string;
  alpha: number;
  kind: 'blood' | 'scorch';
}

export interface TouchJoystickState {
  active: boolean;
  originX: number;
  originY: number;
  curX: number;
  curY: number;
}

export interface SupplyBeaconEntity {
  uid: number;
  x: number;
  y: number;
  radius: number;
  progress: number;
  duration: number;
  active: boolean;
  completed: boolean;
}

export interface DangerTelegraph {
  uid: number;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'circle' | 'line';
  angle?: number;
  length?: number;
}

export interface DashGhost {
  x: number;
  y: number;
  facingX: number;
  facingY: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface RenderState {
  stageId: StageId;
  elapsedSec: number;
  targetDurationSec: number;
  cameraX: number;
  cameraY: number;
  shakeTimer: number;
  shakeIntensity: number;
  empFlash: number;
  cryoTimer: number;
  levelUpFlash: number;
  modifiers: RunModifiers;
  player: PlayerEntity;
  enemies: EnemyEntity[];
  projectiles: ProjectileEntity[];
  pickups: PickupEntity[];
  barrels: BarrelEntity[];
  damageNumbers: DamageNumber[];
  particles: Particle[];
  decals: FloorDecal[];
  activeBoss: EnemyEntity | null;
  supplyBeacon: SupplyBeaconEntity | null;
  telegraphs: DangerTelegraph[];
  dashGhosts: DashGhost[];
  touchJoystick?: TouchJoystickState;
}

export interface HudState {
  elapsedSec: number;
  targetDurationSec: number;
  level: number;
  xp: number;
  xpToNext: number;
  hp: number;
  maxHp: number;
  kills: number;
  scrap: number;
  weapons: WeaponInstance[];
  passives: PassiveInstance[];
  activeBoss?: { name: string; hp: number; maxHp: number };
  waveAlert?: string;
  muted: boolean;
  dashCooldown: number;
  dashMaxCooldown: number;
  comboCount: number;
  comboTimer: number;
  comboTier: 0 | 1 | 2 | 3;
  beaconProgress?: number;
  modifiers: RunModifiers;
  endlessWave?: number;
}

export interface LevelUpOption {
  kind: 'weapon' | 'passive' | 'heal' | 'scrap';
  id: string;
  name: string;
  description: string;
  isNew: boolean;
  level: number;
  evolveHint?: string;
  iconKey: string;
}

export interface ChestReward {
  kind: 'evolution' | 'weapon_upgrade' | 'passive_upgrade' | 'scrap';
  id: string;
  name: string;
  description: string;
  isEvolution: boolean;
  amount?: number;
  iconKey: string;
}

export interface AchievementReward {
  kind: 'weapon' | 'upgrade' | 'stage' | 'difficulty' | 'character' | 'scrap';
  id?: string;
  label: string;
}

export interface AchievementDef {
  id: AchievementId;
  title: string;
  description: string;
  target: number;
  statKey:
    | 'totalKills'
    | 'maxSurvivalSec'
    | 'maxLevelReached'
    | 'bossesKilled'
    | 'maxWeaponLevelReached'
    | 'evolutionsCount'
    | 'totalChestsOpened'
    | 'totalScrapEarned'
    | 'victories'
    | 'beaconsCaptured'
    | 'maxCombo';
  reward: AchievementReward;
  scrapBonus: number;
  icon: string;
}

export interface AchievementUnlockNotice {
  id: AchievementId;
  title: string;
  rewardText: string;
  scrapBonus: number;
}

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  description: string;
  scrapMult: number;
  enemyHpMult: number;
  enemySpeedMult: number;
  enemyDamageMult: number;
  spawnRateMult: number;
  unlockAchievementId?: AchievementId;
}

export interface RunSummary {
  victory: boolean;
  stageId: StageId;
  difficultyId: DifficultyId;
  characterId: CharacterId;
  modifiers: RunModifiers;
  elapsedSec: number;
  level: number;
  kills: number;
  scrapEarned: number;
  bossesKilled: number;
  chestsOpened: number;
  evolutionsCount: number;
  maxWeaponLevel: number;
  maxCombo: number;
  beaconsCaptured: number;
  weaponStats: Array<{
    id: WeaponId;
    name: string;
    level: number;
    evolved: boolean;
    totalDamage: number;
    dps: number;
  }>;
  newRecord: boolean;
  unlockedCharacters: CharacterId[];
  newlyUnlockedAchievements: AchievementUnlockNotice[];
}

export interface SaveData {
  scrap: number;
  upgrades: Record<UpgradeId, number>;
  unlockedCharacters: CharacterId[];
  bestTime: Record<StageId, number>;
  bestKills: Record<StageId, number>;
  totalRuns: number;
  totalKills: number;
  victories: number;
  muted: boolean;
  unlockedAchievements: AchievementId[];
  totalChestsOpened: number;
  bossesKilled: number;
  maxLevelReached: number;
  maxWeaponLevelReached: number;
  evolutionsCount: number;
  totalScrapEarned: number;
  maxSurvivalSec: number;
  storyEnabled: boolean;
  seenStories: string[];
  graphicsQuality: GraphicsQuality;
  beaconsCaptured: number;
  maxCombo: number;
}

export interface EngineCallbacks {
  onPhaseChange: (phase: GamePhase) => void;
  onHudUpdate: (hud: HudState) => void;
  onLevelUp: (options: LevelUpOption[], rerollsLeft: number) => void;
  onChestOpen: (rewards: ChestReward[]) => void;
  onGameOver: (summary: RunSummary) => void;
  onPlaySfx: (name: string) => void;
  onWaveAlert?: (text: string) => void;
  onAchievementUnlocked?: (notice: AchievementUnlockNotice) => void;
}

// Data definition interfaces

export interface WeaponLevelDef {
  damage: number;
  cooldown: number;
  amount: number;
  area: number;
  speed: number;
  duration: number;
  pierce: number;
  knockback: number;
  levelDesc: string;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  description: string;
  iconKey: string;
  isEvolved: boolean;
  color: string;
  maxLevel: number;
  evolvedFrom?: BaseWeaponId;
  evolvePassive?: PassiveId;
  evolvesTo?: EvolvedWeaponId;
  unlockAchievementId?: AchievementId;
  levels: WeaponLevelDef[];
}

export interface PassiveDef {
  id: PassiveId;
  name: string;
  description: string;
  iconKey: string;
  maxLevel: number;
  perLevel: Partial<Omit<PlayerStats, 'hp'>>;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  role: string;
  description: string;
  startingWeapon: BaseWeaponId;
  unlockCost: number;
  unlockHint?: string;
  accentColor: string;
  stats: Partial<PlayerStats>;
  rerolls?: number;
}

export interface EnemyDef {
  id: EnemyTypeId;
  name: string;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  xpValue: number;
  knockbackResist: number;
  isBoss: boolean;
  scoreValue?: number;
  color: string;
}

export interface WaveDef {
  startSec: number;
  endSec: number;
  spawnInterval: number;
  maxEnemies: number;
  enemies: Array<{ type: EnemyTypeId; weight: number }>;
  hpScale?: number;
  speedScale?: number;
  bossSpawn?: { type: EnemyTypeId; label: string; count?: number };
  hordeBurst?: { type: EnemyTypeId; count: number; label?: string };
}

export interface StageDef {
  id: StageId;
  name: string;
  subtitle: string;
  description: string;
  targetDurationSec: number;
  themeColor: string;
  floorPrimary: string;
  floorSecondary: string;
  floorAccent: string;
  unlockAchievementId?: AchievementId;
  waves: WaveDef[];
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  description: string;
  iconKey: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  costGrowth?: number;
  perLevel: Partial<Omit<PlayerStats, 'hp'>>;
  unlockAchievementId?: AchievementId;
  formatValue: (level: number) => string;
}
