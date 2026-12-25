// Procedural Ace Attorney-style pixel-art character portraits (48x48 upscaled crisp to 192x192 PNG).
// Cached lazily by speaker + emotion + mouthOpen state.

import type { StoryEmotion, StorySpeakerId } from '../game/types';

export interface PortraitProvider {
  getBustUrl(speaker: StorySpeakerId, emotion: StoryEmotion, mouthOpen: boolean): string;
}

const BASE = 48;
const OUT = 192;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawOutline(source: HTMLCanvasElement, color = '#090b10'): HTMLCanvasElement {
  const [out, ctx] = makeCanvas(source.width, source.height);
  const sCtx = source.getContext('2d')!;
  const img = sCtx.getImageData(0, 0, source.width, source.height);
  const d = img.data;
  const solid = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= source.width || y >= source.height) return false;
    return d[(y * source.width + x) * 4 + 3] > 30;
  };
  ctx.fillStyle = color;
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      if (solid(x, y)) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.drawImage(source, 0, 0);
  return out;
}

function drawFaceFeatures(
  ctx: CanvasRenderingContext2D,
  opts: {
    emotion: StoryEmotion;
    mouthOpen: boolean;
    eyeColor: string;
    browColor: string;
    mouthColor?: string;
    skinSh: string;
    eyeY?: number;
    mouthY?: number;
    smirkDefault?: boolean;
    glasses?: boolean;
  }
): void {
  const ey = opts.eyeY ?? 21;
  const my = opts.mouthY ?? 27;
  const mc = opts.mouthColor ?? '#450a0a';

  // Eyes by emotion
  if (opts.emotion === 'shock') {
    px(ctx, 17, ey - 1, 5, 4, '#ffffff');
    px(ctx, 26, ey - 1, 5, 4, '#ffffff');
    px(ctx, 19, ey, 2, 2, '#0f172a');
    px(ctx, 28, ey, 2, 2, '#0f172a');
  } else if (opts.emotion === 'alert') {
    px(ctx, 17, ey - 1, 5, 3, '#ffffff');
    px(ctx, 26, ey - 1, 5, 3, '#ffffff');
    px(ctx, 19, ey - 1, 2, 3, opts.eyeColor);
    px(ctx, 28, ey - 1, 2, 3, opts.eyeColor);
    px(ctx, 19, ey - 1, 1, 1, '#f8fafc');
    px(ctx, 28, ey - 1, 1, 1, '#f8fafc');
  } else {
    px(ctx, 17, ey, 5, 2, '#f8fafc');
    px(ctx, 26, ey, 5, 2, '#f8fafc');
    px(ctx, 19, ey, 2, 2, opts.eyeColor);
    px(ctx, 28, ey, 2, 2, opts.eyeColor);
    if (opts.emotion === 'angry') {
      // Narrowed upper eyelid
      px(ctx, 17, ey - 1, 5, 1, opts.skinSh);
      px(ctx, 26, ey - 1, 5, 1, opts.skinSh);
    }
  }

  // Eyebrows
  if (opts.emotion === 'angry') {
    px(ctx, 16, ey - 3, 3, 1, opts.browColor);
    px(ctx, 19, ey - 2, 4, 1, opts.browColor);
    px(ctx, 29, ey - 3, 3, 1, opts.browColor);
    px(ctx, 25, ey - 2, 4, 1, opts.browColor);
  } else if (opts.emotion === 'shock') {
    px(ctx, 17, ey - 5, 5, 1, opts.browColor);
    px(ctx, 26, ey - 5, 5, 1, opts.browColor);
  } else if (opts.emotion === 'alert') {
    px(ctx, 16, ey - 4, 5, 1, opts.browColor);
    px(ctx, 27, ey - 4, 5, 1, opts.browColor);
  } else if (opts.emotion === 'smirk' || opts.smirkDefault) {
    px(ctx, 17, ey - 2, 5, 1, opts.browColor);
    px(ctx, 26, ey - 4, 5, 1, opts.browColor);
  } else {
    px(ctx, 17, ey - 3, 5, 1, opts.browColor);
    px(ctx, 26, ey - 3, 5, 1, opts.browColor);
  }

  // Glasses overlay for Dr. Lin
  if (opts.glasses) {
    px(ctx, 15, ey - 2, 8, 1, '#0f172a');
    px(ctx, 15, ey + 2, 8, 1, '#0f172a');
    px(ctx, 15, ey - 1, 1, 3, '#0f172a');
    px(ctx, 22, ey - 1, 1, 3, '#0f172a');
    px(ctx, 23, ey, 2, 1, '#0f172a');
    px(ctx, 25, ey - 2, 8, 1, '#0f172a');
    px(ctx, 25, ey + 2, 8, 1, '#0f172a');
    px(ctx, 25, ey - 1, 1, 3, '#0f172a');
    px(ctx, 32, ey - 1, 1, 3, '#0f172a');
    // Cyan lens glint
    px(ctx, 16, ey - 1, 2, 1, 'rgba(56, 189, 248, 0.72)');
    px(ctx, 26, ey - 1, 2, 1, 'rgba(56, 189, 248, 0.72)');
  }

  // Nose shadow
  px(ctx, 23, ey + 2, 2, 3, opts.skinSh);

  // Mouth animation
  if (opts.mouthOpen) {
    if (opts.emotion === 'shock' || opts.emotion === 'angry') {
      px(ctx, 21, my - 1, 6, 4, mc);
      px(ctx, 22, my - 1, 4, 1, '#f8fafc'); // teeth
      px(ctx, 22, my + 2, 4, 1, '#dc2626'); // inner tongue hint
    } else {
      px(ctx, 21, my, 6, 3, mc);
      px(ctx, 22, my, 4, 1, '#f8fafc');
    }
  } else {
    if (opts.emotion === 'smirk' || opts.smirkDefault) {
      px(ctx, 21, my + 1, 4, 1, mc);
      px(ctx, 25, my, 3, 1, mc);
    } else if (opts.emotion === 'angry') {
      px(ctx, 21, my + 1, 6, 1, mc);
      px(ctx, 20, my + 2, 2, 1, mc);
      px(ctx, 26, my + 2, 2, 1, mc);
    } else if (opts.emotion === 'shock') {
      px(ctx, 22, my, 4, 2, mc);
    } else {
      px(ctx, 21, my + 1, 6, 1, mc);
    }
  }
}

function drawEmotionAccents(ctx: CanvasRenderingContext2D, emotion: StoryEmotion): void {
  if (emotion === 'angry') {
    // Comic tactical anger spark at top right of head
    px(ctx, 36, 9, 2, 4, '#ef4444');
    px(ctx, 34, 11, 6, 2, '#ef4444');
    px(ctx, 38, 8, 2, 2, '#facc15');
    px(ctx, 32, 8, 2, 2, '#facc15');
  } else if (emotion === 'alert') {
    // Sharp amber exclamation mark
    px(ctx, 38, 6, 3, 7, '#f59e0b');
    px(ctx, 39, 7, 1, 5, '#fef08a');
    px(ctx, 38, 15, 3, 3, '#f59e0b');
  } else if (emotion === 'shock') {
    // Cyan sweat drops
    px(ctx, 35, 16, 2, 4, '#38bdf8');
    px(ctx, 35, 17, 1, 1, '#e0f2fe');
    px(ctx, 11, 18, 2, 3, '#38bdf8');
  } else if (emotion === 'radio') {
    // Subtle cyan scanlines & radio indicator dot
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    for (let y = 0; y < BASE; y += 2) {
      ctx.fillRect(0, y, BASE, 1);
    }
    px(ctx, 38, 7, 4, 4, '#22c55e');
    px(ctx, 39, 8, 2, 2, '#dcfce7');
  }
}

function drawElena(emotion: StoryEmotion, mouthOpen: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(BASE, BASE);
  // Machete hilt peeking behind right shoulder
  px(ctx, 35, 19, 3, 12, '#cbd5e1');
  px(ctx, 36, 20, 1, 10, '#f8fafc');
  px(ctx, 34, 29, 5, 2, '#475569');
  // Ponytail flowing left
  px(ctx, 9, 13, 6, 12, '#3b1f14');
  px(ctx, 7, 18, 4, 10, '#2c150c');
  px(ctx, 10, 14, 2, 6, '#5c3322');
  // Shoulders & tactical charcoal vest
  px(ctx, 9, 34, 30, 14, '#1f2937');
  px(ctx, 12, 32, 24, 16, '#374151');
  px(ctx, 15, 34, 18, 14, '#27303d');
  // Ammo chest strap
  px(ctx, 13, 33, 5, 15, '#7f1d1d');
  px(ctx, 14, 37, 3, 3, '#f59e0b');
  px(ctx, 14, 42, 3, 3, '#f59e0b');
  // Collar & neck
  px(ctx, 20, 29, 8, 6, '#d49a73');
  px(ctx, 20, 29, 8, 2, '#b87f5b');
  // Hair base
  px(ctx, 13, 10, 22, 16, '#3b1f14');
  px(ctx, 14, 9, 19, 4, '#5c3322');
  // Face
  px(ctx, 15, 15, 18, 15, '#f2c19d');
  px(ctx, 16, 28, 16, 2, '#d49a73');
  // Subtle jawline scar
  px(ctx, 28, 24, 3, 1, '#c27b5e');
  px(ctx, 29, 25, 2, 1, '#c27b5e');
  // Bright red bandana + trailing knot tails
  px(ctx, 12, 13, 24, 4, '#dc2626');
  px(ctx, 14, 13, 14, 2, '#ef4444');
  px(ctx, 13, 16, 22, 1, '#991b1b');
  px(ctx, 6, 14, 6, 3, '#dc2626');
  px(ctx, 4, 16, 4, 3, '#b91c1c');
  // Bangs framing forehead
  px(ctx, 15, 16, 3, 3, '#3b1f14');
  px(ctx, 30, 16, 3, 4, '#3b1f14');

  drawFaceFeatures(ctx, {
    emotion,
    mouthOpen,
    eyeColor: '#451a03',
    browColor: '#2c150c',
    skinSh: '#d49a73',
  });
  const outlined = drawOutline(c);
  const oCtx = outlined.getContext('2d')!;
  drawEmotionAccents(oCtx, emotion);
  return outlined;
}

function drawMarcus(emotion: StoryEmotion, mouthOpen: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(BASE, BASE);
  // Broad SWAT armored shoulders
  px(ctx, 6, 33, 36, 15, '#2b341d');
  px(ctx, 9, 31, 30, 17, '#3f4c29');
  px(ctx, 13, 34, 22, 14, '#334155'); // plate carrier
  px(ctx, 15, 36, 18, 4, '#475569');
  // Shoulder radio mic
  px(ctx, 11, 32, 4, 6, '#1f2937');
  px(ctx, 12, 33, 2, 1, '#ef4444');
  // Thick neck
  px(ctx, 19, 29, 10, 6, '#7c4d31');
  // Square jaw face
  px(ctx, 14, 15, 20, 15, '#a16c49');
  px(ctx, 15, 26, 18, 4, '#5e3c28'); // stubble jaw
  // Heavy olive SWAT helmet
  px(ctx, 11, 6, 26, 11, '#4d5d32');
  px(ctx, 13, 6, 16, 4, '#6b7e48');
  px(ctx, 10, 15, 28, 3, '#364123');
  // Tactical goggles on helmet with cyan visor glint
  px(ctx, 14, 10, 20, 5, '#1e293b');
  px(ctx, 15, 11, 8, 3, '#0e7490');
  px(ctx, 25, 11, 8, 3, '#0e7490');
  px(ctx, 16, 11, 3, 1, '#38bdf8');
  px(ctx, 26, 11, 3, 1, '#38bdf8');

  drawFaceFeatures(ctx, {
    emotion,
    mouthOpen,
    eyeColor: '#0f172a',
    browColor: '#1f2937',
    skinSh: '#7c4d31',
    mouthColor: '#3b1510',
    eyeY: 21,
    mouthY: 27,
  });
  const outlined = drawOutline(c);
  drawEmotionAccents(outlined.getContext('2d')!, emotion);
  return outlined;
}

function drawLin(emotion: StoryEmotion, mouthOpen: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(BASE, BASE);
  // Crisp white lab coat shoulders
  px(ctx, 9, 34, 30, 14, '#cbd5e1');
  px(ctx, 12, 32, 24, 16, '#f1f5f9');
  // Teal scrub shirt V-neck
  px(ctx, 20, 32, 8, 16, '#0e7490');
  px(ctx, 21, 34, 6, 14, '#06b6d4');
  // Biohazard badge on coat lapel
  px(ctx, 29, 38, 5, 5, '#84cc16');
  px(ctx, 30, 39, 3, 3, '#0c0e12');
  px(ctx, 31, 40, 1, 1, '#bef264');
  // Neck & surgical mask pulled down around neck
  px(ctx, 20, 29, 8, 5, '#d8ad8e');
  px(ctx, 17, 30, 14, 4, '#e2e8f0');
  px(ctx, 18, 31, 12, 2, '#93c5fd');
  // Dark bob haircut
  px(ctx, 12, 9, 24, 21, '#18181b');
  px(ctx, 14, 8, 16, 4, '#3f3f46');
  // Face
  px(ctx, 15, 14, 18, 15, '#f5d0b5');
  px(ctx, 16, 27, 16, 2, '#d8ad8e');
  // Side bob hair locks
  px(ctx, 13, 14, 3, 15, '#18181b');
  px(ctx, 32, 14, 3, 15, '#18181b');
  // Bangs
  px(ctx, 15, 13, 10, 3, '#18181b');
  px(ctx, 27, 13, 6, 3, '#27272a');

  drawFaceFeatures(ctx, {
    emotion,
    mouthOpen,
    eyeColor: '#0f172a',
    browColor: '#18181b',
    skinSh: '#d8ad8e',
    eyeY: 20,
    mouthY: 26,
    glasses: true,
  });
  const outlined = drawOutline(c);
  drawEmotionAccents(outlined.getContext('2d')!, emotion);
  return outlined;
}

function drawRico(emotion: StoryEmotion, mouthOpen: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(BASE, BASE);
  // Orange/navy mechanic jumpsuit shoulders
  px(ctx, 8, 33, 32, 15, '#1e3a8a');
  px(ctx, 11, 32, 26, 16, '#ea580c');
  px(ctx, 19, 32, 10, 16, '#1d4ed8');
  px(ctx, 22, 34, 4, 14, '#fbbf24'); // zipper stripe
  // Neck
  px(ctx, 20, 29, 8, 6, '#b47b54');
  // Spiky dark hair
  px(ctx, 13, 9, 22, 9, '#292524');
  px(ctx, 11, 7, 5, 5, '#44403c');
  px(ctx, 19, 5, 6, 5, '#292524');
  px(ctx, 28, 6, 6, 6, '#44403c');
  // Face
  px(ctx, 15, 15, 18, 15, '#d99c72');
  px(ctx, 16, 28, 16, 2, '#b47b54');
  // Amber welding goggles on brow
  px(ctx, 12, 11, 24, 6, '#334155');
  px(ctx, 14, 12, 9, 4, '#f59e0b');
  px(ctx, 25, 12, 9, 4, '#f59e0b');
  px(ctx, 15, 12, 3, 2, '#fef08a');
  px(ctx, 26, 12, 3, 2, '#fef08a');

  drawFaceFeatures(ctx, {
    emotion,
    mouthOpen,
    eyeColor: '#292524',
    browColor: '#1c1917',
    skinSh: '#b47b54',
    smirkDefault: emotion === 'neutral',
  });
  const outlined = drawOutline(c);
  drawEmotionAccents(outlined.getContext('2d')!, emotion);
  return outlined;
}

function drawCommand(emotion: StoryEmotion, mouthOpen: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(BASE, BASE);
  // Dark military CRT casing
  px(ctx, 4, 6, 40, 36, '#1f2937');
  px(ctx, 6, 8, 36, 32, '#052e16');
  px(ctx, 7, 9, 34, 30, '#071f14');
  // Glowing signal LEDs on bezel
  px(ctx, 8, 40, 3, 2, '#84cc16');
  px(ctx, 13, 40, 3, 2, emotion === 'alert' || emotion === 'angry' ? '#ef4444' : '#f59e0b');
  px(ctx, 34, 40, 6, 2, '#334155');

  // Shadowed tactical operator helmet + headset inside CRT
  px(ctx, 15, 13, 18, 13, '#14532d');
  px(ctx, 13, 17, 22, 6, '#166534');
  px(ctx, 14, 24, 20, 10, '#14532d');
  px(ctx, 17, 19, 5, 2, emotion === 'alert' ? '#facc15' : '#84cc16');
  px(ctx, 26, 19, 5, 2, emotion === 'alert' ? '#facc15' : '#84cc16');
  // Headset mic boom
  px(ctx, 12, 20, 2, 7, '#4ade80');
  px(ctx, 14, 26, 8, 2, '#84cc16');
  px(ctx, 21, 25, 3, 3, '#bbf7d0');

  // Animated green audio waveform bars
  const heights = mouthOpen ? [4, 8, 11, 6, 12, 7, 10, 5, 8, 4] : [2, 3, 2, 4, 3, 2, 3, 2, 4, 2];
  heights.forEach((h, i) => {
    const x = 9 + i * 3;
    const barColor = emotion === 'angry' || emotion === 'shock' ? '#f59e0b' : '#84cc16';
    px(ctx, x, 37 - h, 2, h, barColor);
  });

  // Phosphor CRT scanlines
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  for (let y = 8; y < 40; y += 2) {
    ctx.fillRect(6, y, 36, 1);
  }
  const outlined = drawOutline(c, '#030712');
  drawEmotionAccents(outlined.getContext('2d')!, emotion === 'neutral' ? 'radio' : emotion);
  return outlined;
}

function drawPatientZero(emotion: StoryEmotion, mouthOpen: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(BASE, BASE);
  // Floating dark-crimson/toxic spores
  px(ctx, 5, 11, 2, 2, '#ef4444');
  px(ctx, 41, 14, 2, 2, '#f97316');
  px(ctx, 8, 27, 2, 2, '#84cc16');
  px(ctx, 39, 25, 2, 2, '#ef4444');
  // Massive mutated bone-spiked shoulders
  px(ctx, 6, 26, 36, 22, '#450a0a');
  px(ctx, 9, 24, 30, 24, '#7f1d1d');
  // Dorsal bone spikes
  px(ctx, 7, 12, 4, 14, '#e7e5e4');
  px(ctx, 11, 7, 4, 17, '#f5f5f4');
  px(ctx, 33, 7, 4, 17, '#f5f5f4');
  px(ctx, 37, 12, 4, 14, '#e7e5e4');
  // Mutated glowing bio-core ribcage
  px(ctx, 15, 34, 18, 2, '#d6d3d1');
  px(ctx, 16, 38, 16, 2, '#d6d3d1');
  px(ctx, 21, 33, 6, 9, '#f43f5e');
  px(ctx, 22, 35, 4, 5, mouthOpen ? '#fef08a' : '#fb7185');
  // Armored bone-crested skull head
  px(ctx, 14, 11, 20, 17, '#991b1b');
  px(ctx, 15, 9, 18, 5, '#f5f5f4'); // crown plate
  px(ctx, 19, 6, 10, 4, '#e7e5e4');
  // Blazing glowing toxic-red eyes
  const eyeH = emotion === 'angry' || emotion === 'shock' ? 4 : 3;
  px(ctx, 16, 17, 6, eyeH, '#fef08a');
  px(ctx, 26, 17, 6, eyeH, '#fef08a');
  px(ctx, 17, 18, 4, eyeH - 1, '#dc2626');
  px(ctx, 27, 18, 4, eyeH - 1, '#dc2626');
  px(ctx, 18, 18, 2, 1, '#ffffff');
  px(ctx, 28, 18, 2, 1, '#ffffff');
  // Jagged bone jaw / screaming maw
  if (mouthOpen) {
    px(ctx, 16, 23, 16, 6, '#1c0404');
    for (let tx = 17; tx < 31; tx += 3) {
      px(ctx, tx, 23, 2, 2, '#f5f5f4');
      px(ctx, tx, 27, 2, 2, '#f5f5f4');
    }
    px(ctx, 20, 25, 8, 2, '#ef4444');
  } else {
    px(ctx, 17, 24, 14, 3, '#e7e5e4');
    px(ctx, 19, 25, 2, 2, '#450a0a');
    px(ctx, 23, 25, 2, 2, '#450a0a');
    px(ctx, 27, 25, 2, 2, '#450a0a');
  }

  const outlined = drawOutline(c, '#0a0202');
  drawEmotionAccents(outlined.getContext('2d')!, emotion);
  return outlined;
}

function drawViktor(emotion: StoryEmotion, mouthOpen: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(BASE, BASE);
  // Heavy navy riot shield rim behind shoulder
  px(ctx, 4, 24, 9, 24, '#1e3a8a');
  px(ctx, 5, 25, 7, 22, '#3b82f6');
  px(ctx, 6, 30, 5, 6, '#93c5fd');
  // Broad dark-navy armored shoulders
  px(ctx, 7, 33, 34, 15, '#0f172a');
  px(ctx, 10, 31, 28, 17, '#1e293b');
  px(ctx, 13, 34, 22, 14, '#1e3a8a');
  px(ctx, 15, 36, 18, 4, '#3b82f6');
  px(ctx, 20, 41, 8, 2, '#facc15'); // captain bar
  // Thick neck
  px(ctx, 19, 29, 10, 6, '#be9174');
  // Weathered jaw + heavy beard stubble
  px(ctx, 14, 15, 20, 15, '#e0b89c');
  px(ctx, 14, 25, 20, 5, '#475569');
  px(ctx, 15, 26, 18, 3, '#334155');
  // Heavy navy riot helmet + blue trim
  px(ctx, 10, 6, 28, 12, '#0f172a');
  px(ctx, 12, 7, 24, 5, '#1e3a8a');
  px(ctx, 14, 8, 14, 2, '#3b82f6');
  px(ctx, 10, 15, 28, 2, '#64748b'); // visor rim

  drawFaceFeatures(ctx, {
    emotion,
    mouthOpen,
    eyeColor: '#1e3a8a',
    browColor: '#334155',
    skinSh: '#be9174',
    mouthColor: '#1e293b',
  });
  const outlined = drawOutline(c);
  drawEmotionAccents(outlined.getContext('2d')!, emotion);
  return outlined;
}

function drawKira(emotion: StoryEmotion, mouthOpen: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(BASE, BASE);
  // Cyberpunk obsidian/violet hood silhouette
  px(ctx, 9, 8, 30, 28, '#1e1b4b');
  px(ctx, 11, 6, 26, 10, '#312e81');
  px(ctx, 12, 7, 16, 3, '#6d28d9');
  // Violet scarf + glowing cyan trim
  px(ctx, 9, 32, 30, 16, '#0f172a');
  px(ctx, 12, 30, 24, 10, '#6d28d9');
  px(ctx, 14, 31, 20, 2, '#a855f7');
  px(ctx, 15, 39, 18, 9, '#1e1b4b');
  px(ctx, 21, 39, 6, 9, '#22d3ee'); // core glow strip
  // Sharp face
  px(ctx, 15, 14, 18, 16, '#f5d0b5');
  px(ctx, 16, 28, 16, 2, '#d8ad8e');
  // Dark asymmetrical cyberpunk bangs
  px(ctx, 14, 12, 20, 4, '#1e1b4b');
  px(ctx, 14, 15, 4, 8, '#312e81');
  px(ctx, 30, 15, 4, 6, '#312e81');
  // Glowing cyan cyber visor strip across eyes
  px(ctx, 15, 19, 18, 4, '#0f172a');
  px(ctx, 16, 20, 7, 2, '#22d3ee');
  px(ctx, 25, 20, 7, 2, '#22d3ee');
  px(ctx, 17, 20, 3, 1, '#ecfeff');
  px(ctx, 26, 20, 3, 1, '#ecfeff');

  drawFaceFeatures(ctx, {
    emotion,
    mouthOpen,
    eyeColor: '#22d3ee',
    browColor: '#4c1d95',
    skinSh: '#d8ad8e',
    smirkDefault: emotion === 'neutral',
  });
  // Re-glaze subtle visor glint over eyes
  px(ctx, 15, 19, 18, 1, 'rgba(34, 211, 238, 0.55)');
  const outlined = drawOutline(c);
  drawEmotionAccents(outlined.getContext('2d')!, emotion);
  return outlined;
}

export class PortraitAtlas implements PortraitProvider {
  private readonly cache = new Map<string, string>();

  public getBustUrl(speaker: StorySpeakerId, emotion: StoryEmotion, mouthOpen: boolean): string {
    const key = `${speaker}:${emotion}:${mouthOpen ? 1 : 0}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    let sprite: HTMLCanvasElement;
    switch (speaker) {
      case 'elena':
        sprite = drawElena(emotion, mouthOpen);
        break;
      case 'marcus':
        sprite = drawMarcus(emotion, mouthOpen);
        break;
      case 'lin':
        sprite = drawLin(emotion, mouthOpen);
        break;
      case 'rico':
        sprite = drawRico(emotion, mouthOpen);
        break;
      case 'viktor':
        sprite = drawViktor(emotion, mouthOpen);
        break;
      case 'kira':
        sprite = drawKira(emotion, mouthOpen);
        break;
      case 'command':
        sprite = drawCommand(emotion, mouthOpen);
        break;
      case 'patient_zero':
        sprite = drawPatientZero(emotion, mouthOpen);
        break;
    }

    const [out, oCtx] = makeCanvas(OUT, OUT);
    oCtx.imageSmoothingEnabled = false;
    oCtx.drawImage(sprite, 0, 0, OUT, OUT);
    const url = out.toDataURL('image/png');
    this.cache.set(key, url);
    return url;
  }
}
