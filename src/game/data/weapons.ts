import type {
  BaseWeaponId,
  EvolvedWeaponId,
  PassiveId,
  WeaponDef,
  WeaponId,
} from '../types';

export interface EvolutionRecipe {
  baseWeapon: BaseWeaponId;
  passive: PassiveId;
  evolvedWeapon: EvolvedWeaponId;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  // ─────────────────────────────────────────────
  // 8 ARMAS BASE (Niveles 1–8)
  // ─────────────────────────────────────────────
  machete: {
    id: 'machete',
    name: 'Machete Oxidado',
    description: 'Tajo horizontal amplio. Ataca delante y detrás en niveles altos.',
    iconKey: 'machete',
    isEvolved: false,
    color: '#e5e7eb',
    maxLevel: 8,
    evolvePassive: 'med_pouch',
    evolvesTo: 'bloodsaw',
    levels: [
      { damage: 18, cooldown: 1.25, amount: 1, area: 1.0, speed: 1.0, duration: 0.24, pierce: 99, knockback: 180, levelDesc: 'Tajo horizontal delante de ti.' },
      { damage: 22, cooldown: 1.20, amount: 2, area: 1.05, speed: 1.0, duration: 0.24, pierce: 99, knockback: 190, levelDesc: '+1 tajo (delante y detrás), +4 daño.' },
      { damage: 30, cooldown: 1.15, amount: 2, area: 1.12, speed: 1.0, duration: 0.25, pierce: 99, knockback: 205, levelDesc: '+8 daño, +7% área de corte.' },
      { damage: 34, cooldown: 1.08, amount: 2, area: 1.22, speed: 1.0, duration: 0.26, pierce: 99, knockback: 220, levelDesc: '+10% área, más empuje y velocidad.' },
      { damage: 42, cooldown: 1.02, amount: 3, area: 1.25, speed: 1.05, duration: 0.26, pierce: 99, knockback: 235, levelDesc: '+1 tajo adicional, +8 daño.' },
      { damage: 48, cooldown: 0.96, amount: 3, area: 1.32, speed: 1.08, duration: 0.27, pierce: 99, knockback: 250, levelDesc: '+6 daño, enfriamiento reducido.' },
      { damage: 56, cooldown: 0.90, amount: 4, area: 1.40, speed: 1.1, duration: 0.28, pierce: 99, knockback: 265, levelDesc: '+1 tajo, +8% área, gran empuje.' },
      { damage: 68, cooldown: 0.82, amount: 4, area: 1.50, speed: 1.15, duration: 0.30, pierce: 99, knockback: 290, levelDesc: '+12 daño, corte masivo rápido.' },
    ],
  },

  pistol: {
    id: 'pistol',
    name: 'Pistola 9mm',
    description: 'Apunta automáticamente al enemigo más cercano.',
    iconKey: 'pistol',
    isEvolved: false,
    color: '#fbbf24',
    maxLevel: 8,
    evolvePassive: 'adrenaline',
    evolvesTo: 'vector',
    levels: [
      { damage: 14, cooldown: 0.85, amount: 1, area: 1.0, speed: 520, duration: 1.4, pierce: 1, knockback: 95, levelDesc: 'Disparo preciso al zombi más cercano.' },
      { damage: 16, cooldown: 0.78, amount: 2, area: 1.0, speed: 540, duration: 1.4, pierce: 1, knockback: 100, levelDesc: '+1 bala por ráfaga, +2 daño.' },
      { damage: 21, cooldown: 0.72, amount: 2, area: 1.05, speed: 560, duration: 1.5, pierce: 2, knockback: 108, levelDesc: '+1 perforación, +5 daño.' },
      { damage: 24, cooldown: 0.65, amount: 3, area: 1.08, speed: 590, duration: 1.5, pierce: 2, knockback: 115, levelDesc: '+1 bala por ráfaga, menor enfriamiento.' },
      { damage: 30, cooldown: 0.58, amount: 3, area: 1.10, speed: 620, duration: 1.6, pierce: 2, knockback: 122, levelDesc: '+6 daño, balas más rápidas.' },
      { damage: 34, cooldown: 0.52, amount: 4, area: 1.14, speed: 650, duration: 1.6, pierce: 3, knockback: 130, levelDesc: '+1 bala, +1 perforación.' },
      { damage: 41, cooldown: 0.46, amount: 4, area: 1.18, speed: 680, duration: 1.7, pierce: 3, knockback: 140, levelDesc: '+7 daño, cadencia letal.' },
      { damage: 49, cooldown: 0.40, amount: 5, area: 1.22, speed: 720, duration: 1.8, pierce: 4, knockback: 150, levelDesc: 'Ráfaga de 5 balas perforantes.' },
    ],
  },

  knives: {
    id: 'knives',
    name: 'Cuchillos Arrojadizos',
    description: 'Lanza cuchillos veloces en la dirección que miras.',
    iconKey: 'knives',
    isEvolved: false,
    color: '#cbd5e1',
    maxLevel: 8,
    evolvePassive: 'rifled_barrel',
    evolvesTo: 'needlestorm',
    levels: [
      { damage: 11, cooldown: 0.72, amount: 1, area: 1.0, speed: 560, duration: 1.3, pierce: 1, knockback: 65, levelDesc: 'Lanza un cuchillo hacia adelante.' },
      { damage: 12, cooldown: 0.68, amount: 2, area: 1.0, speed: 590, duration: 1.3, pierce: 1, knockback: 70, levelDesc: '+1 cuchillo por lanzamiento.' },
      { damage: 16, cooldown: 0.62, amount: 3, area: 1.05, speed: 620, duration: 1.35, pierce: 1, knockback: 75, levelDesc: '+1 cuchillo, +4 daño.' },
      { damage: 19, cooldown: 0.56, amount: 3, area: 1.08, speed: 650, duration: 1.4, pierce: 2, knockback: 82, levelDesc: '+1 perforación, +3 daño.' },
      { damage: 23, cooldown: 0.50, amount: 4, area: 1.12, speed: 680, duration: 1.45, pierce: 2, knockback: 88, levelDesc: '+1 cuchillo, menor enfriamiento.' },
      { damage: 27, cooldown: 0.45, amount: 5, area: 1.15, speed: 710, duration: 1.5, pierce: 2, knockback: 95, levelDesc: '+1 cuchillo, +4 daño.' },
      { damage: 32, cooldown: 0.39, amount: 5, area: 1.18, speed: 750, duration: 1.55, pierce: 3, knockback: 102, levelDesc: '+1 perforación, alta velocidad.' },
      { damage: 38, cooldown: 0.33, amount: 6, area: 1.25, speed: 790, duration: 1.6, pierce: 3, knockback: 110, levelDesc: 'Abanico continuo de 6 cuchillos.' },
    ],
  },

  molotov: {
    id: 'molotov',
    name: 'Cóctel Molotov',
    description: 'Lanza botellas incendiarias que crean charcos de fuego continuo.',
    iconKey: 'molotov',
    isEvolved: false,
    color: '#f97316',
    maxLevel: 8,
    evolvePassive: 'napalm_tank',
    evolvesTo: 'napalm_hell',
    levels: [
      { damage: 10, cooldown: 3.1, amount: 1, area: 1.0, speed: 280, duration: 2.6, pierce: 999, knockback: 20, levelDesc: 'Lanza 1 botella que arde al impactar.' },
      { damage: 12, cooldown: 2.95, amount: 2, area: 1.08, speed: 290, duration: 2.8, pierce: 999, knockback: 20, levelDesc: '+1 botella, fuego más duradero.' },
      { damage: 16, cooldown: 2.8, amount: 2, area: 1.16, speed: 300, duration: 3.0, pierce: 999, knockback: 24, levelDesc: '+4 daño por tick, +8% área.' },
      { damage: 19, cooldown: 2.65, amount: 3, area: 1.22, speed: 310, duration: 3.2, pierce: 999, knockback: 26, levelDesc: '+1 botella, charco más grande.' },
      { damage: 24, cooldown: 2.5, amount: 3, area: 1.30, speed: 320, duration: 3.4, pierce: 999, knockback: 28, levelDesc: '+5 daño por tick, +8% área.' },
      { damage: 28, cooldown: 2.35, amount: 4, area: 1.38, speed: 330, duration: 3.6, pierce: 999, knockback: 30, levelDesc: '+1 botella, mayor duración.' },
      { damage: 34, cooldown: 2.15, amount: 4, area: 1.46, speed: 340, duration: 3.9, pierce: 999, knockback: 32, levelDesc: '+6 daño por tick, fuego intenso.' },
      { damage: 42, cooldown: 1.95, amount: 5, area: 1.56, speed: 350, duration: 4.2, pierce: 999, knockback: 36, levelDesc: 'Lluvia de 5 molotovs devastadores.' },
    ],
  },

  saws: {
    id: 'saws',
    name: 'Sierras Orbitales',
    description: 'Discos de sierra que giran a tu alrededor y repelen hordas.',
    iconKey: 'saws',
    isEvolved: false,
    color: '#94a3b8',
    maxLevel: 8,
    evolvePassive: 'lithium_battery',
    evolvesTo: 'shredder_ring',
    levels: [
      { damage: 15, cooldown: 3.4, amount: 1, area: 1.0, speed: 2.8, duration: 2.4, pierce: 999, knockback: 210, levelDesc: '1 sierra orbital con gran empuje.' },
      { damage: 18, cooldown: 3.3, amount: 2, area: 1.05, speed: 3.0, duration: 2.6, pierce: 999, knockback: 220, levelDesc: '+1 sierra orbital, +3 daño.' },
      { damage: 23, cooldown: 3.2, amount: 2, area: 1.12, speed: 3.2, duration: 2.85, pierce: 999, knockback: 235, levelDesc: '+5 daño, giro más rápido.' },
      { damage: 27, cooldown: 3.05, amount: 3, area: 1.18, speed: 3.4, duration: 3.1, pierce: 999, knockback: 245, levelDesc: '+1 sierra, mayor radio.' },
      { damage: 32, cooldown: 2.95, amount: 3, area: 1.24, speed: 3.7, duration: 3.35, pierce: 999, knockback: 260, levelDesc: '+5 daño, +0.25s duración.' },
      { damage: 37, cooldown: 2.8, amount: 4, area: 1.30, speed: 3.9, duration: 3.6, pierce: 999, knockback: 270, levelDesc: '+1 sierra, cobertura casi total.' },
      { damage: 43, cooldown: 2.65, amount: 4, area: 1.38, speed: 4.2, duration: 3.9, pierce: 999, knockback: 285, levelDesc: '+6 daño, rotación veloz.' },
      { damage: 52, cooldown: 2.5, amount: 5, area: 1.48, speed: 4.5, duration: 4.2, pierce: 999, knockback: 310, levelDesc: '5 sierras pesadas de alto impacto.' },
    ],
  },

  chlorine: {
    id: 'chlorine',
    name: 'Nube de Cloro',
    description: 'Aura tóxica permanente que daña y frena a zombis cercanos.',
    iconKey: 'chlorine',
    isEvolved: false,
    color: '#84cc16',
    maxLevel: 8,
    evolvePassive: 'regen_serum',
    evolvesTo: 'bio_plague',
    levels: [
      { damage: 8, cooldown: 0.72, amount: 1, area: 1.0, speed: 1.0, duration: 0.72, pierce: 999, knockback: 55, levelDesc: 'Aura química constante alrededor.' },
      { damage: 10, cooldown: 0.68, amount: 1, area: 1.12, speed: 1.0, duration: 0.68, pierce: 999, knockback: 62, levelDesc: '+12% área, +2 daño por pulso.' },
      { damage: 13, cooldown: 0.64, amount: 1, area: 1.24, speed: 1.0, duration: 0.64, pierce: 999, knockback: 70, levelDesc: '+3 daño, pulsos más rápidos.' },
      { damage: 16, cooldown: 0.60, amount: 1, area: 1.36, speed: 1.0, duration: 0.60, pierce: 999, knockback: 78, levelDesc: '+12% área, mayor empuje.' },
      { damage: 20, cooldown: 0.56, amount: 1, area: 1.48, speed: 1.0, duration: 0.56, pierce: 999, knockback: 86, levelDesc: '+4 daño, radio ampliado.' },
      { damage: 24, cooldown: 0.52, amount: 1, area: 1.60, speed: 1.0, duration: 0.52, pierce: 999, knockback: 95, levelDesc: '+4 daño, nube densa y rápida.' },
      { damage: 29, cooldown: 0.48, amount: 1, area: 1.72, speed: 1.0, duration: 0.48, pierce: 999, knockback: 105, levelDesc: '+5 daño, gran control de horda.' },
      { damage: 35, cooldown: 0.42, amount: 1, area: 1.88, speed: 1.0, duration: 0.42, pierce: 999, knockback: 118, levelDesc: 'Aura tóxica masiva e implacable.' },
    ],
  },

  tesla: {
    id: 'tesla',
    name: 'Bobina Tesla',
    description: 'Invoca rayos en área sobre enemigos aleatorios en pantalla.',
    iconKey: 'tesla',
    isEvolved: false,
    color: '#38bdf8',
    maxLevel: 8,
    evolvePassive: 'double_mag',
    evolvesTo: 'emp_storm',
    levels: [
      { damage: 24, cooldown: 2.35, amount: 2, area: 1.0, speed: 1.0, duration: 0.28, pierce: 999, knockback: 130, levelDesc: '2 descargas eléctricas aleatorias.' },
      { damage: 28, cooldown: 2.25, amount: 2, area: 1.10, speed: 1.0, duration: 0.28, pierce: 999, knockback: 140, levelDesc: '+4 daño, +10% radio de choque.' },
      { damage: 34, cooldown: 2.1, amount: 3, area: 1.18, speed: 1.0, duration: 0.30, pierce: 999, knockback: 150, levelDesc: '+1 rayo, +6 daño.' },
      { damage: 40, cooldown: 1.98, amount: 3, area: 1.28, speed: 1.0, duration: 0.30, pierce: 999, knockback: 162, levelDesc: '+6 daño, +10% área eléctrica.' },
      { damage: 48, cooldown: 1.85, amount: 4, area: 1.36, speed: 1.0, duration: 0.32, pierce: 999, knockback: 175, levelDesc: '+1 rayo, menor enfriamiento.' },
      { damage: 56, cooldown: 1.72, amount: 4, area: 1.46, speed: 1.0, duration: 0.32, pierce: 999, knockback: 185, levelDesc: '+8 daño, mayor impacto en área.' },
      { damage: 65, cooldown: 1.58, amount: 5, area: 1.55, speed: 1.0, duration: 0.34, pierce: 999, knockback: 200, levelDesc: '+1 rayo, tormenta más frecuente.' },
      { damage: 78, cooldown: 1.42, amount: 6, area: 1.68, speed: 1.0, duration: 0.36, pierce: 999, knockback: 220, levelDesc: '6 rayos de alto voltaje.' },
    ],
  },

  shotgun: {
    id: 'shotgun',
    name: 'Escopeta Recortada',
    description: 'Amplio abanico de perdigones con fuerte empuje frontal.',
    iconKey: 'shotgun',
    isEvolved: false,
    color: '#fb923c',
    maxLevel: 8,
    evolvePassive: 'hollow_ammo',
    evolvesTo: 'shrapnel_cannon',
    levels: [
      { damage: 11, cooldown: 1.75, amount: 5, area: 1.0, speed: 460, duration: 0.42, pierce: 1, knockback: 240, levelDesc: '5 perdigones en cono con empuje.' },
      { damage: 13, cooldown: 1.68, amount: 6, area: 1.05, speed: 480, duration: 0.44, pierce: 1, knockback: 255, levelDesc: '+1 perdigón, +2 daño c/u.' },
      { damage: 16, cooldown: 1.58, amount: 6, area: 1.12, speed: 500, duration: 0.46, pierce: 2, knockback: 270, levelDesc: '+1 perforación, +3 daño c/u.' },
      { damage: 19, cooldown: 1.50, amount: 7, area: 1.18, speed: 520, duration: 0.48, pierce: 2, knockback: 285, levelDesc: '+1 perdigón, cono más amplio.' },
      { damage: 23, cooldown: 1.40, amount: 8, area: 1.24, speed: 540, duration: 0.50, pierce: 2, knockback: 300, levelDesc: '+1 perdigón, +4 daño c/u.' },
      { damage: 27, cooldown: 1.32, amount: 8, area: 1.30, speed: 560, duration: 0.52, pierce: 3, knockback: 315, levelDesc: '+1 perforación, gran retroceso.' },
      { damage: 32, cooldown: 1.22, amount: 9, area: 1.38, speed: 580, duration: 0.55, pierce: 3, knockback: 335, levelDesc: '+1 perdigón, recarga acelerada.' },
      { damage: 38, cooldown: 1.12, amount: 10, area: 1.46, speed: 610, duration: 0.58, pierce: 4, knockback: 360, levelDesc: 'Descarga brutal de 10 perdigones.' },
    ],
  },

  // ─────────────────────────────────────────────
  // 8 ARMAS EVOLUCIONADAS
  // ─────────────────────────────────────────────
  bloodsaw: {
    id: 'bloodsaw',
    name: 'Sierra Sangrienta',
    description: 'EVOLUCIÓN: Tajos carmesí masivos. Hace críticos y cura 2 PV por crítico.',
    iconKey: 'bloodsaw',
    isEvolved: true,
    color: '#ef4444',
    maxLevel: 1,
    evolvedFrom: 'machete',
    evolvePassive: 'med_pouch',
    levels: [
      { damage: 118, cooldown: 0.72, amount: 4, area: 1.95, speed: 1.3, duration: 0.34, pierce: 999, knockback: 360, levelDesc: 'Críticos garantizados y curación de 2 PV.' },
    ],
  },

  vector: {
    id: 'vector',
    name: 'Subfusil Vector',
    description: 'EVOLUCIÓN: Ráfaga ultrarrápida perforante contra el objetivo más cercano.',
    iconKey: 'vector',
    isEvolved: true,
    color: '#facc15',
    maxLevel: 1,
    evolvedFrom: 'pistol',
    evolvePassive: 'adrenaline',
    levels: [
      { damage: 56, cooldown: 0.14, amount: 3, area: 1.25, speed: 860, duration: 1.7, pierce: 5, knockback: 165, levelDesc: 'Cadencia extrema con alta perforación.' },
    ],
  },

  needlestorm: {
    id: 'needlestorm',
    name: 'Lluvia de Agujas',
    description: 'EVOLUCIÓN: Torrente implacable de agujas a hipervelocidad.',
    iconKey: 'needlestorm',
    isEvolved: true,
    color: '#38bdf8',
    maxLevel: 1,
    evolvedFrom: 'knives',
    evolvePassive: 'rifled_barrel',
    levels: [
      { damage: 46, cooldown: 0.12, amount: 5, area: 1.35, speed: 980, duration: 1.65, pierce: 4, knockback: 120, levelDesc: 'Flujo incesante de agujas perforantes.' },
    ],
  },

  napalm_hell: {
    id: 'napalm_hell',
    name: 'Infierno Químico',
    description: 'EVOLUCIÓN: Enormes charcos de napalm azul que se acercan a ti quemando rápido.',
    iconKey: 'napalm_hell',
    isEvolved: true,
    color: '#0ea5e9',
    maxLevel: 1,
    evolvedFrom: 'molotov',
    evolvePassive: 'napalm_tank',
    levels: [
      { damage: 64, cooldown: 1.65, amount: 5, area: 1.85, speed: 360, duration: 4.8, pierce: 999, knockback: 45, levelDesc: 'Napalm azul errante con ticks veloces.' },
    ],
  },

  shredder_ring: {
    id: 'shredder_ring',
    name: 'Anillo Triturador',
    description: 'EVOLUCIÓN: Sierras en llamas permanentes girando a máxima velocidad.',
    iconKey: 'shredder_ring',
    isEvolved: true,
    color: '#f97316',
    maxLevel: 1,
    evolvedFrom: 'saws',
    evolvePassive: 'lithium_battery',
    levels: [
      { damage: 76, cooldown: 0.4, amount: 6, area: 1.72, speed: 6.2, duration: 999, pierce: 999, knockback: 350, levelDesc: '6 sierras ígneas sin enfriamiento.' },
    ],
  },

  bio_plague: {
    id: 'bio_plague',
    name: 'Plaga Inversa',
    description: 'EVOLUCIÓN: Gran aura carmesí que drena vida y escala con tu poder.',
    iconKey: 'bio_plague',
    isEvolved: true,
    color: '#dc2626',
    maxLevel: 1,
    evolvedFrom: 'chlorine',
    evolvePassive: 'regen_serum',
    levels: [
      { damage: 58, cooldown: 0.34, amount: 1, area: 2.35, speed: 1.0, duration: 0.34, pierce: 999, knockback: 145, levelDesc: 'Bio-aura carmesí con robo de vida.' },
    ],
  },

  emp_storm: {
    id: 'emp_storm',
    name: 'Tormenta EMP',
    description: 'EVOLUCIÓN: Golpea dos veces cada zona con mayor aturdimiento y radio.',
    iconKey: 'emp_storm',
    isEvolved: true,
    color: '#22d3ee',
    maxLevel: 1,
    evolvedFrom: 'tesla',
    evolvePassive: 'double_mag',
    levels: [
      { damage: 108, cooldown: 1.15, amount: 7, area: 2.05, speed: 1.0, duration: 0.42, pierce: 999, knockback: 280, levelDesc: 'Doble descarga EMP con aturdimiento.' },
    ],
  },

  shrapnel_cannon: {
    id: 'shrapnel_cannon',
    name: 'Cañón de Metralla',
    description: 'EVOLUCIÓN: Explosión de metralla en 360° con altísima perforación.',
    iconKey: 'shrapnel_cannon',
    isEvolved: true,
    color: '#fb7185',
    maxLevel: 1,
    evolvedFrom: 'shotgun',
    evolvePassive: 'hollow_ammo',
    levels: [
      { damage: 64, cooldown: 0.95, amount: 18, area: 1.80, speed: 680, duration: 0.72, pierce: 7, knockback: 420, levelDesc: 'Anillo explosivo de 360° de metralla.' },
    ],
  },
};

export const BASE_WEAPON_IDS: BaseWeaponId[] = [
  'machete',
  'pistol',
  'knives',
  'molotov',
  'saws',
  'chlorine',
  'tesla',
  'shotgun',
];

export const EVOLVED_WEAPON_IDS: EvolvedWeaponId[] = [
  'bloodsaw',
  'vector',
  'needlestorm',
  'napalm_hell',
  'shredder_ring',
  'bio_plague',
  'emp_storm',
  'shrapnel_cannon',
];

export const EVOLUTION_RECIPES: EvolutionRecipe[] = [
  { baseWeapon: 'machete', passive: 'med_pouch', evolvedWeapon: 'bloodsaw' },
  { baseWeapon: 'pistol', passive: 'adrenaline', evolvedWeapon: 'vector' },
  { baseWeapon: 'knives', passive: 'rifled_barrel', evolvedWeapon: 'needlestorm' },
  { baseWeapon: 'molotov', passive: 'napalm_tank', evolvedWeapon: 'napalm_hell' },
  { baseWeapon: 'saws', passive: 'lithium_battery', evolvedWeapon: 'shredder_ring' },
  { baseWeapon: 'chlorine', passive: 'regen_serum', evolvedWeapon: 'bio_plague' },
  { baseWeapon: 'tesla', passive: 'double_mag', evolvedWeapon: 'emp_storm' },
  { baseWeapon: 'shotgun', passive: 'hollow_ammo', evolvedWeapon: 'shrapnel_cannon' },
];

export function getEvolutionForWeapon(id: WeaponId): EvolutionRecipe | undefined {
  return EVOLUTION_RECIPES.find((r) => r.baseWeapon === id);
}

export function getEvolutionForPassive(passiveId: PassiveId): EvolutionRecipe | undefined {
  return EVOLUTION_RECIPES.find((r) => r.passive === passiveId);
}

export function getWeaponById(id: WeaponId): WeaponDef {
  return WEAPONS[id];
}
