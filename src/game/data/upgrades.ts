import type { UpgradeDef, UpgradeId } from '../types';

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  might: {
    id: 'might',
    name: 'Fuerza',
    description: 'Aumenta el daño infligido por todas las armas.',
    iconKey: 'hollow_ammo',
    maxLevel: 5,
    baseCost: 40,
    costStep: 35,
    costGrowth: 1.25,
    perLevel: { might: 0.05 },
    formatValue: (lvl) => `+${lvl * 5}%`,
  },
  armor: {
    id: 'armor',
    name: 'Blindaje',
    description: 'Reduce el daño plano recibido de cada golpe.',
    iconKey: 'med_pouch',
    maxLevel: 3,
    baseCost: 50,
    costStep: 45,
    costGrowth: 1.3,
    perLevel: { armor: 1 },
    formatValue: (lvl) => `-${lvl} daño`,
  },
  maxHp: {
    id: 'maxHp',
    name: 'Vitalidad',
    description: 'Aumenta la Vida Máxima inicial.',
    iconKey: 'med_pouch',
    maxLevel: 5,
    baseCost: 35,
    costStep: 30,
    costGrowth: 1.22,
    perLevel: { maxHp: 15 },
    formatValue: (lvl) => `+${lvl * 15} PV`,
  },
  regen: {
    id: 'regen',
    name: 'Recuperación',
    description: 'Regenera vida pasivamente cada segundo.',
    iconKey: 'regen_serum',
    maxLevel: 5,
    baseCost: 45,
    costStep: 35,
    costGrowth: 1.25,
    perLevel: { regen: 0.2 },
    formatValue: (lvl) => `+${(lvl * 0.2).toFixed(1)}/s`,
  },
  cooldown: {
    id: 'cooldown',
    name: 'Reflejos',
    description: 'Reduce el enfriamiento de todas las armas.',
    iconKey: 'adrenaline',
    maxLevel: 4,
    baseCost: 50,
    costStep: 45,
    costGrowth: 1.3,
    perLevel: { cooldown: -0.04 },
    unlockAchievementId: 'relentless',
    formatValue: (lvl) => `-${lvl * 4}%`,
  },
  magnet: {
    id: 'magnet',
    name: 'Imán',
    description: 'Amplía el radio para atraer gemas de XP y botín.',
    iconKey: 'magnet',
    maxLevel: 5,
    baseCost: 30,
    costStep: 25,
    costGrowth: 1.2,
    perLevel: { magnet: 0.2 },
    formatValue: (lvl) => `+${lvl * 20}%`,
  },
  growth: {
    id: 'growth',
    name: 'Aprendizaje',
    description: 'Aumenta la experiencia ganada.',
    iconKey: 'survival_guide',
    maxLevel: 5,
    baseCost: 40,
    costStep: 35,
    costGrowth: 1.25,
    perLevel: { growth: 0.05 },
    formatValue: (lvl) => `+${lvl * 5}% XP`,
  },
  greed: {
    id: 'greed',
    name: 'Codicia',
    description: 'Aumenta la Chatarra obtenida en cada partida.',
    iconKey: 'scrap',
    maxLevel: 5,
    baseCost: 40,
    costStep: 35,
    costGrowth: 1.25,
    perLevel: { greed: 0.1 },
    formatValue: (lvl) => `+${lvl * 10}%`,
  },
  luck: {
    id: 'luck',
    name: 'Suerte',
    description: 'Mejora críticos, botín en barriles y cofres múltiples.',
    iconKey: 'double_mag',
    maxLevel: 5,
    baseCost: 35,
    costStep: 30,
    costGrowth: 1.25,
    perLevel: { luck: 0.08 },
    unlockAchievementId: 'first_blood',
    formatValue: (lvl) => `+${lvl * 8}%`,
  },
  moveSpeed: {
    id: 'moveSpeed',
    name: 'Agilidad',
    description: 'Aumenta la velocidad de movimiento.',
    iconKey: 'combat_boots',
    maxLevel: 4,
    baseCost: 35,
    costStep: 30,
    costGrowth: 1.25,
    perLevel: { moveSpeed: 0.05 },
    formatValue: (lvl) => `+${lvl * 5}%`,
  },
  revive: {
    id: 'revive',
    name: 'Desfibrilador',
    description: 'Revive una vez con 50% PV y onda expansiva protectora.',
    iconKey: 'regen_serum',
    maxLevel: 2,
    baseCost: 220,
    costStep: 200,
    costGrowth: 1.0,
    perLevel: { revives: 1 },
    unlockAchievementId: 'near_death',
    formatValue: (lvl) => `+${lvl} revivir`,
  },
  amount: {
    id: 'amount',
    name: 'Arsenal Extra',
    description: 'Añade +1 proyectil global a todas las armas.',
    iconKey: 'double_mag',
    maxLevel: 1,
    baseCost: 450,
    costStep: 0,
    costGrowth: 1.0,
    perLevel: { amount: 1 },
    unlockAchievementId: 'outbreak_veteran',
    formatValue: (lvl) => `+${lvl} proy.`,
  },
};

export const UPGRADE_IDS: UpgradeId[] = [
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

export function getUpgradeById(id: UpgradeId): UpgradeDef {
  return UPGRADES[id];
}

export function getUpgradeCost(id: UpgradeId, currentLevel: number): number {
  const def = UPGRADES[id];
  if (currentLevel >= def.maxLevel) return 0;
  const growth = def.costGrowth ?? 1;
  return Math.round((def.baseCost + currentLevel * def.costStep) * Math.pow(growth, currentLevel));
}

export function getTotalUpgradeSpent(upgrades: Record<UpgradeId, number>): number {
  let total = 0;
  for (const id of UPGRADE_IDS) {
    const level = Math.max(0, upgrades[id] ?? 0);
    for (let i = 0; i < level; i++) {
      total += getUpgradeCost(id, i);
    }
  }
  return total;
}
