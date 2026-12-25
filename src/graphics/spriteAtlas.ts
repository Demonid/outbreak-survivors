// Procedural pixel-art sprite atlas built on offscreen <canvas> elements at startup.
// Provides 2-frame walk sprites, pure-white hit-flash silhouettes, and crisp PNG data URL icons.

import type {
  CharacterId,
  EnemyTypeId,
  PassiveId,
  PickupType,
  WeaponId,
} from '../game/types';

interface AnimatedSprite {
  frames: [HTMLCanvasElement, HTMLCanvasElement];
  flashFrames: [HTMLCanvasElement, HTMLCanvasElement];
}

interface StaticSprite {
  sprite: HTMLCanvasElement;
  flash: HTMLCanvasElement;
}

type Palette = Record<string, string>;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function drawGrid(rows: string[], palette: Palette): HTMLCanvasElement {
  const h = rows.length;
  const w = rows[0]?.length ?? 16;
  const [canvas, ctx] = makeCanvas(w, h);
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

function autoOutline(source: HTMLCanvasElement, outlineColor = '#0a0b0e'): HTMLCanvasElement {
  const w = source.width + 2;
  const h = source.height + 2;
  const [canvas, ctx] = makeCanvas(w, h);

  // Read alpha mask from source
  const sCtx = source.getContext('2d')!;
  const img = sCtx.getImageData(0, 0, source.width, source.height);
  const d = img.data;
  const solid = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= source.width || y >= source.height) return false;
    return d[(y * source.width + x) * 4 + 3] > 20;
  };

  ctx.fillStyle = outlineColor;
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      if (solid(x, y)) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
        ctx.fillRect(x + 1, y + 1, 1, 1);
      }
    }
  }
  ctx.drawImage(source, 1, 1);
  return canvas;
}

function createFlashCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(source.width, source.height);
  ctx.drawImage(source, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, source.width, source.height);
  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

function toIconUrl(source: HTMLCanvasElement, targetSize = 48): string {
  const [canvas, ctx] = makeCanvas(targetSize, targetSize);
  const scale = Math.max(1, Math.floor(Math.min(targetSize / source.width, targetSize / source.height)));
  const drawW = source.width * scale;
  const drawH = source.height * scale;
  const ox = Math.floor((targetSize - drawW) / 2);
  const oy = Math.floor((targetSize - drawH) / 2);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, ox, oy, drawW, drawH);
  return canvas.toDataURL('image/png');
}

function buildAnim(frame0: HTMLCanvasElement, frame1: HTMLCanvasElement, outline = '#0a0b0e'): AnimatedSprite {
  const f0 = autoOutline(frame0, outline);
  const f1 = autoOutline(frame1, outline);
  return {
    frames: [f0, f1],
    flashFrames: [createFlashCanvas(f0), createFlashCanvas(f1)],
  };
}

// Helper to draw pixel rectangles cleanly on a sprite canvas
function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

// --- Survivor Generators (16x18 base -> 18x20 outlined) ---

function makeSurvivorFrames(opts: {
  hair: string;
  hairHi: string;
  skin: string;
  skinSh: string;
  eye: string;
  headband?: string;
  helmet?: string;
  helmetHi?: string;
  mask?: string;
  visor?: string;
  torso: string;
  torsoSh: string;
  accent: string;
  arms: string;
  legs: string;
  boots: string;
  backpack?: string;
}): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(16, 18);
    const bob = step === 1 ? 1 : 0;

    // Hair / helmet back
    if (opts.helmet) {
      rect(ctx, 4, 1 + bob, 8, 4, opts.helmet);
      rect(ctx, 5, 1 + bob, 5, 2, opts.helmetHi ?? opts.helmet);
      rect(ctx, 3, 4 + bob, 10, 1, opts.helmet);
    } else {
      rect(ctx, 4, 1 + bob, 8, 4, opts.hair);
      rect(ctx, 5, 1 + bob, 4, 1, opts.hairHi);
      rect(ctx, 3, 3 + bob, 2, 3, opts.hair);
      rect(ctx, 11, 3 + bob, 2, 3, opts.hair);
    }

    // Face
    rect(ctx, 5, 4 + bob, 6, 4, opts.skin);
    rect(ctx, 5, 7 + bob, 6, 1, opts.skinSh);

    // Bandana / Visor / Mask
    if (opts.headband) {
      rect(ctx, 4, 3 + bob, 8, 2, opts.headband);
      rect(ctx, 12, 4 + bob, 2, 2, opts.headband);
      rect(ctx, 13, 6 + bob, 2, 1, opts.headband);
    }
    if (opts.visor) {
      rect(ctx, 5, 4 + bob, 6, 2, opts.visor);
      rect(ctx, 6, 4 + bob, 2, 1, '#e0f2fe');
    } else {
      rect(ctx, 6, 5 + bob, 1, 1, opts.eye);
      rect(ctx, 9, 5 + bob, 1, 1, opts.eye);
    }
    if (opts.mask) {
      rect(ctx, 5, 6 + bob, 6, 2, opts.mask);
      rect(ctx, 6, 6 + bob, 4, 1, '#f8fafc');
    }

    // Backpack side peek
    if (opts.backpack) {
      rect(ctx, 2, 8 + bob, 2, 5, opts.backpack);
    }

    // Torso
    rect(ctx, 4, 8 + bob, 8, 6, opts.torso);
    rect(ctx, 4, 12 + bob, 8, 2, opts.torsoSh);
    // Center tactical vest / coat / accent
    rect(ctx, 7, 8 + bob, 2, 6, opts.accent);
    rect(ctx, 4, 11 + bob, 8, 1, opts.boots); // belt
    rect(ctx, 7, 11 + bob, 2, 1, '#f59e0b'); // buckle

    // Arms swinging opposite to step
    const la = step === 0 ? 0 : 1;
    const ra = step === 0 ? 1 : 0;
    rect(ctx, 2, 8 + bob + la, 2, 4, opts.arms);
    rect(ctx, 2, 12 + bob + la, 2, 1, opts.skin);
    rect(ctx, 12, 8 + bob + ra, 2, 4, opts.arms);
    rect(ctx, 12, 12 + bob + ra, 2, 1, opts.skin);

    // Legs / Boots walking alternation
    if (step === 0) {
      rect(ctx, 5, 14, 2, 3, opts.legs);
      rect(ctx, 4, 16, 3, 2, opts.boots);
      rect(ctx, 9, 14, 2, 2, opts.legs);
      rect(ctx, 9, 15, 3, 2, opts.boots);
    } else {
      rect(ctx, 5, 14, 2, 2, opts.legs);
      rect(ctx, 5, 15, 3, 2, opts.boots);
      rect(ctx, 9, 14, 2, 3, opts.legs);
      rect(ctx, 9, 16, 3, 2, opts.boots);
    }
    return c;
  };
  return [build(0), build(1)];
}

// --- Zombie Generators ---

function makeWalkerFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(16, 17);
    const bob = step;
    // Head (rotting green)
    rect(ctx, 4, 1 + bob, 8, 6, '#5c8c46');
    rect(ctx, 5, 1 + bob, 5, 2, '#77ab59');
    rect(ctx, 4, 6 + bob, 8, 1, '#3d632e');
    // Eyes & mouth
    rect(ctx, 5, 3 + bob, 2, 1, '#fef08a');
    rect(ctx, 9, 3 + bob, 2, 1, '#fef08a');
    rect(ctx, 6, 5 + bob, 4, 1, '#450a0a');
    rect(ctx, 7, 6 + bob, 1, 1, '#991b1b');
    // Torn grey-brown shirt
    rect(ctx, 4, 7 + bob, 8, 6, '#4b5563');
    rect(ctx, 4, 10 + bob, 8, 3, '#374151');
    rect(ctx, 6, 8 + bob, 2, 2, '#7f1d1d'); // blood stain
    rect(ctx, 9, 11 + bob, 2, 1, '#5c8c46'); // exposed rot
    // Outstretched arms
    rect(ctx, 1, 7 + bob + (step ? 1 : 0), 3, 2, '#5c8c46');
    rect(ctx, 12, 8 + bob - (step ? 1 : 0), 3, 2, '#5c8c46');
    // Legs
    rect(ctx, 5, 13, 2, step ? 3 : 4, '#27272a');
    rect(ctx, 9, 13, 2, step ? 4 : 3, '#27272a');
    rect(ctx, 4, step ? 15 : 16, 3, 1, '#18181b');
    rect(ctx, 9, step ? 16 : 15, 3, 1, '#18181b');
    return c;
  };
  return [build(0), build(1)];
}

function makeRunnerFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(16, 16);
    const lean = step ? 1 : 0;
    // Hunched pale-bloody head
    rect(ctx, 5, 1 + lean, 7, 5, '#b91c1c');
    rect(ctx, 6, 1 + lean, 5, 2, '#ef4444');
    rect(ctx, 6, 3 + lean, 2, 1, '#fef2f2');
    rect(ctx, 10, 3 + lean, 2, 1, '#fef2f2');
    rect(ctx, 7, 5 + lean, 3, 1, '#450a0a');
    // Gaunt torso
    rect(ctx, 4, 6 + lean, 8, 5, '#7f1d1d');
    rect(ctx, 5, 7 + lean, 6, 3, '#991b1b');
    rect(ctx, 6, 8 + lean, 4, 1, '#d6d3d1'); // exposed rib line
    // Wild sprinting arms
    rect(ctx, 1, step ? 5 : 8, 3, 2, '#dc2626');
    rect(ctx, 12, step ? 8 : 5, 3, 2, '#dc2626');
    // Fast legs
    if (step === 0) {
      rect(ctx, 3, 11, 3, 4, '#450a0a');
      rect(ctx, 10, 11, 3, 3, '#450a0a');
    } else {
      rect(ctx, 4, 11, 3, 3, '#450a0a');
      rect(ctx, 9, 11, 3, 4, '#450a0a');
    }
    return c;
  };
  return [build(0), build(1)];
}

function makeBruteFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(24, 24);
    const bob = step;
    // Massive armored purple shoulders
    rect(ctx, 2, 6 + bob, 20, 11, '#3b0764');
    rect(ctx, 3, 7 + bob, 18, 9, '#581c87');
    rect(ctx, 2, 6 + bob, 5, 5, '#475569'); // steel pauldrons
    rect(ctx, 17, 6 + bob, 5, 5, '#475569');
    rect(ctx, 3, 5 + bob, 2, 2, '#94a3b8'); // spikes
    rect(ctx, 19, 5 + bob, 2, 2, '#94a3b8');
    // Small brutal head + cracked visor
    rect(ctx, 8, 2 + bob, 8, 6, '#6b21a8');
    rect(ctx, 9, 2 + bob, 6, 2, '#9333ea');
    rect(ctx, 8, 4 + bob, 8, 2, '#1e293b');
    rect(ctx, 9, 4 + bob, 2, 1, '#f43f5e');
    rect(ctx, 13, 4 + bob, 2, 1, '#f43f5e');
    // Chest armor plate
    rect(ctx, 7, 8 + bob, 10, 7, '#334155');
    rect(ctx, 8, 9 + bob, 8, 2, '#64748b');
    rect(ctx, 10, 12 + bob, 4, 2, '#7e22ce');
    // Thick fists
    rect(ctx, 1, 10 + bob + (step ? 1 : 0), 4, 7, '#6b21a8');
    rect(ctx, 19, 10 + bob + (step ? 0 : 1), 4, 7, '#6b21a8');
    rect(ctx, 1, 15 + bob + (step ? 1 : 0), 4, 3, '#475569');
    rect(ctx, 19, 15 + bob + (step ? 0 : 1), 4, 3, '#475569');
    // Heavy boots
    rect(ctx, 5, 17, 5, step ? 5 : 6, '#1e1b4b');
    rect(ctx, 14, 17, 5, step ? 6 : 5, '#1e1b4b');
    rect(ctx, 4, step ? 21 : 22, 6, 2, '#0f172a');
    rect(ctx, 14, step ? 22 : 21, 6, 2, '#0f172a');
    return c;
  };
  return [build(0), build(1)];
}

function makeSpitterFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(16, 17);
    const bob = step;
    // Glowing acid head sac
    rect(ctx, 4, 1 + bob, 8, 6, '#65a30d');
    rect(ctx, 5, 1 + bob, 6, 3, '#a3e635');
    rect(ctx, 3, 3 + bob, 2, 3, '#bef264'); // side acid blisters
    rect(ctx, 11, 3 + bob, 2, 3, '#bef264');
    // Glowing yellow-green eyes & dripping mouth
    rect(ctx, 5, 4 + bob, 2, 1, '#fef08a');
    rect(ctx, 9, 4 + bob, 2, 1, '#fef08a');
    rect(ctx, 6, 6 + bob, 4, 2, '#d9f99d');
    rect(ctx, 7, 8 + bob, 1, step ? 2 : 1, '#a3e635'); // acid drip
    // Thin torso with bright acid sac
    rect(ctx, 4, 7 + bob, 8, 6, '#365314');
    rect(ctx, 6, 8 + bob, 4, 4, '#84cc16');
    rect(ctx, 7, 9 + bob, 2, 2, '#d9f99d');
    // Arms
    rect(ctx, 2, 8 + bob, 2, 4, '#65a30d');
    rect(ctx, 12, 8 + bob, 2, 4, '#65a30d');
    // Legs
    rect(ctx, 5, 13, 2, step ? 3 : 4, '#1a2e05');
    rect(ctx, 9, 13, 2, step ? 4 : 3, '#1a2e05');
    return c;
  };
  return [build(0), build(1)];
}

function makeBloaterFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(22, 22);
    const pulse = step ? 1 : 0;
    // Huge swollen body
    rect(ctx, 4 - pulse, 6, 14 + pulse * 2, 12, '#3f6212');
    rect(ctx, 3, 7, 16, 10, '#4d7c0f');
    rect(ctx, 5, 8, 12, 8, '#65a30d');
    // Bright glowing toxic pustules
    rect(ctx, 5, 9, 4, 4, '#a3e635');
    rect(ctx, 6, 10, 2, 2, '#fef08a');
    rect(ctx, 12, 10, 4, 4, '#a3e635');
    rect(ctx, 13, 11, 2, 2, '#f59e0b');
    rect(ctx, 9, 13, 3, 3, '#bef264');
    // Small sunk head
    rect(ctx, 7, 2 + pulse, 8, 5, '#4d7c0f');
    rect(ctx, 8, 4 + pulse, 2, 1, '#fef08a');
    rect(ctx, 12, 4 + pulse, 2, 1, '#fef08a');
    rect(ctx, 9, 6 + pulse, 4, 1, '#1a2e05');
    // Stubby arms
    rect(ctx, 1, 9 + pulse, 3, 5, '#65a30d');
    rect(ctx, 18, 9 - pulse, 3, 5, '#65a30d');
    // Legs
    rect(ctx, 6, 18, 4, step ? 3 : 4, '#1a2e05');
    rect(ctx, 12, 18, 4, step ? 4 : 3, '#1a2e05');
    return c;
  };
  return [build(0), build(1)];
}

function makeHoundFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(18, 14);
    const bounce = step;
    // Muscular dark-red quadruped body
    rect(ctx, 3, 5 - bounce, 10, 5, '#7f1d1d');
    rect(ctx, 4, 4 - bounce, 8, 4, '#991b1b');
    rect(ctx, 6, 6 - bounce, 5, 2, '#d6d3d1'); // exposed ribcage
    // Snarling head
    rect(ctx, 11, 3 - bounce, 5, 5, '#991b1b');
    rect(ctx, 14, 5 - bounce, 3, 2, '#7f1d1d'); // snout
    rect(ctx, 15, 7 - bounce, 1, 1, '#fef2f2'); // fang
    rect(ctx, 13, 4 - bounce, 1, 1, '#facc15'); // feral eye
    // Pointed ears
    rect(ctx, 11, 1 - bounce, 2, 2, '#450a0a');
    // Whip tail
    rect(ctx, 1, step ? 4 : 6, 2, 2, '#450a0a');
    // Galloping legs
    if (step === 0) {
      rect(ctx, 3, 10, 2, 4, '#450a0a');
      rect(ctx, 6, 9, 2, 3, '#450a0a');
      rect(ctx, 11, 10, 2, 4, '#450a0a');
      rect(ctx, 14, 9, 2, 3, '#450a0a');
    } else {
      rect(ctx, 2, 9, 2, 3, '#450a0a');
      rect(ctx, 5, 10, 2, 4, '#450a0a');
      rect(ctx, 10, 9, 2, 3, '#450a0a');
      rect(ctx, 13, 10, 2, 4, '#450a0a');
    }
    return c;
  };
  return [build(0), build(1)];
}

function makeButcherBossFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(30, 30);
    const bob = step;
    // Yellow hazmat hood/head
    rect(ctx, 8, 2 + bob, 12, 8, '#eab308');
    rect(ctx, 9, 2 + bob, 10, 3, '#facc15');
    // Cracked dark respirator visor
    rect(ctx, 9, 5 + bob, 10, 4, '#1f2937');
    rect(ctx, 11, 6 + bob, 2, 1, '#dc2626');
    rect(ctx, 15, 6 + bob, 2, 1, '#dc2626');
    rect(ctx, 12, 8 + bob, 4, 2, '#374151'); // filter mask
    // Massive yellow hazmat body
    rect(ctx, 4, 10 + bob, 18, 13, '#ca8a04');
    rect(ctx, 5, 10 + bob, 16, 11, '#eab308');
    // Blood-soaked butcher apron
    rect(ctx, 7, 11 + bob, 12, 12, '#e5e7eb');
    rect(ctx, 8, 12 + bob, 10, 5, '#991b1b');
    rect(ctx, 9, 17 + bob, 4, 4, '#b91c1c');
    rect(ctx, 14, 15 + bob, 3, 5, '#7f1d1d');
    // Black biohazard stripe
    rect(ctx, 4, 18 + bob, 3, 2, '#111827');
    // Left arm
    rect(ctx, 1, 11 + bob, 4, 9, '#a16207');
    rect(ctx, 1, 19 + bob, 4, 3, '#1f2937');
    // Right arm holding giant steel cleaver
    rect(ctx, 22, 11 + bob, 4, 8, '#a16207');
    rect(ctx, 22, 17 + bob, 4, 3, '#1f2937');
    // Huge meat cleaver!
    const cleaverY = step ? 5 : 4;
    rect(ctx, 24, cleaverY + 11, 3, 5, '#78350f'); // handle
    rect(ctx, 24, cleaverY, 5, 12, '#cbd5e1'); // blade
    rect(ctx, 25, cleaverY + 1, 3, 10, '#e2e8f0');
    rect(ctx, 27, cleaverY + 1, 2, 10, '#991b1b'); // bloody edge
    rect(ctx, 25, cleaverY + 2, 1, 1, '#0f172a'); // hole
    // Heavy boots
    rect(ctx, 6, 23, 6, step ? 5 : 6, '#1f2937');
    rect(ctx, 14, 23, 6, step ? 6 : 5, '#1f2937');
    rect(ctx, 5, step ? 27 : 28, 7, 2, '#030712');
    rect(ctx, 14, step ? 28 : 27, 7, 2, '#030712');
    return c;
  };
  return [build(0), build(1)];
}

function makePatientZeroFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(34, 34);
    const bob = step;
    // Bone spine spikes sprouting from shoulders
    rect(ctx, 4, 3 + bob, 2, 7, '#f5f5f4');
    rect(ctx, 7, 1 + bob, 2, 8, '#e7e5e4');
    rect(ctx, 24, 1 + bob, 2, 8, '#e7e5e4');
    rect(ctx, 27, 3 + bob, 2, 7, '#f5f5f4');
    // Apex skull-like mutated head with bone crown
    rect(ctx, 11, 3 + bob, 12, 9, '#991b1b');
    rect(ctx, 12, 2 + bob, 10, 3, '#f5f5f4'); // bone crest
    rect(ctx, 13, 6 + bob, 3, 2, '#fef08a'); // blazing eyes
    rect(ctx, 18, 6 + bob, 3, 2, '#fef08a');
    rect(ctx, 14, 9 + bob, 6, 2, '#f5f5f4'); // jaw teeth
    rect(ctx, 15, 10 + bob, 1, 1, '#450a0a');
    rect(ctx, 17, 10 + bob, 1, 1, '#450a0a');
    rect(ctx, 19, 10 + bob, 1, 1, '#450a0a');
    // Hulking crimson torso with glowing bio-core ribcage
    rect(ctx, 5, 10 + bob, 24, 15, '#7f1d1d');
    rect(ctx, 7, 11 + bob, 20, 13, '#b91c1c');
    // Exposed bone ribs
    rect(ctx, 11, 13 + bob, 12, 2, '#e7e5e4');
    rect(ctx, 11, 16 + bob, 12, 2, '#e7e5e4');
    rect(ctx, 12, 19 + bob, 10, 2, '#d6d3d1');
    // Glowing mutated heart core
    rect(ctx, 15, 14 + bob, 4, 5, '#fb7185');
    rect(ctx, 16, 15 + bob, 2, 3, step ? '#fef08a' : '#f43f5e');
    // Asymmetrical giant claw arms
    rect(ctx, 1, 12 + bob + step, 5, 12, '#991b1b');
    rect(ctx, 0, 22 + bob + step, 2, 5, '#f5f5f4'); // bone claws
    rect(ctx, 3, 23 + bob + step, 2, 4, '#f5f5f4');
    rect(ctx, 28, 12 + bob - step, 5, 14, '#7f1d1d');
    rect(ctx, 29, 24 + bob - step, 2, 5, '#f5f5f4');
    rect(ctx, 32, 23 + bob - step, 2, 5, '#f5f5f4');
    // Powerful legs
    rect(ctx, 8, 25, 6, step ? 6 : 7, '#450a0a');
    rect(ctx, 20, 25, 6, step ? 7 : 6, '#450a0a');
    rect(ctx, 7, step ? 30 : 31, 7, 2, '#d6d3d1'); // bone talons
    rect(ctx, 20, step ? 31 : 30, 7, 2, '#d6d3d1');
    return c;
  };
  return [build(0), build(1)];
}

function makeStalkerFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(16, 16);
    const lean = step;
    // Agile dark-violet hunched head + blazing magenta eyes
    rect(ctx, 4, 2 + lean, 8, 5, '#4c1d95');
    rect(ctx, 5, 1 + lean, 6, 2, '#6d28d9');
    rect(ctx, 5, 4 + lean, 2, 1, '#f0abfc');
    rect(ctx, 9, 4 + lean, 2, 1, '#f0abfc');
    // Sleek dark hunched body
    rect(ctx, 4, 7 + lean, 8, 5, '#2e1065');
    rect(ctx, 6, 8 + lean, 4, 3, '#581c87');
    // Long razor claws
    rect(ctx, 1, 6 + lean + step, 3, 2, '#7e22ce');
    rect(ctx, 0, 8 + lean + step, 2, 3, '#e879f9');
    rect(ctx, 12, 6 + lean - step, 3, 2, '#7e22ce');
    rect(ctx, 14, 8 + lean - step, 2, 3, '#e879f9');
    // Fast legs
    rect(ctx, 5, 12, 2, step ? 3 : 4, '#1e1b4b');
    rect(ctx, 9, 12, 2, step ? 4 : 3, '#1e1b4b');
    return c;
  };
  return [build(0), build(1)];
}

function makeNecroFrames(): [HTMLCanvasElement, HTMLCanvasElement] {
  const build = (step: 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(18, 20);
    const bob = step;
    // Hooded dark-emerald bio-priest robe
    rect(ctx, 4, 2 + bob, 8, 7, '#064e3b');
    rect(ctx, 5, 1 + bob, 6, 2, '#047857');
    rect(ctx, 6, 5 + bob, 2, 1, '#6ee7b7'); // glowing eyes
    rect(ctx, 9, 5 + bob, 2, 1, '#6ee7b7');
    rect(ctx, 3, 8 + bob, 10, 10, '#022c22');
    rect(ctx, 5, 9 + bob, 6, 9, '#065f46');
    rect(ctx, 7, 10 + bob, 2, 7, '#10b981');
    // Bio-staff with glowing toxic orb
    rect(ctx, 14, 3 + (step ? 0 : 1), 2, 16, '#334155');
    rect(ctx, 13, 1 + (step ? 0 : 1), 4, 4, '#10b981');
    rect(ctx, 14, 2 + (step ? 0 : 1), 2, 2, '#d1fae5');
    return c;
  };
  return [build(0), build(1)];
}

// --- Pickups (14x14 base -> 16x16 outlined) ---

function makePickup(type: PickupType): HTMLCanvasElement {
  switch (type) {
    case 'xp_small':
      return autoOutline(drawGrid([
        '....BB....',
        '...BWWB...',
        '..BWLLWB..',
        '.BWLCCLB..',
        '..BCCCCB..',
        '...BSSB...',
        '....BB....',
      ], { B: '#1d4ed8', L: '#60a5fa', C: '#38bdf8', W: '#e0f2fe', S: '#1e3a8a' }));
    case 'xp_medium':
      return autoOutline(drawGrid([
        '....GG....',
        '...GWWG...',
        '..GWLLWG..',
        '.GWLLLLG..',
        '..GLCCLG..',
        '...GDDG...',
        '....GG....',
      ], { G: '#15803d', L: '#4ade80', C: '#22c55e', W: '#dcfce7', D: '#14532d' }));
    case 'xp_large':
      return autoOutline(drawGrid([
        '....RR....',
        '...RWWR...',
        '..RWLLWR..',
        '.RWLCCLR..',
        '..RLCCLR..',
        '..RDDDDR..',
        '...RRRR...',
        '....RR....',
      ], { R: '#991b1b', L: '#f87171', C: '#ef4444', W: '#fee2e2', D: '#7f1d1d' }));
    case 'xp_mega':
      return autoOutline(drawGrid([
        '...MMMM...',
        '..MPWWPM..',
        '.MPWWWWPM.',
        'MPWLLLLWPM',
        'MPWLLLLWPM',
        '.MPWWWWPM.',
        '..MPDDPM..',
        '...MMMM...',
      ], { M: '#86198f', P: '#e879f9', L: '#f0abfc', W: '#fdf4ff', D: '#701a75' }));
    case 'scrap':
      return autoOutline(drawGrid([
        '..GG..GG..',
        '.GYYGGYYG.',
        'GYYGGGGYYG',
        '.GGG..GGG.',
        '.GGG..GGG.',
        'GYYGGGGYYG',
        '.GYYGGYYG.',
        '..GG..GG..',
      ], { G: '#b45309', Y: '#fbbf24' }));
    case 'medkit':
      return autoOutline(drawGrid([
        '...DDDD...',
        '..DWWWWWW.',
        '.WWWWWWWWW',
        '.WWWRRWWWW',
        '.WWRRRRWWW',
        '.WWWRRWWWW',
        '.WWWWWWWWW',
        '.GGGGGGGGG',
      ], { D: '#475569', W: '#f8fafc', R: '#dc2626', G: '#cbd5e1' }));
    case 'magnet_vac':
      return autoOutline(drawGrid([
        'SS......SS',
        'WW......WW',
        'RR......RR',
        'RR......RR',
        'RR......RR',
        'RRR....RRR',
        '.RRRRRRRR.',
        '..RRRRRR..',
      ], { S: '#94a3b8', W: '#e2e8f0', R: '#dc2626' }));
    case 'emp_bomb':
      return autoOutline(drawGrid([
        '...CCCC...',
        '..CWWWWC..',
        '.CWBCCWCC.',
        'CWBCCCCBWC',
        'CWBCCCCBWC',
        '.CWBCCWCC.',
        '..CBBBBc..',
        '...CCCC...',
      ], { C: '#06b6d4', W: '#ecfeff', B: '#0e7490', c: '#155e75' }));
    case 'cryo_grenade':
      return autoOutline(drawGrid([
        '...SSSS...',
        '..SBBBB...',
        '.BBCCCCBB.',
        '.BCWWWWCB.',
        '.BCCWWCCB.',
        '.BCWWWWCB.',
        '.BBCCCCBB.',
        '..BBBBBB..',
      ], { S: '#64748b', B: '#0284c7', C: '#38bdf8', W: '#f0f9ff' }));
    case 'chest':
      return autoOutline(drawGrid([
        '..YYYYYYYYYY..',
        '.YGGGGGGGGGGY.',
        'YGYYYYYYYYYYGY',
        'YBBBBBBBBBBBBY',
        'YBBBBBWWBBBBBY',
        'YBBBBWYYWBBBBY',
        'YBBBBBWWBBBBBY',
        'YBBBBBBBBBBBBY',
        'YDDDDDDDDDDDDY',
        '.YYYYYYYYYYYY.',
      ], { Y: '#facc15', G: '#fef08a', B: '#92400e', D: '#78350f', W: '#fffbeb' }));
  }
}

// --- Destructibles ---

function makeBarrel(): StaticSprite {
  const raw = drawGrid([
    '..GGGGGGGG..',
    '.GRRRRRRRRG.',
    '.GRRWWWWWRG.',
    '.GRRYYYYRRG.',
    '.GDDDDDDDDG.',
    '.GRRRRRRRRG.',
    '.GRRYYYYRRG.',
    '.GRRRRRRRRG.',
    '.GDDDDDDDDG.',
    '.GRRRRRRRRG.',
    '..GGGGGGGG..',
  ], { G: '#4b5563', R: '#dc2626', D: '#7f1d1d', Y: '#facc15', W: '#f87171' });
  const sprite = autoOutline(raw);
  return { sprite, flash: createFlashCanvas(sprite) };
}

function makeCrate(): StaticSprite {
  const raw = drawGrid([
    'BBBBBBBBBBBB',
    'BWWWWWLLWWWB',
    'BWBBBBBBBBWB',
    'BWWBWWWWBWWB',
    'BWWWBWWBWWWB',
    'BWWWWBBWWWWB',
    'BWWWBWWBWWWB',
    'BWWBWWWWBWWB',
    'BWBBBBBBBBWB',
    'BDDDDDDDDDDB',
    'BBBBBBBBBBBB',
  ], { B: '#78350f', W: '#b45309', L: '#d97706', D: '#92400e' });
  const sprite = autoOutline(raw);
  return { sprite, flash: createFlashCanvas(sprite) };
}

// --- Weapon Icons (all 16) ---

function makeWeaponIcon(id: WeaponId): HTMLCanvasElement {
  const p = (rows: string[], pal: Palette): HTMLCanvasElement => autoOutline(drawGrid(rows, pal));
  switch (id) {
    case 'machete':
      return p([
        '..........WW',
        '.........WSW',
        '........WSS.',
        '.......WSS..',
        '......WSS...',
        '.....WSS....',
        '....WSS.....',
        '...GSS......',
        '..HHG.......',
        '.HHH........',
      ], { W: '#f1f5f9', S: '#94a3b8', G: '#475569', H: '#78350f' });
    case 'bloodsaw':
      return p([
        '....RRRR....',
        '..RRWWWWWR..',
        '.RWWSSSSWWR.',
        '.RWSRWWRSWR.',
        'RWWWRRRRWWWR',
        'RWWWRRRRWWWR',
        '.RWSRWWRSWR.',
        '.RWWSSSSWWR.',
        '..RRWWWWWR..',
        '....RRRR....',
      ], { R: '#dc2626', W: '#fef2f2', S: '#475569' });
    case 'pistol':
      return p([
        '............',
        '.SSSSSSSSSS.',
        '.SWWWWWWWSS.',
        '.SDDDDDDDDS.',
        '..SSSSGGSS..',
        '.....GG.HH..',
        '........HHH.',
        '........HHH.',
        '.........HH.',
      ], { S: '#64748b', W: '#cbd5e1', D: '#1e293b', G: '#475569', H: '#334155' });
    case 'vector':
      return p([
        '..YYYYYYYY..',
        '.YSSSSSSSSY.',
        'SWWWWWWWWWW.',
        'SDDDDGGDDDS.',
        '..SS.GG.HHH.',
        '....GG..HHH.',
        '...GG...HH..',
        '...GG.......',
      ], { Y: '#f59e0b', S: '#64748b', W: '#f8fafc', D: '#0f172a', G: '#334155', H: '#1e293b' });
    case 'knives':
      return p([
        '.......WW...',
        '......WSW...',
        '..WW.WSS....',
        '.WSWHH......',
        'WSS.........',
        'HH...WW.....',
        '....WSW.....',
        '...WSS......',
        '..HHH.......',
      ], { W: '#f8fafc', S: '#94a3b8', H: '#475569' });
    case 'needlestorm':
      return p([
        '....C..C..C.',
        '...CWWCWWCWW',
        '.CWWCWWCWW..',
        'CWWCWWCWW...',
        '..C..C..C...',
        '...WWCWWC...',
        '.WWCWWCWW...',
        '..C..C..C...',
      ], { C: '#38bdf8', W: '#f0f9ff' });
    case 'molotov':
      return p([
        '.....OYO....',
        '....OYYO....',
        '.....WW.....',
        '.....GG.....',
        '....GGGG....',
        '...GGOOGG...',
        '...GOYYOG...',
        '...GGOOGG...',
        '...GDDDDG...',
        '....GGGG....',
      ], { O: '#f97316', Y: '#fde047', W: '#f8fafc', G: '#65a30d', D: '#3f6212' });
    case 'napalm_hell':
      return p([
        '....CWWC....',
        '...CCWWCC...',
        '..CCBBBBCC..',
        '..CBOOOOBC..',
        '.CBOYYYYOBC.',
        '.CBOYYYYOBC.',
        '..CBOOOOBC..',
        '..CCBBBBCC..',
        '...CCCCCC...',
      ], { C: '#38bdf8', W: '#f0f9ff', B: '#0284c7', O: '#f97316', Y: '#fef08a' });
    case 'saws':
      return p([
        '...SS..SS...',
        '..SWWSSWWS..',
        '.SWSSSSSSWS.',
        'SWSSYYYYSSWS',
        '.SWSSYYSSWS.',
        '.SWSSSSSSWS.',
        '..SWWSSWWS..',
        '...SS..SS...',
      ], { S: '#64748b', W: '#e2e8f0', Y: '#dc2626' });
    case 'shredder_ring':
      return p([
        '...OO..OO...',
        '..OYYOOYYO..',
        '.OYWWSSWWYO.',
        'OYWSSSSSSWYO',
        '.OWSSRRSWYO.',
        '.OYWWSSWWYO.',
        '..OYYOOYYO..',
        '...OO..OO...',
      ], { O: '#ea580c', Y: '#facc15', W: '#fef08a', S: '#475569', R: '#dc2626' });
    case 'chlorine':
      return p([
        '...GGGGGG...',
        '..GLLLLLLG..',
        '.GLWWWWWLLG.',
        '.GLWGGGWLLG.',
        '.GLWLLLWLLG.',
        '.GLWGGGWLLG.',
        '..GLLLLLLG..',
        '...GGGGGG...',
      ], { G: '#4d7c0f', L: '#a3e635', W: '#ecfccb' });
    case 'bio_plague':
      return p([
        '..PPGGGGPP..',
        '.PGGLLLLGGP.',
        'PGLWPPPPWLGP',
        'PGLPWWWWPLGP',
        'PGLWPPPPWLGP',
        '.PGGLLLLGGP.',
        '..PPGGGGPP..',
      ], { P: '#a855f7', G: '#65a30d', L: '#a3e635', W: '#f0abfc' });
    case 'tesla':
      return p([
        '......YYY...',
        '.....YWWY...',
        '....YWWY....',
        '...YYYYYYY..',
        '......YWWY..',
        '.....YWWY...',
        '....YWWY....',
        '...YYY......',
      ], { Y: '#38bdf8', W: '#f0f9ff' });
    case 'emp_storm':
      return p([
        '...CC..CC...',
        '..CWWCCWWC..',
        '.CWYYWWYYWC.',
        'CWWYYYYYYWWC',
        '.CWWYYYYWWC.',
        '..CWWCCWWC..',
        '...CC..CC...',
      ], { C: '#06b6d4', W: '#ecfeff', Y: '#fde047' });
    case 'shotgun':
      return p([
        '............',
        '.SSSSSSSSSS.',
        'SWWWWWWDDSS.',
        'SDDDDDDHHHS.',
        'HHHGGHH.....',
        'HH..........',
      ], { S: '#64748b', W: '#cbd5e1', D: '#1e293b', G: '#475569', H: '#92400e' });
    case 'shrapnel_cannon':
      return p([
        '.....OO.....',
        '.SSSOOSSSS..',
        'SWWWWWWWYYS.',
        'SDDDDDDYYOO.',
        'HHHGGHH.OO..',
        'HH..........',
      ], { S: '#475569', W: '#e2e8f0', D: '#0f172a', G: '#334155', H: '#7c2d12', O: '#f97316', Y: '#fde047' });
    case 'flamethrower':
      return p([
        '.........OY.',
        '........OYYO',
        '.DDSSSSSSOO.',
        'DORRRRRRSS..',
        'DOYYYYRRSS..',
        '.DD..HHGG...',
        '....HHH.....',
      ], { D: '#334155', S: '#94a3b8', R: '#dc2626', O: '#f97316', Y: '#fde047', H: '#1f2937', G: '#475569' });
    case 'hellstorm_jet':
      return p([
        '.......CCWW.',
        '......COOYWC',
        '.DDSSSSSOYWO',
        'DBBCCCCSSOO.',
        'DBBWWCCSS...',
        '.DD..HHGG...',
        '....HHH.....',
      ], { D: '#1e293b', S: '#cbd5e1', B: '#0284c7', C: '#38bdf8', W: '#f0f9ff', O: '#f97316', Y: '#fde047', H: '#0f172a', G: '#475569' });
    case 'boomerang':
      return p([
        '..WWWWWWW...',
        '.WWSSSSSWW..',
        'WWS.....SWW.',
        'WS.......SW.',
        'WWS..Y..SWW.',
        '.WWSSYSSWW..',
        '...WWWWW....',
      ], { W: '#f1f5f9', S: '#64748b', Y: '#facc15' });
    case 'vortex_glaive':
      return p([
        '...CCCCCC...',
        '.CCWWWWWWCC.',
        'CWWPP..PPWWC',
        'CWP.YYYY.PWC',
        'CWWPP..PPWWC',
        '.CCWWWWWWCC.',
        '...CCCCCC...',
      ], { C: '#06b6d4', W: '#ecfeff', P: '#a855f7', Y: '#fde047' });
    case 'turret':
      return p([
        '....YYYY....',
        '..SSSSSSSS..',
        '.SWWWWWWWSS.',
        '.SDDSSSSSDDD',
        '..SSGGGGSS..',
        '...SS..SS...',
        '..SSS..SSS..',
      ], { Y: '#facc15', S: '#64748b', W: '#cbd5e1', D: '#0f172a', G: '#334155' });
    case 'railgun_drone':
      return p([
        '....CCCC....',
        '..SSWWWWSS..',
        '.SWWCCCCWWCC',
        'SSDDWWWWDDCC',
        '..SSGGGGSS..',
        '...C.SS.C...',
        '....C..C....',
      ], { C: '#38bdf8', W: '#f0f9ff', S: '#475569', D: '#0f172a', G: '#1e293b' });
    case 'grenade':
      return p([
        '....SSSS....',
        '...SGGGG....',
        '..GGLLLLGG..',
        '.GGLLWWLLGG.',
        '.GGGRRRRGGG.',
        '.GGLLLLLLGG.',
        '..GGGGGGGG..',
        '...GGGGGG...',
      ], { S: '#94a3b8', G: '#3f6212', L: '#65a30d', W: '#a3e635', R: '#dc2626' });
    case 'orbital_nuke':
      return p([
        '.....RR.....',
        '...RRWWRR...',
        '..ROOYYOOR..',
        '.RWWYYYYWWR.',
        '..ROOYYOOR..',
        '...RRWWRR...',
        '.....RR.....',
        '....YYYY....',
      ], { R: '#dc2626', O: '#f97316', Y: '#fde047', W: '#fffbeb' });
  }
}

// --- Passive Icons (all 11) ---

function makePassiveIcon(id: PassiveId): HTMLCanvasElement {
  const p = (rows: string[], pal: Palette): HTMLCanvasElement => autoOutline(drawGrid(rows, pal));
  switch (id) {
    case 'hollow_ammo':
      return p([
        '..YY..YY..',
        '.YWWYYWWY.',
        '.YWWYYWWY.',
        '.YGGYYGGY.',
        '.YGGYYGGY.',
        '.YOOYYOOY.',
        '.YOOYYOOY.',
        '..YY..YY..',
      ], { Y: '#f59e0b', W: '#fef3c7', G: '#d97706', O: '#b45309' });
    case 'adrenaline':
      return p([
        '.....GG...',
        '....GWWG..',
        '...GWWG...',
        '..GLWWLG..',
        '.GLWLLG...',
        '.GLLGG....',
        'GG........',
      ], { G: '#16a34a', L: '#4ade80', W: '#f0fdf4' });
    case 'napalm_tank':
      return p([
        '...SSSS...',
        '..ORRRRO..',
        '..OWWWRO..',
        '..OROYRO..',
        '..OROYRO..',
        '..ORRRRO..',
        '..ODDDDO..',
        '...OOOO...',
      ], { S: '#94a3b8', O: '#c2410c', R: '#ef4444', W: '#fca5a5', Y: '#facc15', D: '#7f1d1d' });
    case 'double_mag':
      return p([
        '.SSS..SSS.',
        '.SWWS.SWWS',
        '.SDDS.SDDS',
        '.SYYSSSSSS',
        '.SDDS.SDDS',
        '.SDDS.SDDS',
        '..SSS..SSS',
      ], { S: '#475569', W: '#94a3b8', D: '#1e293b', Y: '#f59e0b' });
    case 'lithium_battery':
      return p([
        '...SSSS...',
        '.GGCCCCGG.',
        '.GCWWWWCG.',
        '.GCWYYWCG.',
        '.GCWWWWCG.',
        '.GCWWWWCG.',
        '.GGCCCCGG.',
      ], { S: '#94a3b8', G: '#334155', C: '#06b6d4', W: '#ecfeff', Y: '#facc15' });
    case 'rifled_barrel':
      return p([
        '.......SSS',
        '......SWWS',
        '.....SWDS.',
        '....SWDS..',
        '...SWDS...',
        '..SWDS....',
        '.SWDS.....',
        'SSS.......',
      ], { S: '#475569', W: '#e2e8f0', D: '#1e293b' });
    case 'med_pouch':
      return p([
        '...SSSS...',
        '.WWWWWWWW.',
        'WWWWRRWWWW',
        'WWWRRRRWWW',
        'WWWWRRWWWW',
        'WWWWWWWWWW',
        '.GGGGGGGG.',
      ], { S: '#475569', W: '#f8fafc', R: '#dc2626', G: '#cbd5e1' });
    case 'regen_serum':
      return p([
        '...GGGG...',
        '...GWWG...',
        '..GLLLLG..',
        '.GLWWWWLG.',
        '.GLLLLLLG.',
        '.GDDDDDDG.',
        '..GGGGGG..',
      ], { G: '#15803d', L: '#4ade80', W: '#dcfce7', D: '#166534' });
    case 'magnet':
      return p([
        'SS......SS',
        'WW......WW',
        'RR......RR',
        'RR......RR',
        'RR......RR',
        'RRR....RRR',
        '.RRRRRRRR.',
        '..RRRRRR..',
      ], { S: '#94a3b8', W: '#e2e8f0', R: '#dc2626' });
    case 'combat_boots':
      return p([
        '.BBBB.....',
        '.BWWB.....',
        '.BBBB.....',
        '.BBBBBB...',
        '.BBBBBBBB.',
        '.BDDDDDDB.',
        '..BBBBBB..',
      ], { B: '#374151', W: '#6b7280', D: '#111827' });
    case 'survival_guide':
      return p([
        '.CCCCCCCC.',
        'CWWWWWWWWC',
        'CWYYWWYYWC',
        'CWWWWWWWWC',
        'CWYYYYYYWC',
        'CWWWWWWWWC',
        'CBBBBBBBBC',
        '.CCCCCCCC.',
      ], { C: '#1d4ed8', W: '#eff6ff', Y: '#facc15', B: '#1e3a8a' });
    case 'crit_scope':
      return p([
        '...RRRR...',
        '..R.WW.R..',
        '.R..RR..R.',
        'RWWRWWRWWR',
        'RWWRWWRWWR',
        '.R..RR..R.',
        '..R.WW.R..',
        '...RRRR...',
      ], { R: '#ef4444', W: '#fef2f2' });
  }
}

export class SpriteAtlas {
  private readonly players: Record<CharacterId, AnimatedSprite>;
  private readonly enemies: Record<EnemyTypeId, AnimatedSprite>;
  private readonly pickups: Record<PickupType, HTMLCanvasElement>;
  private readonly barrels: Record<'barrel' | 'crate', StaticSprite>;

  private readonly weaponIconUrls: Record<WeaponId, string>;
  private readonly passiveIconUrls: Record<PassiveId, string>;
  private readonly characterPortraitUrls: Record<CharacterId, string>;
  private readonly pickupIconUrls: Record<PickupType, string>;

  constructor() {
    this.players = {
      elena: buildAnim(...makeSurvivorFrames({
        hair: '#3f2314', hairHi: '#6b3e26',
        skin: '#f2c19d', skinSh: '#d49a73', eye: '#1e293b',
        headband: '#dc2626',
        torso: '#374151', torsoSh: '#1f2937', accent: '#991b1b',
        arms: '#4b5563', legs: '#1e293b', boots: '#111827', backpack: '#5c4033',
      })),
      marcus: buildAnim(...makeSurvivorFrames({
        hair: '#1f2937', hairHi: '#374151',
        skin: '#a16c49', skinSh: '#7c4d31', eye: '#0f172a',
        helmet: '#4d5d32', helmetHi: '#6b7e48',
        torso: '#4d5d32', torsoSh: '#364123', accent: '#334155',
        arms: '#3f4c29', legs: '#364123', boots: '#111827', backpack: '#1f2937',
      })),
      lin: buildAnim(...makeSurvivorFrames({
        hair: '#18181b', hairHi: '#3f3f46',
        skin: '#f5d0b5', skinSh: '#d8ad8e', eye: '#0f172a',
        mask: '#e2e8f0',
        torso: '#e2e8f0', torsoSh: '#cbd5e1', accent: '#06b6d4',
        arms: '#f1f5f9', legs: '#334155', boots: '#1e293b', backpack: '#0e7490',
      })),
      rico: buildAnim(...makeSurvivorFrames({
        hair: '#292524', hairHi: '#57534e',
        skin: '#d99c72', skinSh: '#b47b54', eye: '#0f172a',
        visor: '#38bdf8',
        torso: '#ea580c', torsoSh: '#c2410c', accent: '#1d4ed8',
        arms: '#2563eb', legs: '#1e40af', boots: '#1f2937', backpack: '#f59e0b',
      })),
      viktor: buildAnim(...makeSurvivorFrames({
        hair: '#334155', hairHi: '#64748b',
        skin: '#e0b89c', skinSh: '#be9174', eye: '#0f172a',
        helmet: '#1e3a8a', helmetHi: '#3b82f6',
        torso: '#1e293b', torsoSh: '#0f172a', accent: '#3b82f6',
        arms: '#334155', legs: '#1e293b', boots: '#0f172a', backpack: '#475569',
      })),
      kira: buildAnim(...makeSurvivorFrames({
        hair: '#312e81', hairHi: '#a855f7',
        skin: '#f5d0b5', skinSh: '#d8ad8e', eye: '#0f172a',
        visor: '#22d3ee',
        torso: '#1e1b4b', torsoSh: '#0f172a', accent: '#a855f7',
        arms: '#4c1d95', legs: '#1e1b4b', boots: '#09090b', backpack: '#22d3ee',
      })),
    };

    this.enemies = {
      walker: buildAnim(...makeWalkerFrames()),
      runner: buildAnim(...makeRunnerFrames()),
      brute: buildAnim(...makeBruteFrames()),
      spitter: buildAnim(...makeSpitterFrames()),
      bloater: buildAnim(...makeBloaterFrames()),
      hound: buildAnim(...makeHoundFrames()),
      stalker: buildAnim(...makeStalkerFrames()),
      necro: buildAnim(...makeNecroFrames()),
      butcher_boss: buildAnim(...makeButcherBossFrames(), '#09090b'),
      patient_zero: buildAnim(...makePatientZeroFrames(), '#09090b'),
    };

    const pickupTypes: PickupType[] = [
      'xp_small', 'xp_medium', 'xp_large', 'xp_mega',
      'scrap', 'medkit', 'magnet_vac', 'emp_bomb', 'cryo_grenade', 'chest',
    ];
    this.pickups = {} as Record<PickupType, HTMLCanvasElement>;
    this.pickupIconUrls = {} as Record<PickupType, string>;
    for (const type of pickupTypes) {
      const sprite = makePickup(type);
      this.pickups[type] = sprite;
      this.pickupIconUrls[type] = toIconUrl(sprite, 48);
    }

    this.barrels = {
      barrel: makeBarrel(),
      crate: makeCrate(),
    };

    const weaponIds: WeaponId[] = [
      'machete', 'pistol', 'knives', 'molotov', 'saws', 'chlorine', 'tesla', 'shotgun',
      'flamethrower', 'boomerang', 'turret', 'grenade',
      'bloodsaw', 'vector', 'needlestorm', 'napalm_hell', 'shredder_ring', 'bio_plague', 'emp_storm', 'shrapnel_cannon',
      'hellstorm_jet', 'vortex_glaive', 'railgun_drone', 'orbital_nuke',
    ];
    this.weaponIconUrls = {} as Record<WeaponId, string>;
    for (const id of weaponIds) {
      this.weaponIconUrls[id] = toIconUrl(makeWeaponIcon(id), 48);
    }

    const passiveIds: PassiveId[] = [
      'hollow_ammo', 'adrenaline', 'napalm_tank', 'double_mag', 'lithium_battery',
      'rifled_barrel', 'med_pouch', 'regen_serum', 'magnet', 'combat_boots', 'survival_guide',
      'crit_scope',
    ];
    this.passiveIconUrls = {} as Record<PassiveId, string>;
    for (const id of passiveIds) {
      this.passiveIconUrls[id] = toIconUrl(makePassiveIcon(id), 48);
    }

    const charIds: CharacterId[] = ['elena', 'marcus', 'lin', 'rico', 'viktor', 'kira'];
    this.characterPortraitUrls = {} as Record<CharacterId, string>;
    for (const id of charIds) {
      this.characterPortraitUrls[id] = toIconUrl(this.players[id].frames[0], 64);
    }
  }

  public getPlayerSprite(id: CharacterId, frame: 0 | 1, flash = false): HTMLCanvasElement {
    const entry = this.players[id];
    return flash ? entry.flashFrames[frame] : entry.frames[frame];
  }

  public getEnemySprite(type: EnemyTypeId, frame: 0 | 1, flash = false): HTMLCanvasElement {
    const entry = this.enemies[type];
    return flash ? entry.flashFrames[frame] : entry.frames[frame];
  }

  public getPickupSprite(type: PickupType): HTMLCanvasElement {
    return this.pickups[type];
  }

  public getBarrelSprite(variant: 'barrel' | 'crate', flash = false): HTMLCanvasElement {
    const entry = this.barrels[variant];
    return flash ? entry.flash : entry.sprite;
  }

  public getWeaponIconUrl(id: WeaponId): string {
    return this.weaponIconUrls[id];
  }

  public getPassiveIconUrl(id: PassiveId): string {
    return this.passiveIconUrls[id];
  }

  public getCharacterPortraitUrl(id: CharacterId): string {
    return this.characterPortraitUrls[id];
  }

  public getPickupIconUrl(type: PickupType): string {
    return this.pickupIconUrls[type];
  }
}
