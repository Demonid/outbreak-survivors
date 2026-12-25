import type { StageDef, StageId, WaveDef } from '../types';

const HIGHWAY_WAVES: WaveDef[] = [
  {
    startSec: 0,
    endSec: 60,
    spawnInterval: 1.05,
    maxEnemies: 40,
    enemies: [{ type: 'walker', weight: 10 }],
    hpScale: 1.0,
  },
  {
    startSec: 60,
    endSec: 120,
    spawnInterval: 0.85,
    maxEnemies: 65,
    enemies: [
      { type: 'walker', weight: 7 },
      { type: 'runner', weight: 3 },
    ],
    hpScale: 1.05,
  },
  {
    startSec: 120,
    endSec: 150,
    spawnInterval: 0.72,
    maxEnemies: 85,
    enemies: [
      { type: 'walker', weight: 6 },
      { type: 'runner', weight: 3 },
      { type: 'hound', weight: 2 },
    ],
    hordeBurst: { type: 'hound', count: 14, label: '¡MANADA DE SABUESOS!' },
  },
  {
    startSec: 150,
    endSec: 180,
    spawnInterval: 0.68,
    maxEnemies: 95,
    enemies: [
      { type: 'walker', weight: 5 },
      { type: 'runner', weight: 4 },
      { type: 'hound', weight: 2 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 180,
    endSec: 240,
    spawnInterval: 0.60,
    maxEnemies: 115,
    enemies: [
      { type: 'walker', weight: 5 },
      { type: 'runner', weight: 3 },
      { type: 'spitter', weight: 2 },
      { type: 'brute', weight: 1 },
    ],
  },
  {
    startSec: 240,
    endSec: 300,
    spawnInterval: 0.54,
    maxEnemies: 140,
    enemies: [
      { type: 'walker', weight: 5 },
      { type: 'runner', weight: 4 },
      { type: 'spitter', weight: 2 },
      { type: 'bloater', weight: 2 },
    ],
    hordeBurst: { type: 'walker', count: 32, label: '¡ANILLO DE CERCO!' },
  },
  {
    startSec: 300,
    endSec: 360,
    spawnInterval: 0.48,
    maxEnemies: 165,
    enemies: [
      { type: 'walker', weight: 4 },
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 2 },
      { type: 'spitter', weight: 2 },
      { type: 'bloater', weight: 1 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 360,
    endSec: 420,
    spawnInterval: 0.42,
    maxEnemies: 195,
    enemies: [
      { type: 'runner', weight: 5 },
      { type: 'hound', weight: 3 },
      { type: 'brute', weight: 2 },
      { type: 'bloater', weight: 2 },
      { type: 'spitter', weight: 2 },
    ],
    hordeBurst: { type: 'hound', count: 20, label: '¡EMBOSCADA DE SABUESOS!' },
  },
  {
    startSec: 420,
    endSec: 450,
    spawnInterval: 0.38,
    maxEnemies: 215,
    enemies: [
      { type: 'walker', weight: 3 },
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 3 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 2 },
    ],
  },
  {
    startSec: 450,
    endSec: 480,
    spawnInterval: 0.36,
    maxEnemies: 225,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 3 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 2 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 480,
    endSec: 540,
    spawnInterval: 0.32,
    maxEnemies: 255,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'hound', weight: 3 },
      { type: 'brute', weight: 3 },
      { type: 'spitter', weight: 2 },
      { type: 'bloater', weight: 3 },
    ],
    hordeBurst: { type: 'runner', count: 42, label: '¡ANILLO DE CORREDORES!' },
  },
  {
    startSec: 540,
    endSec: 600,
    spawnInterval: 0.28,
    maxEnemies: 280,
    enemies: [
      { type: 'walker', weight: 2 },
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 4 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 3 },
    ],
  },
  {
    startSec: 600,
    endSec: 660,
    spawnInterval: 0.25,
    maxEnemies: 300,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'hound', weight: 3 },
      { type: 'brute', weight: 4 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 3 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 660,
    endSec: 720,
    spawnInterval: 0.22,
    maxEnemies: 325,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'hound', weight: 4 },
      { type: 'brute', weight: 4 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 3 },
    ],
    hordeBurst: { type: 'brute', count: 28, label: '¡CERCO DE BRUTOS!' },
  },
  {
    startSec: 720,
    endSec: 750,
    spawnInterval: 0.20,
    maxEnemies: 345,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 5 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 4 },
      { type: 'hound', weight: 3 },
    ],
  },
  {
    startSec: 750,
    endSec: 780,
    spawnInterval: 0.19,
    maxEnemies: 355,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 5 },
      { type: 'spitter', weight: 3 },
      { type: 'bloater', weight: 4 },
      { type: 'hound', weight: 3 },
    ],
    bossSpawn: { type: 'butcher_boss', label: 'El Carnicero Hazmat', count: 1 },
  },
  {
    startSec: 780,
    endSec: 840,
    spawnInterval: 0.17,
    maxEnemies: 370,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 5 },
      { type: 'spitter', weight: 4 },
      { type: 'bloater', weight: 4 },
      { type: 'hound', weight: 4 },
    ],
    hordeBurst: { type: 'bloater', count: 36, label: '¡CERCO TÓXICO MASIVO!' },
  },
  {
    startSec: 840,
    endSec: 900,
    spawnInterval: 0.15,
    maxEnemies: 380,
    enemies: [
      { type: 'runner', weight: 5 },
      { type: 'brute', weight: 5 },
      { type: 'spitter', weight: 4 },
      { type: 'bloater', weight: 4 },
      { type: 'hound', weight: 4 },
    ],
    hordeBurst: { type: 'hound', count: 28, label: '¡OLEADA FINAL!' },
  },
  {
    startSec: 900,
    endSec: 9999,
    spawnInterval: 0.35,
    maxEnemies: 240,
    enemies: [
      { type: 'runner', weight: 4 },
      { type: 'brute', weight: 3 },
      { type: 'spitter', weight: 2 },
    ],
    bossSpawn: { type: 'patient_zero', label: 'Paciente Cero', count: 1 },
  },
];

const HOSPITAL_WAVES: WaveDef[] = HIGHWAY_WAVES.map((w) => ({
  ...w,
  spawnInterval: Math.max(0.13, Number((w.spawnInterval * 0.92).toFixed(2))),
  hpScale: (w.hpScale ?? 1.0) * 1.12,
  speedScale: (w.speedScale ?? 1.0) * 1.05,
}));

export const STAGE_SCRAP_MULTIPLIERS: Record<StageId, number> = {
  highway: 1.0,
  hospital: 1.25,
};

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
