import type { CharacterDef, CharacterId } from '../types';

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  elena: {
    id: 'elena',
    name: 'Elena Vargas',
    role: 'Superviviente',
    description: '+10% Daño cada 10 niveles. Equilibrada y letal cuerpo a cuerpo.',
    startingWeapon: 'machete',
    unlockCost: 0,
    accentColor: '#dc2626',
    stats: {
      maxHp: 120,
      armor: 1,
      might: 0.0,
      moveSpeed: 0.0,
    },
    rerolls: 2,
  },
  marcus: {
    id: 'marcus',
    name: 'Marcus Cole',
    role: 'Oficial SWAT',
    description: '+1 Proyectil en todas las armas desde el inicio.',
    startingWeapon: 'pistol',
    unlockCost: 0,
    accentColor: '#84cc16',
    stats: {
      maxHp: 110,
      armor: 1,
      amount: 1,
      moveSpeed: 0.0,
    },
    rerolls: 2,
  },
  lin: {
    id: 'lin',
    name: 'Dra. Lin Chen',
    role: 'Viróloga',
    description: '+15% Área y +0.4 Regen/s. Especialista en control químico.',
    startingWeapon: 'chlorine',
    unlockCost: 150,
    unlockHint: 'Desbloquear por 150 de chatarra',
    accentColor: '#38bdf8',
    stats: {
      maxHp: 105,
      area: 0.15,
      regen: 0.4,
      moveSpeed: 0.04,
    },
    rerolls: 2,
  },
  rico: {
    id: 'rico',
    name: 'Rico Mendoza',
    role: 'Mecánico',
    description: '-10% Enfriamiento y +10% Velocidad. Maestro de las sierras.',
    startingWeapon: 'saws',
    unlockCost: 250,
    unlockHint: 'Desbloquear por 250 de chatarra',
    accentColor: '#f59e0b',
    stats: {
      maxHp: 115,
      cooldown: -0.1,
      moveSpeed: 0.1,
    },
    rerolls: 3,
  },
};

export function getCharacterById(id: CharacterId): CharacterDef {
  return CHARACTERS[id];
}
