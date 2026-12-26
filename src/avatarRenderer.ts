import Phaser from 'phaser';
import type { AvatarColorPart, AvatarColors, FacingDir } from './types';

// Logical pixel grid for the avatar (drawn at 2x crisp pixel scale -> 64x112 texture)
const GRID_W = 32;
const GRID_H = 56;
const PIXEL_SCALE = 2;

export const AVATAR_TEX_W = GRID_W * PIXEL_SCALE;
export const AVATAR_TEX_H = GRID_H * PIXEL_SCALE;

// Reference-matched palette
const C = {
  outline: '#16171a',
  hairDark: '#27292e',
  hairMid: '#3b3d44',
  hairLight: '#545760',
  skin: '#f0d992',
  skinShade: '#d5bc73',
  skinDark: '#b29852',
  eye: '#1a1b1e',
  scarfLight: '#e3e5ea',
  scarfMid: '#c8c8c8',
  scarfDark: '#9d9fa6',
  scarfFold: '#7d8088',
  shirtDark: '#3b3d42',
  shirtMid: '#52555d',
  shirtWhite: '#eceef2',
  shirtWhiteShade: '#cfd2d8',
  pantsDark: '#2e3036',
  pantsMid: '#43464f',
  shoeLight: '#f0f1f4',
  shoeMid: '#c8cacf',
  shoeDark: '#7a7d85',
} as const;

class PixelCanvas {
  private grid: (string | null)[][];

  constructor(private readonly w: number, private readonly h: number) {
    this.grid = Array.from({ length: h }, () => Array<string | null>(w).fill(null));
  }

  public set(x: number, y: number, color: string): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix >= 0 && ix < this.w && iy >= 0 && iy < this.h) {
      this.grid[iy][ix] = color;
    }
  }

  public rect(x: number, y: number, w: number, h: number, color: string): void {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.set(x0 + dx, y0 + dy, color);
      }
    }
  }

  public applyOutline(outlineColor: string): void {
    const toOutline: [number, number][] = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.grid[y][x] !== null) continue;
        for (const [dx, dy] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < this.w && ny >= 0 && ny < this.h && this.grid[ny][nx] !== null) {
            toOutline.push([x, y]);
            break;
          }
        }
      }
    }
    for (const [x, y] of toOutline) {
      this.grid[y][x] = outlineColor;
    }
  }

  public mirrorX(): PixelCanvas {
    const out = new PixelCanvas(this.w, this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        out.grid[y][this.w - 1 - x] = this.grid[y][x];
      }
    }
    return out;
  }

  public renderToContext(ctx: CanvasRenderingContext2D, scale: number, drawShadow: boolean): void {
    ctx.clearRect(0, 0, this.w * scale, this.h * scale);

    if (drawShadow) {
      // Crisp isometric oval shadow under feet
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fillRect(9 * scale, 48 * scale, 14 * scale, 4 * scale);
      ctx.fillRect(11 * scale, 47 * scale, 10 * scale, 6 * scale);
    }

    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const col = this.grid[y][x];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
  }
}

type CanonicalPose = 'se' | 's' | 'e' | 'ne' | 'n';

function drawCanonicalAvatar(pose: CanonicalPose, frame: number): PixelCanvas {
  const p = new PixelCanvas(GRID_W, GRID_H);

  // Subtle walk bob & leg stride offsets
  const bob = frame === 1 || frame === 3 ? -1 : 0;
  const strideA = frame === 1 ? -2 : frame === 3 ? 2 : 0;
  const strideB = -strideA;
  const footLiftA = frame === 1 ? -1 : 0;
  const footLiftB = frame === 3 ? -1 : 0;

  const isBack = pose === 'ne' || pose === 'n';
  const isSide = pose === 'e';
  const isFrontCenter = pose === 's';
  const isBackCenter = pose === 'n';

  // --- 1. Trailing grey scarf tail behind body (visible in SE, E, S) ---
  if (pose === 'se' || pose === 'e') {
    const sway = frame === 1 ? -1 : frame === 3 ? 1 : 0;
    // Scarf drapes down behind the left shoulder down to knees
    p.rect(9 + sway, 22 + bob, 3, 18, C.scarfMid);
    p.rect(10 + sway, 23 + bob, 1, 16, C.scarfLight);
    p.rect(9 + sway, 37 + bob, 2, 4, C.scarfDark);
    // Curved tip near bottom-left
    p.rect(7 + sway, 40 + bob, 4, 2, C.scarfMid);
    p.rect(8 + sway, 40 + bob, 2, 1, C.scarfLight);
  } else if (isFrontCenter) {
    // Tiny peeks of scarf tail behind shoulders
    p.rect(10, 25 + bob, 2, 10, C.scarfDark);
    p.rect(20, 25 + bob, 2, 10, C.scarfDark);
  }

  // --- 2. Legs & Sneakers ---
  if (isSide) {
    // Back leg
    p.rect(14 + strideB, 36 + bob, 4, 10, C.pantsDark);
    p.rect(13 + strideB, 46 + footLiftB, 6, 3, C.shoeMid);
    p.rect(15 + strideB, 47 + footLiftB, 4, 1, C.shoeLight);
    p.rect(13 + strideB, 48 + footLiftB, 6, 1, C.shoeDark);
    // Front leg
    p.rect(15 + strideA, 36 + bob, 4, 10, C.pantsMid);
    p.rect(14 + strideA, 46 + footLiftA, 7, 3, C.shoeMid);
    p.rect(16 + strideA, 47 + footLiftA, 5, 1, C.shoeLight);
    p.rect(14 + strideA, 48 + footLiftA, 7, 1, C.shoeDark);
  } else if (isFrontCenter || isBackCenter) {
    // Left leg
    p.rect(12, 36 + bob + footLiftA, 4, 10, C.pantsMid);
    p.rect(12, 36 + bob + footLiftA, 1, 10, C.pantsDark);
    p.rect(11, 46 + footLiftA, 5, 3, C.shoeMid);
    p.rect(12, 46 + footLiftA, 3, 2, C.shoeLight);
    p.rect(11, 48 + footLiftA, 5, 1, C.shoeDark);
    // Right leg
    p.rect(16, 36 + bob + footLiftB, 4, 10, C.pantsMid);
    p.rect(19, 36 + bob + footLiftB, 1, 10, C.pantsDark);
    p.rect(16, 46 + footLiftB, 5, 3, C.shoeMid);
    p.rect(17, 46 + footLiftB, 3, 2, C.shoeLight);
    p.rect(16, 48 + footLiftB, 5, 1, C.shoeDark);
  } else {
    // 3/4 view (SE or NE): isometric staggered legs
    // Left/back leg
    p.rect(12 + Math.round(strideB * 0.5), 36 + bob + footLiftB, 4, 10, C.pantsDark);
    p.rect(12 + Math.round(strideB * 0.5), 46 + footLiftB, 5, 3, C.shoeMid);
    p.rect(13 + Math.round(strideB * 0.5), 46 + footLiftB, 3, 1, C.shoeLight);
    p.rect(12 + Math.round(strideB * 0.5), 48 + footLiftB, 5, 1, C.shoeDark);
    // Right/front leg
    p.rect(16 + Math.round(strideA * 0.5), 37 + bob + footLiftA, 4, 10, C.pantsMid);
    p.rect(17 + Math.round(strideA * 0.5), 37 + bob + footLiftA, 1, 9, C.pantsDark);
    p.rect(16 + Math.round(strideA * 0.5), 47 + footLiftA, 6, 3, C.shoeMid);
    p.rect(18 + Math.round(strideA * 0.5), 47 + footLiftA, 4, 1, C.shoeLight);
    p.rect(16 + Math.round(strideA * 0.5), 49 + footLiftA, 6, 1, C.shoeDark);
  }

  // --- 3. Torso (Dark charcoal + white front panel streetwear vest/shirt) ---
  if (isSide) {
    p.rect(12, 23 + bob, 8, 14, C.shirtDark);
    p.rect(17, 24 + bob, 3, 12, C.shirtWhite);
    p.rect(17, 34 + bob, 3, 2, C.shirtWhiteShade);
  } else if (isBack) {
    p.rect(11, 23 + bob, 10, 14, C.shirtDark);
    p.rect(12, 24 + bob, 8, 12, C.shirtMid);
  } else if (isFrontCenter) {
    p.rect(11, 23 + bob, 10, 14, C.shirtDark);
    p.rect(13, 24 + bob, 6, 12, C.shirtWhite);
    p.rect(13, 34 + bob, 6, 2, C.shirtWhiteShade);
    p.rect(15, 24 + bob, 2, 12, C.shirtDark); // center vest seam
  } else {
    // SE hero pose (matches reference: dark left side, bright white right front panel)
    p.rect(11, 23 + bob, 10, 14, C.shirtDark);
    p.rect(12, 25 + bob, 4, 11, C.shirtMid);
    p.rect(16, 24 + bob, 5, 12, C.shirtWhite);
    p.rect(16, 34 + bob, 5, 2, C.shirtWhiteShade);
    p.rect(16, 24 + bob, 1, 12, C.outline); // crisp center jacket seam
  }

  // --- 4. Arms ---
  const armSwing = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  if (isSide) {
    p.rect(14 + armSwing, 25 + bob, 3, 10, C.skin);
    p.rect(14 + armSwing, 33 + bob, 3, 2, C.skinShade);
  } else if (isFrontCenter || isBackCenter) {
    p.rect(9, 25 + bob + armSwing, 2, 10, C.skin);
    p.rect(21, 25 + bob - armSwing, 2, 10, C.skinShade);
  } else if (pose === 'se') {
    // Near arm on left side of sprite (bare skin arm hanging down)
    p.rect(10, 25 + bob + armSwing, 3, 11, C.skin);
    p.rect(10, 25 + bob + armSwing, 1, 11, C.skinShade);
    // Far arm edge peeking on right
    p.rect(21, 25 + bob - armSwing, 2, 9, C.skinShade);
  } else {
    // NE back-3/4 arms
    p.rect(10, 25 + bob - armSwing, 2, 10, C.skinShade);
    p.rect(20, 25 + bob + armSwing, 3, 10, C.skin);
  }

  // --- 5. High-Collared Grey Scarf ---
  if (isBack) {
    // Full scarf collar + long trailing grey scarf draping down the back!
    p.rect(10, 19 + bob, 12, 5, C.scarfMid);
    p.rect(11, 19 + bob, 10, 2, C.scarfLight);
    p.rect(10, 22 + bob, 12, 1, C.scarfFold);
    // Long back drape
    const drapeX = isBackCenter ? 13 : 12;
    p.rect(drapeX, 24 + bob, 6, 17, C.scarfMid);
    p.rect(drapeX + 1, 24 + bob, 3, 15, C.scarfLight);
    p.rect(drapeX, 39 + bob, 6, 2, C.scarfDark);
  } else {
    // Thick chunky scarf wrapped high around neck
    p.rect(10, 19 + bob, 12, 5, C.scarfMid);
    p.rect(11, 19 + bob, 10, 2, C.scarfLight);
    p.rect(11, 21 + bob, 10, 1, C.scarfFold);
    p.rect(11, 23 + bob, 10, 1, C.scarfDark);
  }

  // --- 6. Head & Face (rounded pixel-art head matching reference) ---
  p.rect(11, 8 + bob, 11, 10, C.skin);
  p.rect(12, 18 + bob, 9, 1, C.skinShade);
  if (!isBack) {
    if (pose === 'se') {
      p.rect(11, 10 + bob, 2, 8, C.skinShade);
      // Eyes looking down-right
      p.set(16, 13 + bob, C.eye);
      p.set(16, 14 + bob, C.eye);
      p.set(20, 13 + bob, C.eye);
      p.set(20, 14 + bob, C.eye);
      // Eyebrows
      p.rect(15, 11 + bob, 2, 1, C.hairDark);
      p.rect(19, 11 + bob, 2, 1, C.hairDark);
      // Subtle nose & mouth
      p.set(18, 15 + bob, C.skinDark);
      p.rect(17, 17 + bob, 2, 1, C.skinDark);
    } else if (isFrontCenter) {
      p.rect(11, 10 + bob, 1, 8, C.skinShade);
      p.rect(21, 10 + bob, 1, 8, C.skinShade);
      p.set(14, 13 + bob, C.eye);
      p.set(14, 14 + bob, C.eye);
      p.set(18, 13 + bob, C.eye);
      p.set(18, 14 + bob, C.eye);
      p.rect(13, 11 + bob, 2, 1, C.hairDark);
      p.rect(18, 11 + bob, 2, 1, C.hairDark);
      p.rect(15, 17 + bob, 3, 1, C.skinDark);
    } else if (isSide) {
      p.rect(11, 10 + bob, 3, 8, C.skinShade);
      p.set(19, 13 + bob, C.eye);
      p.set(19, 14 + bob, C.eye);
      p.rect(18, 11 + bob, 2, 1, C.hairDark);
      p.set(21, 15 + bob, C.skinDark);
      p.set(19, 17 + bob, C.skinDark);
    }
  }

  // --- 7. Spiky Dark Hair (tapered retro spikes matching reference) ---
  if (isBack) {
    // Full back of head covered in spiky charcoal hair
    p.rect(10, 6 + bob, 12, 12, C.hairMid);
    p.rect(11, 6 + bob, 10, 4, C.hairLight);
    p.rect(10, 14 + bob, 12, 4, C.hairDark);
    // Tapered spikes along top
    p.rect(10, 5 + bob, 2, 2, C.hairMid);
    p.rect(14, 4 + bob, 4, 2, C.hairLight);
    p.rect(20, 5 + bob, 2, 2, C.hairMid);
  } else {
    // Rounded crown
    p.rect(10, 6 + bob, 12, 4, C.hairMid);
    p.rect(12, 6 + bob, 8, 2, C.hairLight);
    // Tapered spiky tufts matching reference image
    p.rect(9, 5 + bob, 2, 2, C.hairDark);
    p.rect(13, 5 + bob, 4, 1, C.hairMid);
    p.rect(19, 4 + bob, 3, 2, C.hairMid);
    p.set(21, 3 + bob, C.hairLight);
    // Sideburns / back hair
    if (pose === 'se' || isSide) {
      p.rect(10, 9 + bob, 3, 7, C.hairDark);
      p.rect(12, 10 + bob, 1, 4, C.hairMid);
    } else {
      p.rect(10, 9 + bob, 2, 5, C.hairDark);
      p.rect(21, 9 + bob, 2, 5, C.hairDark);
    }
  }

  p.applyOutline(C.outline);
  return p;
}

function shiftHexShade(hex: string, factor: number): string {
  const [r, g, b] = parseHexRgb(hex);
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const nr = clampByte(r * factor);
  const ng = clampByte(g * factor);
  const nb = clampByte(b * factor);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

function drawPortrait(colors?: AvatarColors): PixelCanvas {
  const p = new PixelCanvas(18, 18);
  const hairBase = colors ? sanitizeHexColor(colors.hair, DEFAULT_AVATAR_COLORS.hair) : C.hairMid;
  const hairDark = colors ? shiftHexShade(hairBase, 0.72) : C.hairDark;
  const hairMid = colors ? hairBase : C.hairMid;
  const hairLight = colors ? shiftHexShade(hairBase, 1.24) : C.hairLight;
  const scarfBase = colors ? sanitizeHexColor(colors.scarf, DEFAULT_AVATAR_COLORS.scarf) : C.scarfMid;
  const scarfMid = colors ? scarfBase : C.scarfMid;
  const scarfLight = colors ? shiftHexShade(scarfBase, 1.15) : C.scarfLight;

  // Subtle rounded-head portrait matching the chat bubble icon in reference
  p.rect(4, 6, 10, 10, C.skin);
  p.rect(4, 7, 2, 8, C.skinShade);
  // Eyes
  p.set(9, 10, C.eye);
  p.set(9, 11, C.eye);
  p.set(12, 10, C.eye);
  p.set(12, 11, C.eye);
  // Brows & mouth
  p.rect(8, 9, 2, 1, hairDark);
  p.rect(12, 9, 2, 1, hairDark);
  p.rect(10, 13, 2, 1, C.skinDark);
  // Hair
  p.rect(3, 3, 11, 4, hairMid);
  p.rect(5, 3, 7, 2, hairLight);
  p.rect(3, 2, 3, 2, hairDark);
  p.rect(11, 2, 3, 2, hairMid);
  p.rect(3, 6, 3, 6, hairDark);
  // Tiny scarf collar peek at bottom
  p.rect(4, 15, 10, 2, scarfMid);
  p.rect(5, 15, 8, 1, scarfLight);
  p.applyOutline(C.outline);
  return p;
}

function drawPropTexture(scene: Phaser.Scene, key: string, kind: 'table' | 'plant' | 'lamp'): void {
  if (scene.textures.exists(key)) return;
  const w = 64;
  const h = 76;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.context;
  ctx.clearRect(0, 0, w, h);

  if (kind === 'table') {
    // Minimalist retro isometric grey/wood low loft coffee table
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.moveTo(32, 46);
    ctx.lineTo(58, 59);
    ctx.lineTo(32, 72);
    ctx.lineTo(6, 59);
    ctx.closePath();
    ctx.fill();

    // 4 legs
    ctx.fillStyle = '#3b3d44';
    ctx.fillRect(10, 50, 4, 10);
    ctx.fillRect(50, 50, 4, 10);
    ctx.fillRect(30, 58, 4, 12);

    // Table top diamond
    ctx.fillStyle = '#c8cbd4';
    ctx.beginPath();
    ctx.moveTo(32, 34);
    ctx.lineTo(58, 47);
    ctx.lineTo(32, 60);
    ctx.lineTo(6, 47);
    ctx.closePath();
    ctx.fill();

    // Front-left bevel
    ctx.fillStyle = '#8b8e98';
    ctx.beginPath();
    ctx.moveTo(6, 47);
    ctx.lineTo(32, 60);
    ctx.lineTo(32, 64);
    ctx.lineTo(6, 51);
    ctx.closePath();
    ctx.fill();

    // Front-right bevel
    ctx.fillStyle = '#6f727b';
    ctx.beginPath();
    ctx.moveTo(58, 47);
    ctx.lineTo(32, 60);
    ctx.lineTo(32, 64);
    ctx.lineTo(58, 51);
    ctx.closePath();
    ctx.fill();

    // Crisp outline
    ctx.strokeStyle = '#1d1e22';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(32, 34);
    ctx.lineTo(58, 47);
    ctx.lineTo(58, 51);
    ctx.lineTo(32, 64);
    ctx.lineTo(6, 51);
    ctx.lineTo(6, 47);
    ctx.closePath();
    ctx.stroke();
  } else if (kind === 'plant') {
    // Cozy retro potted loft plant
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(18, 58, 28, 10);
    // Ceramic pot
    ctx.fillStyle = '#5f626b';
    ctx.fillRect(20, 46, 24, 18);
    ctx.fillStyle = '#8d909b';
    ctx.fillRect(18, 42, 28, 6);
    ctx.strokeStyle = '#1d1e22';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 46, 24, 18);
    ctx.strokeRect(18, 42, 28, 6);
    // Stem
    ctx.fillStyle = '#4e5b3a';
    ctx.fillRect(30, 26, 4, 16);
    // Layered pixel foliage
    const leaves: [number, number, number, number, string][] = [
      [16, 22, 16, 12, '#4d6b45'],
      [32, 20, 16, 12, '#5e7f54'],
      [22, 12, 20, 14, '#6d9160'],
      [26, 8, 12, 8, '#83a874'],
    ];
    for (const [lx, ly, lw, lh, col] of leaves) {
      ctx.fillStyle = col;
      ctx.fillRect(lx, ly, lw, lh);
      ctx.strokeStyle = '#1d291a';
      ctx.lineWidth = 2;
      ctx.strokeRect(lx, ly, lw, lh);
    }
  } else {
    // Minimalist retro standing floor lamp
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(20, 58, 24, 10);
    // Base
    ctx.fillStyle = '#6c707a';
    ctx.fillRect(22, 56, 20, 8);
    ctx.strokeStyle = '#1a1b1f';
    ctx.lineWidth = 2;
    ctx.strokeRect(22, 56, 20, 8);
    // Pole
    ctx.fillStyle = '#3b3d44';
    ctx.fillRect(30, 24, 4, 34);
    // Warm cream lampshade
    ctx.fillStyle = '#e8dfc2';
    ctx.fillRect(20, 10, 24, 16);
    ctx.fillStyle = '#f8f2dc';
    ctx.fillRect(24, 12, 12, 12);
    ctx.strokeStyle = '#25262b';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 10, 24, 16);
  }

  tex.refresh();
}

export const IDLE_AVATAR_FILES: Record<FacingDir, string> = {
  0: 'assets/sprites/avatar/idle_se.png',
  1: 'assets/sprites/avatar/idle_s.png',
  2: 'assets/sprites/avatar/idle_sw.png',
  3: 'assets/sprites/avatar/idle_w.png',
  4: 'assets/sprites/avatar/idle_nw.png',
  5: 'assets/sprites/avatar/idle_n.png',
  6: 'assets/sprites/avatar/idle_ne.png',
  7: 'assets/sprites/avatar/idle_e.png',
};

export const WALK_AVATAR_FILES: Record<FacingDir, string> = {
  0: 'assets/sprites/avatar/walk_se_0.png',
  1: 'assets/sprites/avatar/walk_s.png',
  2: 'assets/sprites/avatar/walk_sw.png',
  3: 'assets/sprites/avatar/walk_w.png',
  4: 'assets/sprites/avatar/walk_nw.png',
  5: 'assets/sprites/avatar/walk_n.png',
  6: 'assets/sprites/avatar/walk_ne.png',
  7: 'assets/sprites/avatar/walk_e.png',
};

// Explicit multi-frame walking sequences (exact 1:1 native pixel frames in playback order).
// Direction 0 (SE / down-right) uses the 5-frame sequence provided by the user.
export const WALK_AVATAR_SEQUENCES: Partial<Record<FacingDir, readonly string[]>> = {
  0: [
    'assets/sprites/avatar/walk_se_0.png',
    'assets/sprites/avatar/walk_se_1.png',
    'assets/sprites/avatar/walk_se_2.png',
    'assets/sprites/avatar/walk_se_3.png',
    'assets/sprites/avatar/walk_se_4.png',
  ],
};

export function getIdleAvatarTextureKey(dir: FacingDir): string {
  return `avatar_idle_d${dir}`;
}

export function getWalkAvatarTextureKey(dir: FacingDir): string {
  return `avatar_walk_d${dir}`;
}

export function hasCustomWalkSequence(dir: FacingDir): boolean {
  const seq = WALK_AVATAR_SEQUENCES[dir];
  return Boolean(seq && seq.length > 0);
}

export function getWalkAvatarFrameCount(dir: FacingDir): number {
  const seq = WALK_AVATAR_SEQUENCES[dir];
  return seq && seq.length > 0 ? seq.length : 2;
}

export function getWalkAvatarFrameKey(dir: FacingDir, frameIndex: number): string {
  const seq = WALK_AVATAR_SEQUENCES[dir];
  if (seq && seq.length > 0) {
    const idx = ((frameIndex % seq.length) + seq.length) % seq.length;
    return `avatar_walk_d${dir}_f${idx}`;
  }
  return frameIndex % 2 === 0 ? getWalkAvatarTextureKey(dir) : getIdleAvatarTextureKey(dir);
}

export const DEFAULT_AVATAR_COLORS: AvatarColors = {
  hair: '#413d4c',
  scarf: '#cccccc',
  shirt: '#3b3b3b',
  pants: '#4d4d4d',
  shoes: '#999999',
};

export const AVATAR_COLOR_PRESETS: Record<AvatarColorPart, readonly string[]> = {
  hair: ['#413d4c', '#1c1d22', '#6b4226', '#b86b35', '#e4c25e', '#b93838', '#4668b8', '#dcdce6'],
  scarf: ['#cccccc', '#d94848', '#e28b3b', '#e2c550', '#4f9d69', '#4c82c4', '#8e63b8', '#2c2e35'],
  shirt: ['#3b3b3b', '#233554', '#6d2d37', '#2f5440', '#5a4370', '#8c5a32', '#3d6b82', '#c8c6bc'],
  pants: ['#4d4d4d', '#242830', '#364f78', '#5c4b3b', '#3f523a', '#6b3642', '#7a7568', '#c6c2b4'],
  shoes: ['#999999', '#e8e8ec', '#2a2c32', '#c94141', '#3b6db8', '#4a8a5a', '#c9893b', '#8757b0'],
};

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (HEX_COLOR_RE.test(trimmed)) {
      return trimmed.toLowerCase();
    }
  }
  return fallback.toLowerCase();
}

export function normalizeAvatarColors(partial?: Partial<AvatarColors> | null): AvatarColors {
  return {
    hair: sanitizeHexColor(partial?.hair, DEFAULT_AVATAR_COLORS.hair),
    scarf: sanitizeHexColor(partial?.scarf, DEFAULT_AVATAR_COLORS.scarf),
    shirt: sanitizeHexColor(partial?.shirt, DEFAULT_AVATAR_COLORS.shirt),
    pants: sanitizeHexColor(partial?.pants, DEFAULT_AVATAR_COLORS.pants),
    shoes: sanitizeHexColor(partial?.shoes, DEFAULT_AVATAR_COLORS.shoes),
  };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const num = Number.parseInt(clean, 16);
  if (!Number.isFinite(num)) return [128, 128, 128];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

// Region codes for pixel-level palette swapping
// 0 = unchanged (outline, skin, eye whites, transparent)
// 1 = hair
// 2 = scarf
// 3 = shirt (dark vest body & trim)
// 4 = shirt front panel
// 5 = pants
// 6 = shoes
const REGION_UNCHANGED = 0;
const REGION_HAIR = 1;
const REGION_SCARF = 2;
const REGION_SHIRT_VEST = 3;
const REGION_SHIRT_PANEL = 4;
const REGION_PANTS = 5;
const REGION_SHOES = 6;

interface CachedAvatarSprite {
  displayKey: string;
  srcKey: string;
  width: number;
  height: number;
  originalRgba: Uint8ClampedArray;
  regionMask: Uint8Array;
}

const avatarSpriteCache = new Map<string, CachedAvatarSprite>();

function isSkinPixel(r: number, g: number, b: number): boolean {
  return r - b >= 25 && r > g && g > b;
}

function isHairTintPixel(r: number, g: number, b: number): boolean {
  return b > r && b > g && b - g >= 4;
}

function isOutlinePixel(r: number, g: number, b: number): boolean {
  return r <= 12 && g <= 12 && b <= 12;
}

function classifyAvatarRegions(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const total = w * h;
  const visited = new Uint8Array(total);
  const region = new Uint8Array(total);

  interface Component {
    pixels: number[];
    y0: number;
    y1: number;
    x0: number;
    x1: number;
    avgLum: number;
    hairFrac: number;
  }

  const comps: Component[] = [];
  const queue = new Int32Array(total);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      const off = idx * 4;
      const a = rgba[off + 3];
      if (a === 0) continue;
      const r = rgba[off];
      const g = rgba[off + 1];
      const b = rgba[off + 2];
      if (isOutlinePixel(r, g, b) || isSkinPixel(r, g, b)) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = idx;
      visited[idx] = 1;

      const pixels: number[] = [];
      let y0 = y;
      let y1 = y;
      let x0 = x;
      let x1 = x;
      let lumSum = 0;
      let hairHits = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        const coff = cur * 4;
        const cr = rgba[coff];
        const cg = rgba[coff + 1];
        const cb = rgba[coff + 2];

        pixels.push(cur);
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;
        lumSum += (cr + cg + cb) / 3;
        if (isHairTintPixel(cr, cg, cb)) hairHits++;

        if (cx + 1 < w) {
          const n = cur + 1;
          if (!visited[n]) {
            const no = n * 4;
            if (rgba[no + 3] > 0 && !isOutlinePixel(rgba[no], rgba[no + 1], rgba[no + 2]) && !isSkinPixel(rgba[no], rgba[no + 1], rgba[no + 2])) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          }
        }
        if (cx - 1 >= 0) {
          const n = cur - 1;
          if (!visited[n]) {
            const no = n * 4;
            if (rgba[no + 3] > 0 && !isOutlinePixel(rgba[no], rgba[no + 1], rgba[no + 2]) && !isSkinPixel(rgba[no], rgba[no + 1], rgba[no + 2])) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          }
        }
        if (cy + 1 < h) {
          const n = cur + w;
          if (!visited[n]) {
            const no = n * 4;
            if (rgba[no + 3] > 0 && !isOutlinePixel(rgba[no], rgba[no + 1], rgba[no + 2]) && !isSkinPixel(rgba[no], rgba[no + 1], rgba[no + 2])) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          }
        }
        if (cy - 1 >= 0) {
          const n = cur - w;
          if (!visited[n]) {
            const no = n * 4;
            if (rgba[no + 3] > 0 && !isOutlinePixel(rgba[no], rgba[no + 1], rgba[no + 2]) && !isSkinPixel(rgba[no], rgba[no + 1], rgba[no + 2])) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          }
        }
      }

      comps.push({
        pixels,
        y0,
        y1,
        x0,
        x1,
        avgLum: lumSum / pixels.length,
        hairFrac: hairHits / pixels.length,
      });
    }
  }

  for (const comp of comps) {
    let cat = REGION_UNCHANGED;
    if (comp.hairFrac >= 0.4 || (comp.y1 <= 42 && comp.avgLum < 110)) {
      cat = REGION_HAIR;
    } else if (comp.y1 <= 48 && comp.avgLum >= 180) {
      cat = REGION_UNCHANGED; // Eye sclera white
    } else if (comp.y0 <= 62 && comp.avgLum >= 120) {
      cat = REGION_SCARF;
    } else if (comp.y0 >= 95) {
      // Curled outer tip of side-view scarf tail sits at far left/right (x1 <= 15 or x0 >= 49)
      if (comp.pixels.length <= 12 && (comp.x1 <= 15 || comp.x0 >= 49)) {
        cat = REGION_SCARF;
      } else {
        cat = REGION_SHOES;
      }
    } else if (comp.y0 >= 80 && comp.avgLum < 115) {
      cat = REGION_PANTS;
    } else if (comp.y0 >= 80 && comp.avgLum >= 145) {
      cat = REGION_SCARF; // Split trailing scarf tail behind swinging arm
    } else if (comp.y0 >= 63 && comp.y1 <= 85) {
      cat = comp.avgLum >= 145 ? REGION_SHIRT_PANEL : REGION_SHIRT_VEST;
    } else if (comp.y0 < 80 && comp.y1 > 85 && comp.avgLum < 115) {
      cat = REGION_PANTS;
    } else if (comp.avgLum >= 145) {
      cat = REGION_SCARF;
    } else {
      cat = REGION_SHIRT_VEST;
    }

    for (const p of comp.pixels) {
      region[p] = cat;
    }
  }

  return region;
}

function getAllAvatarTextureEntries(): { displayKey: string; srcKey: string; file: string }[] {
  const entries: { displayKey: string; srcKey: string; file: string }[] = [];
  for (let dir = 0 as FacingDir; dir <= 7; dir = (dir + 1) as FacingDir) {
    const idleDisplay = getIdleAvatarTextureKey(dir);
    entries.push({
      displayKey: idleDisplay,
      srcKey: `${idleDisplay}_src`,
      file: IDLE_AVATAR_FILES[dir],
    });

    const seq = WALK_AVATAR_SEQUENCES[dir];
    if (seq && seq.length > 0) {
      for (let i = 0; i < seq.length; i++) {
        const frameDisplay = `avatar_walk_d${dir}_f${i}`;
        entries.push({
          displayKey: frameDisplay,
          srcKey: `${frameDisplay}_src`,
          file: seq[i],
        });
      }
    } else {
      const walkDisplay = getWalkAvatarTextureKey(dir);
      entries.push({
        displayKey: walkDisplay,
        srcKey: `${walkDisplay}_src`,
        file: WALK_AVATAR_FILES[dir],
      });
    }
  }
  return entries;
}

export function preloadAvatarTextures(scene: Phaser.Scene): void {
  for (const entry of getAllAvatarTextureEntries()) {
    if (!scene.textures.exists(entry.srcKey)) {
      scene.load.image(entry.srcKey, entry.file);
    }
  }
}

export function initAvatarRecolorTextures(scene: Phaser.Scene, colors: AvatarColors): void {
  const scratchCanvas = document.createElement('canvas');
  const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });

  for (const entry of getAllAvatarTextureEntries()) {
    if (!scene.textures.exists(entry.srcKey)) continue;

    let cached = avatarSpriteCache.get(entry.displayKey);
    if (!cached && scratchCtx) {
      const srcImg = scene.textures.get(entry.srcKey).getSourceImage() as
        | HTMLImageElement
        | HTMLCanvasElement
        | undefined;
      if (!srcImg) continue;
      const w = srcImg.width || 64;
      const h = srcImg.height || 110;
      scratchCanvas.width = w;
      scratchCanvas.height = h;
      scratchCtx.clearRect(0, 0, w, h);
      scratchCtx.drawImage(srcImg, 0, 0);
      const imgData = scratchCtx.getImageData(0, 0, w, h);
      const originalRgba = new Uint8ClampedArray(imgData.data);
      const regionMask = classifyAvatarRegions(originalRgba, w, h);
      cached = {
        displayKey: entry.displayKey,
        srcKey: entry.srcKey,
        width: w,
        height: h,
        originalRgba,
        regionMask,
      };
      avatarSpriteCache.set(entry.displayKey, cached);
    }

    if (cached && !scene.textures.exists(entry.displayKey)) {
      const canvasTex = scene.textures.createCanvas(entry.displayKey, cached.width, cached.height);
      canvasTex?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
  }

  applyAvatarColors(scene, colors);
}

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return Math.round(v);
}

function clampNum(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function applyAvatarColors(scene: Phaser.Scene, rawColors: AvatarColors): void {
  const colors = normalizeAvatarColors(rawColors);

  const isDefaultHair = colors.hair === DEFAULT_AVATAR_COLORS.hair;
  const isDefaultScarf = colors.scarf === DEFAULT_AVATAR_COLORS.scarf;
  const isDefaultShirt = colors.shirt === DEFAULT_AVATAR_COLORS.shirt;
  const isDefaultPants = colors.pants === DEFAULT_AVATAR_COLORS.pants;
  const isDefaultShoes = colors.shoes === DEFAULT_AVATAR_COLORS.shoes;

  const hairRgb = parseHexRgb(colors.hair);
  const scarfRgb = parseHexRgb(colors.scarf);
  const shirtRgb = parseHexRgb(colors.shirt);
  const pantsRgb = parseHexRgb(colors.pants);
  const shoesRgb = parseHexRgb(colors.shoes);

  for (const cached of avatarSpriteCache.values()) {
    if (!scene.textures.exists(cached.displayKey)) continue;
    const tex = scene.textures.get(cached.displayKey) as Phaser.Textures.CanvasTexture;
    const ctx = tex.context;
    if (!ctx) continue;

    const out = new ImageData(cached.width, cached.height);
    const dst = out.data;
    const src = cached.originalRgba;
    const mask = cached.regionMask;
    const total = cached.width * cached.height;

    for (let i = 0; i < total; i++) {
      const off = i * 4;
      const a = src[off + 3];
      if (a === 0) {
        dst[off + 3] = 0;
        continue;
      }

      const r = src[off];
      const g = src[off + 1];
      const b = src[off + 2];
      const reg = mask[i];

      if (
        reg === REGION_UNCHANGED ||
        (reg === REGION_HAIR && isDefaultHair) ||
        (reg === REGION_SCARF && isDefaultScarf) ||
        ((reg === REGION_SHIRT_VEST || reg === REGION_SHIRT_PANEL) && isDefaultShirt) ||
        (reg === REGION_PANTS && isDefaultPants) ||
        (reg === REGION_SHOES && isDefaultShoes)
      ) {
        dst[off] = r;
        dst[off + 1] = g;
        dst[off + 2] = b;
        dst[off + 3] = a;
        continue;
      }

      const lum = (r + g + b) / 765; // 0..1

      if (reg === REGION_HAIR) {
        const shade = clampNum(lum / 0.255, 0.55, 1.25);
        const lift = shade > 1.04 ? (shade - 1.04) * 28 : 0;
        dst[off] = clampByte(hairRgb[0] * shade + lift);
        dst[off + 1] = clampByte(hairRgb[1] * shade + lift);
        dst[off + 2] = clampByte(hairRgb[2] * shade + lift);
      } else if (reg === REGION_SCARF) {
        const shade = clampNum(lum / 0.74, 0.48, 1.18);
        dst[off] = clampByte(scarfRgb[0] * shade);
        dst[off + 1] = clampByte(scarfRgb[1] * shade);
        dst[off + 2] = clampByte(scarfRgb[2] * shade);
      } else if (reg === REGION_SHIRT_VEST) {
        if (lum > 0.45) {
          // Crisp light stitch/pocket trim on the vest
          const trimShade = clampNum(lum / 0.72, 0.78, 1.08);
          dst[off] = clampByte((shirtRgb[0] * 0.42 + 255 * 0.58) * trimShade);
          dst[off + 1] = clampByte((shirtRgb[1] * 0.42 + 255 * 0.58) * trimShade);
          dst[off + 2] = clampByte((shirtRgb[2] * 0.42 + 255 * 0.58) * trimShade);
        } else {
          const shade = clampNum(lum / 0.24, 0.62, 1.25);
          dst[off] = clampByte(shirtRgb[0] * shade);
          dst[off + 1] = clampByte(shirtRgb[1] * shade);
          dst[off + 2] = clampByte(shirtRgb[2] * shade);
        }
      } else if (reg === REGION_SHIRT_PANEL) {
        // Lighter harmonizing streetwear front panel
        const shade = clampNum(lum / 0.82, 0.68, 1.06);
        dst[off] = clampByte((shirtRgb[0] * 0.36 + 244 * 0.64) * shade);
        dst[off + 1] = clampByte((shirtRgb[1] * 0.36 + 244 * 0.64) * shade);
        dst[off + 2] = clampByte((shirtRgb[2] * 0.36 + 246 * 0.64) * shade);
      } else if (reg === REGION_PANTS) {
        const shade = clampNum(lum / 0.285, 0.58, 1.2);
        dst[off] = clampByte(pantsRgb[0] * shade);
        dst[off + 1] = clampByte(pantsRgb[1] * shade);
        dst[off + 2] = clampByte(pantsRgb[2] * shade);
      } else if (reg === REGION_SHOES) {
        const shade = clampNum(lum / 0.58, 0.42, 1.32);
        dst[off] = clampByte(shoesRgb[0] * shade);
        dst[off + 1] = clampByte(shoesRgb[1] * shade);
        dst[off + 2] = clampByte(shoesRgb[2] * shade);
      }

      dst[off + 3] = a;
    }

    ctx.putImageData(out, 0, 0);
    tex.refresh();
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  refreshAvatarPortraitTexture(scene, colors);
}

export function applyNearestFilterToAvatarTextures(scene: Phaser.Scene): void {
  for (const entry of getAllAvatarTextureEntries()) {
    if (scene.textures.exists(entry.displayKey)) {
      scene.textures.get(entry.displayKey).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
  }
}

export function refreshAvatarPortraitTexture(scene: Phaser.Scene, colors?: AvatarColors): void {
  const portrait = drawPortrait(colors);
  if (!scene.textures.exists('avatar_portrait')) {
    const pTex = scene.textures.createCanvas('avatar_portrait', 18, 18);
    if (pTex) {
      portrait.renderToContext(pTex.context, 1, false);
      pTex.refresh();
      pTex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    return;
  }
  const existing = scene.textures.get('avatar_portrait') as Phaser.Textures.CanvasTexture;
  if (existing?.context) {
    portrait.renderToContext(existing.context, 1, false);
    existing.refresh();
    existing.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
}

export function buildAllAvatarAndPropTextures(scene: Phaser.Scene, colors?: AvatarColors): void {
  // Portrait texture for retro speech bubble
  refreshAvatarPortraitTexture(scene, colors);

  // Optional loft props
  drawPropTexture(scene, 'prop_table', 'table');
  drawPropTexture(scene, 'prop_plant', 'plant');
  drawPropTexture(scene, 'prop_lamp', 'lamp');
}

/**
 * Maps internal 8-way isometric FacingDir (0..7) to Habbo avatarimage
 * body/head direction (1..8):
 * 1: E, 2: SE, 3: S, 4: SW, 5: W, 6: NW, 7: N, 8: NE
 */
export const FACING_TO_HABBO_DIR: Record<FacingDir, number> = {
  0: 2, // SE
  1: 3, // S
  2: 4, // SW
  3: 5, // W
  4: 6, // NW
  5: 7, // N
  6: 8, // NE
  7: 1, // E
};

const ALL_FACING_DIRS: readonly FacingDir[] = [0, 1, 2, 3, 4, 5, 6, 7];
export const HABBO_WALK_FRAME_COUNT = 4;

// Fallback map when crossOrigin='anonymous' is blocked by CORS in WebGL mode.
const habboFallbackUrls = new Map<string, string>();

export interface HabboLookRef {
  username?: string;
  figure?: string;
}

function hashShort(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function getHabboLookId(look: HabboLookRef): string {
  const fig = look.figure?.trim();
  if (fig) return `fig_${hashShort(fig)}`;
  const user = look.username?.trim().toLowerCase();
  if (user) return `usr_${user}`;
  return '';
}

export function hasHabboLook(look: HabboLookRef): boolean {
  return Boolean(look.figure?.trim() || look.username?.trim());
}

export type HabboDanceId = 'dance' | 'dance2' | 'dance3' | 'dance4';

export interface HabboDanceStep {
  pose: 'idle' | 'wlk' | 'wav' | 'wlk_wav';
  frame: number;
  headDelta: -1 | 0 | 1;
  dx: number;
  dy: number;
}

const HABBO_DANCE_SEQUENCES: Record<
  HabboDanceId,
  { frameDuration: number; steps: readonly Omit<HabboDanceStep, 'dx' | 'dy'>[] }
> = {
  // Dance 1: Classic Habbo Dance (no hand raised)
  dance: {
    frameDuration: 0.15,
    steps: [
      { pose: 'wlk', frame: 0, headDelta: 0 },
      { pose: 'wlk', frame: 1, headDelta: 1 },
      { pose: 'wlk', frame: 2, headDelta: 1 },
      { pose: 'wlk', frame: 3, headDelta: 0 },
      { pose: 'wlk', frame: 0, headDelta: 0 },
      { pose: 'wlk', frame: 1, headDelta: -1 },
      { pose: 'wlk', frame: 2, headDelta: -1 },
      { pose: 'wlk', frame: 3, headDelta: 0 },
    ],
  },
  // Dance 2: HC Pogo Mogo
  dance2: {
    frameDuration: 0.14,
    steps: [
      { pose: 'wav', frame: 0, headDelta: 0 },
      { pose: 'wlk_wav', frame: 0, headDelta: 0 },
      { pose: 'wlk_wav', frame: 1, headDelta: 0 },
      { pose: 'wav', frame: 1, headDelta: 0 },
      { pose: 'wlk_wav', frame: 0, headDelta: 0 },
      { pose: 'wlk_wav', frame: 1, headDelta: 0 },
    ],
  },
  // Dance 3: HC Duck Funk
  dance3: {
    frameDuration: 0.145,
    steps: [
      { pose: 'wlk', frame: 0, headDelta: -1 },
      { pose: 'wlk', frame: 1, headDelta: -1 },
      { pose: 'wlk', frame: 2, headDelta: 0 },
      { pose: 'wlk', frame: 3, headDelta: 1 },
      { pose: 'wlk', frame: 0, headDelta: 1 },
      { pose: 'wlk', frame: 1, headDelta: 1 },
      { pose: 'wlk', frame: 2, headDelta: 0 },
      { pose: 'wlk', frame: 3, headDelta: -1 },
    ],
  },
  // Dance 4: HC The Rollie
  dance4: {
    frameDuration: 0.135,
    steps: [
      { pose: 'wlk', frame: 0, headDelta: 0 },
      { pose: 'wlk', frame: 1, headDelta: 1 },
      { pose: 'wlk', frame: 2, headDelta: 1 },
      { pose: 'wlk', frame: 3, headDelta: 0 },
      { pose: 'wlk', frame: 0, headDelta: 0 },
      { pose: 'wlk', frame: 1, headDelta: -1 },
      { pose: 'wlk', frame: 2, headDelta: -1 },
      { pose: 'wlk', frame: 3, headDelta: 0 },
    ],
  },
};

export function isHabboDanceAction(action: string): action is HabboDanceId {
  return action === 'dance' || action === 'dance2' || action === 'dance3' || action === 'dance4';
}

export function getHabboDanceStep(danceId: HabboDanceId, elapsedSec: number): HabboDanceStep {
  const t = Math.max(0, elapsedSec);
  const seq = HABBO_DANCE_SEQUENCES[danceId];
  const idx = Math.floor(t / seq.frameDuration) % seq.steps.length;
  const base = seq.steps[idx];
  const cycleSec = seq.frameDuration * seq.steps.length;
  const phase = (t % cycleSec) / cycleSec;

  let dx = 0;
  let dy = 0;
  if (danceId === 'dance') {
    dx = Math.round(Math.sin(phase * Math.PI * 2) * 1.2);
    dy = 0;
  } else if (danceId === 'dance2') {
    // Small Pogo Mogo hop (stays on or above the floor, never sinks under)
    const bounce = Math.sin(phase * Math.PI * 3);
    dy = Math.round(-Math.pow(Math.abs(bounce), 0.9) * 3.0);
  } else if (danceId === 'dance3') {
    // Smooth symmetric Duck Funk side-to-side waddle (feet stay on floor)
    dx = Math.round(Math.sin(phase * Math.PI * 2) * 3.0);
    dy = 0;
  } else if (danceId === 'dance4') {
    // Smooth symmetric Rollie slide (feet stay on floor)
    dx = Math.round(Math.sin(phase * Math.PI * 2) * 4.5);
    dy = 0;
  }

  return {
    ...base,
    dx,
    dy,
  };
}

export function getJumpArcStep(elapsedSec: number): { dy: number; inAir: boolean } {
  const cycle = 0.78;
  const t = Math.max(0, elapsedSec) % cycle;
  if (t >= 0.12 && t <= 0.62) {
    const u = (t - 0.12) / 0.5;
    const dy = Math.round(-4 * u * (1 - u) * 14);
    return { dy, inAir: dy < -1 };
  }
  return { dy: 0, inAir: false };
}

function wrapHabboDir(habboDir: number, delta: number): number {
  return ((((habboDir - 1 + delta) % 8) + 8) % 8) + 1;
}

export function buildHabboAvatarUrl(
  lookOrUser: string | HabboLookRef,
  dir: FacingDir,
  walking: boolean,
  walkFrame = 0,
  action: 'sit' | 'sit_wav' | 'lay' | 'wav' | 'wlk_wav' | '' = '',
  actionFrame = 0,
  headDelta: -1 | 0 | 1 = 0,
  blink = false,
  talking = false
): string {
  const habboDir = FACING_TO_HABBO_DIR[dir];
  const headDir = wrapHabboDir(habboDir, headDelta);
  const look: HabboLookRef =
    typeof lookOrUser === 'string' ? { username: lookOrUser } : lookOrUser;
  const fig = look.figure?.trim();
  const identityParam = fig
    ? `figure=${encodeURIComponent(fig)}`
    : `user=${encodeURIComponent((look.username ?? '').trim())}`;
  if (walking) {
    const frame = ((walkFrame % HABBO_WALK_FRAME_COUNT) + HABBO_WALK_FRAME_COUNT) % HABBO_WALK_FRAME_COUNT;
    const gesture = talking ? 'spk' : headDelta !== 0 ? 'sml' : 'nrm';
    return `https://www.habbo.com/habbo-imaging/avatarimage?${identityParam}&direction=${habboDir}&head_direction=${headDir}&action=wlk&frame=${frame}&gesture=${gesture}&size=m`;
  }
  if (action === 'wav') {
    const f = ((actionFrame % 2) + 2) % 2;
    const gesture = talking ? 'spk' : 'sml';
    return `https://www.habbo.com/habbo-imaging/avatarimage?${identityParam}&direction=${habboDir}&head_direction=${headDir}&action=wav&frame=${f}&gesture=${gesture}&size=m`;
  }
  if (action === 'sit_wav') {
    const f = ((actionFrame % 2) + 2) % 2;
    const gesture = talking ? 'spk' : 'sml';
    return `https://www.habbo.com/habbo-imaging/avatarimage?${identityParam}&direction=${habboDir}&head_direction=${headDir}&action=sit,wav&frame=${f}&gesture=${gesture}&size=m`;
  }
  if (action === 'wlk_wav') {
    const f = ((actionFrame % 2) + 2) % 2;
    return `https://www.habbo.com/habbo-imaging/avatarimage?${identityParam}&direction=${habboDir}&head_direction=${headDir}&action=wlk,wav&frame=${f}&gesture=sml&size=m`;
  }
  const actParam = action ? `action=${action}` : 'action=';
  const gesture = action === 'lay' ? 'sml' : talking ? 'spk' : blink ? 'eyb' : 'nrm';
  return `https://www.habbo.com/habbo-imaging/avatarimage?${identityParam}&direction=${habboDir}&head_direction=${headDir}&${actParam}&gesture=${gesture}&size=m`;
}

export function getHabboTextureKey(
  lookOrUser: string | HabboLookRef,
  dir: FacingDir,
  walking: boolean,
  walkFrame = 0,
  action: 'sit' | 'sit_wav' | 'lay' | 'wav' | 'wlk_wav' | '' = '',
  actionFrame = 0,
  headDelta: -1 | 0 | 1 = 0,
  blink = false,
  talking = false
): string {
  const id =
    typeof lookOrUser === 'string'
      ? `usr_${lookOrUser.trim().toLowerCase()}`
      : getHabboLookId(lookOrUser);
  const hdSuffix = headDelta === 0 ? '' : `_hd${headDelta > 0 ? 'p' : 'm'}1`;
  const talkSuffix = talking && action !== 'lay' ? '_spk' : '';
  const blinkSuffix = !talkSuffix && blink ? '_eyb' : '';
  if (walking) {
    const frame = ((walkFrame % HABBO_WALK_FRAME_COUNT) + HABBO_WALK_FRAME_COUNT) % HABBO_WALK_FRAME_COUNT;
    return `habbo_${id}_walk_d${dir}_f${frame}${hdSuffix}${talkSuffix}`;
  }
  if (action === 'wav' || action === 'sit_wav' || action === 'wlk_wav') {
    const f = ((actionFrame % 2) + 2) % 2;
    return `habbo_${id}_${action}_d${dir}_f${f}${hdSuffix}${talkSuffix}`;
  }
  if (action) {
    return `habbo_${id}_${action}_d${dir}${hdSuffix}${talkSuffix}${blinkSuffix}`;
  }
  return `habbo_${id}_idle_d${dir}${hdSuffix}${talkSuffix}${blinkSuffix}`;
}

export function getHabboDanceStepTextureKey(
  lookOrUser: string | HabboLookRef,
  dir: FacingDir,
  step: HabboDanceStep
): string {
  if (step.pose === 'wlk') {
    return getHabboTextureKey(lookOrUser, dir, true, step.frame, '', 0, step.headDelta, false);
  }
  if (step.pose === 'wav' || step.pose === 'wlk_wav') {
    return getHabboTextureKey(lookOrUser, dir, false, 0, step.pose, step.frame, step.headDelta, false);
  }
  return getHabboTextureKey(lookOrUser, dir, false, 0, '', 0, step.headDelta, false);
}

export function buildHabboHeadUrl(lookOrUser: string | HabboLookRef): string {
  const look: HabboLookRef =
    typeof lookOrUser === 'string' ? { username: lookOrUser } : lookOrUser;
  const fig = look.figure?.trim();
  const identityParam = fig
    ? `figure=${encodeURIComponent(fig)}`
    : `user=${encodeURIComponent((look.username ?? '').trim())}`;
  return `https://www.habbo.com/habbo-imaging/avatarimage?${identityParam}&direction=2&head_direction=2&action=&gesture=nrm&size=m&headonly=1`;
}

export function getHabboHeadTextureKey(lookOrUser: string | HabboLookRef): string {
  const id =
    typeof lookOrUser === 'string'
      ? `usr_${lookOrUser.trim().toLowerCase()}`
      : getHabboLookId(lookOrUser);
  return `habbo_${id}_head`;
}

export function getHabboFallbackUrl(key: string): string | undefined {
  return habboFallbackUrls.get(key);
}

const habboPendingLoads = new Map<string, Promise<boolean>>();

export function toLocalHabboProxyUrl(url: string): string {
  const prefix = 'https://www.habbo.com/habbo-imaging/avatarimage';
  if (url.startsWith(prefix)) {
    const sep = url.includes('?') ? '&' : '?';
    return `/api/habbo/avatarimage${url.slice(prefix.length)}${sep}uncrop=7`;
  }
  return url;
}

function loadImageElement(url: string, withCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (withCors) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load Habbo sprite: ${url}`));
    img.src = url;
  });
}

async function loadHabboImageByUrl(
  scene: Phaser.Scene,
  key: string,
  url: string,
  filterMode: Phaser.Textures.FilterMode = Phaser.Textures.FilterMode.NEAREST
): Promise<boolean> {
  if (scene.textures.exists(key) || habboFallbackUrls.has(key)) {
    return true;
  }

  const existing = habboPendingLoads.get(key);
  if (existing) return existing;

  const task = (async () => {
    const proxyUrl = toLocalHabboProxyUrl(url);
    if (proxyUrl !== url) {
      try {
        const img = await loadImageElement(proxyUrl, false);
        if (!scene.textures.exists(key)) {
          scene.textures.addImage(key, img);
          scene.textures.get(key)?.setFilter(filterMode);
        }
        return true;
      } catch {
        // Fall through to direct URL load if proxy fails
      }
    }

    try {
      const img = await loadImageElement(url, true);
      if (!scene.textures.exists(key)) {
        scene.textures.addImage(key, img);
        scene.textures.get(key)?.setFilter(filterMode);
      }
      return true;
    } catch {
      try {
        await loadImageElement(url, false);
        habboFallbackUrls.set(key, url);
        return true;
      } catch {
        return false;
      }
    }
  })();

  habboPendingLoads.set(key, task);
  try {
    return await task;
  } finally {
    habboPendingLoads.delete(key);
  }
}

async function loadSingleHabboSprite(
  scene: Phaser.Scene,
  look: HabboLookRef,
  dir: FacingDir,
  walking: boolean,
  walkFrame = 0,
  action: 'sit' | 'sit_wav' | 'lay' | 'wav' | 'wlk_wav' | '' = '',
  actionFrame = 0,
  headDelta: -1 | 0 | 1 = 0,
  blink = false,
  talking = false
): Promise<boolean> {
  const key = getHabboTextureKey(look, dir, walking, walkFrame, action, actionFrame, headDelta, blink, talking);
  const url = buildHabboAvatarUrl(look, dir, walking, walkFrame, action, actionFrame, headDelta, blink, talking);
  return loadHabboImageByUrl(scene, key, url);
}

export async function ensureHabboActionSprite(
  scene: Phaser.Scene,
  look: HabboLookRef,
  dir: FacingDir,
  action: string
): Promise<boolean> {
  if (!hasHabboLook(look)) return false;
  if (action === 'wav') {
    const results = await Promise.all([
      loadSingleHabboSprite(scene, look, dir, false, 0, 'wav', 0),
      loadSingleHabboSprite(scene, look, dir, false, 0, 'wav', 1),
    ]);
    return results.some(Boolean);
  }
  if (action === 'sit_wav') {
    const results = await Promise.all([
      loadSingleHabboSprite(scene, look, dir, false, 0, 'sit_wav', 0),
      loadSingleHabboSprite(scene, look, dir, false, 0, 'sit_wav', 1),
    ]);
    return results.some(Boolean);
  }
  if (action === 'sit') {
    const results = await Promise.all([
      loadSingleHabboSprite(scene, look, dir, false, 0, 'sit', 0, 0, false),
      loadSingleHabboSprite(scene, look, dir, false, 0, 'sit', 0, 0, true),
    ]);
    return results.some(Boolean);
  }
  if (action === 'lay') {
    return loadSingleHabboSprite(scene, look, dir, false, 0, 'lay', 0, 0, false);
  }
  if (isHabboDanceAction(action)) {
    const seen = new Set<string>();
    const tasks: Promise<boolean>[] = [];
    for (const step of HABBO_DANCE_SEQUENCES[action].steps) {
      const key = getHabboDanceStepTextureKey(look, dir, { ...step, dx: 0, dy: 0 });
      if (seen.has(key)) continue;
      seen.add(key);
      if (step.pose === 'wlk') {
        tasks.push(loadSingleHabboSprite(scene, look, dir, true, step.frame, '', 0, step.headDelta));
      } else if (step.pose === 'wav' || step.pose === 'wlk_wav') {
        tasks.push(loadSingleHabboSprite(scene, look, dir, false, 0, step.pose, step.frame, step.headDelta));
      } else {
        tasks.push(loadSingleHabboSprite(scene, look, dir, false, 0, '', 0, step.headDelta));
      }
    }
    const results = await Promise.all(tasks);
    return results.some(Boolean);
  }
  return false;
}

async function loadHabboHeadSprite(scene: Phaser.Scene, look: HabboLookRef): Promise<boolean> {
  const key = getHabboHeadTextureKey(look);
  const url = buildHabboHeadUrl(look);
  return loadHabboImageByUrl(scene, key, url, Phaser.Textures.FilterMode.NEAREST);
}

async function runWithConcurrency(
  tasks: Array<() => Promise<unknown>>,
  limit = 4
): Promise<void> {
  let idx = 0;
  const workers: Promise<void>[] = [];
  const count = Math.min(limit, tasks.length);
  for (let i = 0; i < count; i++) {
    workers.push(
      (async () => {
        while (idx < tasks.length) {
          const cur = idx++;
          await tasks[cur]().catch(() => undefined);
        }
      })()
    );
  }
  await Promise.all(workers);
}

export function ensureHabboSingleSprite(
  scene: Phaser.Scene,
  look: HabboLookRef,
  dir: FacingDir,
  walking: boolean,
  walkFrame = 0,
  action: 'sit' | 'sit_wav' | 'lay' | 'wav' | 'wlk_wav' | '' = '',
  actionFrame = 0,
  headDelta: -1 | 0 | 1 = 0,
  blink = false,
  talking = false
): Promise<boolean> {
  if (!hasHabboLook(look)) return Promise.resolve(false);
  return loadSingleHabboSprite(scene, look, dir, walking, walkFrame, action, actionFrame, headDelta, blink, talking);
}

export async function preloadHabboAvatarSprites(
  scene: Phaser.Scene,
  lookOrUser: string | HabboLookRef,
  priorityDir: FacingDir = 0,
  onAllLoaded?: () => void,
  onProgress?: () => void
): Promise<boolean> {
  const look: HabboLookRef =
    typeof lookOrUser === 'string'
      ? { username: lookOrUser.trim() }
      : { username: lookOrUser.username?.trim(), figure: lookOrUser.figure?.trim() };
  if (!hasHabboLook(look)) return false;

  // 1. Load ONLY the current-facing idle sprite first so clicking "Wear Look" updates the avatar immediately!
  const idleOk = await loadSingleHabboSprite(scene, look, priorityDir, false, 0, '', 0, 0, false);
  if (!idleOk) {
    return false;
  }
  onProgress?.();

  // 2. High-priority tier: ALL remaining idle directions + ALL walk frames (so turning/walking NEVER drags old clothes or stalls behind dances!)
  const movementTasks: Array<() => Promise<unknown>> = [];
  for (let f = 0; f < HABBO_WALK_FRAME_COUNT; f++) {
    movementTasks.push(async () => {
      const ok = await loadSingleHabboSprite(scene, look, priorityDir, true, f);
      if (ok) onProgress?.();
    });
  }
  movementTasks.push(async () => {
    const ok = await loadHabboHeadSprite(scene, look);
    if (ok) onProgress?.();
  });
  for (const dir of ALL_FACING_DIRS) {
    if (dir === priorityDir) continue;
    movementTasks.push(async () => {
      const ok = await loadSingleHabboSprite(scene, look, dir, false, 0, '', 0, 0, false);
      if (ok) onProgress?.();
    });
  }
  for (const dir of ALL_FACING_DIRS) {
    if (dir === priorityDir) continue;
    for (let f = 0; f < HABBO_WALK_FRAME_COUNT; f++) {
      movementTasks.push(async () => {
        const ok = await loadSingleHabboSprite(scene, look, dir, true, f);
        if (ok) onProgress?.();
      });
    }
  }

  // 3. Low-priority tier: blinks, waves, sits, lays, and dances (loaded ONLY after all movement sprites finish)
  const emoteTasks: Array<() => Promise<unknown>> = [
    () => loadSingleHabboSprite(scene, look, priorityDir, false, 0, '', 0, 0, true),
    () => loadSingleHabboSprite(scene, look, priorityDir, false, 0, 'wav', 0),
    () => loadSingleHabboSprite(scene, look, priorityDir, false, 0, 'wav', 1),
    () => loadSingleHabboSprite(scene, look, priorityDir, false, 0, 'wlk_wav', 0),
    () => loadSingleHabboSprite(scene, look, priorityDir, false, 0, 'wlk_wav', 1),
  ];
  for (const sitDir of [0, 2, 4, 6] as FacingDir[]) {
    emoteTasks.push(() => loadSingleHabboSprite(scene, look, sitDir, false, 0, 'sit', 0, 0, false));
    emoteTasks.push(() => loadSingleHabboSprite(scene, look, sitDir, false, 0, 'lay', 0, 0, false));
  }
  emoteTasks.push(() => ensureHabboActionSprite(scene, look, priorityDir, 'dance'));
  emoteTasks.push(() => ensureHabboActionSprite(scene, look, priorityDir, 'dance2'));
  emoteTasks.push(() => ensureHabboActionSprite(scene, look, priorityDir, 'dance3'));
  emoteTasks.push(() => ensureHabboActionSprite(scene, look, priorityDir, 'dance4'));
  for (const dir of ALL_FACING_DIRS) {
    if (dir === priorityDir) continue;
    emoteTasks.push(() => loadSingleHabboSprite(scene, look, dir, false, 0, '', 0, 0, true));
  }
  for (const sitDir of [0, 2, 4, 6] as FacingDir[]) {
    emoteTasks.push(() => loadSingleHabboSprite(scene, look, sitDir, false, 0, 'sit', 0, 0, true));
  }

  void runWithConcurrency(movementTasks, 6)
    .then(() => {
      onAllLoaded?.();
      return runWithConcurrency(emoteTasks, 4);
    })
    .then(() => {
      onAllLoaded?.();
    });
  return true;
}
