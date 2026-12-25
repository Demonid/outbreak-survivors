import type {
  CharacterId,
  PassiveId,
  PickupType,
  WeaponId,
} from '../game/types';

/**
 * Decoupled icon provider supplied by SpriteAtlas (src/graphics/spriteAtlas.ts).
 * Keeps UI completely independent of canvas sprite generation.
 */
export interface IconProvider {
  getWeaponIconUrl(id: WeaponId): string;
  getPassiveIconUrl(id: PassiveId): string;
  getCharacterPortraitUrl(id: CharacterId): string;
  getPickupIconUrl(type: PickupType): string;
}

const KNOWN_PICKUPS: ReadonlySet<string> = new Set([
  'xp_small',
  'xp_medium',
  'xp_large',
  'xp_mega',
  'scrap',
  'medkit',
  'magnet_vac',
  'emp_bomb',
  'cryo_grenade',
  'chest',
]);

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatInt(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString('es-ES');
}

export function formatDamage(value: number): string {
  const n = Math.max(0, Math.round(value));
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('es-ES');
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getOptionIconUrl(
  icons: IconProvider,
  kind: 'weapon' | 'passive' | 'heal' | 'scrap' | 'evolution' | 'weapon_upgrade' | 'passive_upgrade',
  id: string
): string {
  try {
    if (kind === 'weapon' || kind === 'weapon_upgrade' || kind === 'evolution') {
      return icons.getWeaponIconUrl(id as WeaponId);
    }
    if (kind === 'passive' || kind === 'passive_upgrade') {
      return icons.getPassiveIconUrl(id as PassiveId);
    }
    if (kind === 'heal') {
      return icons.getPickupIconUrl('medkit');
    }
    if (kind === 'scrap') {
      return icons.getPickupIconUrl('scrap');
    }
    if (KNOWN_PICKUPS.has(id)) {
      return icons.getPickupIconUrl(id as PickupType);
    }
  } catch {
    // Graceful fallback below
  }
  return '';
}

export function createPixelImg(src: string, alt: string, className = ''): HTMLImageElement {
  const img = document.createElement('img');
  img.src = src;
  img.alt = alt;
  img.draggable = false;
  img.className = className ? `pixel-art ${className}` : 'pixel-art';
  return img;
}
