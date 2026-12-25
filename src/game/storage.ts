import type { CharacterId, SaveData, StageId, UpgradeId } from './types';

const STORAGE_KEY = 'outbreak_survivors_save_v1';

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
    },
    unlockedCharacters: ['elena'],
    bestTime: {
      highway: 0,
      hospital: 0,
    },
    bestKills: {
      highway: 0,
      hospital: 0,
    },
    totalRuns: 0,
    totalKills: 0,
    victories: 0,
    muted: false,
  };
}

function defaultUpgradeCost(id: UpgradeId, currentLevel: number): number {
  const base = DEFAULT_UPGRADE_BASE_COST[id] ?? 120;
  const step = DEFAULT_UPGRADE_COST_STEP[id] ?? 120;
  return base + currentLevel * step;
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
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        upgrades[id] = Math.floor(val);
      }
    }
  }

  const validChars: CharacterId[] = ['elena', 'marcus', 'lin', 'rico'];
  const unlockedSet = new Set<CharacterId>(['elena']);
  if (Array.isArray(obj.unlockedCharacters)) {
    for (const c of obj.unlockedCharacters) {
      if (typeof c === 'string' && (validChars as string[]).includes(c)) {
        unlockedSet.add(c as CharacterId);
      }
    }
  }

  const bestTime: Record<StageId, number> = {
    highway:
      obj.bestTime && typeof obj.bestTime.highway === 'number' && Number.isFinite(obj.bestTime.highway)
        ? Math.max(0, obj.bestTime.highway)
        : 0,
    hospital:
      obj.bestTime && typeof obj.bestTime.hospital === 'number' && Number.isFinite(obj.bestTime.hospital)
        ? Math.max(0, obj.bestTime.hospital)
        : 0,
  };

  const bestKills: Record<StageId, number> = {
    highway:
      obj.bestKills && typeof obj.bestKills.highway === 'number' && Number.isFinite(obj.bestKills.highway)
        ? Math.max(0, Math.floor(obj.bestKills.highway))
        : 0,
    hospital:
      obj.bestKills && typeof obj.bestKills.hospital === 'number' && Number.isFinite(obj.bestKills.hospital)
        ? Math.max(0, Math.floor(obj.bestKills.hospital))
        : 0,
  };

  return {
    scrap: typeof obj.scrap === 'number' && Number.isFinite(obj.scrap) ? Math.max(0, Math.floor(obj.scrap)) : 0,
    upgrades,
    unlockedCharacters: Array.from(unlockedSet),
    bestTime,
    bestKills,
    totalRuns:
      typeof obj.totalRuns === 'number' && Number.isFinite(obj.totalRuns)
        ? Math.max(0, Math.floor(obj.totalRuns))
        : 0,
    totalKills:
      typeof obj.totalKills === 'number' && Number.isFinite(obj.totalKills)
        ? Math.max(0, Math.floor(obj.totalKills))
        : 0,
    victories:
      typeof obj.victories === 'number' && Number.isFinite(obj.victories)
        ? Math.max(0, Math.floor(obj.victories))
        : 0,
    muted: Boolean(obj.muted),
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
  };
  saveData(next);
  return next;
}

export function buyUpgrade(
  data: SaveData,
  id: UpgradeId,
  costOverride?: number,
  maxLevelOverride?: number,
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
  costFn: UpgradeCostFn = defaultUpgradeCost,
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
  cost = 0,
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

export function recordRunResult(
  data: SaveData,
  result: {
    stageId: StageId;
    elapsedSec: number;
    kills: number;
    scrapEarned: number;
    victory: boolean;
    newlyUnlocked?: CharacterId[];
  },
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
