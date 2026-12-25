import type { AchievementId, CharacterId, GraphicsQuality, SaveData, StageId, UpgradeId } from './types';

const STORAGE_KEY = 'outbreak_survivors_save_v1';

const ALL_STAGE_IDS: StageId[] = ['highway', 'hospital', 'subway', 'biolab', 'rooftop'];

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

const ALL_ACHIEVEMENT_IDS: AchievementId[] = [
  'first_blood',
  'relentless',
  'pyromaniac',
  'subway_access',
  'tenacious',
  'boss_hunter',
  'field_engineer',
  'chaos_alchemist',
  'near_death',
  'scrap_hoarder',
  'nightmare_mode',
  'outbreak_veteran',
  'beacon_runner',
  'combo_master',
  'rooftop_escape',
];

const DEFAULT_UPGRADE_BASE_COST: Record<UpgradeId, number> = {
  might: 40,
  armor: 45,
  maxHp: 30,
  regen: 40,
  cooldown: 50,
  magnet: 30,
  growth: 45,
  greed: 40,
  luck: 40,
  moveSpeed: 35,
  revive: 220,
  amount: 450,
};

const DEFAULT_UPGRADE_COST_STEP: Record<UpgradeId, number> = {
  might: 40,
  armor: 50,
  maxHp: 30,
  regen: 40,
  cooldown: 70,
  magnet: 30,
  growth: 50,
  greed: 45,
  luck: 45,
  moveSpeed: 35,
  revive: 200,
  amount: 0,
};

const DEFAULT_UPGRADE_MAX_LEVEL: Record<UpgradeId, number> = {
  might: 5,
  armor: 3,
  maxHp: 5,
  regen: 5,
  cooldown: 3,
  magnet: 4,
  growth: 5,
  greed: 5,
  luck: 3,
  moveSpeed: 3,
  revive: 2,
  amount: 1,
};

export type UpgradeCostFn = (id: UpgradeId, currentLevel: number) => number;

export function createDefaultSave(): SaveData {
  return {
    scrap: 0,
    upgrades: {
      might: 0,
      armor: 0,
      maxHp: 0,
      regen: 0,
      cooldown: 0,
      magnet: 0,
      growth: 0,
      greed: 0,
      luck: 0,
      moveSpeed: 0,
      revive: 0,
      amount: 0,
    },
    unlockedCharacters: ['elena'],
    bestTime: {
      highway: 0,
      hospital: 0,
      subway: 0,
      biolab: 0,
      rooftop: 0,
    },
    bestKills: {
      highway: 0,
      hospital: 0,
      subway: 0,
      biolab: 0,
      rooftop: 0,
    },
    totalRuns: 0,
    totalKills: 0,
    victories: 0,
    muted: false,
    unlockedAchievements: [],
    totalChestsOpened: 0,
    bossesKilled: 0,
    maxLevelReached: 0,
    maxWeaponLevelReached: 0,
    evolutionsCount: 0,
    totalScrapEarned: 0,
    maxSurvivalSec: 0,
    storyEnabled: true,
    seenStories: [],
    graphicsQuality: 'high',
    beaconsCaptured: 0,
    maxCombo: 0,
  };
}

function defaultUpgradeCost(id: UpgradeId, currentLevel: number): number {
  const base = DEFAULT_UPGRADE_BASE_COST[id] ?? 120;
  const step = DEFAULT_UPGRADE_COST_STEP[id] ?? 120;
  return base + currentLevel * step;
}

function safeNonNegInt(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : fallback;
}

function safeNonNegNum(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, val) : fallback;
}

function sanitizeSave(raw: unknown): SaveData {
  const fallback = createDefaultSave();
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }

  const obj = raw as Partial<SaveData>;
  const upgrades = { ...fallback.upgrades };
  if (obj.upgrades && typeof obj.upgrades === 'object') {
    for (const id of ALL_UPGRADE_IDS) {
      const val = (obj.upgrades as Record<string, unknown>)[id];
      upgrades[id] = safeNonNegInt(val, 0);
    }
  }

  const validChars: CharacterId[] = ['elena', 'marcus', 'lin', 'rico', 'viktor', 'kira'];
  const unlockedSet = new Set<CharacterId>(['elena']);
  if (Array.isArray(obj.unlockedCharacters)) {
    for (const c of obj.unlockedCharacters) {
      if (typeof c === 'string' && (validChars as string[]).includes(c)) {
        unlockedSet.add(c as CharacterId);
      }
    }
  }

  const bestTime: Record<StageId, number> = {
    highway: 0,
    hospital: 0,
    subway: 0,
    biolab: 0,
    rooftop: 0,
  };
  const bestKills: Record<StageId, number> = {
    highway: 0,
    hospital: 0,
    subway: 0,
    biolab: 0,
    rooftop: 0,
  };

  for (const stage of ALL_STAGE_IDS) {
    bestTime[stage] = safeNonNegNum(obj.bestTime?.[stage], 0);
    bestKills[stage] = safeNonNegInt(obj.bestKills?.[stage], 0);
  }

  const achSet = new Set<AchievementId>();
  if (Array.isArray(obj.unlockedAchievements)) {
    for (const a of obj.unlockedAchievements) {
      if (typeof a === 'string' && (ALL_ACHIEVEMENT_IDS as string[]).includes(a)) {
        achSet.add(a as AchievementId);
      }
    }
  }

  const scrap = safeNonNegInt(obj.scrap, 0);
  const derivedMaxSurvival = Math.max(
    bestTime.highway,
    bestTime.hospital,
    bestTime.subway,
    bestTime.biolab,
    bestTime.rooftop
  );
  const maxSurvivalSec = Math.max(
    derivedMaxSurvival,
    safeNonNegNum(obj.maxSurvivalSec, derivedMaxSurvival)
  );
  const totalScrapEarned = Math.max(scrap, safeNonNegInt(obj.totalScrapEarned, scrap));
  const rawQuality = obj.graphicsQuality;
  const graphicsQuality: GraphicsQuality =
    rawQuality === 'high' || rawQuality === 'medium' || rawQuality === 'low' ? rawQuality : 'high';

  return {
    scrap,
    upgrades,
    unlockedCharacters: Array.from(unlockedSet),
    bestTime,
    bestKills,
    totalRuns: safeNonNegInt(obj.totalRuns, 0),
    totalKills: safeNonNegInt(obj.totalKills, 0),
    victories: safeNonNegInt(obj.victories, 0),
    muted: Boolean(obj.muted),
    unlockedAchievements: Array.from(achSet),
    totalChestsOpened: safeNonNegInt(obj.totalChestsOpened, 0),
    bossesKilled: safeNonNegInt(obj.bossesKilled, 0),
    maxLevelReached: safeNonNegInt(obj.maxLevelReached, 0),
    maxWeaponLevelReached: safeNonNegInt(obj.maxWeaponLevelReached, 0),
    evolutionsCount: safeNonNegInt(obj.evolutionsCount, 0),
    totalScrapEarned,
    maxSurvivalSec,
    storyEnabled: typeof obj.storyEnabled === 'boolean' ? obj.storyEnabled : true,
    seenStories: Array.isArray(obj.seenStories)
      ? Array.from(new Set(obj.seenStories.filter((s): s is string => typeof s === 'string' && s.length > 0)))
      : [],
    graphicsQuality,
    beaconsCaptured: safeNonNegInt(obj.beaconsCaptured, 0),
    maxCombo: safeNonNegInt(obj.maxCombo, 0),
  };
}

export function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    return sanitizeSave(JSON.parse(raw));
  } catch {
    return createDefaultSave();
  }
}

export function saveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}

export function addScrap(data: SaveData, amount: number): SaveData {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  const next: SaveData = {
    ...data,
    scrap: data.scrap + safeAmount,
    totalScrapEarned: data.totalScrapEarned + safeAmount,
  };
  saveData(next);
  return next;
}

export function buyUpgrade(
  data: SaveData,
  id: UpgradeId,
  costOverride?: number,
  maxLevelOverride?: number
): { save: SaveData; ok: boolean } {
  const current = data.upgrades[id] ?? 0;
  const maxLevel = maxLevelOverride ?? DEFAULT_UPGRADE_MAX_LEVEL[id] ?? 5;
  if (current >= maxLevel) {
    return { save: data, ok: false };
  }

  const cost =
    typeof costOverride === 'number' && Number.isFinite(costOverride)
      ? Math.max(0, Math.floor(costOverride))
      : defaultUpgradeCost(id, current);

  if (data.scrap < cost) {
    return { save: data, ok: false };
  }

  const next: SaveData = {
    ...data,
    scrap: data.scrap - cost,
    upgrades: {
      ...data.upgrades,
      [id]: current + 1,
    },
  };
  saveData(next);
  return { save: next, ok: true };
}

export function refundAllUpgrades(
  data: SaveData,
  costFn: UpgradeCostFn = defaultUpgradeCost
): SaveData {
  let refunded = 0;
  const resetUpgrades = { ...data.upgrades };

  for (const id of ALL_UPGRADE_IDS) {
    const level = data.upgrades[id] ?? 0;
    for (let i = 0; i < level; i++) {
      refunded += Math.max(0, Math.floor(costFn(id, i)));
    }
    resetUpgrades[id] = 0;
  }

  const next: SaveData = {
    ...data,
    scrap: data.scrap + refunded,
    upgrades: resetUpgrades,
  };
  saveData(next);
  return next;
}

export function unlockCharacter(
  data: SaveData,
  characterId: CharacterId,
  cost = 0
): { save: SaveData; ok: boolean } {
  if (data.unlockedCharacters.includes(characterId)) {
    return { save: data, ok: true };
  }
  const safeCost = Number.isFinite(cost) ? Math.max(0, Math.floor(cost)) : 0;
  if (data.scrap < safeCost) {
    return { save: data, ok: false };
  }

  const next: SaveData = {
    ...data,
    scrap: data.scrap - safeCost,
    unlockedCharacters: [...data.unlockedCharacters, characterId],
  };
  saveData(next);
  return { save: next, ok: true };
}

export function applyAchievements(
  data: SaveData,
  newlyUnlockedIds: AchievementId[],
  bonusScrap: number,
  freeCharacterIds: CharacterId[] = []
): SaveData {
  const achSet = new Set<AchievementId>(data.unlockedAchievements);
  let changed = false;
  for (const id of newlyUnlockedIds) {
    if (!achSet.has(id)) {
      achSet.add(id);
      changed = true;
    }
  }

  const charSet = new Set<CharacterId>(data.unlockedCharacters);
  for (const cid of freeCharacterIds) {
    if (!charSet.has(cid)) {
      charSet.add(cid);
      changed = true;
    }
  }

  const safeBonus = Number.isFinite(bonusScrap) ? Math.max(0, Math.floor(bonusScrap)) : 0;
  if (!changed && safeBonus <= 0) {
    return data;
  }

  const next: SaveData = {
    ...data,
    scrap: data.scrap + safeBonus,
    totalScrapEarned: data.totalScrapEarned + safeBonus,
    unlockedAchievements: Array.from(achSet),
    unlockedCharacters: Array.from(charSet),
  };
  saveData(next);
  return next;
}

export function recordRunResult(
  data: SaveData,
  result: {
    stageId: StageId;
    elapsedSec: number;
    kills: number;
    scrapEarned: number;
    victory: boolean;
    newlyUnlocked?: CharacterId[];
    bossesKilled?: number;
    chestsOpened?: number;
    evolutionsCount?: number;
    maxLevelReached?: number;
    maxWeaponLevelReached?: number;
    totalScrapEarned?: number;
    maxSurvivalSec?: number;
    beaconsCaptured?: number;
    maxCombo?: number;
  }
): { save: SaveData; newRecord: boolean } {
  const prevBestTime = data.bestTime[result.stageId] ?? 0;
  const prevBestKills = data.bestKills[result.stageId] ?? 0;
  const newTime = Math.max(0, result.elapsedSec);
  const newKills = Math.max(0, Math.floor(result.kills));
  const scrapEarned = Math.max(0, Math.floor(result.scrapEarned));

  const newRecord = newTime > prevBestTime || (result.victory && newKills > prevBestKills);

  const unlockedSet = new Set<CharacterId>(data.unlockedCharacters);
  if (result.newlyUnlocked) {
    for (const c of result.newlyUnlocked) {
      unlockedSet.add(c);
    }
  }

  const next: SaveData = {
    ...data,
    scrap: data.scrap + scrapEarned,
    bestTime: {
      ...data.bestTime,
      [result.stageId]: Math.max(prevBestTime, newTime),
    },
    bestKills: {
      ...data.bestKills,
      [result.stageId]: Math.max(prevBestKills, newKills),
    },
    unlockedCharacters: Array.from(unlockedSet),
    totalRuns: data.totalRuns + 1,
    totalKills: data.totalKills + newKills,
    victories: data.victories + (result.victory ? 1 : 0),
    bossesKilled: data.bossesKilled + safeNonNegInt(result.bossesKilled, 0),
    totalChestsOpened: data.totalChestsOpened + safeNonNegInt(result.chestsOpened, 0),
    evolutionsCount: data.evolutionsCount + safeNonNegInt(result.evolutionsCount, 0),
    maxLevelReached: Math.max(data.maxLevelReached, safeNonNegInt(result.maxLevelReached, 0)),
    maxWeaponLevelReached: Math.max(
      data.maxWeaponLevelReached,
      safeNonNegInt(result.maxWeaponLevelReached, 0)
    ),
    totalScrapEarned: Math.max(
      data.totalScrapEarned + scrapEarned,
      safeNonNegInt(result.totalScrapEarned, 0)
    ),
    maxSurvivalSec: Math.max(
      data.maxSurvivalSec,
      newTime,
      safeNonNegNum(result.maxSurvivalSec, 0)
    ),
    beaconsCaptured: data.beaconsCaptured + safeNonNegInt(result.beaconsCaptured, 0),
    maxCombo: Math.max(data.maxCombo, safeNonNegInt(result.maxCombo, 0)),
  };

  saveData(next);
  return { save: next, newRecord };
}

export function setMuted(data: SaveData, muted: boolean): SaveData {
  const next: SaveData = {
    ...data,
    muted: Boolean(muted),
  };
  saveData(next);
  return next;
}

export function setStoryEnabled(data: SaveData, enabled: boolean): SaveData {
  const next: SaveData = {
    ...data,
    storyEnabled: Boolean(enabled),
  };
  saveData(next);
  return next;
}

export function markStorySeen(data: SaveData, sceneId: string): SaveData {
  if (!sceneId || data.seenStories.includes(sceneId)) {
    return data;
  }
  const next: SaveData = {
    ...data,
    seenStories: [...data.seenStories, sceneId],
  };
  saveData(next);
  return next;
}

export function setGraphicsQuality(data: SaveData, quality: GraphicsQuality): SaveData {
  const next: SaveData = {
    ...data,
    graphicsQuality: quality,
  };
  saveData(next);
  return next;
}
