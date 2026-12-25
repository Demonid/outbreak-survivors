import type {
  AchievementDef,
  AchievementId,
  AchievementUnlockNotice,
  CharacterId,
  DifficultyId,
  SaveData,
  StageId,
  UpgradeId,
  WeaponId,
} from '../types';
import { UPGRADES } from './upgrades';
import { DIFFICULTIES, STAGES } from './waves';
import { WEAPONS } from './weapons';

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_blood',
    title: 'Primera Sangre',
    description: 'Elimina 50 zombis en total.',
    target: 50,
    statKey: 'totalKills',
    reward: { kind: 'upgrade', id: 'luck', label: 'Talento: Suerte' },
    scrapBonus: 40,
    icon: '🩸',
  },
  {
    id: 'relentless',
    title: 'Imparable',
    description: 'Sobrevive 3:00 en cualquier mapa.',
    target: 180,
    statKey: 'maxSurvivalSec',
    reward: { kind: 'upgrade', id: 'cooldown', label: 'Talento: Reflejos' },
    scrapBonus: 60,
    icon: '⏱️',
  },
  {
    id: 'pyromaniac',
    title: 'Pirómano',
    description: 'Elimina 250 zombis en total.',
    target: 250,
    statKey: 'totalKills',
    reward: { kind: 'weapon', id: 'flamethrower', label: 'Arma: Lanzallamas Casero' },
    scrapBonus: 80,
    icon: '🔥',
  },
  {
    id: 'subway_access',
    title: 'Acceso al Metro',
    description: 'Sobrevive 6:00 en cualquier mapa.',
    target: 360,
    statKey: 'maxSurvivalSec',
    reward: { kind: 'stage', id: 'subway', label: 'Mapa: Metro Subterráneo' },
    scrapBonus: 100,
    icon: '🚇',
  },
  {
    id: 'tenacious',
    title: 'Tenaz',
    description: 'Alcanza el Nivel 15 en una partida.',
    target: 15,
    statKey: 'maxLevelReached',
    reward: { kind: 'weapon', id: 'boomerang', label: 'Arma: Sierra Búmeran' },
    scrapBonus: 100,
    icon: '🪃',
  },
  {
    id: 'boss_hunter',
    title: 'Cazador de Jefes',
    description: 'Derrota 2 jefes en total.',
    target: 2,
    statKey: 'bossesKilled',
    reward: { kind: 'weapon', id: 'grenade', label: 'Arma: Lanzagranadas M79' },
    scrapBonus: 140,
    icon: '💀',
  },
  {
    id: 'field_engineer',
    title: 'Ingeniero de Campo',
    description: 'Mejora cualquier arma hasta Nivel 8.',
    target: 8,
    statKey: 'maxWeaponLevelReached',
    reward: { kind: 'weapon', id: 'turret', label: 'Arma: Torreta Automática' },
    scrapBonus: 120,
    icon: '🤖',
  },
  {
    id: 'chaos_alchemist',
    title: 'Alquimista del Caos',
    description: 'Consigue 1 evolución de arma.',
    target: 1,
    statKey: 'evolutionsCount',
    reward: { kind: 'stage', id: 'biolab', label: 'Mapa: Laboratorio Bio-Zero' },
    scrapBonus: 160,
    icon: '☣️',
  },
  {
    id: 'near_death',
    title: 'Al Borde de la Muerte',
    description: 'Abre 5 cofres de suministro.',
    target: 5,
    statKey: 'totalChestsOpened',
    reward: { kind: 'upgrade', id: 'revive', label: 'Talento: Desfibrilador' },
    scrapBonus: 180,
    icon: '⚡',
  },
  {
    id: 'scrap_hoarder',
    title: 'Chatarrero Supremo',
    description: 'Acumula 600 de Chatarra total.',
    target: 600,
    statKey: 'totalScrapEarned',
    reward: { kind: 'scrap', label: '+250 Chatarra extra' },
    scrapBonus: 250,
    icon: '⚙️',
  },
  {
    id: 'nightmare_mode',
    title: 'Pesadilla Viviente',
    description: 'Sobrevive 12:00 en cualquier mapa.',
    target: 720,
    statKey: 'maxSurvivalSec',
    reward: { kind: 'difficulty', id: 'nightmare', label: 'Dificultad: Pesadilla' },
    scrapBonus: 200,
    icon: '☠️',
  },
  {
    id: 'outbreak_veteran',
    title: 'Veterano del Brote',
    description: 'Consigue 1 victoria derrotando a Paciente Cero.',
    target: 1,
    statKey: 'victories',
    reward: { kind: 'upgrade', id: 'amount', label: 'Talento: Arsenal Extra' },
    scrapBonus: 300,
    icon: '🏆',
  },
  {
    id: 'beacon_runner',
    title: 'Corredor de Balizas',
    description: 'Captura 2 Balizas de Suministros.',
    target: 2,
    statKey: 'beaconsCaptured',
    reward: { kind: 'character', id: 'viktor', label: 'Héroe: Cpt. Viktor' },
    scrapBonus: 180,
    icon: '📡',
  },
  {
    id: 'combo_master',
    title: 'Maestro del Frenesí',
    description: 'Alcanza una racha de 100 bajas consecutivas.',
    target: 100,
    statKey: 'maxCombo',
    reward: { kind: 'character', id: 'kira', label: 'Héroe: Kira "Volt"' },
    scrapBonus: 220,
    icon: '⚡',
  },
  {
    id: 'rooftop_escape',
    title: 'Escape de la Azotea',
    description: 'Sobrevive 10:00 en cualquier mapa.',
    target: 600,
    statKey: 'maxSurvivalSec',
    reward: { kind: 'stage', id: 'rooftop', label: 'Mapa: Helipuerto en Llamas' },
    scrapBonus: 250,
    icon: '🚁',
  },
];

export const ACHIEVEMENT_BY_ID: Record<AchievementId, AchievementDef> = ACHIEVEMENTS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<AchievementId, AchievementDef>,
);

export function getAchievementProgress(
  def: AchievementDef,
  save: SaveData,
): { current: number; target: number; ratio: number; unlocked: boolean } {
  const raw = Number(save[def.statKey] ?? 0);
  const current = Math.max(0, Math.min(def.target, Math.floor(raw)));
  const unlocked = save.unlockedAchievements.includes(def.id) || raw >= def.target;
  const ratio = def.target > 0 ? Math.min(1, raw / def.target) : 1;
  return { current, target: def.target, ratio, unlocked };
}

export function evaluateAchievements(save: SaveData): {
  newlyUnlocked: AchievementUnlockNotice[];
  bonusScrap: number;
  freeCharacters: CharacterId[];
} {
  const newlyUnlocked: AchievementUnlockNotice[] = [];
  let bonusScrap = 0;
  const freeCharacters: CharacterId[] = [];

  const unlockedSet = new Set<AchievementId>(save.unlockedAchievements ?? []);

  for (const def of ACHIEVEMENTS) {
    if (unlockedSet.has(def.id)) continue;
    const raw = Number(save[def.statKey] ?? 0);
    if (raw >= def.target) {
      newlyUnlocked.push({
        id: def.id,
        title: def.title,
        rewardText: def.reward.label,
        scrapBonus: def.scrapBonus,
      });
      bonusScrap += def.scrapBonus;
      if (def.reward.kind === 'character' && def.reward.id) {
        const charId = def.reward.id as CharacterId;
        if (!save.unlockedCharacters.includes(charId) && !freeCharacters.includes(charId)) {
          freeCharacters.push(charId);
        }
      }
    }
  }

  return { newlyUnlocked, bonusScrap, freeCharacters };
}

export function isWeaponUnlocked(id: WeaponId, save: SaveData): boolean {
  const def = WEAPONS[id];
  if (!def) return false;
  if (def.isEvolved && def.evolvedFrom) {
    const baseReq = WEAPONS[def.evolvedFrom]?.unlockAchievementId;
    if (baseReq && !save.unlockedAchievements.includes(baseReq)) return false;
  }
  if (!def.unlockAchievementId) return true;
  return save.unlockedAchievements.includes(def.unlockAchievementId);
}

export function isUpgradeUnlocked(id: UpgradeId, save: SaveData): boolean {
  const def = UPGRADES[id];
  if (!def) return false;
  if (!def.unlockAchievementId) return true;
  return save.unlockedAchievements.includes(def.unlockAchievementId);
}

export function isStageUnlocked(id: StageId, save: SaveData): boolean {
  const def = STAGES[id];
  if (!def) return false;
  if (!def.unlockAchievementId) return true;
  return save.unlockedAchievements.includes(def.unlockAchievementId);
}

export function isDifficultyUnlocked(id: DifficultyId, save: SaveData): boolean {
  const def = DIFFICULTIES[id];
  if (!def) return false;
  if (!def.unlockAchievementId) return true;
  return save.unlockedAchievements.includes(def.unlockAchievementId);
}
