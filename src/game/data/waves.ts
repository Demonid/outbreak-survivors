import type { DifficultyDef, DifficultyId, StageDef, StageId, WaveDef } from '../types';

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  normal: {
    id: 'normal',
    name: 'Supervivencia',
    description: 'Desafío tenso y equilibrado. Chatarra ×1.0.',
    scrapMult: 1.0,
    enemyHpMult: 1.0,
    enemySpeedMult: 1.0,
    enemyDamageMult: 1.0,
    spawnRateMult: 1.0,
  },
  hard: {
    id: 'hard',
    name: 'Apocalipsis',
    description: 'Hordas más rápidas y letales. Chatarra ×1.35.',
    scrapMult: 1.35,
    enemyHpMult: 1.35,
    enemySpeedMult: 1.12,
    enemyDamageMult: 1.3,
    spawnRateMult: 0.82,
  },
  nightmare: {
    id: 'nightmare',
    name: 'Pesadilla',
    description: 'Infierno total sin piedad. Chatarra ×1.8.',
    scrapMult: 1.8,
    enemyHpMult: 1.85,
    enemySpeedMult: 1.22,
    enemyDamageMult: 1.65,
    spawnRateMult: 0.7,
    unlockAchievementId: 'nightmare_mode',
  },
};

export const DIFFICULTY_IDS: DifficultyId[] = ['normal', 'hard', 'nightmare'];

export function getDifficultyById(id: DifficultyId): DifficultyDef {
  return DIFFICULTIES[id];
}

const HIGHWAY_WAVES: WaveDef[] = [
  {
    startSec: 0,
    endSec: 60,
    spawnInterval: 0.78,
    maxEnemies: 55,
    enemies: [
      { type: 'walker', weight: 9 },
      { type: 'runner', weight: 2 },
    ],
    hpScale: 1.0,
  },
  {
    startSec: 60,
    endSec: 120,
    spawnInterval: 0.62,
    maxEnemies: 85,
    enemies: [
      { type: 'walker', weight: 6 },
      { type: 'runner', weight: 4 },
    ],
    hpScale: 1.08,
  },
  {
    startSec: 120,
    endSec: 150,
    spawnInterval: 0.54,
    maxEnemies: 105,
    enemies: [
      { type: 'walker', weight: 5 },
      { type: 'runner', weight: 4 },
      { type: 'hound', weight: 3 },
    ],
    hordeBurst: { type: 'hound', count: 18, label: '¡MANADA DE SABUESOS!' },
  },
  {
    startSec: 150,
    endSec: 180,
    spawnInterval: 0.50,
    maxEnemies: 120,
    enemies: [
      { type: 'walker', weight: 5 },
      { type: 'runner', weight: 4 },
      { type: 'hound', weight: 3 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 180,
    endSec: 240,
    spawnInterval: 0.44,
    maxEnemies: 145,
    enemies: [
      { type: 'walker', weight: 4 },
      { type: 'runner', weight: 4 },
      { type: 'spitter', weight: 2 },
      { type: 'brute', weight: 2 },
    ],
  },
  {
    startSec: 240,
    endSec: 300,
    spawnInterval: 0.38,
    maxEnemies: 175,
    enemies: [
      { type: 'walker', weight: 4 },
      { type: 'runner', weight: 4 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 2 },
    ],
    hordeBurst: { type: 'walker', count: 40, label: '¡ANILLO DE CERCO!' },
  },
  {
    startSec: 300,
    endSec: 360,
    spawnInterval: 0.34,
    maxEnemies: 205,
    enemies: [
      { type: 'walker', weight: 3 },
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 3 },
      { type: 'spitter', weight: 2 },
      { type: 'bloater', weight: 2 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 360,
    endSec: 420,
    spawnInterval: 0.30,
    maxEnemies: 235,
    enemies: [
      { type: 'runner', weight: 5 },
      { type: 'hound', weight: 4 },
      { type: 'brute', weight: 3 },
      { type: 'bloater', weight: 2 },
      { type: 'spitter', weight: 2 },
    ],
    hordeBurst: { type: 'hound', count: 26, label: '¡EMBOSCADA DE SABUESOS!' },
  },
  {
    startSec: 420,
    endSec: 450,
    spawnInterval: 0.27,
    maxEnemies: 255,
    enemies: [
      { type: 'walker', weight: 2 },
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 4 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 2 },
    ],
  },
  {
    startSec: 450,
    endSec: 480,
    spawnInterval: 0.25,
    maxEnemies: 270,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 4 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 3 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 480,
    endSec: 540,
    spawnInterval: 0.22,
    maxEnemies: 300,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'hound', weight: 4 },
      { type: 'brute', weight: 4 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 3 },
    ],
    hordeBurst: { type: 'runner', count: 52, label: '¡ANILLO DE CORREDORES!' },
  },
  {
    startSec: 540,
    endSec: 600,
    spawnInterval: 0.20,
    maxEnemies: 325,
    enemies: [
      { type: 'runner', weight: 5 },
      { type: 'brute', weight: 4 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 3 },
    ],
  },
  {
    startSec: 600,
    endSec: 660,
    spawnInterval: 0.18,
    maxEnemies: 345,
    enemies: [
      { type: 'runner', weight: 5 },
      { type: 'hound', weight: 4 },
      { type: 'brute', weight: 4 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 3 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 660,
    endSec: 720,
    spawnInterval: 0.16,
    maxEnemies: 360,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'hound', weight: 4 },
      { type: 'brute', weight: 5 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 4 },
    ],
    hordeBurst: { type: 'brute', count: 34, label: '¡CERCO DE BRUTOS!' },
  },
  {
    startSec: 720,
    endSec: 750,
    spawnInterval: 0.14,
    maxEnemies: 370,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 5 },
      { type: 'spitter', weight: 4 },
      { type: 'bloater', weight: 4 },
      { type: 'hound', weight: 4 },
    ],
  },
  {
    startSec: 750,
    endSec: 780,
    spawnInterval: 0.13,
    maxEnemies: 380,
    enemies: [
      { type: 'runner', weight: 5 },
      { type: 'brute', weight: 5 },
      { type: 'spitter', weight: 4 },
      { type: 'bloater', weight: 4 },
      { type: 'hound', weight: 4 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 780,
    endSec: 840,
    spawnInterval: 0.12,
    maxEnemies: 390,
    enemies: [
      { type: 'runner', weight: 5 },
      { type: 'brute', weight: 5 },
      { type: 'spitter', weight: 4 },
      { type: 'bloater', weight: 5 },
      { type: 'hound', weight: 4 },
    ],
    hordeBurst: { type: 'bloater', count: 44, label: '¡CERCO TÓXICO MASIVO!' },
  },
  {
    startSec: 840,
    endSec: 900,
    spawnInterval: 0.11,
    maxEnemies: 400,
    enemies: [
      { type: 'runner', weight: 5 },
      { type: 'brute', weight: 5 },
      { type: 'spitter', weight: 4 },
      { type: 'bloater', weight: 4 },
      { type: 'hound', weight: 5 },
    ],
    hordeBurst: { type: 'hound', count: 36, label: '¡OLEADA FINAL!' },
  },
  {
    startSec: 900,
    endSec: 9999,
    spawnInterval: 0.28,
    maxEnemies: 260,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 3 },
      { type: 'spitter', weight: 2 },
    ],
    bossSpawn: { type: 'patient_zero', label: 'Paciente Cero', count: 1 },
  },
];

const HOSPITAL_WAVES: WaveDef[] = HIGHWAY_WAVES.map((w) => {
  const pool =
    w.startSec >= 240 && w.startSec < 900
      ? [
          ...w.enemies,
          ...(w.startSec >= 240 ? [{ type: 'stalker' as const, weight: 2 }] : []),
          ...(w.startSec >= 420 ? [{ type: 'necro' as const, weight: 1 }] : []),
        ]
      : w.enemies;
  return {
    ...w,
    spawnInterval: Math.max(0.11, Number((w.spawnInterval * 0.90).toFixed(2))),
    enemies: pool,
    hpScale: (w.hpScale ?? 1.0) * 1.15,
    speedScale: (w.speedScale ?? 1.0) * 1.06,
  };
});

const SUBWAY_WAVES: WaveDef[] = HIGHWAY_WAVES.map((w) => {
  const isBurst = Boolean(w.hordeBurst);
  const fastPool = w.startSec >= 60 && w.startSec < 900
    ? [
        { type: 'runner' as const, weight: 5 },
        { type: 'hound' as const, weight: 4 },
        { type: 'walker' as const, weight: w.startSec < 240 ? 4 : 1 },
        { type: 'brute' as const, weight: w.startSec >= 240 ? 3 : 1 },
        { type: 'stalker' as const, weight: w.startSec >= 180 ? 3 : 0 },
        { type: 'necro' as const, weight: w.startSec >= 360 ? 2 : 0 },
        { type: 'bloater' as const, weight: w.startSec >= 300 ? 2 : 0 },
        { type: 'spitter' as const, weight: w.startSec >= 180 ? 2 : 0 },
      ].filter((e) => e.weight > 0)
    : w.enemies;
  return {
    ...w,
    spawnInterval: Math.max(0.10, Number((w.spawnInterval * 0.86).toFixed(2))),
    enemies: fastPool,
    hpScale: (w.hpScale ?? 1.0) * 1.22,
    speedScale: (w.speedScale ?? 1.0) * 1.12,
    hordeBurst: isBurst
      ? {
          type: w.startSec >= 480 ? 'hound' : 'runner',
          count: Math.round((w.hordeBurst?.count ?? 24) * 1.15),
          label: '¡EMBOSCADA EN EL TÚNEL!',
        }
      : undefined,
  };
});

const BIOLAB_WAVES: WaveDef[] = HIGHWAY_WAVES.map((w) => {
  const isHeavyBoss = w.bossSpawn?.type === 'butcher_boss' && w.startSec >= 600;
  const toxicPool = w.startSec >= 60 && w.startSec < 900
    ? [
        { type: 'spitter' as const, weight: 4 },
        { type: 'bloater' as const, weight: 4 },
        { type: 'brute' as const, weight: w.startSec >= 180 ? 5 : 2 },
        { type: 'stalker' as const, weight: w.startSec >= 180 ? 3 : 1 },
        { type: 'necro' as const, weight: w.startSec >= 240 ? 3 : 1 },
        { type: 'runner' as const, weight: 3 },
        { type: 'hound' as const, weight: w.startSec >= 360 ? 3 : 1 },
      ]
    : w.enemies;
  return {
    ...w,
    spawnInterval: Math.max(0.10, Number((w.spawnInterval * 0.84).toFixed(2))),
    enemies: toxicPool,
    hpScale: (w.hpScale ?? 1.0) * 1.38,
    speedScale: (w.speedScale ?? 1.0) * 1.10,
    bossSpawn: isHeavyBoss
      ? { type: 'butcher_boss', label: 'Doble Carnicero Hazmat', count: 2 }
      : w.bossSpawn,
    hordeBurst: w.hordeBurst
      ? {
          type: w.startSec >= 660 ? 'brute' : 'bloater',
          count: Math.round(w.hordeBurst.count * 1.2),
          label: w.startSec >= 660 ? '¡BRECHA DE CONTENCIÓN!' : '¡FUGA TÓXICA!',
        }
      : undefined,
  };
});

const ROOFTOP_WAVES: WaveDef[] = HIGHWAY_WAVES.map((w) => {
  const isDoubleBoss = w.bossSpawn?.type === 'butcher_boss' && w.startSec >= 300;
  const elitePool = w.startSec < 900
    ? [
        { type: 'runner' as const, weight: 4 },
        { type: 'stalker' as const, weight: w.startSec >= 60 ? 4 : 2 },
        { type: 'necro' as const, weight: w.startSec >= 120 ? 3 : 1 },
        { type: 'brute' as const, weight: w.startSec >= 120 ? 4 : 2 },
        { type: 'spitter' as const, weight: 3 },
        { type: 'bloater' as const, weight: w.startSec >= 180 ? 3 : 1 },
        { type: 'hound' as const, weight: 4 },
      ]
    : [
        { type: 'stalker' as const, weight: 4 },
        { type: 'necro' as const, weight: 3 },
        { type: 'brute' as const, weight: 4 },
        { type: 'runner' as const, weight: 3 },
      ];
  return {
    ...w,
    spawnInterval: Math.max(0.09, Number((w.spawnInterval * 0.80).toFixed(2))),
    enemies: elitePool,
    hpScale: (w.hpScale ?? 1.0) * 1.52,
    speedScale: (w.speedScale ?? 1.0) * 1.15,
    bossSpawn: isDoubleBoss
      ? { type: 'butcher_boss', label: 'Doble Carnicero en Llamas', count: 2 }
      : w.bossSpawn,
    hordeBurst: w.hordeBurst
      ? {
          type: w.startSec >= 480 ? 'stalker' : 'hound',
          count: Math.round(w.hordeBurst.count * 1.25),
          label: w.startSec >= 480 ? '¡ASALTO DE ACECHADORES!' : '¡OLEADA EN LA AZOTEA!',
        }
      : undefined,
  };
});

export const STAGE_SCRAP_MULTIPLIERS: Record<StageId, number> = {
  highway: 1.0,
  hospital: 1.25,
  subway: 1.45,
  biolab: 1.75,
  rooftop: 2.0,
};

export const STAGE_IDS: StageId[] = ['highway', 'hospital', 'subway', 'biolab', 'rooftop'];

export const STAGES: Record<StageId, StageDef> = {
  highway: {
    id: 'highway',
    name: 'Autopista en Cuarentena',
    subtitle: 'Mundo abierto · Chatarra ×1.0',
    description: 'Carretera abandonada infestada de zombis. Espacio amplio para maniobrar contra el cerco.',
    targetDurationSec: 900,
    themeColor: '#84cc16',
    floorPrimary: '#1f2329',
    floorSecondary: '#272c35',
    floorAccent: '#eab308',
    waves: HIGHWAY_WAVES,
  },
  hospital: {
    id: 'hospital',
    name: 'Hospital Abandonado',
    subtitle: 'Corredor estrecho · Chatarra ×1.25',
    description: 'Pasillo hospitalario claustrofóbico (eje Y limitado). Hordas más duras pero +25% Chatarra.',
    targetDurationSec: 900,
    themeColor: '#38bdf8',
    floorPrimary: '#242b2e',
    floorSecondary: '#1c2226',
    floorAccent: '#dc2626',
    waves: HOSPITAL_WAVES,
  },
  subway: {
    id: 'subway',
    name: 'Metro Subterráneo',
    subtitle: 'Túnel veloz · Chatarra ×1.45',
    description: 'Vías estrechas tomadas por corredores y sabuesos infectados. Poco margen de escape.',
    targetDurationSec: 900,
    themeColor: '#0ea5e9',
    floorPrimary: '#182028',
    floorSecondary: '#111820',
    floorAccent: '#38bdf8',
    unlockAchievementId: 'subway_access',
    waves: SUBWAY_WAVES,
  },
  biolab: {
    id: 'biolab',
    name: 'Laboratorio Bio-Zero',
    subtitle: 'Zona crítica · Chatarra ×1.75',
    description: 'Complejo de contención lleno de brutos, tóxicos y jefes dobles. Máxima recompensa.',
    targetDurationSec: 900,
    themeColor: '#22c55e',
    floorPrimary: '#141f1a',
    floorSecondary: '#0f1814',
    floorAccent: '#84cc16',
    unlockAchievementId: 'chaos_alchemist',
    waves: BIOLAB_WAVES,
  },
  rooftop: {
    id: 'rooftop',
    name: 'Helipuerto en Llamas',
    subtitle: 'Azotea élite · Chatarra ×2.0',
    description: 'Arena elevada rodeada de llamas, acechadores e invocadores. Extracción final bajo asedio.',
    targetDurationSec: 900,
    themeColor: '#f97316',
    floorPrimary: '#222630',
    floorSecondary: '#1a1e26',
    floorAccent: '#f59e0b',
    unlockAchievementId: 'rooftop_escape',
    waves: ROOFTOP_WAVES,
  },
};

export function getStageById(id: StageId): StageDef {
  return STAGES[id];
}

export function getStageScrapMultiplier(id: StageId): number {
  return STAGE_SCRAP_MULTIPLIERS[id];
}

/**
 * Curva de experiencia inspirada en Vampire Survivors:
 * - Nivel 1 → 5 XP
 * - Niveles 2..20 → +10 XP por nivel
 * - Niveles 21..40 → +13 XP por nivel
 * - Niveles 41+ → +16 XP por nivel
 */
export function getXpForNextLevel(level: number): number {
  if (level <= 1) return 5;
  if (level <= 20) return 5 + (level - 1) * 10;
  if (level <= 40) return 195 + (level - 20) * 13;
  return 455 + (level - 40) * 16;
}
