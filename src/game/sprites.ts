import { ENEMY_ARCHETYPES } from './config';
import {
  EnemyType,
  MapTheme,
  ObjectiveKind,
  Obstacle,
  PickupKind,
  WeaponId,
} from './types';

export interface SpriteEntry {
  canvas: HTMLCanvasElement;
  logicalW: number;
  logicalH: number;
  anchorX: number;
  anchorY: number;
}

export type WeaponSpriteKind =
  | WeaponId
  | 'enemy_rifle'
  | 'enemy_shotgun'
  | 'enemy_heavy'
  | 'enemy_sniper'
  | 'boss_cannon';

export type CharacterRole = 'player' | EnemyType;
export type VisorMode = 'default' | 'ads' | 'grenade';

const SUPERSAMPLE = 3;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeSprite(
  logicalW: number,
  logicalH: number,
  anchorX: number,
  anchorY: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  scale = SUPERSAMPLE
): SpriteEntry | null {
  const c = createCanvas(Math.ceil(logicalW * scale), Math.ceil(logicalH * scale));
  if (!c) return null;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(anchorX, anchorY);
  draw(ctx);
  ctx.restore();
  return { canvas: c, logicalW, logicalH, anchorX, anchorY };
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

// ============================================================================
// 1. SEAMLESS 512x512 BIOME PATTERNS
// ============================================================================

const patternTileCache = new Map<MapTheme, HTMLCanvasElement>();
const patternCache = new WeakMap<CanvasRenderingContext2D, Map<MapTheme, CanvasPattern>>();

function buildBiomeTile(theme: MapTheme): HTMLCanvasElement | null {
  const size = 512;
  const c = createCanvas(size, size);
  if (!c) return null;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const seedMap: Record<MapTheme, number> = {
    industrial: 1013,
    desert: 2027,
    urban: 3049,
    forest: 4073,
    proving_ground: 5099,
  };
  const rand = mulberry32(seedMap[theme]);

  const drawWrappedCircle = (
    x: number,
    y: number,
    r: number,
    color: string
  ): void => {
    ctx.fillStyle = color;
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        const px = x + dx;
        const py = y + dy;
        if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  if (theme === 'industrial') {
    ctx.fillStyle = '#151b22';
    ctx.fillRect(0, 0, size, size);

    // Subtle poured concrete tonal slabs (128x128 grid)
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        const shade = (rand() - 0.5) * 0.035;
        ctx.fillStyle =
          shade > 0 ? `rgba(148, 163, 184, ${shade})` : `rgba(5, 8, 12, ${-shade})`;
        ctx.fillRect(gx * 128, gy * 128, 128, 128);
      }
    }

    // Aggregate speckle & faint oil stains
    for (let i = 0; i < 620; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.6 + rand() * 1.4;
      const light = rand() > 0.5;
      drawWrappedCircle(
        x,
        y,
        r,
        light ? 'rgba(148, 163, 184, 0.045)' : 'rgba(6, 9, 14, 0.16)'
      );
    }
    for (let i = 0; i < 7; i++) {
      drawWrappedCircle(
        rand() * size,
        rand() * size,
        14 + rand() * 26,
        'rgba(8, 11, 16, 0.18)'
      );
    }

    // Concrete slab expansion joints + faint bevel highlight
    ctx.strokeStyle = 'rgba(7, 10, 14, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let p = 0; p < size; p += 128) {
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let p = 0; p < size; p += 128) {
      ctx.moveTo(p + 2, 0);
      ctx.lineTo(p + 2, size);
      ctx.moveTo(0, p + 2);
      ctx.lineTo(size, p + 2);
    }
    ctx.stroke();

    // Corner anchor tie-down rivets
    ctx.fillStyle = 'rgba(71, 85, 105, 0.28)';
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        ctx.fillRect(gx * 128 + 6, gy * 128 + 6, 3, 3);
      }
    }
  } else if (theme === 'desert') {
    ctx.fillStyle = '#2b2217';
    ctx.fillRect(0, 0, size, size);

    // Subtle tonal sand patches
    for (let i = 0; i < 24; i++) {
      drawWrappedCircle(
        rand() * size,
        rand() * size,
        24 + rand() * 44,
        rand() > 0.45 ? 'rgba(180, 140, 92, 0.055)' : 'rgba(22, 15, 9, 0.12)'
      );
    }

    // Seamless periodic wind-rippled sand ridges
    for (let row = 0; row < 8; row++) {
      const baseY = row * 64 + 22;
      ctx.strokeStyle = 'rgba(217, 179, 130, 0.055)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const y = baseY + Math.sin((x / size) * Math.PI * 4 + row * 1.4) * 7;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(15, 10, 6, 0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const y = baseY + 3 + Math.sin((x / size) * Math.PI * 4 + row * 1.4) * 7;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Sand grit & scattered sandstone pebbles
    for (let i = 0; i < 650; i++) {
      drawWrappedCircle(
        rand() * size,
        rand() * size,
        0.7 + rand() * 1.3,
        rand() > 0.5 ? 'rgba(229, 198, 156, 0.06)' : 'rgba(20, 14, 8, 0.16)'
      );
    }
    for (let i = 0; i < 42; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const pr = 1.6 + rand() * 2.2;
      drawWrappedCircle(px + 1, py + 1.2, pr, 'rgba(12, 8, 4, 0.25)');
      drawWrappedCircle(px, py, pr, '#533f2b');
    }
    // Dry desert scrub tufts
    for (let i = 0; i < 16; i++) {
      const sx = 18 + rand() * (size - 36);
      const sy = 18 + rand() * (size - 36);
      ctx.strokeStyle = 'rgba(118, 96, 58, 0.42)';
      ctx.lineWidth = 1.3;
      for (let b = 0; b < 5; b++) {
        const ang = -Math.PI + (b / 4) * Math.PI + (rand() - 0.5) * 0.25;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(ang) * (5 + rand() * 4), sy + Math.sin(ang) * (5 + rand() * 4));
        ctx.stroke();
      }
    }
  } else if (theme === 'urban') {
    ctx.fillStyle = '#131820';
    ctx.fillRect(0, 0, size, size);

    // Asphalt wear bands & subtle oil patches
    for (let i = 0; i < 18; i++) {
      drawWrappedCircle(
        rand() * size,
        rand() * size,
        22 + rand() * 48,
        rand() > 0.5 ? 'rgba(51, 65, 85, 0.08)' : 'rgba(6, 9, 13, 0.22)'
      );
    }

    // Fine asphalt aggregate grit
    for (let i = 0; i < 900; i++) {
      drawWrappedCircle(
        rand() * size,
        rand() * size,
        0.55 + rand() * 1.1,
        rand() > 0.55 ? 'rgba(148, 163, 184, 0.055)' : 'rgba(5, 7, 11, 0.24)'
      );
    }

    // Subtle hairline pavement cracks (kept inside interior so seamless)
    ctx.strokeStyle = 'rgba(5, 7, 10, 0.55)';
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 12; i++) {
      let cx = 40 + rand() * (size - 80);
      let cy = 40 + rand() * (size - 80);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      const segs = 4 + Math.floor(rand() * 4);
      for (let s = 0; s < segs; s++) {
        cx += (rand() - 0.5) * 32;
        cy += (rand() - 0.5) * 32;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    // Scattered masonry pebbles & street grime
    for (let i = 0; i < 28; i++) {
      const rx = rand() * size;
      const ry = rand() * size;
      drawWrappedCircle(rx, ry, 1.3 + rand() * 1.8, 'rgba(71, 85, 105, 0.35)');
    }

    // Subtle city block paver seams
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.032)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let p = 0; p < size; p += 128) {
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
    }
    ctx.stroke();
  } else if (theme === 'forest') {
    ctx.fillStyle = '#142016';
    ctx.fillRect(0, 0, size, size);

    // Organic damp loam & moss patches wrapping seamlessly
    for (let i = 0; i < 34; i++) {
      const r = 18 + rand() * 38;
      const color =
        rand() > 0.48 ? 'rgba(42, 82, 47, 0.14)' : 'rgba(11, 20, 13, 0.2)';
      drawWrappedCircle(rand() * size, rand() * size, r, color);
    }

    // Soil granules & moss highlights
    for (let i = 0; i < 550; i++) {
      drawWrappedCircle(
        rand() * size,
        rand() * size,
        0.7 + rand() * 1.4,
        rand() > 0.5 ? 'rgba(74, 222, 128, 0.045)' : 'rgba(8, 14, 9, 0.22)'
      );
    }

    // Small forest fern / clover clusters
    for (let i = 0; i < 22; i++) {
      const fx = 16 + rand() * (size - 32);
      const fy = 16 + rand() * (size - 32);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(54, 102, 58, 0.32)' : 'rgba(34, 84, 44, 0.36)';
      for (let l = 0; l < 4; l++) {
        const a = (l / 4) * Math.PI * 2 + rand() * 0.4;
        ctx.beginPath();
        ctx.ellipse(fx + Math.cos(a) * 3.5, fy + Math.sin(a) * 3.5, 3.2, 1.5, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Fallen pine needles & small twigs
    ctx.lineCap = 'round';
    for (let i = 0; i < 110; i++) {
      const x = 14 + rand() * (size - 28);
      const y = 14 + rand() * (size - 28);
      const ang = rand() * Math.PI * 2;
      const len = 5 + rand() * 8;
      ctx.strokeStyle =
        rand() > 0.35 ? 'rgba(92, 62, 36, 0.28)' : 'rgba(54, 102, 58, 0.26)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
  } else {
    // proving_ground
    ctx.fillStyle = '#171f27';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 650; i++) {
      drawWrappedCircle(
        rand() * size,
        rand() * size,
        0.6 + rand() * 1.2,
        rand() > 0.5 ? 'rgba(148, 163, 184, 0.045)' : 'rgba(8, 12, 18, 0.2)'
      );
    }

    // Subtle armored range deck plates (64px & 256px)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let p = 0; p < size; p += 64) {
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(10, 14, 20, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let p = 0; p < size; p += 256) {
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
    }
    ctx.stroke();

    // Faint range crosshair ticks at 256px junctions
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.lineWidth = 1.5;
    for (let gy = 0; gy < size; gy += 256) {
      for (let gx = 0; gx < size; gx += 256) {
        ctx.beginPath();
        ctx.moveTo(gx + 128 - 8, gy + 128);
        ctx.lineTo(gx + 128 + 8, gy + 128);
        ctx.moveTo(gx + 128, gy + 128 - 8);
        ctx.lineTo(gx + 128, gy + 128 + 8);
        ctx.stroke();
      }
    }
  }

  return c;
}

export function getBiomePattern(
  ctx: CanvasRenderingContext2D,
  theme: MapTheme
): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  let perCtx = patternCache.get(ctx);
  if (!perCtx) {
    perCtx = new Map();
    patternCache.set(ctx, perCtx);
  }
  const existing = perCtx.get(theme);
  if (existing) return existing;

  let tile = patternTileCache.get(theme);
  if (!tile) {
    const built = buildBiomeTile(theme);
    if (!built) return null;
    tile = built;
    patternTileCache.set(theme, tile);
  }

  const pat = ctx.createPattern(tile, 'repeat');
  if (pat) perCtx.set(theme, pat);
  return pat;
}

// ============================================================================
// 2. PRE-RENDERED TOP-DOWN WEAPON SPRITES
// ============================================================================

const weaponSpriteCache = new Map<WeaponSpriteKind, SpriteEntry>();

export function getWeaponSprite(kind: WeaponSpriteKind): SpriteEntry | null {
  const cached = weaponSpriteCache.get(kind);
  if (cached) return cached;

  let sprite: SpriteEntry | null = null;

  if (kind === 'rifle') {
    sprite = makeSprite(50, 22, 10, 11, (ctx) => {
      // Curved STANAG magazine protruding slightly below/right
      ctx.fillStyle = '#273240';
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(14.5, 1.8);
      ctx.lineTo(19.5, 1.8);
      ctx.quadraticCurveTo(21, 5.2, 18.8, 7.6);
      ctx.lineTo(14.2, 6.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Buttstock with rubber recoil pad
      ctx.fillStyle = '#090d12';
      roundRectPath(ctx, -3, -3, 3.2, 6, 1);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, -1, -2.7, 9, 5.4, 1.1);
      ctx.fill();
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Upper/Lower Receiver
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, 7, -3.1, 12.5, 6.2, 1);
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.7;
      ctx.stroke();

      // Ejection port & bolt carrier sheen
      ctx.fillStyle = '#64748b';
      ctx.fillRect(11.5, 0.7, 4.5, 1.6);

      // Railed quad-handguard
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, 18.5, -2.5, 8.8, 5, 0.8);
      ctx.fill();
      ctx.fillStyle = '#475569';
      for (let rx = 19.5; rx < 26.8; rx += 2) {
        ctx.fillRect(rx, -2.1, 1.1, 4.2);
      }

      // Top red-dot optic + lens glint
      ctx.fillStyle = '#090d12';
      roundRectPath(ctx, 10.5, -2.1, 6.4, 3.4, 0.9);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(15.6, -1.4, 1.1, 2);

      // Barrel + gas block + slotted muzzle brake
      ctx.fillStyle = '#334155';
      ctx.fillRect(27, -1.2, 6.4, 2.4);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(27, -0.5, 6, 0.9);
      ctx.fillStyle = '#090d12';
      roundRectPath(ctx, 32.2, -1.7, 3, 3.4, 0.6);
      ctx.fill();
    });
  } else if (kind === 'shotgun') {
    // Note: animated pump forend is drawn dynamically over tube in renderer.ts
    sprite = makeSprite(50, 20, 10, 10, (ctx) => {
      // Heavy walnut/polymer buttstock with brass/rubber buttplate
      ctx.fillStyle = '#090d12';
      roundRectPath(ctx, -3, -2.8, 2.4, 5.6, 0.8);
      ctx.fill();
      ctx.fillStyle = '#5c280b';
      roundRectPath(ctx, -1.2, -2.6, 9.5, 5.2, 1.2);
      ctx.fill();
      ctx.strokeStyle = '#291003';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Matte steel receiver
      ctx.fillStyle = '#111827';
      roundRectPath(ctx, 7, -3.5, 12.2, 7, 1.2);
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Side-saddle spare red 12ga shells
      for (let s = 0; s < 3; s++) {
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(9 + s * 3, 1.8, 2.2, 2.6);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(9 + s * 3, 1.4, 2.2, 0.9);
      }

      // Heavy barrel + under-magazine tube
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(19, -2.1, 13.5, 4.2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(19, -1.2, 13.2, 1.8);
      // Front bead sight
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(31, -0.7, 1.3, 1.4);
    });
  } else if (kind === 'pistol') {
    sprite = makeSprite(38, 16, 6, 8, (ctx) => {
      // Polymer frame / beaver tail
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, 10.5, -2.7, 16.5, 5.4, 1.2);
      ctx.fill();
      // Grip checkering hint
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, 10, -2.2, 5.2, 4.4, 1);
      ctx.fill();

      // Brushed steel slide
      ctx.fillStyle = '#475569';
      roundRectPath(ctx, 12, -2.1, 15.2, 4.2, 0.9);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(13, -1.3, 13.5, 1.2);

      // Rear cocking serrations
      ctx.fillStyle = '#1e293b';
      for (let sx = 12.6; sx < 16.6; sx += 1.4) {
        ctx.fillRect(sx, -1.9, 0.7, 3.8);
      }
      // Ejection port recess
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(18.5, -0.2, 3.8, 1.9);

      // Tritium 3-dot iron sights
      ctx.fillStyle = '#34d399';
      ctx.fillRect(12.2, -1.4, 1, 0.9);
      ctx.fillRect(12.2, 0.5, 1, 0.9);
      ctx.fillRect(25.6, -0.5, 1.2, 1);
    });
  } else if (kind === 'smg') {
    sprite = makeSprite(44, 20, 8, 10, (ctx) => {
      // Extended vertical stick magazine protruding right
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, 13.5, 1.8, 4.4, 6.4, 0.8);
      ctx.fill();
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Wire folding stock collapsed/extended
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -2.2);
      ctx.lineTo(6.5, -2.2);
      ctx.moveTo(0, 2.2);
      ctx.lineTo(6.5, 2.2);
      ctx.moveTo(0, -2.6);
      ctx.lineTo(0, 2.6);
      ctx.stroke();

      // Compact receiver + vented shroud
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, 6, -3.2, 16.5, 6.4, 1.2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      roundRectPath(ctx, 8.5, -2.2, 12.8, 4.4, 0.9);
      ctx.fill();

      // Micro reflex sight
      ctx.fillStyle = '#090d12';
      ctx.fillRect(10.5, -1.8, 4.2, 2.8);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(13.4, -1.1, 1, 1.4);

      // Tactical suppressor / compensator barrel
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, 22, -1.9, 5.6, 3.8, 0.7);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.fillRect(23, -1, 3.8, 0.9);
    });
  } else if (kind === 'enemy_rifle') {
    sprite = makeSprite(46, 20, 8, 10, (ctx) => {
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, -1.5, -2.3, 9.2, 4.6, 1);
      ctx.fill();
      ctx.fillStyle = '#334155';
      roundRectPath(ctx, 13.5, 1.5, 4.8, 5, 0.8);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, 7, -2.9, 17, 5.8, 1);
      ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.fillRect(10, -1.7, 13, 3.4);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(24, -1.3, 8, 2.6);
    });
  } else if (kind === 'enemy_shotgun') {
    sprite = makeSprite(46, 20, 8, 10, (ctx) => {
      ctx.fillStyle = '#7c2d12';
      roundRectPath(ctx, -1.5, -2.5, 9.5, 5, 1);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, 7.5, -3.3, 11.5, 6.6, 1.1);
      ctx.fill();
      ctx.fillStyle = '#9a3412';
      roundRectPath(ctx, 19, -2.7, 7, 5.4, 0.9);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillRect(19, -1.5, 11, 3);
    });
  } else if (kind === 'enemy_heavy') {
    sprite = makeSprite(48, 24, 8, 12, (ctx) => {
      // Olive 200-rd ammo drum box
      ctx.fillStyle = '#365314';
      roundRectPath(ctx, 10.5, 1.8, 8.2, 6.8, 1);
      ctx.fill();
      ctx.strokeStyle = '#1a2e05';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // Brass belt links peeking
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(12, 1.2, 4.5, 1.5);

      // Heavy LMG receiver + perforated cooling shroud
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, 3.5, -3.9, 22.5, 7.8, 1.2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.fillRect(6, -2.4, 18, 4.8);
      ctx.fillStyle = '#1e293b';
      for (let vx = 16; vx < 24.5; vx += 2.2) {
        ctx.fillRect(vx, -1.8, 1.2, 3.6);
      }
      ctx.fillStyle = '#475569';
      roundRectPath(ctx, 25.5, -2.2, 8.8, 4.4, 0.7);
      ctx.fill();
    });
  } else if (kind === 'enemy_sniper') {
    sprite = makeSprite(54, 20, 8, 10, (ctx) => {
      // Long tactical stock
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, -2.5, -2.4, 10.5, 4.8, 1);
      ctx.fill();
      // Action receiver
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, 7.5, -2.7, 17, 5.4, 1);
      ctx.fill();
      // Fluted long barrel + muzzle brake + folded bipod nubs
      ctx.fillStyle = '#334155';
      ctx.fillRect(24.5, -1.2, 14.5, 2.4);
      ctx.fillStyle = '#090d12';
      ctx.fillRect(36.8, -1.8, 2.6, 3.6);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(26, -2.6, 3, 1.3);
      ctx.fillRect(26, 1.3, 3, 1.3);
      // Large sniper scope + glowing crimson objective lens
      ctx.fillStyle = '#475569';
      roundRectPath(ctx, 10.5, -3.6, 12.5, 2.9, 0.8);
      ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(21.4, -3.2, 1.8, 2.1);
    });
  } else if (kind === 'boss_cannon') {
    sprite = makeSprite(54, 34, 6, 17, (ctx) => {
      // Armored shoulder cowling
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, 4, -12.5, 16, 25, 2.2);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Twin-linked heavy autocannons
      for (const yCenter of [-7.8, 7.8]) {
        ctx.fillStyle = '#090d12';
        roundRectPath(ctx, 9, yCenter - 3, 31, 6, 1);
        ctx.fill();
        ctx.fillStyle = '#475569';
        ctx.fillRect(13, yCenter - 1.6, 20, 3.2);
        // Vented cooling fins
        ctx.fillStyle = '#1e293b';
        for (let fx = 24; fx < 36; fx += 3) {
          ctx.fillRect(fx, yCenter - 2.3, 1.5, 4.6);
        }
        // Muzzle brake
        ctx.fillStyle = '#64748b';
        ctx.fillRect(38, yCenter - 2.4, 2.4, 4.8);
      }
    });
  }

  if (sprite) weaponSpriteCache.set(kind, sprite);
  return sprite;
}

// ============================================================================
// 3. PRE-RENDERED CHARACTER BODIES & HELMETS
// ============================================================================

const bodySpriteCache = new Map<string, SpriteEntry>();
const helmetSpriteCache = new Map<string, SpriteEntry>();

export function getCharacterBodySprite(
  role: CharacterRole,
  hitFlash: boolean
): SpriteEntry | null {
  const key = `${role}_${hitFlash ? 'hit' : 'norm'}`;
  const cached = bodySpriteCache.get(key);
  if (cached) return cached;

  const radius = role === 'player' ? 16 : ENEMY_ARCHETYPES[role].radius;
  const size = Math.ceil(radius * 2 + 18);
  const half = size * 0.5;

  const sprite = makeSprite(size, size, half, half, (ctx) => {
    const baseBody =
      role === 'player' ? '#334155' : ENEMY_ARCHETYPES[role].bodyColor;
    const accent =
      role === 'player' ? '#f59e0b' : ENEMY_ARCHETYPES[role].accentColor;

    // Rear tactical pack / class equipment (drawn behind torso)
    if (role === 'player') {
      ctx.fillStyle = hitFlash ? '#fecaca' : '#1e293b';
      roundRectPath(ctx, -radius * 0.98, -8.5, 7, 17, 2);
      ctx.fill();
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (role === 'heavy') {
      // Olive ammo-drum backpack
      ctx.fillStyle = hitFlash ? '#fecaca' : '#365314';
      roundRectPath(ctx, -radius * 1.05, -11, 8.5, 22, 2.5);
      ctx.fill();
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (role === 'boss') {
      // Twin power/ammo packs on back
      ctx.fillStyle = hitFlash ? '#fecaca' : '#1c1917';
      roundRectPath(ctx, -radius * 1.04, -16, 10, 13, 2);
      ctx.fill();
      roundRectPath(ctx, -radius * 1.04, 3, 10, 13, 2);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Shoulders & torso silhouette
    ctx.fillStyle = hitFlash ? '#ffffff' : baseBody;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 0.8, radius * 1.03, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = role === 'boss' ? '#fbbf24' : '#090d12';
    ctx.lineWidth = role === 'boss' ? 2.2 : 1.8;
    ctx.stroke();

    // Class-specific shoulder pauldrons / ghillie mantle
    if (role === 'heavy' || role === 'boss') {
      const pColor = hitFlash
        ? '#fecaca'
        : role === 'boss'
        ? '#78350f'
        : '#27272a';
      ctx.fillStyle = pColor;
      roundRectPath(ctx, -6, -radius * 1.05, 13, 7, 2.5);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, -6, radius * 1.05 - 7, 13, 7, 2.5);
      ctx.fill();
      ctx.stroke();
    } else if (role === 'sniper') {
      // Draped tactical ghillie shoulder cowl
      ctx.fillStyle = hitFlash ? '#fecaca' : '#2f452d';
      ctx.beginPath();
      ctx.ellipse(-2, -radius * 0.72, 8.5, 5.2, -0.25, 0, Math.PI * 2);
      ctx.ellipse(-2, radius * 0.72, 8.5, 5.2, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tactical plate carrier vest & MOLLE webbing
    const vestColor = hitFlash
      ? '#fecaca'
      : role === 'player'
      ? '#1e293b'
      : role === 'breacher'
      ? '#451a03'
      : '#0f172a';
    ctx.fillStyle = vestColor;
    roundRectPath(
      ctx,
      -radius * 0.44,
      -radius * 0.56,
      radius * 0.94,
      radius * 1.12,
      2.2
    );
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Shoulder harness straps + chest magazine pouches
    ctx.fillStyle = hitFlash ? '#ffffff' : accent;
    ctx.globalAlpha = hitFlash ? 0.9 : 0.65;
    ctx.fillRect(-radius * 0.2, -radius * 0.52, radius * 0.45, 2);
    ctx.fillRect(-radius * 0.2, radius * 0.52 - 2, radius * 0.45, 2);
    ctx.globalAlpha = 1;
  });

  if (sprite) bodySpriteCache.set(key, sprite);
  return sprite;
}

export function getHelmetSprite(
  role: CharacterRole,
  visorMode: VisorMode,
  hitFlash: boolean
): SpriteEntry | null {
  const key = `${role}_${visorMode}_${hitFlash ? 'hit' : 'norm'}`;
  const cached = helmetSpriteCache.get(key);
  if (cached) return cached;

  const radius = role === 'player' ? 16 : ENEMY_ARCHETYPES[role].radius;
  const size = Math.ceil(radius * 1.6 + 14);
  const half = size * 0.5;

  const sprite = makeSprite(size, size, half, half, (ctx) => {
    const hRad = radius * 0.56;
    const baseHelmet =
      role === 'player' ? '#1e293b' : ENEMY_ARCHETYPES[role].helmetColor;
    const accent =
      role === 'player'
        ? visorMode === 'ads'
          ? '#34d399'
          : visorMode === 'grenade'
          ? '#fb923c'
          : '#f59e0b'
        : ENEMY_ARCHETYPES[role].accentColor;

    // Helmet dome + subtle directional rim gradient
    const grad = ctx.createRadialGradient(-hRad * 0.25, -hRad * 0.25, 1, 0, 0, hRad);
    if (hitFlash) {
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, '#fecaca');
    } else {
      grad.addColorStop(0, '#475569');
      grad.addColorStop(0.55, baseHelmet);
      grad.addColorStop(1, '#090d12');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, hRad, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#090d12';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // NVG mount / helmet arc detail
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, hRad * 0.72, -1.1, 1.1);
    ctx.stroke();

    // Visor / optics / face shield
    if (role === 'sniper') {
      // Low-profile scoped monocular + crimson eye glow
      ctx.fillStyle = '#090d12';
      roundRectPath(ctx, hRad * 0.3, -4.5, 4.5, 9, 1);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(hRad * 0.68, -1.8, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (role === 'breacher') {
      // Tactical assault goggles + respirator mask front
      ctx.fillStyle = '#090d12';
      roundRectPath(ctx, hRad * 0.35, -4.5, 4, 9, 1.2);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(hRad * 0.45, -3.5, 2.6, 2.8);
      ctx.fillRect(hRad * 0.45, 0.7, 2.6, 2.8);
    } else {
      // Ballistic wrap-around visor
      ctx.fillStyle = '#090d12';
      roundRectPath(ctx, hRad * 0.38, -hRad * 0.56, 4.4, hRad * 1.12, 1.2);
      ctx.fill();
      ctx.fillStyle = accent;
      roundRectPath(ctx, hRad * 0.46, -hRad * 0.46, 3.2, hRad * 0.92, 0.9);
      ctx.fill();
    }
  });

  if (sprite) helmetSpriteCache.set(key, sprite);
  return sprite;
}

// ============================================================================
// 4. PRE-RENDERED ENVIRONMENTAL PROPS & TREE CANOPIES
// ============================================================================

const obstacleSpriteCache = new Map<string, SpriteEntry>();
const canopySpriteCache = new Map<string, SpriteEntry>();

export function getObstacleSprite(obs: Obstacle): SpriteEntry | null {
  const hit = obs.hitFlash > 0 ? 1 : 0;
  const v = obs.variant ?? 0;
  const key = `${obs.kind}_${obs.w}x${obs.h}_v${v}_h${hit}`;
  const cached = obstacleSpriteCache.get(key);
  if (cached) return cached;

  let sprite: SpriteEntry | null = null;
  const w = obs.w;
  const h = obs.h;

  if (obs.kind === 'vehicle_wreck') {
    const pad = 6;
    sprite = makeSprite(w + pad * 2, h + pad * 2, pad, pad, (ctx) => {
      const horizontal = w >= h;
      const hullBase = v === 1 ? '#4b3e33' : v === 2 ? '#3d483a' : '#3a424d';
      const hullDark = v === 1 ? '#2e251d' : v === 2 ? '#252d23' : '#232830';
      const roofBase = v === 1 ? '#3b3127' : v === 2 ? '#2c352a' : '#283039';

      // Treaded rubber tires protruding from wheel wells
      ctx.fillStyle = '#090d12';
      if (horizontal) {
        for (const tx of [12, w - 30]) {
          roundRectPath(ctx, tx, -3, 18, 5, 1.5);
          ctx.fill();
          roundRectPath(ctx, tx, h - 2, 18, 5, 1.5);
          ctx.fill();
        }
      } else {
        for (const ty of [12, h - 30]) {
          roundRectPath(ctx, -3, ty, 5, 18, 1.5);
          ctx.fill();
          roundRectPath(ctx, w - 2, ty, 5, 18, 1.5);
          ctx.fill();
        }
      }

      // Main contoured chassis hull
      const grad = ctx.createLinearGradient(0, 0, horizontal ? 0 : w, horizontal ? h : 0);
      grad.addColorStop(0, hit ? '#94a3b8' : hullBase);
      grad.addColorStop(1, hit ? '#64748b' : hullDark);
      ctx.fillStyle = grad;
      roundRectPath(ctx, 0, 0, w, h, 5);
      ctx.fill();
      ctx.strokeStyle = '#11161d';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Side mirrors & bumper bars
      ctx.fillStyle = '#1e242c';
      if (horizontal) {
        roundRectPath(ctx, -2, 6, 3, h - 12, 1);
        ctx.fill();
        roundRectPath(ctx, w - 1, 6, 3, h - 12, 1);
        ctx.fill();
        // Cab roof
        ctx.fillStyle = roofBase;
        roundRectPath(ctx, w * 0.22, 5, w * 0.45, h - 10, 3);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();
        // Shattered dark reflective windshield
        ctx.fillStyle = '#0c1629';
        roundRectPath(ctx, w * 0.68, 6, 9, h - 12, 1.5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(w * 0.69, 9);
        ctx.lineTo(w * 0.74, h * 0.45);
        ctx.lineTo(w * 0.71, h - 9);
        ctx.stroke();
        // Scorched hood louvers
        ctx.fillStyle = 'rgba(12, 10, 8, 0.65)';
        roundRectPath(ctx, w * 0.78, 6, w * 0.17, h - 12, 2);
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.2;
        for (let lx = w * 0.81; lx < w * 0.93; lx += 4) {
          ctx.beginPath();
          ctx.moveTo(lx, 9);
          ctx.lineTo(lx, h - 9);
          ctx.stroke();
        }
      } else {
        roundRectPath(ctx, 6, -2, w - 12, 3, 1);
        ctx.fill();
        roundRectPath(ctx, 6, h - 1, w - 12, 3, 1);
        ctx.fill();
        ctx.fillStyle = roofBase;
        roundRectPath(ctx, 5, h * 0.22, w - 10, h * 0.45, 3);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#0c1629';
        roundRectPath(ctx, 6, h * 0.68, w - 12, 9, 1.5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(9, h * 0.69);
        ctx.lineTo(w * 0.45, h * 0.74);
        ctx.lineTo(w - 9, h * 0.71);
        ctx.stroke();
        ctx.fillStyle = 'rgba(12, 10, 8, 0.65)';
        roundRectPath(ctx, 6, h * 0.78, w - 12, h * 0.17, 2);
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.2;
        for (let ly = h * 0.81; ly < h * 0.93; ly += 4) {
          ctx.beginPath();
          ctx.moveTo(9, ly);
          ctx.lineTo(w - 9, ly);
          ctx.stroke();
        }
      }
    });
  } else if (obs.kind === 'fuel_barrel') {
    sprite = makeSprite(w + 8, h + 8, 4, 4, (ctx) => {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const r = w * 0.5;
      const grad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, 2, cx, cy, r);
      grad.addColorStop(0, hit ? '#fef9c3' : '#dc2626');
      grad.addColorStop(0.7, hit ? '#fde047' : '#991b1b');
      grad.addColorStop(1, '#450a0a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Rolled outer chime ring & recessed drum head
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();

      // Offset bung plugs
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(cx + r * 0.28, cy - r * 0.22, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(cx - r * 0.3, cy + r * 0.24, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (obs.kind === 'wood_crate') {
    sprite = makeSprite(w + 4, h + 4, 2, 2, (ctx) => {
      ctx.fillStyle = hit ? '#d97706' : '#6e4d2b';
      roundRectPath(ctx, 0, 0, w, h, 2);
      ctx.fill();

      // Slatted wood planks
      ctx.strokeStyle = 'rgba(30, 18, 8, 0.45)';
      ctx.lineWidth = 1.2;
      for (let py = 7; py < h - 4; py += 7) {
        ctx.beginPath();
        ctx.moveTo(4, py);
        ctx.lineTo(w - 4, py);
        ctx.stroke();
      }

      // Diagonal reinforcement brace + outer frame
      ctx.strokeStyle = hit ? '#f59e0b' : '#8a6237';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(4, 4);
      ctx.lineTo(w - 4, h - 4);
      ctx.stroke();

      ctx.strokeStyle = '#3d2814';
      ctx.lineWidth = 3.5;
      ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

      // Iron corner brackets & nails
      ctx.fillStyle = '#1e293b';
      const b = 5;
      ctx.fillRect(0, 0, b, b);
      ctx.fillRect(w - b, 0, b, b);
      ctx.fillRect(0, h - b, b, b);
      ctx.fillRect(w - b, h - b, b, b);
    });
  } else if (obs.kind === 'machinery') {
    sprite = makeSprite(w + 4, h + 4, 2, 2, (ctx) => {
      ctx.fillStyle = '#252e38';
      roundRectPath(ctx, 0, 0, w, h, 3);
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Recessed cooling bay & hazard border
      ctx.fillStyle = '#161c24';
      ctx.fillRect(6, 6, w - 12, h - 12);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(4, 4, w - 8, h - 8);

      // Louver slats
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      for (let lx = 10; lx < w - 10; lx += 6) {
        ctx.beginPath();
        ctx.moveTo(lx, 8);
        ctx.lineTo(lx, h - 8);
        ctx.stroke();
      }

      // Central armored turbine hub + pressure gauge
      const cx = w * 0.5;
      const cy = h * 0.5;
      const r = Math.min(w, h) * 0.28;
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(cx - Math.cos(a) * r * 0.75, cy - Math.sin(a) * r * 0.75);
        ctx.lineTo(cx + Math.cos(a) * r * 0.75, cy + Math.sin(a) * r * 0.75);
        ctx.stroke();
      }
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (obs.kind === 'desert_rock' || obs.kind === 'forest_rock') {
    const isDesert = obs.kind === 'desert_rock';
    sprite = makeSprite(w + 6, h + 6, 3, 3, (ctx) => {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const rx = w * 0.49;
      const ry = h * 0.49;
      const rand = mulberry32(w * 37 + h * 73 + v * 19 + (isDesert ? 7 : 13));

      const drawFaceted = (scale: number, ox: number, oy: number) => {
        ctx.beginPath();
        const pts = 11;
        for (let i = 0; i < pts; i++) {
          const a = (i / pts) * Math.PI * 2;
          const jit = 0.84 + rand() * 0.18;
          const px = cx + ox + Math.cos(a) * rx * scale * jit;
          const py = cy + oy + Math.sin(a) * ry * scale * jit;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };

      ctx.fillStyle = isDesert ? '#54402d' : '#374048';
      drawFaceted(1, 0, 0);
      ctx.fill();
      ctx.strokeStyle = isDesert ? '#302317' : '#1b2025';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = isDesert ? '#70563e' : '#4d5863';
      drawFaceted(0.74, -rx * 0.1, -ry * 0.1);
      ctx.fill();

      ctx.fillStyle = isDesert ? '#8d6e51' : '#64717e';
      drawFaceted(0.42, -rx * 0.2, -ry * 0.18);
      ctx.fill();

      if (!isDesert) {
        // Organic moss patches on forest stone
        ctx.fillStyle = 'rgba(47, 87, 52, 0.85)';
        ctx.beginPath();
        ctx.ellipse(cx + rx * 0.25, cy + ry * 0.22, rx * 0.28, ry * 0.2, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  } else if (obs.kind === 'container_olive' || obs.kind === 'container_slate') {
    const isOlive = obs.kind === 'container_olive';
    sprite = makeSprite(w + 4, h + 4, 2, 2, (ctx) => {
      const horizontal = w >= h;
      const baseTop = hit ? '#94a3b8' : isOlive ? '#49553e' : '#35414f';
      const baseBot = hit ? '#64748b' : isOlive ? '#2f3827' : '#222b36';
      const grad = ctx.createLinearGradient(0, 0, horizontal ? 0 : w, horizontal ? h : 0);
      grad.addColorStop(0, baseTop);
      grad.addColorStop(1, baseBot);
      ctx.fillStyle = grad;
      roundRectPath(ctx, 0, 0, w, h, 2);
      ctx.fill();

      // Corrugated steel roof ribs with subtle highlight + shadow valley
      const step = 14;
      if (horizontal) {
        for (let rx = 10; rx < w - 10; rx += step) {
          ctx.fillStyle = 'rgba(9, 13, 18, 0.36)';
          ctx.fillRect(rx, 4, 4, h - 8);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.fillRect(rx + 4, 4, 2, h - 8);
        }
        // Cargo end door lock rods on right edge
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(w - 5, 6, 3, h - 12);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(w - 4.5, h * 0.26, 2, 6);
        ctx.fillRect(w - 4.5, h * 0.74 - 6, 2, 6);
      } else {
        for (let ry = 10; ry < h - 10; ry += step) {
          ctx.fillStyle = 'rgba(9, 13, 18, 0.36)';
          ctx.fillRect(4, ry, w - 8, 4);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.fillRect(4, ry + 4, w - 8, 2);
        }
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(6, h - 5, w - 12, 3);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(w * 0.26, h - 4.5, 6, 2);
        ctx.fillRect(w * 0.74 - 6, h - 4.5, 6, 2);
      }

      // Outer structural frame + top-left bevel
      ctx.strokeStyle = isOlive ? '#647357' : '#4b5b6e';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(1.2, 1.2, w - 2.4, h - 2.4);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(2, h - 2);
      ctx.lineTo(2, 2);
      ctx.lineTo(w - 2, 2);
      ctx.stroke();

      // Tactical cargo stencil stripe
      ctx.fillStyle = isOlive ? 'rgba(245, 158, 11, 0.26)' : 'rgba(148, 163, 184, 0.22)';
      if (horizontal && w >= 60) {
        ctx.fillRect(10, 7, 16, 3);
      } else if (!horizontal && h >= 60) {
        ctx.fillRect(7, 10, 3, 16);
      }

      // ISO steel corner castings with lift holes
      const cSz = 7;
      for (const [cx, cy] of [
        [0, 0],
        [w - cSz, 0],
        [0, h - cSz],
        [w - cSz, h - cSz],
      ]) {
        ctx.fillStyle = isOlive ? '#738266' : '#64748b';
        ctx.fillRect(cx, cy, cSz, cSz);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(cx + 2.2, cy + 2.2, 2.6, 2.6);
      }
    });
  } else if (obs.kind === 'concrete_wall') {
    sprite = makeSprite(w + 4, h + 4, 2, 2, (ctx) => {
      const rand = mulberry32(w * 19 + h * 41 + v * 11);
      ctx.fillStyle = hit ? '#94a3b8' : '#313a45';
      roundRectPath(ctx, 0, 0, w, h, 2);
      ctx.fill();

      // Chamfered top precast cap
      ctx.fillStyle = hit ? '#cbd5e1' : '#45515e';
      roundRectPath(ctx, 3, 3, Math.max(4, w - 6), Math.max(4, h - 6), 1.5);
      ctx.fill();

      // Top-left sunlight rim
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(3, h - 3);
      ctx.lineTo(3, 3);
      ctx.lineTo(w - 3, 3);
      ctx.stroke();

      // Precast expansion joints & recessed lifting eyes
      ctx.strokeStyle = 'rgba(10, 14, 20, 0.48)';
      ctx.lineWidth = 1.8;
      if (w >= h) {
        for (let sx = 42; sx < w - 16; sx += 42) {
          ctx.beginPath();
          ctx.moveTo(sx, 2);
          ctx.lineTo(sx, h - 2);
          ctx.stroke();
          ctx.fillStyle = '#1e2630';
          ctx.fillRect(sx - 10, h * 0.5 - 2, 4, 4);
        }
      } else {
        for (let sy = 42; sy < h - 16; sy += 42) {
          ctx.beginPath();
          ctx.moveTo(2, sy);
          ctx.lineTo(w - 2, sy);
          ctx.stroke();
          ctx.fillStyle = '#1e2630';
          ctx.fillRect(w * 0.5 - 2, sy - 10, 4, 4);
        }
      }

      // Subtle weathered pitting & mortar grain
      for (let i = 0; i < Math.min(40, Math.floor((w * h) / 140)); i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(15, 23, 42, 0.28)' : 'rgba(203, 213, 225, 0.08)';
        ctx.fillRect(4 + rand() * (w - 8), 4 + rand() * (h - 8), 2, 2);
      }

      ctx.strokeStyle = '#5c6a7a';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(0.8, 0.8, w - 1.6, h - 1.6);
    });
  } else if (obs.kind === 'sandbag') {
    sprite = makeSprite(w + 6, h + 6, 3, 3, (ctx) => {
      const horizontal = w >= h;
      const rand = mulberry32(w * 29 + h * 53 + v * 7);
      // Recessed base bed
      ctx.fillStyle = '#383024';
      roundRectPath(ctx, 1, 1, w - 2, h - 2, 4);
      ctx.fill();

      const drawBag = (bx: number, by: number, bw: number, bh: number, shade: number) => {
        const tone = hit ? '#d6c3a5' : shade > 0.5 ? '#7c6e55' : '#6b5e47';
        ctx.fillStyle = tone;
        roundRectPath(ctx, bx, by, bw, bh, Math.min(bw, bh) * 0.36);
        ctx.fill();
        ctx.strokeStyle = '#332b1e';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Sunlit burlap ridge
        ctx.fillStyle = 'rgba(235, 214, 179, 0.16)';
        roundRectPath(ctx, bx + 2, by + 2, Math.max(2, bw - 4), Math.max(2, bh * 0.34), 2);
        ctx.fill();

        // Stitched end seam
        ctx.strokeStyle = 'rgba(42, 34, 24, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (bw >= bh) {
          ctx.moveTo(bx + 3, by + 3);
          ctx.lineTo(bx + 3, by + bh - 3);
          ctx.moveTo(bx + bw - 3, by + 3);
          ctx.lineTo(bx + bw - 3, by + bh - 3);
        } else {
          ctx.moveTo(bx + 3, by + 3);
          ctx.lineTo(bx + bw - 3, by + 3);
          ctx.moveTo(bx + 3, by + bh - 3);
          ctx.lineTo(bx + bw - 3, by + bh - 3);
        }
        ctx.stroke();
      };

      if (horizontal) {
        const rows = Math.max(2, Math.round(h / 13));
        const rowH = h / rows;
        for (let r = 0; r < rows; r++) {
          const bagW = 20;
          const offset = (r % 2) * 9;
          for (let x = -offset; x < w; x += bagW) {
            const x0 = Math.max(0, x);
            const x1 = Math.min(w, x + bagW - 1);
            if (x1 - x0 < 5) continue;
            drawBag(x0, r * rowH + 0.5, x1 - x0, rowH - 1, rand());
          }
        }
      } else {
        const cols = Math.max(2, Math.round(w / 13));
        const colW = w / cols;
        for (let c = 0; c < cols; c++) {
          const bagH = 20;
          const offset = (c % 2) * 9;
          for (let y = -offset; y < h; y += bagH) {
            const y0 = Math.max(0, y);
            const y1 = Math.min(h, y + bagH - 1);
            if (y1 - y0 < 5) continue;
            drawBag(c * colW + 0.5, y0, colW - 1, y1 - y0, rand());
          }
        }
      }
    });
  } else if (obs.kind === 'rubble') {
    sprite = makeSprite(w + 10, h + 10, 5, 5, (ctx) => {
      const rand = mulberry32(w * 61 + h * 97 + v * 23);
      // Crushed mortar bed
      ctx.fillStyle = '#242b33';
      roundRectPath(ctx, 1, 1, w - 2, h - 2, 5);
      ctx.fill();

      // Twisted steel rebar rods underneath slabs
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2, h * 0.28);
      ctx.lineTo(w * 0.58, h * 0.68);
      ctx.moveTo(w * 0.72, -2);
      ctx.lineTo(w * 0.38, h - 2);
      ctx.stroke();

      // Overlapping broken concrete chunks
      const slabCount = 6;
      for (let i = 0; i < slabCount; i++) {
        const sw = w * (0.28 + rand() * 0.28);
        const sh = h * (0.28 + rand() * 0.28);
        const sx = rand() * Math.max(4, w - sw);
        const sy = rand() * Math.max(4, h - sh);
        ctx.save();
        ctx.translate(sx + sw * 0.5, sy + sh * 0.5);
        ctx.rotate((rand() - 0.5) * 0.55);
        ctx.fillStyle = i % 2 === 0 ? '#3f4954' : '#313942';
        roundRectPath(ctx, -sw * 0.5, -sh * 0.5, sw, sh, 2);
        ctx.fill();
        ctx.strokeStyle = '#14191f';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = 'rgba(226, 232, 240, 0.1)';
        ctx.fillRect(-sw * 0.42, -sh * 0.42, sw * 0.6, 2);
        ctx.restore();
      }
    });
  } else if (obs.kind === 'fallen_log') {
    sprite = makeSprite(w + 6, h + 6, 3, 3, (ctx) => {
      const horizontal = w >= h;
      const rand = mulberry32(w * 31 + h * 47 + v * 13);
      const grad = ctx.createLinearGradient(0, 0, horizontal ? 0 : w, horizontal ? h : 0);
      grad.addColorStop(0, '#614027');
      grad.addColorStop(0.45, '#4c311d');
      grad.addColorStop(1, '#2d1c10');
      ctx.fillStyle = grad;
      roundRectPath(ctx, 0, 0, w, h, Math.min(w, h) * 0.35);
      ctx.fill();
      ctx.strokeStyle = '#1f1209';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Bark grain furrows
      ctx.strokeStyle = 'rgba(24, 14, 7, 0.55)';
      ctx.lineWidth = 1.5;
      if (horizontal) {
        for (let y = 5; y < h - 4; y += 5) {
          ctx.beginPath();
          ctx.moveTo(6, y);
          ctx.quadraticCurveTo(w * 0.5, y + (rand() - 0.5) * 3, w - 6, y);
          ctx.stroke();
        }
        // Cut heartwood ends
        ctx.fillStyle = '#9a7148';
        ctx.beginPath();
        ctx.ellipse(3, h * 0.5, 2.8, h * 0.38, 0, 0, Math.PI * 2);
        ctx.ellipse(w - 3, h * 0.5, 2.8, h * 0.38, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (let x = 5; x < w - 4; x += 5) {
          ctx.beginPath();
          ctx.moveTo(x, 6);
          ctx.quadraticCurveTo(x + (rand() - 0.5) * 3, h * 0.5, x, h - 6);
          ctx.stroke();
        }
        ctx.fillStyle = '#9a7148';
        ctx.beginPath();
        ctx.ellipse(w * 0.5, 3, w * 0.38, 2.8, 0, 0, Math.PI * 2);
        ctx.ellipse(w * 0.5, h - 3, w * 0.38, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Organic moss cushions
      ctx.fillStyle = 'rgba(54, 98, 56, 0.78)';
      ctx.beginPath();
      ctx.ellipse(w * 0.36, h * 0.4, Math.max(5, w * 0.14), Math.max(4, h * 0.24), 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w * 0.68, h * 0.62, Math.max(4, w * 0.1), Math.max(3, h * 0.18), -0.4, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  if (sprite) obstacleSpriteCache.set(key, sprite);
  return sprite;
}

const trunkSpriteCache = new Map<string, SpriteEntry>();

export function getTreeTrunkSprite(trunkR: number, variant: number): SpriteEntry | null {
  const bucketR = Math.round(trunkR);
  const v = ((variant % 3) + 3) % 3;
  const key = `trunk_${bucketR}_v${v}`;
  const cached = trunkSpriteCache.get(key);
  if (cached) return cached;

  const size = Math.ceil(bucketR * 3.4 + 12);
  const half = size * 0.5;
  const sprite = makeSprite(size, size, half, half, (ctx) => {
    const rand = mulberry32(733 + v * 97 + bucketR * 23);

    // Flared surface roots gripping forest soil
    ctx.strokeStyle = '#2d1c10';
    ctx.lineWidth = Math.max(3, bucketR * 0.34);
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + v * 0.45 + rand() * 0.25;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * bucketR * 0.45, Math.sin(a) * bucketR * 0.45);
      ctx.quadraticCurveTo(
        Math.cos(a + 0.15) * bucketR * 1.05,
        Math.sin(a + 0.15) * bucketR * 1.05,
        Math.cos(a) * bucketR * 1.48,
        Math.sin(a) * bucketR * 1.48
      );
      ctx.stroke();
    }

    // Main bark trunk cylinder
    const grad = ctx.createRadialGradient(-bucketR * 0.22, -bucketR * 0.22, 1, 0, 0, bucketR);
    grad.addColorStop(0, '#6a462b');
    grad.addColorStop(0.65, '#422a19');
    grad.addColorStop(1, '#24160c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, bucketR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#180e07';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Moss patch on north-west root collar
    ctx.fillStyle = 'rgba(49, 92, 52, 0.72)';
    ctx.beginPath();
    ctx.ellipse(-bucketR * 0.42, -bucketR * 0.32, bucketR * 0.45, bucketR * 0.28, -0.5, 0, Math.PI * 2);
    ctx.fill();
  });

  if (sprite) trunkSpriteCache.set(key, sprite);
  return sprite;
}

const pickupSpriteCache = new Map<PickupKind, SpriteEntry>();

export function getPickupSprite(kind: PickupKind): SpriteEntry | null {
  const cached = pickupSpriteCache.get(kind);
  if (cached) return cached;

  const sprite = makeSprite(36, 32, 18, 16, (ctx) => {
    if (kind === 'medkit') {
      // Tactical field trauma case
      ctx.fillStyle = '#064e3b';
      roundRectPath(ctx, -14, -11, 28, 22, 3.5);
      ctx.fill();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Top carry handle & latches
      ctx.fillStyle = '#022c22';
      roundRectPath(ctx, -5, -13.5, 10, 3.2, 1);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-10, -11.5, 3, 2.5);
      ctx.fillRect(7, -11.5, 3, 2.5);

      // Molded recess + crisp white medical cross
      ctx.fillStyle = '#04392c';
      roundRectPath(ctx, -9, -7, 18, 14, 2);
      ctx.fill();
      ctx.fillStyle = '#ecfdf5';
      ctx.fillRect(-2, -5.2, 4, 10.4);
      ctx.fillRect(-5.2, -2, 10.4, 4);
    } else if (kind === 'ammo') {
      // Stamped olive military ammo box with brass cartridges
      ctx.fillStyle = '#3f4d28';
      roundRectPath(ctx, -14, -10.5, 28, 21, 2.2);
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Lid seam & steel clasp
      ctx.fillStyle = '#29331a';
      ctx.fillRect(-13, -7, 26, 3.5);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-2.5, -10, 5, 4.5);

      // Three upright brass cartridges stencil/emblem
      for (const ox of [-5.5, 0, 5.5]) {
        ctx.fillStyle = '#d97706';
        ctx.fillRect(ox - 1.6, -1.5, 3.2, 7.5);
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(ox - 1.5, -1.5);
        ctx.lineTo(ox, -5);
        ctx.lineTo(ox + 1.5, -1.5);
        ctx.closePath();
        ctx.fill();
      }
    } else if (kind === 'armor') {
      // Ballistic ceramic armor carrier crate
      ctx.fillStyle = '#172554';
      roundRectPath(ctx, -14, -11, 28, 22, 3);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Beveled Kevlar plate shield emblem
      ctx.fillStyle = '#1e3a8a';
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(7, -4.2);
      ctx.lineTo(6, 2.5);
      ctx.lineTo(0, 7.2);
      ctx.lineTo(-6, 2.5);
      ctx.lineTo(-7, -4.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(-1.2, -3.2, 2.4, 6.4);
    } else {
      // Frag & tactical canister box
      ctx.fillStyle = '#27272a';
      roundRectPath(ctx, -14, -10.5, 28, 21, 2.8);
      ctx.fill();
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = 'rgba(251, 146, 60, 0.85)';
      ctx.fillRect(-12, 4.5, 24, 2.4);

      // M67 grenade icon in center
      ctx.fillStyle = '#4d7c0f';
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#bef264';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-1.8, -6.8, 3.6, 2.4);
    }
  });

  if (sprite) pickupSpriteCache.set(kind, sprite);
  return sprite;
}

const throwableSpriteCache = new Map<'grenade' | 'flare', SpriteEntry>();

export function getThrowableSprite(kind: 'grenade' | 'flare'): SpriteEntry | null {
  const cached = throwableSpriteCache.get(kind);
  if (cached) return cached;

  const sprite =
    kind === 'grenade'
      ? makeSprite(20, 20, 10, 10, (ctx) => {
          // M67 olive steel fragmentation body
          const grad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 6.8);
          grad.addColorStop(0, '#65a30d');
          grad.addColorStop(0.65, '#3f6212');
          grad.addColorStop(1, '#1a2e05');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, 6.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090d12';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // Fragmentation seam equator + spoon lever
          ctx.strokeStyle = 'rgba(163, 230, 53, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-5.5, 0);
          ctx.lineTo(5.5, 0);
          ctx.stroke();

          // Fuse collar + curved spoon
          ctx.fillStyle = '#94a3b8';
          roundRectPath(ctx, -2.2, -7.8, 4.4, 3, 0.7);
          ctx.fill();
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(2, -6.5);
          ctx.quadraticCurveTo(6.2, -3, 5.2, 3.5);
          ctx.stroke();
        })
      : makeSprite(22, 12, 11, 6, (ctx) => {
          // Crimson signal flare canister + knurled silver striker cap
          ctx.fillStyle = '#991b1b';
          roundRectPath(ctx, -7, -2.4, 11, 4.8, 1);
          ctx.fill();
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(-5.5, -1.5, 8.5, 1.3);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-3.5, -2.4, 2, 4.8);
          ctx.fillStyle = '#cbd5e1';
          roundRectPath(ctx, 3.8, -2.5, 3.4, 5, 0.7);
          ctx.fill();
          ctx.strokeStyle = '#090d12';
          ctx.lineWidth = 0.9;
          ctx.strokeRect(-7, -2.4, 14.2, 4.8);
        });

  if (sprite) throwableSpriteCache.set(kind, sprite);
  return sprite;
}

const objectiveSpriteCache = new Map<string, SpriteEntry>();

export function getObjectiveSprite(
  kind: ObjectiveKind,
  active: boolean,
  completed: boolean,
  hit: boolean
): SpriteEntry | null {
  const key = `${kind}_${active ? 1 : 0}_${completed ? 1 : 0}_${hit ? 1 : 0}`;
  const cached = objectiveSpriteCache.get(key);
  if (cached) return cached;

  let sprite: SpriteEntry | null = null;
  if (kind === 'terminal') {
    sprite = makeSprite(52, 52, 26, 26, (ctx) => {
      // Ruggedized field command console
      ctx.fillStyle = '#1e293b';
      roundRectPath(ctx, -18, -18, 36, 36, 4);
      ctx.fill();
      ctx.strokeStyle = completed ? '#10b981' : active ? '#f59e0b' : '#475569';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Recessed dual display bay
      ctx.fillStyle = '#090d12';
      roundRectPath(ctx, -13, -13, 26, 14, 2);
      ctx.fill();
      ctx.fillStyle = completed ? '#34d399' : active ? '#fbbf24' : '#334155';
      ctx.fillRect(-10.5, -10.5, 11, 9);
      ctx.fillStyle = completed ? '#10b981' : active ? '#38bdf8' : '#1e293b';
      ctx.fillRect(2.5, -10.5, 8, 9);

      // Tactile keypad matrix & corner bolts
      ctx.fillStyle = '#334155';
      for (let kx = -11; kx <= 8; kx += 5) {
        ctx.fillRect(kx, 4, 3.5, 3.5);
        ctx.fillRect(kx, 9, 3.5, 3.5);
      }
      // Corner antenna stud
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(14, -14, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (kind === 'relay') {
    sprite = makeSprite(54, 54, 27, 27, (ctx) => {
      // Armored octagonal relay pedestal
      ctx.fillStyle = hit ? '#fecaca' : '#26303d';
      roundRectPath(ctx, -17, -17, 34, 34, 6);
      ctx.fill();
      ctx.strokeStyle = completed ? '#475569' : '#ef4444';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Dish & cooling fins
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 10);
      ctx.stroke();

      ctx.fillStyle = completed ? '#475569' : '#f87171';
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (kind === 'demo_charge') {
    sprite = makeSprite(48, 48, 24, 24, (ctx) => {
      ctx.fillStyle = '#292524';
      roundRectPath(ctx, -16, -15, 32, 30, 3.5);
      ctx.fill();
      ctx.strokeStyle = completed ? '#10b981' : active ? '#f59e0b' : '#57534e';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Strapped explosive bricks
      ctx.fillStyle = '#44403c';
      ctx.fillRect(-11, -10, 9.5, 20);
      ctx.fillRect(1.5, -10, 9.5, 20);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-12, -3, 24, 6);
      ctx.fillStyle = completed ? '#34d399' : '#ef4444';
      ctx.fillRect(-4, -1.8, 8, 3.6);
    });
  }

  if (sprite) objectiveSpriteCache.set(key, sprite);
  return sprite;
}

export function getTreeCanopySprite(
  trunkR: number,
  variant: number
): SpriteEntry | null {
  const bucketR = Math.round(trunkR);
  const v = ((variant % 3) + 3) % 3;
  const key = `canopy_${bucketR}_v${v}`;
  const cached = canopySpriteCache.get(key);
  if (cached) return cached;

  const canopyR = bucketR * 2.2;
  const size = Math.ceil(canopyR * 2 + 16);
  const half = size * 0.5;

  const sprite = makeSprite(size, size, half, half, (ctx) => {
    const rand = mulberry32(901 + v * 131 + bucketR * 17);

    // Outer scalloped foliage silhouette
    ctx.fillStyle = '#18361e';
    ctx.beginPath();
    const lobes = 9;
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2;
      const dist = canopyR * (0.48 + rand() * 0.1);
      const lr = canopyR * (0.46 + rand() * 0.08);
      ctx.moveTo(Math.cos(a) * dist + lr, Math.sin(a) * dist);
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, lr, 0, Math.PI * 2);
    }
    ctx.fill();

    // Mid crown clusters
    ctx.fillStyle = '#234b2a';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const dist = canopyR * (0.24 + rand() * 0.14);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, canopyR * 0.44, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sunlit top-left leaf highlights
    ctx.fillStyle = '#31683a';
    ctx.beginPath();
    ctx.arc(-canopyR * 0.18, -canopyR * 0.22, canopyR * 0.42, 0, Math.PI * 2);
    ctx.arc(canopyR * 0.1, -canopyR * 0.14, canopyR * 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Fine foliage flecks
    ctx.fillStyle = 'rgba(134, 239, 172, 0.16)';
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * canopyR * 0.72;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 2.2 + rand() * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  if (sprite) canopySpriteCache.set(key, sprite);
  return sprite;
}
