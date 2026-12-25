import type { BaseWeaponId, PassiveDef, PassiveId } from '../types';

export const PASSIVES: Record<PassiveId, PassiveDef> = {
  // 8 pasivas de evolución
  hollow_ammo: {
    id: 'hollow_ammo',
    name: 'Munición Punta Hueca',
    description: '+10% de daño con todas las armas por nivel.',
    iconKey: 'hollow_ammo',
    maxLevel: 5,
    perLevel: { might: 0.1 },
  },
  adrenaline: {
    id: 'adrenaline',
    name: 'Adrenalina',
    description: '-7% de enfriamiento en todas las armas por nivel.',
    iconKey: 'adrenaline',
    maxLevel: 5,
    perLevel: { cooldown: -0.07 },
  },
  napalm_tank: {
    id: 'napalm_tank',
    name: 'Tanque de Napalm',
    description: '+12% de área de ataque y explosión por nivel.',
    iconKey: 'napalm_tank',
    maxLevel: 5,
    perLevel: { area: 0.12 },
  },
  double_mag: {
    id: 'double_mag',
    name: 'Cargador Doble',
    description: '+1 proyectil o impacto adicional por nivel.',
    iconKey: 'double_mag',
    maxLevel: 5,
    perLevel: { amount: 1 },
  },
  lithium_battery: {
    id: 'lithium_battery',
    name: 'Batería de Litio',
    description: '+12% de duración de efectos y proyectiles por nivel.',
    iconKey: 'lithium_battery',
    maxLevel: 5,
    perLevel: { duration: 0.12 },
  },
  rifled_barrel: {
    id: 'rifled_barrel',
    name: 'Cañón Estriado',
    description: '+12% de velocidad de proyectiles por nivel.',
    iconKey: 'rifled_barrel',
    maxLevel: 5,
    perLevel: { projectileSpeed: 0.12 },
  },
  med_pouch: {
    id: 'med_pouch',
    name: 'Botiquín Táctico',
    description: '+20 de Vida Máxima por nivel.',
    iconKey: 'med_pouch',
    maxLevel: 5,
    perLevel: { maxHp: 20 },
  },
  regen_serum: {
    id: 'regen_serum',
    name: 'Suero Regenerador',
    description: '+0.5 de regeneración de vida por segundo por nivel.',
    iconKey: 'regen_serum',
    maxLevel: 5,
    perLevel: { regen: 0.5 },
  },

  // 3 pasivas utilitarias extra
  magnet: {
    id: 'magnet',
    name: 'Imán Industrial',
    description: '+30% radio de recolección de XP y botín por nivel.',
    iconKey: 'magnet',
    maxLevel: 5,
    perLevel: { magnet: 0.3 },
  },
  combat_boots: {
    id: 'combat_boots',
    name: 'Botas Militares',
    description: '+8% de velocidad de movimiento por nivel.',
    iconKey: 'combat_boots',
    maxLevel: 5,
    perLevel: { moveSpeed: 0.08 },
  },
  survival_guide: {
    id: 'survival_guide',
    name: 'Manual de Supervivencia',
    description: '+10% de experiencia ganada y +5% suerte por nivel.',
    iconKey: 'survival_guide',
    maxLevel: 5,
    perLevel: { growth: 0.1, luck: 0.05 },
  },
  crit_scope: {
    id: 'crit_scope',
    name: 'Mira Láser',
    description: '+6% de daño y +8% de probabilidad crítica/suerte por nivel.',
    iconKey: 'crit_scope',
    maxLevel: 5,
    perLevel: { might: 0.06, luck: 0.08 },
  },
};

export const PASSIVE_IDS: PassiveId[] = [
  'hollow_ammo',
  'adrenaline',
  'napalm_tank',
  'double_mag',
  'lithium_battery',
  'rifled_barrel',
  'med_pouch',
  'regen_serum',
  'magnet',
  'combat_boots',
  'survival_guide',
  'crit_scope',
];

const PASSIVE_TO_WEAPON: Partial<Record<PassiveId, BaseWeaponId>> = {
  med_pouch: 'machete',
  adrenaline: 'pistol',
  rifled_barrel: 'knives',
  napalm_tank: 'molotov',
  lithium_battery: 'saws',
  regen_serum: 'chlorine',
  double_mag: 'tesla',
  hollow_ammo: 'shotgun',
  combat_boots: 'flamethrower',
  magnet: 'boomerang',
  survival_guide: 'turret',
  crit_scope: 'grenade',
};

export function getPassiveById(id: PassiveId): PassiveDef {
  return PASSIVES[id];
}

export function getWeaponForPassive(passiveId: PassiveId): BaseWeaponId | undefined {
  return PASSIVE_TO_WEAPON[passiveId];
}
