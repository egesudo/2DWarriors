import { CameraSystem } from './camera';
import { ENEMY_ARCHETYPES, WEAPON_SLOTS, WEAPONS } from './config';
import {
  DamageIndicator,
  Decal,
  DyingEnemy,
  EnemyEntity,
  FlareEntity,
  FloatingText,
  FloorZone,
  GrenadeEntity,
  Hazard,
  LightSource,
  MapTheme,
  ObjectiveNode,
  Obstacle,
  Particle,
  Pickup,
  PlayerEntity,
  Projectile,
  CrosshairColor,
} from './types';
import {
  SpriteEntry,
  WeaponSpriteKind,
  getBiomePattern,
  getCharacterBodySprite,
  getHelmetSprite,
  getObjectiveSprite,
  getObstacleSprite,
  getPickupSprite,
  getThrowableSprite,
  getTreeCanopySprite,
  getTreeTrunkSprite,
  getWeaponSprite,
} from './sprites';

function drawSpriteCentered(
  ctx: CanvasRenderingContext2D,
  sprite: SpriteEntry | null,
  x = 0,
  y = 0
): void {
  if (!sprite) return;
  ctx.drawImage(
    sprite.canvas,
    x - sprite.anchorX,
    y - sprite.anchorY,
    sprite.logicalW,
    sprite.logicalH
  );
}

function drawMuzzleLightBloom(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rgb: string
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const grad = ctx.createRadialGradient(x, y, 2, x, y, radius);
  grad.addColorStop(0, `rgba(${rgb}, 0.34)`);
  grad.addColorStop(0.45, `rgba(${rgb}, 0.14)`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawArticulatedArm(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  hx: number,
  hy: number,
  bendSign: 1 | -1,
  sleeveColor: string,
  cuffColor: string,
  thickness: number,
  isHit: boolean
): void {
  const dx = hx - sx;
  const dy = hy - sy;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const bendAmt = Math.min(4.2, Math.max(1.2, (20 - dist) * 0.28 + 1.8)) * bendSign;
  const ex = sx + dx * 0.48 + nx * bendAmt;
  const ey = sy + dy * 0.48 + ny * bendAmt;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Subtle dark armor outline
  ctx.strokeStyle = '#090d12';
  ctx.lineWidth = thickness + 1.8;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.lineTo(hx, hy);
  ctx.stroke();

  // Upper tactical sleeve
  ctx.strokeStyle = isHit ? '#fecaca' : sleeveColor;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Forearm cuff & bracer
  ctx.strokeStyle = isHit ? '#ffffff' : cuffColor;
  ctx.lineWidth = Math.max(2.6, thickness - 0.6);
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(hx, hy);
  ctx.stroke();

  // Elbow armor pad
  ctx.fillStyle = isHit ? '#fecaca' : '#1e293b';
  ctx.beginPath();
  ctx.arc(ex, ey, thickness * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface RenderState {
  theme: MapTheme;
  mapWidth: number;
  mapHeight: number;
  floorZones: FloorZone[];
  obstacles: Obstacle[];
  lights: LightSource[];
  decals: Decal[];
  objectiveNodes: ObjectiveNode[];
  hazards: Hazard[];
  pickups: Pickup[];
  enemies: EnemyEntity[];
  dyingEnemies: DyingEnemy[];
  player: PlayerEntity;
  projectiles: Projectile[];
  grenades: GrenadeEntity[];
  flares: FlareEntity[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  damageIndicators: DamageIndicator[];
  mouseScreenX: number;
  mouseScreenY: number;
  hitMarkerTimer: number;
  hitMarkerKill: boolean;
  timeSec: number;
  crosshairColor: CrosshairColor;
}

const BIOME_AMBIENT_DARKNESS: Record<MapTheme, string> = {
  forest: 'rgba(4, 10, 8, 0.72)',
  industrial: 'rgba(6, 9, 15, 0.64)',
  urban: 'rgba(6, 9, 16, 0.56)',
  proving_ground: 'rgba(7, 11, 16, 0.36)',
  desert: 'rgba(14, 10, 6, 0.22)',
};

let lightMaskCanvas: HTMLCanvasElement | null = null;
function getLightMaskCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const targetW = Math.max(1, Math.ceil(width));
  const targetH = Math.max(1, Math.ceil(height));
  if (!lightMaskCanvas) {
    lightMaskCanvas = document.createElement('canvas');
  }
  if (lightMaskCanvas.width !== targetW || lightMaskCanvas.height !== targetH) {
    lightMaskCanvas.width = targetW;
    lightMaskCanvas.height = targetH;
  }
  return lightMaskCanvas;
}

function punchRadialLight(
  lCtx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  coreStop = 0.35,
  strength = 1
): void {
  if (radius <= 2 || strength <= 0.01) return;
  const grad = lCtx.createRadialGradient(x, y, Math.max(2, radius * 0.06), x, y, radius);
  grad.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
  grad.addColorStop(coreStop, `rgba(0, 0, 0, ${strength * 0.86})`);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  lCtx.fillStyle = grad;
  lCtx.beginPath();
  lCtx.arc(x, y, radius, 0, Math.PI * 2);
  lCtx.fill();
}

function renderDarknessAndIllumination(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CameraSystem,
  state: RenderState
): void {
  const maskCanvas = getLightMaskCanvas(width, height);
  if (!maskCanvas) return;
  const lCtx = maskCanvas.getContext('2d');
  if (!lCtx) return;

  lCtx.save();
  lCtx.globalCompositeOperation = 'source-over';
  lCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
  lCtx.fillStyle = BIOME_AMBIENT_DARKNESS[state.theme] ?? BIOME_AMBIENT_DARKNESS.industrial;
  lCtx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);

  lCtx.translate(width * 0.5 + camera.shakeOffsetX, height * 0.5 + camera.shakeOffsetY);
  lCtx.scale(camera.zoom, camera.zoom);
  lCtx.translate(-camera.x, -camera.y);
  lCtx.globalCompositeOperation = 'destination-out';

  // 1. Static map floodlights
  for (const light of state.lights) {
    punchRadialLight(lCtx, light.x, light.y, light.radius * 1.15, 0.32, 0.94);
  }

  // 2. Active objective beacons & extraction pads
  for (const node of state.objectiveNodes) {
    if (node.kind === 'protect_core' || node.protectActive) {
      punchRadialLight(lCtx, node.x, node.y, 195, 0.34, 0.88);
    } else if (node.kind === 'extraction' && node.active) {
      punchRadialLight(lCtx, node.x, node.y, 175, 0.3, 0.85);
    } else if (node.active && !node.completed) {
      punchRadialLight(lCtx, node.x, node.y, 115, 0.3, 0.72);
    }
  }

  // 3. Live electrical / steam hazard glows
  for (const hz of state.hazards) {
    if (hz.kind === 'power_line' && (hz.phase === 'active' || hz.phase === 'warning')) {
      const mx = (hz.x + (hz.x2 ?? hz.x)) * 0.5;
      const my = (hz.y + (hz.y2 ?? hz.y)) * 0.5;
      punchRadialLight(lCtx, mx, my, hz.phase === 'active' ? 115 : 70, 0.25, 0.75);
    } else if (hz.kind === 'steam_vent' && (hz.phase === 'active' || hz.phase === 'warning')) {
      punchRadialLight(lCtx, hz.x, hz.y, 80, 0.25, 0.55);
    } else if (hz.kind === 'shock_mine' && hz.phase === 'warning') {
      punchRadialLight(lCtx, hz.x, hz.y, 90, 0.25, 0.75);
    }
  }

  // 4. Operative personal visibility aura & directional headlamp cone
  const p = state.player;
  punchRadialLight(lCtx, p.x, p.y, 165, 0.36, 0.96);

  const coneRange = p.ads ? 440 : 355;
  const coneHalfAngle = p.ads ? 0.33 : 0.48;
  const coneGrad = lCtx.createRadialGradient(p.x, p.y, 18, p.x, p.y, coneRange);
  coneGrad.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
  coneGrad.addColorStop(0.58, 'rgba(0, 0, 0, 0.78)');
  coneGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  lCtx.fillStyle = coneGrad;
  lCtx.beginPath();
  lCtx.moveTo(p.x, p.y);
  lCtx.arc(p.x, p.y, coneRange, p.angle - coneHalfAngle, p.angle + coneHalfAngle);
  lCtx.closePath();
  lCtx.fill();

  // 5. Active dynamic tactical flares
  for (const fl of state.flares) {
    const fade = Math.min(1, fl.burnTimer / 1.8);
    const flicker =
      0.94 +
      0.06 *
        Math.sin(state.timeSec * 21 + fl.flickerSeed) *
        Math.cos(state.timeSec * 13 + fl.flickerSeed);
    const rad = fl.lightRadius * flicker * (0.45 + 0.55 * fade);
    punchRadialLight(lCtx, fl.x, fl.y - fl.z * 0.4, rad, 0.44, 0.99 * fade);
  }

  // 6. Dynamic muzzle flashes & explosion fireballs
  if (p.muzzleFlashTimer > 0 && !p.reloading) {
    punchRadialLight(
      lCtx,
      p.x + Math.cos(p.angle) * 34,
      p.y + Math.sin(p.angle) * 34,
      140,
      0.3,
      0.85
    );
  }
  for (const en of state.enemies) {
    if (en.muzzleFlashTimer > 0) {
      punchRadialLight(
        lCtx,
        en.x + Math.cos(en.angle) * 28,
        en.y + Math.sin(en.angle) * 28,
        105,
        0.25,
        0.72
      );
    }
  }
  for (const pt of state.particles) {
    if (pt.kind === 'flash' || pt.kind === 'fireball') {
      const ratio = Math.max(0, pt.life / pt.maxLife);
      punchRadialLight(lCtx, pt.x, pt.y, pt.size * 3.4, 0.3, Math.min(1, ratio * 1.1));
    }
  }

  lCtx.restore();

  // Composite ambient darkness mask onto main canvas
  ctx.drawImage(maskCanvas, 0, 0, width, height);
}

export function renderGameFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CameraSystem,
  state: RenderState
): void {
  ctx.save();

  const themePalette: Record<
    MapTheme,
    { voidBg: string; groundBg: string; gridColor: string; borderColor: string; trimColor: string }
  > = {
    industrial: {
      voidBg: '#0c1015',
      groundBg: '#151b22',
      gridColor: 'rgba(148, 163, 184, 0.05)',
      borderColor: '#334155',
      trimColor: 'rgba(245, 158, 11, 0.25)',
    },
    desert: {
      voidBg: '#18120c',
      groundBg: '#2b2217',
      gridColor: 'rgba(214, 179, 132, 0.055)',
      borderColor: '#5c4630',
      trimColor: 'rgba(217, 155, 67, 0.28)',
    },
    urban: {
      voidBg: '#0a0d12',
      groundBg: '#131820',
      gridColor: 'rgba(148, 163, 184, 0.045)',
      borderColor: '#374151',
      trimColor: 'rgba(245, 158, 11, 0.22)',
    },
    forest: {
      voidBg: '#0a110c',
      groundBg: '#142016',
      gridColor: 'rgba(134, 239, 172, 0.04)',
      borderColor: '#2c3e2e',
      trimColor: 'rgba(74, 222, 128, 0.18)',
    },
    proving_ground: {
      voidBg: '#0b0f14',
      groundBg: '#171f27',
      gridColor: 'rgba(148, 163, 184, 0.065)',
      borderColor: '#364352',
      trimColor: 'rgba(245, 158, 11, 0.28)',
    },
  };
  const palette = themePalette[state.theme] ?? themePalette.industrial;

  ctx.fillStyle = palette.voidBg;
  ctx.fillRect(0, 0, width, height);

  ctx.translate(width * 0.5 + camera.shakeOffsetX, height * 0.5 + camera.shakeOffsetY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // 1. Arena Base Surface & Seamless Biome Texture
  const biomePattern = getBiomePattern(ctx, state.theme);
  ctx.fillStyle = biomePattern ?? palette.groundBg;
  ctx.fillRect(0, 0, state.mapWidth, state.mapHeight);

  ctx.strokeStyle = palette.gridColor;
  ctx.globalAlpha = biomePattern ? 0.55 : 1;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= state.mapWidth; x += 60) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, state.mapHeight);
  }
  for (let y = 0; y <= state.mapHeight; y += 60) {
    ctx.moveTo(0, y);
    ctx.lineTo(state.mapWidth, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  if (state.theme === 'desert') {
    ctx.strokeStyle = 'rgba(217, 179, 130, 0.05)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let y = 80; y < state.mapHeight; y += 160) {
      for (let x = 60; x < state.mapWidth - 120; x += 280) {
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 90, y - 16, x + 190, y + 4);
      }
    }
    ctx.stroke();
  } else if (state.theme === 'forest') {
    ctx.fillStyle = 'rgba(74, 222, 128, 0.04)';
    for (let y = 90; y < state.mapHeight - 60; y += 180) {
      for (let x = 90; x < state.mapWidth - 60; x += 210) {
        const jx = x + ((y * 17) % 55);
        const jy = y + ((x * 13) % 45);
        ctx.beginPath();
        ctx.arc(jx, jy, 18, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 2. Floor Zones (terrain/roads first, then structures)
  const isBaseZone = (k: FloorZone['kind']) =>
    k === 'road' ||
    k === 'sand' ||
    k === 'dune' ||
    k === 'dirt_track' ||
    k === 'grass_clearing' ||
    k === 'range_lane';

  for (const zone of state.floorZones) {
    if (isBaseZone(zone.kind)) drawFloorZone(ctx, zone);
  }
  for (const zone of state.floorZones) {
    if (!isBaseZone(zone.kind)) drawFloorZone(ctx, zone);
  }

  // Perimeter Boundary
  ctx.strokeStyle = palette.borderColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, state.mapWidth - 8, state.mapHeight - 8);
  ctx.strokeStyle = palette.trimColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, state.mapWidth - 28, state.mapHeight - 28);

  // 3. Decals
  for (const d of state.decals) {
    drawDecal(ctx, d);
  }

  // 4. Objective Nodes
  for (const node of state.objectiveNodes) {
    drawObjectiveNode(ctx, node, state.timeSec);
  }

  // 4b. Environmental Hazards
  for (const hz of state.hazards) {
    drawHazard(ctx, hz, state.timeSec);
  }

  // 5. Pickups
  for (const pk of state.pickups) {
    drawPickup(ctx, pk, state.timeSec);
  }

  // 6. Dying Enemies (animated collapse)
  for (const de of state.dyingEnemies) {
    drawDyingEnemy(ctx, de);
  }

  // 7. Obstacles / Cover (tree trunks drawn here, canopies overlaid after actors)
  for (const obs of state.obstacles) {
    if (obs.hp <= 0) continue;
    drawObstacle(ctx, obs, state.timeSec);
  }

  // 8. Enemies
  for (const en of state.enemies) {
    drawEnemy(ctx, en);
  }

  // 9. Grenade Aiming Trajectory Preview (below airborne grenades & player)
  if (state.player.grenadeAiming && state.player.grenadeAimTarget) {
    drawGrenadeAimPreview(ctx, state.player, state.player.grenadeAimTarget, state.timeSec);
  }

  // 10. Player Operative
  drawPlayer(ctx, state.player);

  // 11. Grenades & Tactical Flares
  for (const gr of state.grenades) {
    drawGrenade(ctx, gr);
  }
  for (const fl of state.flares) {
    drawFlare(ctx, fl, state.timeSec);
  }

  // 12. Projectiles
  for (const pr of state.projectiles) {
    drawProjectile(ctx, pr);
  }

  // 13. Particles
  for (const pt of state.particles) {
    drawParticle(ctx, pt);
  }

  // 13b. Translucent Overhead Tree Canopies (keeps combat beneath trees readable)
  for (const obs of state.obstacles) {
    if (obs.hp > 0 && obs.kind === 'tree') {
      drawTreeCanopy(ctx, obs, state.timeSec);
    }
  }

  // 14. Static Floodlight Pools & Subtle Headlamp Cone Tint
  for (const light of state.lights) {
    const grad = ctx.createRadialGradient(light.x, light.y, 10, light.x, light.y, light.radius);
    grad.addColorStop(0, light.color);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(light.x, light.y, light.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  {
    const p = state.player;
    const coneRange = p.ads ? 410 : 325;
    const coneHalfAngle = p.ads ? 0.31 : 0.44;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const beamGrad = ctx.createRadialGradient(p.x, p.y, 14, p.x, p.y, coneRange);
    beamGrad.addColorStop(0, 'rgba(226, 232, 240, 0.08)');
    beamGrad.addColorStop(0.55, 'rgba(226, 232, 240, 0.035)');
    beamGrad.addColorStop(1, 'rgba(226, 232, 240, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.arc(p.x, p.y, coneRange, p.angle - coneHalfAngle, p.angle + coneHalfAngle);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // Exit world transform cleanly for screen-space darkness compositing

  // 14b. Biome Darkness Veil with Light Cutouts (Floodlights, Headlamp, Flares, Flashes)
  renderDarknessAndIllumination(ctx, width, height, camera, state);

  // 15. Over-Darkness Tactical Readouts (Warm Flare Atmospheric Glow, Enemy Reveal Rings, Laser Telegraphs, Popups)
  ctx.save();
  ctx.translate(width * 0.5 + camera.shakeOffsetX, height * 0.5 + camera.shakeOffsetY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // Warm crimson-amber atmospheric bloom over active flares
  for (const fl of state.flares) {
    const fade = Math.min(1, fl.burnTimer / 1.8);
    const flicker =
      0.94 +
      0.06 *
        Math.sin(state.timeSec * 21 + fl.flickerSeed) *
        Math.cos(state.timeSec * 13 + fl.flickerSeed);
    const bloomR = fl.lightRadius * 0.85 * flicker;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fGrad = ctx.createRadialGradient(fl.x, fl.y - fl.z * 0.4, 4, fl.x, fl.y - fl.z * 0.4, bloomR);
    fGrad.addColorStop(0, `rgba(253, 164, 175, ${0.26 * fade})`);
    fGrad.addColorStop(0.35, `rgba(251, 113, 133, ${0.12 * fade})`);
    fGrad.addColorStop(0.7, `rgba(251, 146, 60, ${0.05 * fade})`);
    fGrad.addColorStop(1, 'rgba(251, 113, 133, 0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.arc(fl.x, fl.y - fl.z * 0.4, bloomR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Laser Telegraphs (Sniper & Boss stay readable over darkness)
  for (const en of state.enemies) {
    if ((en.type === 'sniper' || en.type === 'boss') && en.aiState === 'TELEGRAPH' && en.aimTargetPos) {
      const maxT = ENEMY_ARCHETYPES[en.type].telegraphSec || 1;
      const progress = 1 - en.telegraphTimer / maxT;
      ctx.save();
      ctx.strokeStyle =
        en.type === 'boss'
          ? `rgba(251, 191, 36, ${0.5 + progress * 0.45})`
          : progress > 0.68
          ? `rgba(239, 68, 68, ${0.55 + progress * 0.4})`
          : `rgba(245, 158, 11, ${0.35 + progress * 0.35})`;
      ctx.lineWidth = en.type === 'boss' ? 3 : progress > 0.68 ? 2.2 : 1.4;
      ctx.setLineDash(progress > 0.72 ? [] : [8, 6]);
      ctx.beginPath();
      ctx.moveTo(en.x, en.y);
      ctx.lineTo(en.aimTargetPos.x, en.aimTargetPos.y);
      ctx.stroke();
      ctx.restore();
    }

    // Tactical highlight brackets for enemies revealed by an active flare
    if ((en.flareLitTimer ?? 0) > 0) {
      const pulse = 0.65 + 0.35 * Math.sin(state.timeSec * 10);
      const r = en.radius + 7;
      ctx.save();
      ctx.strokeStyle = `rgba(251, 113, 133, ${0.72 * pulse})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(en.x, en.y, r, -0.55, 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(en.x, en.y, r, Math.PI - 0.55, Math.PI + 0.55);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Floating Popups
  for (const ft of state.floatingTexts) {
    const alpha = Math.min(1, ft.life / ft.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#090d12';
    ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  ctx.restore();

  // 16. Tactical Vignette & Low-HP Alert
  if (state.player.hp <= 30) {
    const pulse = 0.22 + 0.14 * Math.sin(state.timeSec * 7);
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      height * 0.28,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(220, 38, 38, ${pulse})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  } else if (state.player.ads) {
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      height * 0.34,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(8, 12, 18, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  // 17. Directional Damage Arcs
  const playerScreen = camera.worldToScreen(state.player.x, state.player.y);
  for (const ind of state.damageIndicators) {
    const alpha = Math.min(1, ind.life / ind.maxLife);
    ctx.save();
    ctx.translate(playerScreen.x, playerScreen.y);
    ctx.rotate(ind.angleFromPlayer);
    ctx.strokeStyle = `rgba(239, 68, 68, ${alpha * 0.9})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 56, -0.42, 0.42);
    ctx.stroke();
    ctx.restore();
  }

  // 18. Dynamic Reticle
  drawReticle(ctx, state);
}

function drawFloorZone(ctx: CanvasRenderingContext2D, zone: FloorZone): void {
  ctx.save();
  if (zone.kind === 'road') {
    ctx.fillStyle = '#11161c';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);

    const horizontal = zone.w >= zone.h;
    // Raised concrete road curbs
    ctx.fillStyle = '#252f3a';
    if (horizontal) {
      ctx.fillRect(zone.x, zone.y, zone.w, 5);
      ctx.fillRect(zone.x, zone.y + zone.h - 5, zone.w, 5);
    } else {
      ctx.fillRect(zone.x, zone.y, 5, zone.h);
      ctx.fillRect(zone.x + zone.w - 5, zone.y, 5, zone.h);
    }

    // Subtle dual tire-wear grooves
    ctx.fillStyle = 'rgba(5, 8, 12, 0.32)';
    if (horizontal) {
      ctx.fillRect(zone.x, zone.y + zone.h * 0.28, zone.w, zone.h * 0.12);
      ctx.fillRect(zone.x, zone.y + zone.h * 0.6, zone.w, zone.h * 0.12);
    } else {
      ctx.fillRect(zone.x + zone.w * 0.28, zone.y, zone.w * 0.12, zone.h);
      ctx.fillRect(zone.x + zone.w * 0.6, zone.y, zone.w * 0.12, zone.h);
    }

    // Shoulder lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(zone.x, zone.y + 9);
      ctx.lineTo(zone.x + zone.w, zone.y + 9);
      ctx.moveTo(zone.x, zone.y + zone.h - 9);
      ctx.lineTo(zone.x + zone.w, zone.y + zone.h - 9);
    } else {
      ctx.moveTo(zone.x + 9, zone.y);
      ctx.lineTo(zone.x + 9, zone.y + zone.h);
      ctx.moveTo(zone.x + zone.w - 9, zone.y);
      ctx.lineTo(zone.x + zone.w - 9, zone.y + zone.h);
    }
    ctx.stroke();

    // Dashed amber centerline
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.32)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([22, 18]);
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(zone.x, zone.y + zone.h * 0.5);
      ctx.lineTo(zone.x + zone.w, zone.y + zone.h * 0.5);
    } else {
      ctx.moveTo(zone.x + zone.w * 0.5, zone.y);
      ctx.lineTo(zone.x + zone.w * 0.5, zone.y + zone.h);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (zone.kind === 'building') {
    ctx.fillStyle = '#1f2731';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    // Steel bay floor beams & transverse expansion joints
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let bx = zone.x + 48; bx < zone.x + zone.w; bx += 48) {
      ctx.moveTo(bx, zone.y);
      ctx.lineTo(bx, zone.y + zone.h);
    }
    for (let by = zone.y + 64; by < zone.y + zone.h; by += 64) {
      ctx.moveTo(zone.x, by);
      ctx.lineTo(zone.x + zone.w, by);
    }
    ctx.stroke();
    // Subtle corner caution brackets
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.24)';
    ctx.lineWidth = 2;
    const b = 14;
    ctx.beginPath();
    ctx.moveTo(zone.x + 6, zone.y + 6 + b);
    ctx.lineTo(zone.x + 6, zone.y + 6);
    ctx.lineTo(zone.x + 6 + b, zone.y + 6);
    ctx.moveTo(zone.x + zone.w - 6 - b, zone.y + zone.h - 6);
    ctx.lineTo(zone.x + zone.w - 6, zone.y + zone.h - 6);
    ctx.lineTo(zone.x + zone.w - 6, zone.y + zone.h - 6 - b);
    ctx.stroke();
    ctx.strokeStyle = '#384656';
    ctx.lineWidth = 3;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
  } else if (zone.kind === 'warehouse') {
    ctx.fillStyle = '#1a2129';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    // Pallet bay lane markings
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([10, 8]);
    ctx.strokeRect(zone.x + 14, zone.y + 14, Math.max(4, zone.w - 28), Math.max(4, zone.h - 28));
    ctx.setLineDash([]);
    ctx.strokeStyle = '#2d3745';
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
  } else if (zone.kind === 'hazard_lane') {
    ctx.fillStyle = '#1d242c';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    // Crisp caution stripes along top/bottom rim
    ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    for (let sx = zone.x + 6; sx < zone.x + zone.w - 14; sx += 24) {
      ctx.fillRect(sx, zone.y + 3, 12, 4);
      ctx.fillRect(sx, zone.y + zone.h - 7, 12, 4);
    }
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
    ctx.setLineDash([]);
  } else if (zone.kind === 'helipad') {
    ctx.fillStyle = '#18221e';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
    const cx = zone.x + zone.w * 0.5;
    const cy = zone.y + zone.h * 0.5;
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.stroke();
    // Corner approach beacon lights
    ctx.fillStyle = 'rgba(52, 211, 153, 0.65)';
    for (const [bx, by] of [
      [zone.x + 12, zone.y + 12],
      [zone.x + zone.w - 12, zone.y + 12],
      [zone.x + 12, zone.y + zone.h - 12],
      [zone.x + zone.w - 12, zone.y + zone.h - 12],
    ]) {
      ctx.beginPath();
      ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = '700 42px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(16, 185, 129, 0.38)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', cx, cy);
  } else if (zone.kind === 'sand') {
    ctx.fillStyle = '#33281b';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = 'rgba(217, 179, 130, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let sy = zone.y + 24; sy < zone.y + zone.h - 12; sy += 32) {
      ctx.moveTo(zone.x + 12, sy);
      ctx.quadraticCurveTo(zone.x + zone.w * 0.5, sy - 6, zone.x + zone.w - 12, sy + 2);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180, 140, 92, 0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
  } else if (zone.kind === 'dune') {
    ctx.fillStyle = '#3c2e1f';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = 'rgba(217, 179, 130, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(zone.x + 12, zone.y + zone.h * 0.35);
    ctx.quadraticCurveTo(
      zone.x + zone.w * 0.5,
      zone.y + zone.h * 0.12,
      zone.x + zone.w - 12,
      zone.y + zone.h * 0.4
    );
    ctx.stroke();
    ctx.fillStyle = 'rgba(20, 14, 8, 0.25)';
    ctx.fillRect(zone.x, zone.y + zone.h * 0.65, zone.w, zone.h * 0.35);
  } else if (zone.kind === 'dirt_track') {
    ctx.fillStyle = '#262017';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    const horizontal = zone.w >= zone.h;
    ctx.strokeStyle = 'rgba(15, 12, 8, 0.42)';
    ctx.lineWidth = 6;
    ctx.setLineDash([28, 12]);
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(zone.x, zone.y + zone.h * 0.32);
      ctx.lineTo(zone.x + zone.w, zone.y + zone.h * 0.32);
      ctx.moveTo(zone.x, zone.y + zone.h * 0.68);
      ctx.lineTo(zone.x + zone.w, zone.y + zone.h * 0.68);
    } else {
      ctx.moveTo(zone.x + zone.w * 0.32, zone.y);
      ctx.lineTo(zone.x + zone.w * 0.32, zone.y + zone.h);
      ctx.moveTo(zone.x + zone.w * 0.68, zone.y);
      ctx.lineTo(zone.x + zone.w * 0.68, zone.y + zone.h);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (zone.kind === 'ruined_floor') {
    ctx.fillStyle = '#20262f';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let tx = zone.x + 36; tx < zone.x + zone.w; tx += 36) {
      ctx.moveTo(tx, zone.y);
      ctx.lineTo(tx, zone.y + zone.h);
    }
    for (let ty = zone.y + 36; ty < zone.y + zone.h; ty += 36) {
      ctx.moveTo(zone.x, ty);
      ctx.lineTo(zone.x + zone.w, ty);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(zone.x + 14, zone.y + 18);
    ctx.lineTo(zone.x + zone.w * 0.45, zone.y + zone.h * 0.55);
    ctx.lineTo(zone.x + zone.w * 0.68, zone.y + zone.h * 0.42);
    ctx.stroke();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
  } else if (zone.kind === 'grass_clearing') {
    ctx.fillStyle = '#1b2b1d';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
  } else if (zone.kind === 'range_lane') {
    ctx.fillStyle = '#1c242d';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.2)';
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let lx = zone.x + 120; lx < zone.x + zone.w - 40; lx += 120) {
      ctx.moveTo(lx, zone.y + 8);
      ctx.lineTo(lx, zone.y + zone.h - 8);
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = '#1f2730';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = '#313c49';
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
  }

  if (zone.label) {
    ctx.font = '700 13px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(zone.label, zone.x + 12, zone.y + 10);
  }
  ctx.restore();
}

function drawDecal(ctx: CanvasRenderingContext2D, d: Decal): void {
  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.rotate(d.angle);

  let ttlFade = 1;
  if (d.ttl !== undefined && d.maxTtl && d.maxTtl > 0) {
    const fadeWindow = Math.min(6, d.maxTtl * 0.35);
    if (d.ttl < fadeWindow) {
      ttlFade = Math.max(0, d.ttl / fadeWindow);
    }
  }
  ctx.globalAlpha = d.alpha * ttlFade;

  if (d.kind === 'casing') {
    const len = d.size || 5.5;
    if (d.casingKind === 'shotgun_shell') {
      // Crimson 12ga hull + gleaming brass base rim
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-len * 0.5, -1.6, len * 0.72, 3.2);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(len * 0.22, -1.6, len * 0.28, 3.2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(-len * 0.4, -1.1, len * 0.5, 0.9);
    } else {
      ctx.fillStyle = d.color ?? '#d97706';
      ctx.fillRect(-len * 0.5, -1.3, len, 2.6);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.fillRect(-len * 0.35, -0.8, len * 0.4, 0.9);
    }
  } else if (d.kind === 'scorch') {
    // Layered blast crater: outer ash halo, radial scorch streaks, and dark soot core
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, d.size);
    grad.addColorStop(0, 'rgba(5, 7, 10, 0.92)');
    grad.addColorStop(0.45, 'rgba(24, 24, 27, 0.65)');
    grad.addColorStop(0.75, 'rgba(39, 39, 42, 0.28)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, d.size, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(12, 14, 18, 0.55)';
    ctx.lineWidth = 2;
    for (let r = 0; r < 6; r++) {
      const rayA = (r / 6) * Math.PI * 2 + 0.35;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rayA) * d.size * 0.2, Math.sin(rayA) * d.size * 0.2);
      ctx.lineTo(Math.cos(rayA) * d.size * 0.88, Math.sin(rayA) * d.size * 0.88);
      ctx.stroke();
    }
  } else if (d.kind === 'chip') {
    ctx.fillStyle = d.color ?? '#475569';
    ctx.beginPath();
    ctx.moveTo(-d.size * 0.6, -d.size * 0.3);
    ctx.lineTo(d.size * 0.5, -d.size * 0.45);
    ctx.lineTo(d.size * 0.6, d.size * 0.35);
    ctx.lineTo(-d.size * 0.3, d.size * 0.5);
    ctx.closePath();
    ctx.fill();
  } else if (d.kind === 'splinter') {
    ctx.fillStyle = d.color ?? '#78552b';
    ctx.fillRect(-d.size * 0.5, -1.8, d.size, 3.6);
  } else if (d.kind === 'blood') {
    const stretch = d.stretch ?? 1.3;
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(0, 0, d.size * stretch, d.size * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#450a0a';
    ctx.beginPath();
    ctx.ellipse(-d.size * 0.2, 0, d.size * 0.55, d.size * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (d.kind === 'puddle') {
    const seed = d.seed ?? 1.7;
    const age = d.ttl !== undefined && d.maxTtl ? Math.max(0, d.maxTtl - d.ttl) : 1;
    const grow = Math.min(1, 0.42 + (age / 0.7) * 0.58);
    const r = d.size * grow;

    ctx.fillStyle = '#6b1414';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.15, r * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    // Organic satellite lobes seeded per puddle
    for (let i = 0; i < 3; i++) {
      const lobeAng = seed * (i + 1.3) * 2.1;
      const dist = r * (0.48 + 0.14 * Math.sin(seed + i));
      const lx = Math.cos(lobeAng) * dist;
      const ly = Math.sin(lobeAng) * dist * 0.78;
      ctx.beginPath();
      ctx.ellipse(lx, ly, r * (0.52 - i * 0.06), r * (0.4 - i * 0.04), lobeAng, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#450a0a';
    ctx.beginPath();
    ctx.ellipse(-r * 0.1, 0, r * 0.72, r * 0.54, 0.2, 0, Math.PI * 2);
    ctx.fill();

    if (ttlFade > 0.35) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.18)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-r * 0.18, -r * 0.12, r * 0.44, -2.5, -0.8);
      ctx.stroke();
    }
  } else if (d.kind === 'mag') {
    const len = d.size || 7;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-len * 0.5, -1.7, len, 3.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-len * 0.5, -1.7, len * 0.3, 3.4);
  }
  ctx.restore();
}

function drawObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle, timeSec: number): void {
  ctx.save();

  if (obs.kind !== 'tree') {
    ctx.fillStyle = 'rgba(4, 7, 10, 0.45)';
    ctx.fillRect(obs.x + 7, obs.y + 9, obs.w, obs.h);
  }

  if (
    obs.kind === 'container_olive' ||
    obs.kind === 'container_slate' ||
    obs.kind === 'concrete_wall' ||
    obs.kind === 'sandbag' ||
    obs.kind === 'rubble' ||
    obs.kind === 'fallen_log' ||
    obs.kind === 'vehicle_wreck' ||
    obs.kind === 'machinery' ||
    obs.kind === 'desert_rock' ||
    obs.kind === 'forest_rock'
  ) {
    const sprite = getObstacleSprite(obs);
    if (sprite) {
      drawSpriteCentered(ctx, sprite, obs.x, obs.y);
    } else {
      ctx.fillStyle = obs.kind === 'sandbag' ? '#6e624c' : '#334155';
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
    }
  } else if (obs.kind === 'wood_crate') {
    const sprite = getObstacleSprite(obs);
    if (sprite) {
      drawSpriteCentered(ctx, sprite, obs.x, obs.y);
    } else {
      ctx.fillStyle = obs.hitFlash > 0 ? '#d97706' : '#7c5832';
      ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
    }
    if (obs.hp < obs.maxHp) {
      const ratio = obs.hp / obs.maxHp;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(obs.x + 4, obs.y - 8, obs.w - 8, 4);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(obs.x + 4, obs.y - 8, (obs.w - 8) * ratio, 4);
    }
  } else if (obs.kind === 'fuel_barrel') {
    const cx = obs.x + obs.w * 0.5;
    const cy = obs.y + obs.h * 0.5;
    const r = obs.w * 0.5;
    const sprite = getObstacleSprite(obs);
    if (sprite) {
      drawSpriteCentered(ctx, sprite, obs.x, obs.y);
    } else {
      ctx.fillStyle = obs.hitFlash > 0 ? '#fef08a' : '#991b1b';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (obs.hp < obs.maxHp * 0.5) {
      const pulse = 0.4 + 0.4 * Math.sin(timeSec * 14);
      ctx.strokeStyle = `rgba(251, 191, 36, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (obs.kind === 'tree') {
    const cx = obs.x + obs.w * 0.5;
    const cy = obs.y + obs.h * 0.5;
    const r = Math.min(obs.w, obs.h) * 0.5;
    // Soft canopy shadow underneath trunk
    ctx.fillStyle = 'rgba(4, 10, 6, 0.38)';
    ctx.beginPath();
    ctx.arc(cx + 8, cy + 10, r * 1.98, 0, Math.PI * 2);
    ctx.fill();

    const trunkSprite = getTreeTrunkSprite(r, obs.variant ?? Math.round(cx + cy));
    if (trunkSprite) {
      drawSpriteCentered(ctx, trunkSprite, cx, cy);
    } else {
      ctx.fillStyle = '#3f2818';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawTreeCanopy(ctx: CanvasRenderingContext2D, obs: Obstacle, timeSec: number): void {
  const cx = obs.x + obs.w * 0.5;
  const cy = obs.y + obs.h * 0.5;
  const trunkR = Math.min(obs.w, obs.h) * 0.5;
  const swayX = Math.sin(timeSec * 1.1 + cx * 0.01) * 2.2;
  const swayY = Math.cos(timeSec * 0.9 + cy * 0.01) * 1.6;
  const variant = obs.variant ?? Math.round(cx + cy);
  const canopySprite = getTreeCanopySprite(trunkR, variant);

  ctx.save();
  ctx.translate(cx + swayX, cy + swayY);
  ctx.globalAlpha = 0.78;
  if (canopySprite) {
    drawSpriteCentered(ctx, canopySprite, 0, 0);
  } else {
    ctx.fillStyle = '#1b3b22';
    ctx.beginPath();
    ctx.arc(0, 0, trunkR * 2.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawObjectiveNode(ctx: CanvasRenderingContext2D, node: ObjectiveNode, timeSec: number): void {
  ctx.save();
  const { x, y, radius } = node;

  if (node.kind === 'extraction') {
    const color = node.active ? '#10b981' : '#475569';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(x, y, radius, timeSec * 0.5, timeSec * 0.5 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (node.active && node.progress > 0) {
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(x, y, radius + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * node.progress);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Defense Core or Protect-Active Terminal
  if (node.kind === 'protect_core' || node.protectActive) {
    const ratio = Math.max(0, node.hp / node.maxHp);
    const shieldColor = ratio > 0.45 ? '#10b981' : ratio > 0.2 ? '#f59e0b' : '#ef4444';

    ctx.strokeStyle = shieldColor;
    ctx.globalAlpha = 0.45 + 0.2 * Math.sin(timeSec * 3.5);
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.arc(x, y, radius + 16, -timeSec * 0.4, -timeSec * 0.4 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    ctx.fillStyle = (node.hitFlash ?? 0) > 0 ? '#fecaca' : '#1e293b';
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.88, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = shieldColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = shieldColor;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();

    // World HP bar above protected core
    ctx.fillStyle = 'rgba(10, 14, 20, 0.85)';
    ctx.fillRect(x - 32, y - radius - 18, 64, 7);
    ctx.fillStyle = shieldColor;
    ctx.fillRect(x - 32, y - radius - 18, 64 * ratio, 7);
    ctx.restore();
    return;
  }

  const objSprite = getObjectiveSprite(
    node.kind,
    node.active,
    node.completed,
    (node.hitFlash ?? 0) > 0
  );

  if (node.completed) {
    if (objSprite) {
      drawSpriteCentered(ctx, objSprite, x, y);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = node.kind === 'relay' ? '#475569' : '#10b981';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const pulse = 0.65 + 0.35 * Math.sin(timeSec * 4.5);
  const accent =
    node.kind === 'relay' ? '#ef4444' : node.active ? '#f59e0b' : '#64748b';

  if (node.active) {
    ctx.strokeStyle = accent;
    ctx.globalAlpha = pulse * 0.6;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, radius + 8 + Math.sin(timeSec * 4) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (objSprite) {
    drawSpriteCentered(ctx, objSprite, x, y);
  } else {
    ctx.fillStyle = '#242f3d';
    ctx.fillRect(x - radius * 0.72, y - radius * 0.72, radius * 1.44, radius * 1.44);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x - radius * 0.72, y - radius * 0.72, radius * 1.44, radius * 1.44);

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  if (node.kind === 'relay' && node.hp < node.maxHp) {
    const ratio = Math.max(0, node.hp / node.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(x - 24, y - radius - 14, 48, 6);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(x - 24, y - radius - 14, 48 * ratio, 6);
  } else if (node.progress > 0) {
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * node.progress);
    ctx.stroke();
  }

  ctx.restore();
}

function drawHazard(ctx: CanvasRenderingContext2D, hz: Hazard, timeSec: number): void {
  ctx.save();

  if (hz.kind === 'steam_vent') {
    const { x, y, radius, phase } = hz;

    // Blast / scald perimeter telegraph during warning & active
    if (phase === 'warning' || phase === 'active') {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * (phase === 'warning' ? 14 : 9));
      ctx.fillStyle =
        phase === 'active'
          ? `rgba(226, 232, 240, ${0.14 + pulse * 0.08})`
          : `rgba(245, 158, 11, ${0.06 + pulse * 0.05})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle =
        phase === 'active'
          ? `rgba(248, 250, 252, ${0.42 + pulse * 0.2})`
          : `rgba(245, 158, 11, ${0.45 + pulse * 0.3})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(x, y, radius, timeSec * 1.4, timeSec * 1.4 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Steel circular floor grate + amber caution rim
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = phase === 'warning' ? '#f59e0b' : phase === 'active' ? '#f8fafc' : '#475569';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.stroke();

    // Slotted grate bars
    ctx.strokeStyle = phase === 'active' ? '#94a3b8' : '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let gx = -12; gx <= 12; gx += 6) {
      const h = Math.sqrt(Math.max(0, 18 * 18 - gx * gx));
      ctx.moveTo(x + gx, y - h);
      ctx.lineTo(x + gx, y + h);
    }
    ctx.stroke();

    // Inner thermal pressure valve glow
    ctx.fillStyle =
      phase === 'active'
        ? '#f8fafc'
        : phase === 'warning'
        ? '#fbbf24'
        : 'rgba(148, 163, 184, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, phase === 'active' ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (hz.kind === 'sand_pit') {
    const { x, y, radius } = hz;

    // Outer recessed basin shadow
    const grad = ctx.createRadialGradient(x, y, radius * 0.14, x, y, radius);
    grad.addColorStop(0, '#1e140b');
    grad.addColorStop(0.55, 'rgba(68, 49, 29, 0.85)');
    grad.addColorStop(0.88, 'rgba(138, 106, 68, 0.36)');
    grad.addColorStop(1, 'rgba(138, 106, 68, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Dashed perimeter edge
    ctx.strokeStyle = 'rgba(214, 179, 132, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(x, y, radius - 2, -timeSec * 0.25, -timeSec * 0.25 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Rotating vortex sand ripples pulling inward
    ctx.strokeStyle = 'rgba(214, 179, 132, 0.32)';
    ctx.lineWidth = 2;
    for (let ring = 0; ring < 3; ring++) {
      const r = radius * (0.3 + ring * 0.24);
      const baseAng = timeSec * (1.2 - ring * 0.25) + ring * 1.9 + hz.cycleOffset;
      ctx.beginPath();
      ctx.arc(x, y, r, baseAng, baseAng + Math.PI * 0.72);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, r, baseAng + Math.PI, baseAng + Math.PI * 1.72);
      ctx.stroke();
    }

    // Dark center sinkhole throat
    ctx.fillStyle = '#140d07';
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else if (hz.kind === 'power_line') {
    const x2 = hz.x2 ?? hz.x;
    const y2 = hz.y2 ?? hz.y;
    const mx = (hz.x + x2) * 0.5;
    const my = (hz.y + y2) * 0.5;
    const lineAng = Math.atan2(y2 - hz.y, x2 - hz.x);
    const { phase, radius } = hz;

    // Conductive water puddle beneath downed cables
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(lineAng);
    const puddleGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, radius);
    puddleGrad.addColorStop(
      0,
      phase === 'active' ? 'rgba(14, 116, 144, 0.58)' : 'rgba(12, 45, 72, 0.52)'
    );
    puddleGrad.addColorStop(1, 'rgba(12, 45, 72, 0)');
    ctx.fillStyle = puddleGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.06, radius * 0.76, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle =
      phase === 'active'
        ? 'rgba(125, 211, 252, 0.75)'
        : phase === 'warning'
        ? 'rgba(56, 189, 248, 0.5)'
        : 'rgba(56, 189, 248, 0.2)';
    ctx.lineWidth = phase === 'active' ? 2.2 : 1.3;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 0.94, radius * 0.68, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Snapped insulated power cable
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hz.x, hz.y);
    ctx.quadraticCurveTo(mx + 8, my - 10, x2, y2);
    ctx.stroke();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hz.x, hz.y);
    ctx.quadraticCurveTo(mx + 8, my - 10, x2, y2);
    ctx.stroke();

    // Cable junction caps at endpoints
    for (const [px, py] of [
      [hz.x, hz.y],
      [x2, y2],
    ]) {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = phase === 'active' ? '#7dd3fc' : '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Live electrical arcs during warning / active
    if (phase === 'warning' || phase === 'active') {
      const boltCount = phase === 'active' ? 2 : 1;
      for (let b = 0; b < boltCount; b++) {
        ctx.strokeStyle = b === 0 ? '#7dd3fc' : '#e0f2fe';
        ctx.lineWidth = phase === 'active' ? (b === 0 ? 2.6 : 1.5) : 1.4;
        ctx.beginPath();
        ctx.moveTo(hz.x, hz.y);
        const segs = 6;
        for (let s = 1; s < segs; s++) {
          const frac = s / segs;
          const jitter =
            Math.sin(timeSec * 42 + s * 3.7 + b * 5 + hz.cycleOffset) *
            (phase === 'active' ? 14 : 6);
          const nx = -Math.sin(lineAng) * jitter;
          const ny = Math.cos(lineAng) * jitter;
          ctx.lineTo(hz.x + (x2 - hz.x) * frac + nx, hz.y + (y2 - hz.y) * frac + ny);
        }
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
  } else if (hz.kind === 'tripwire') {
    const x2 = hz.x2 ?? hz.x;
    const y2 = hz.y2 ?? hz.y;
    const isArmed = hz.phase === 'active';

    // Mounting stakes + mine canister
    for (const [sx, sy] of [
      [hz.x, hz.y],
      [x2, y2],
    ]) {
      ctx.fillStyle = isArmed ? '#3f4a36' : '#1e293b';
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isArmed ? '#dc2626' : '#475569';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (isArmed) {
      const glint = 0.62 + 0.28 * Math.sin(timeSec * 6 + hz.cycleOffset);
      // Taut crimson-amber tripwire cord
      ctx.strokeStyle = `rgba(248, 113, 113, ${glint})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(hz.x, hz.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Subtle center warning glint knot
      const mx = (hz.x + x2) * 0.5;
      const my = (hz.y + y2) * 0.5;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(mx, my, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (hz.kind === 'shock_mine') {
    const { x, y, radius, phase, rearmTimer } = hz;

    // Proximity sensor ring when armed or warning
    if (phase === 'active') {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.24)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.arc(x, y, 38, timeSec * 0.7, timeSec * 0.7 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (phase === 'warning') {
      const flash = Math.sin(timeSec * 36) > 0;
      ctx.fillStyle = flash ? 'rgba(56, 189, 248, 0.16)' : 'rgba(239, 68, 68, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = flash ? '#7dd3fc' : '#f87171';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Armored octagonal mine housing
    ctx.fillStyle = phase === 'disabled' ? '#1e293b' : '#273444';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const vx = x + Math.cos(a) * 12;
      const vy = y + Math.sin(a) * 12;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle =
      phase === 'warning' ? '#f87171' : phase === 'active' ? '#38bdf8' : '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Central emitter beacon or cooldown progress ring
    if (phase === 'disabled') {
      const ratio = Math.max(0, Math.min(1, 1 - rearmTimer / 14));
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
    } else {
      const blink = phase === 'warning' ? Math.sin(timeSec * 38) > 0 : Math.sin(timeSec * 5 + hz.cycleOffset) > 0;
      ctx.fillStyle = phase === 'warning' ? (blink ? '#ef4444' : '#7dd3fc') : blink ? '#38bdf8' : '#0ea5e9';
      ctx.beginPath();
      ctx.arc(x, y, phase === 'warning' ? 4.8 : 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawPickup(ctx: CanvasRenderingContext2D, pk: Pickup, timeSec: number): void {
  ctx.save();
  const bob = Math.sin(timeSec * 4 + pk.bobPhase) * 2.5;
  const x = pk.x;
  const y = pk.y + bob;

  const palette: Record<Pickup['kind'], { bg: string; border: string; label: string }> = {
    medkit: { bg: '#064e3b', border: '#10b981', label: '+HP' },
    ammo: { bg: '#451a03', border: '#f59e0b', label: 'AMMO' },
    armor: { bg: '#1e3a8a', border: '#38bdf8', label: 'ARMOR' },
    grenade: { bg: '#3f3f46', border: '#fb923c', label: 'FRAG' },
  };
  const style = palette[pk.kind];

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(pk.x, pk.y + 10, 14, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const pulse = 0.22 + 0.14 * Math.sin(timeSec * 5 + pk.bobPhase);
  ctx.strokeStyle = style.border;
  ctx.globalAlpha = pulse;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, y, 18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const sprite = getPickupSprite(pk.kind);
  if (sprite) {
    drawSpriteCentered(ctx, sprite, x, y);
  } else {
    ctx.fillStyle = style.bg;
    ctx.fillRect(x - 13, y - 11, 26, 22);
    ctx.strokeStyle = style.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 13, y - 11, 26, 22);
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(style.label, x, y + 0.5);
  }
  ctx.restore();
}

function drawDyingEnemy(ctx: CanvasRenderingContext2D, de: DyingEnemy): void {
  const collapse = Math.min(1, de.elapsed / de.collapseDur);
  const fadeStart = de.collapseDur + de.lingerDur;
  const fadeAlpha =
    de.elapsed <= fadeStart
      ? 1
      : Math.max(0, 1 - (de.elapsed - fadeStart) / de.fadeDur);
  const poolGrow = Math.min(1, de.elapsed / 0.85);

  ctx.save();
  ctx.translate(de.x, de.y);

  // Settling & expanding dark crimson blood pool beneath fallen enemy
  ctx.save();
  ctx.globalAlpha = fadeAlpha * 0.78;
  ctx.rotate(de.knockAngle);
  const poolR = de.bloodSize * (0.45 + 0.55 * poolGrow);
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath();
  ctx.ellipse(2, 1, poolR * 1.18, poolR * 0.88, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#450a0a';
  ctx.beginPath();
  ctx.ellipse(0, 0, poolR * 0.72, poolR * 0.56, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.globalAlpha = fadeAlpha;

  // Dropped pre-rendered weapon resting beside fallen body
  const droppedKind: WeaponSpriteKind =
    de.type === 'sniper'
      ? 'enemy_sniper'
      : de.type === 'heavy'
      ? 'enemy_heavy'
      : de.type === 'breacher'
      ? 'enemy_shotgun'
      : de.type === 'boss'
      ? 'boss_cannon'
      : 'enemy_rifle';

  ctx.save();
  ctx.rotate(de.knockAngle + collapse * 0.65);
  drawSpriteCentered(ctx, getWeaponSprite(droppedKind), 6 + collapse * 10, 7 + collapse * 5);
  ctx.restore();

  // Slumped pre-rendered torso & helmet
  ctx.rotate(de.angle);
  ctx.scale(1 + collapse * 0.14, 1 - collapse * 0.16);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(2, 3, de.radius * 0.96, de.radius * 0.84, 0, 0, Math.PI * 2);
  ctx.fill();

  drawSpriteCentered(ctx, getCharacterBodySprite(de.type, false), 0, 0);
  drawSpriteCentered(
    ctx,
    getHelmetSprite(de.type, 'default', false),
    3 - collapse * 3,
    collapse * 2
  );
  ctx.restore();
}

function drawBootsStride(
  ctx: CanvasRenderingContext2D,
  walkPhase: number,
  radius: number,
  bootColor: string
): void {
  const s = Math.sin(walkPhase);
  if (Math.abs(s) < 0.05) return;
  const stride = s * (radius * 0.38);
  const lateral = radius * 0.42;

  ctx.fillStyle = bootColor;
  ctx.strokeStyle = '#090d12';
  ctx.lineWidth = 1;
  // Left & right alternating tactical boots peeking beneath torso
  ctx.beginPath();
  ctx.ellipse(stride, -lateral, 4.8, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(-stride, lateral, 4.8, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawEnemy(ctx: CanvasRenderingContext2D, en: EnemyEntity): void {
  const cfg = ENEMY_ARCHETYPES[en.type];
  const isHit = en.hitFlash > 0;
  const staggerT = en.hitStaggerTimer ?? 0;
  const staggerJolt = staggerT > 0 ? Math.sin((staggerT / 0.15) * Math.PI) : 0;
  const recoil = en.weaponRecoil ?? 0;
  const braceShift = en.aiState === 'TELEGRAPH' ? 2.4 : 0;

  ctx.save();
  ctx.translate(en.x, en.y);

  ctx.fillStyle = 'rgba(0,0,0,0.44)';
  ctx.beginPath();
  ctx.arc(3, 5, en.radius + 1.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(en.angle + staggerJolt * 0.08);

  const strideShift = Math.sin(en.walkPhase) * 1.4;
  drawBootsStride(ctx, en.walkPhase, en.radius, '#111827');

  // Pre-rendered detailed body rig with subtle hit-stagger jolt
  drawSpriteCentered(ctx, getCharacterBodySprite(en.type, isHit), -staggerJolt * 2.2, strideShift * 0.35);

  if (en.type === 'boss') {
    ctx.save();
    ctx.translate(-recoil * 0.7 + braceShift, 0);
    drawSpriteCentered(ctx, getWeaponSprite('boss_cannon'), 0, 0);
    if (en.muzzleFlashTimer > 0) {
      drawMuzzleLightBloom(ctx, 56, 0, 56, '251, 191, 36');
      ctx.fillStyle = '#fbbf24';
      for (const yOff of [-7.8, 7.8]) {
        ctx.beginPath();
        ctx.moveTo(40, yOff);
        ctx.lineTo(54, yOff - 5.5);
        ctx.lineTo(50, yOff);
        ctx.lineTo(57, yOff);
        ctx.lineTo(50, yOff);
        ctx.lineTo(54, yOff + 5.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(41, -7.8, 3.5, 0, Math.PI * 2);
      ctx.arc(41, 7.8, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.translate(-recoil + braceShift - staggerJolt * 1.5, 2);

    const supportX = en.type === 'sniper' ? 22 : 19;
    const supportY = -2;
    const triggerX = 9;
    const triggerY = 4;
    const cuffColor =
      en.type === 'heavy' ? '#365314' : en.type === 'breacher' ? '#7c2d12' : '#1e293b';

    // Articulated 2-segment support arm behind/under barrel
    drawArticulatedArm(
      ctx,
      1,
      -9.5,
      supportX,
      supportY,
      -1,
      cfg.bodyColor,
      cuffColor,
      en.type === 'heavy' ? 5.2 : 4.3,
      isHit
    );

    const wKind: WeaponSpriteKind =
      en.type === 'sniper'
        ? 'enemy_sniper'
        : en.type === 'heavy'
        ? 'enemy_heavy'
        : en.type === 'breacher'
        ? 'enemy_shotgun'
        : 'enemy_rifle';
    drawSpriteCentered(ctx, getWeaponSprite(wKind), 0, 0);

    // Articulated 2-segment trigger arm
    drawArticulatedArm(
      ctx,
      1,
      9.5,
      triggerX,
      triggerY,
      1,
      cfg.bodyColor,
      cuffColor,
      en.type === 'heavy' ? 5.2 : 4.3,
      isHit
    );

    // Gloved grip hands
    ctx.fillStyle = '#090d12';
    ctx.beginPath();
    ctx.arc(supportX, supportY, 2.7, 0, Math.PI * 2);
    ctx.arc(triggerX, triggerY, 2.7, 0, Math.PI * 2);
    ctx.fill();

    const muzzleX =
      en.type === 'sniper'
        ? 39
        : en.type === 'heavy'
        ? 34
        : en.type === 'breacher'
        ? 30
        : 32;

    if (en.muzzleFlashTimer > 0) {
      drawMuzzleLightBloom(
        ctx,
        muzzleX + 12,
        0,
        en.type === 'breacher' ? 46 : 38,
        en.type === 'sniper' ? '251, 113, 133' : '251, 191, 36'
      );
      ctx.save();
      ctx.translate(muzzleX, 0);
      if (en.type === 'breacher') {
        ctx.fillStyle = 'rgba(249, 115, 22, 0.88)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(18, -8);
        ctx.lineTo(14, 0);
        ctx.lineTo(18, 8);
        ctx.closePath();
        ctx.fill();
      } else if (en.type === 'sniper') {
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(17, -4);
        ctx.lineTo(13, 0);
        ctx.lineTo(20, 0);
        ctx.lineTo(13, 0);
        ctx.lineTo(17, 4);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(13, -4.5);
        ctx.lineTo(10, 0);
        ctx.lineTo(15, 0);
        ctx.lineTo(10, 0);
        ctx.lineTo(13, 4.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(2.5, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  // Pre-rendered class-distinct helmet/optics on top
  drawSpriteCentered(ctx, getHelmetSprite(en.type, 'default', isHit), 2 - staggerJolt * 1.2, 0);

  ctx.restore();

  if ((en.type === 'heavy' || en.type === 'boss') && en.aiState === 'TELEGRAPH') {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, en.radius + 7, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (en.hp < en.maxHp) {
    const barW = en.radius * 2.2;
    const ratio = Math.max(0, en.hp / en.maxHp);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.85)';
    ctx.fillRect(-barW * 0.5, -en.radius - 13, barW, 5);
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-barW * 0.5, -en.radius - 13, barW * ratio, 5);
  }

  if ((en.hazardStunTimer ?? 0) > 0) {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.88)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, en.radius + 5, 0.3, 1.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, en.radius + 5, 3.4, 4.9);
    ctx.stroke();
  }

  ctx.restore();
}

function drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerEntity): void {
  const isHit = p.hitFlash > 0;
  ctx.save();
  ctx.translate(p.x, p.y);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.beginPath();
  ctx.arc(3, 5, p.radius + 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(p.angle);

  const weaponId = WEAPON_SLOTS[p.activeSlot - 1];
  const weaponCfg = WEAPONS[weaponId];
  const strideShift = Math.sin(p.walkPhase) * 1.4;
  const sprintLean = p.sprinting ? 1.8 : 0;

  // Animation transforms: switch raise, reload cant, firing recoil kick, and throw swing
  const switchPull = p.weaponSwitchAnim;
  const reloadProgress = p.reloading ? 1 - p.reloadTimer / p.reloadDuration : 0;
  const reloadWave = p.reloading ? Math.sin(reloadProgress * Math.PI) : 0;
  const reloadCant = p.reloading
    ? reloadWave * (weaponId === 'shotgun' ? 0.24 : weaponId === 'pistol' ? -0.32 : 0.34)
    : 0;
  const throwSwing = p.grenadeThrowAnim > 0 ? Math.sin(p.grenadeThrowAnim * Math.PI) : 0;
  const recoil = p.weaponRecoilOffset;
  const shellPulse = p.shellInsertAnim ?? 0;

  // Alternating tactical boots beneath torso
  drawBootsStride(ctx, p.walkPhase, p.radius, '#0f172a');

  // Pre-rendered detailed tactical body rig & plate carrier
  drawSpriteCentered(ctx, getCharacterBodySprite('player', isHit), sprintLean * 0.5, strideShift * 0.3);

  // Weapon & articulated arm rig
  ctx.save();
  ctx.translate(sprintLean - recoil - switchPull * 7.5, 2);
  ctx.rotate(reloadCant + switchPull * 0.44);

  // Support left hand position (pumps shotgun & inserts red shells, swaps mags, or grips forend)
  let leftHandX = weaponId === 'pistol' ? 14 : weaponId === 'smg' ? 18 : 21;
  let leftHandY = weaponId === 'pistol' ? 1 : -2.5;
  if (p.reloading) {
    if (weaponId === 'shotgun') {
      const feedArc = Math.sin(shellPulse * Math.PI);
      leftHandX = 16 - feedArc * 4;
      leftHandY = -3.5 - feedArc * 3.5;
    } else if (weaponId === 'pistol') {
      leftHandX = 11 - reloadWave * 4;
      leftHandY = 2 + reloadWave * 4.5;
    } else if (weaponId === 'smg') {
      leftHandX = 14 - reloadWave * 4.5;
      leftHandY = 3.5 + reloadWave * 4;
    } else {
      leftHandX = 15 - reloadWave * 6.5;
      leftHandY = -1.5 + reloadWave * 5.2;
    }
  }

  const rightHandX = weaponId === 'pistol' ? 12 : 9;
  const rightHandY = weaponId === 'pistol' ? 2 : 4.5;

  // Articulated 2-segment left support arm
  drawArticulatedArm(ctx, 2, -10, leftHandX, leftHandY, -1, '#334155', '#1e293b', 4.6, isHit);

  // Pre-rendered high-detail weapon sprite
  drawSpriteCentered(ctx, getWeaponSprite(weaponId), 0, 0);

  // Reciprocating weapon mechanics (pistol slide kick, rifle bolt carrier sheen, shotgun pump & loading shell)
  if (weaponId === 'pistol' && recoil > 0.25) {
    const slideShift = Math.min(4.2, recoil * 1.15);
    ctx.fillStyle = '#475569';
    ctx.fillRect(12 - slideShift, -2.1, 14.5, 4.2);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(13 - slideShift, -1.3, 12.5, 1.2);
  } else if (weaponId === 'rifle' && recoil > 0.3) {
    const boltShift = Math.min(4.5, recoil * 0.9);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(11.5 - boltShift, 0.7, 4.2, 1.6);
  } else if (weaponId === 'shotgun') {
    const pumpShift = p.reloading
      ? Math.sin((1 - p.reloadTimer / p.reloadDuration) * Math.PI * 2) * 3.5
      : 0;
    ctx.fillStyle = '#7c3410';
    ctx.fillRect(19 + pumpShift, -2.9, 8.2, 5.8);
    ctx.strokeStyle = '#3b1504';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(19 + pumpShift, -2.9, 8.2, 5.8);
    ctx.fillStyle = '#451a03';
    for (let gx = 20.5 + pumpShift; gx < 26.5 + pumpShift; gx += 2) {
      ctx.fillRect(gx, -2.5, 0.9, 5);
    }

    // Visible red 12ga shell sliding from hand toward breech during shell-by-shell reload
    if (p.reloading && shellPulse > 0.1) {
      const shellProgress = 1 - shellPulse;
      const sx = leftHandX + (14 - leftHandX) * shellProgress;
      const sy = leftHandY + (0 - leftHandY) * shellProgress;
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(sx - 2.2, sy - 1.2, 4.2, 2.4);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(sx + 1.8, sy - 1.2, 1.3, 2.4);
    }
  }

  const muzzleTipX =
    weaponId === 'rifle' ? 34 : weaponId === 'shotgun' ? 32 : 27;

  // Reload magazine visual cue for magazine-fed weapons
  if (p.reloading && reloadProgress > 0.2 && reloadProgress < 0.82 && weaponId !== 'shotgun') {
    ctx.fillStyle = weaponId === 'smg' ? '#475569' : '#fbbf24';
    ctx.fillRect(leftHandX - 1.6, leftHandY - 2, 3.2, weaponId === 'smg' ? 6 : 4.8);
  }

  // Gloved support hand
  ctx.fillStyle = '#090d12';
  ctx.beginPath();
  ctx.arc(leftHandX, leftHandY, 3.1, 0, Math.PI * 2);
  ctx.fill();

  // Articulated 2-segment right trigger arm (unless cocking/throwing a grenade)
  if (throwSwing <= 0.05 && !p.grenadeAiming) {
    drawArticulatedArm(ctx, 2, 9.5, rightHandX, rightHandY, 1, '#334155', '#1e293b', 4.6, isHit);
    ctx.fillStyle = '#090d12';
    ctx.beginPath();
    ctx.arc(rightHandX, rightHandY, 3.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Weapon-Specific Layered Muzzle Flash + Warm Ground Light Bloom
  if (p.muzzleFlashTimer > 0 && !p.reloading) {
    const flashWeapon = p.muzzleFlashWeapon;
    drawMuzzleLightBloom(
      ctx,
      muzzleTipX + 16,
      0,
      flashWeapon === 'shotgun' ? 66 : flashWeapon === 'rifle' ? 52 : 40,
      flashWeapon === 'shotgun' ? '249, 115, 22' : '251, 191, 36'
    );
    ctx.save();
    ctx.translate(muzzleTipX, 0);
    if (flashWeapon === 'shotgun') {
      ctx.fillStyle = 'rgba(249, 115, 22, 0.88)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(24, -10.5);
      ctx.lineTo(18, -2.5);
      ctx.lineTo(27, 0);
      ctx.lineTo(18, 2.5);
      ctx.lineTo(24, 10.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(4.5, 0, 4.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (flashWeapon === 'rifle') {
      ctx.fillStyle = weaponCfg.muzzleColor;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(16, -6);
      ctx.lineTo(11.5, -1.2);
      ctx.lineTo(20, 0);
      ctx.lineTo(11.5, 1.2);
      ctx.lineTo(16, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(3.2, 0, 2.7, 0, Math.PI * 2);
      ctx.fill();
    } else if (flashWeapon === 'smg') {
      ctx.fillStyle = weaponCfg.muzzleColor;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(11, -5);
      ctx.lineTo(8.5, 0);
      ctx.lineTo(14.5, 0);
      ctx.lineTo(8.5, 0);
      ctx.lineTo(11, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(2.5, 0, 2.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = weaponCfg.muzzleColor;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(12, -4);
      ctx.lineTo(9.5, 0);
      ctx.lineTo(12, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(2.2, 0, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore(); // End weapon rig

  // Throwing arm pose: articulated wind-up with M67 grenade sprite, or release swing
  if (p.grenadeAiming) {
    drawArticulatedArm(ctx, 2, 9.5, -8, 15.5, 1, '#334155', '#1e293b', 4.6, isHit);
    const grSprite = getThrowableSprite('grenade');
    if (grSprite) {
      drawSpriteCentered(ctx, grSprite, -9, 16);
    } else {
      ctx.fillStyle = '#3f6212';
      ctx.beginPath();
      ctx.arc(-8, 15.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (throwSwing > 0.05) {
    const armAngle = -0.35 + (1 - p.grenadeThrowAnim) * 1.45;
    const armLen = 15 + throwSwing * 7;
    const hx = Math.cos(armAngle) * armLen;
    const hy = 6 + Math.sin(armAngle) * armLen;
    drawArticulatedArm(ctx, 2, 9.5, hx, hy, 1, '#334155', '#1e293b', 4.6, isHit);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(hx, hy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.flareLaunchAnim > 0.05) {
    const flareSwing = Math.sin(p.flareLaunchAnim * Math.PI);
    const hx = 14 + flareSwing * 8;
    const hy = -6 - flareSwing * 3;
    drawArticulatedArm(ctx, 2, -9.5, hx, hy, -1, '#334155', '#1e293b', 4.4, isHit);
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(hx, hy, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pre-rendered helmet + visor on top of shoulders
  const visorMode = p.ads ? 'ads' : p.grenadeAiming ? 'grenade' : 'default';
  drawSpriteCentered(ctx, getHelmetSprite('player', visorMode, isHit), 2 + sprintLean * 0.4, 0);

  ctx.restore();

  if (p.hazardStunTimer > 0) {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 6, 0.4, 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 6, 3.5, 5.0);
    ctx.stroke();
  } else if (p.hazardSlowTimer > 0) {
    ctx.strokeStyle = 'rgba(214, 179, 132, 0.55)';
    ctx.lineWidth = 1.75;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (p.reloading && p.reloadDuration > 0) {
    const prog = Math.max(0, Math.min(1, 1 - p.reloadTimer / p.reloadDuration));
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
    ctx.stroke();
  }

  ctx.restore();
}

function drawGrenadeAimPreview(
  ctx: CanvasRenderingContext2D,
  p: PlayerEntity,
  target: { x: number; y: number },
  timeSec: number
): void {
  const startX = p.x + Math.cos(p.angle) * 18;
  const startY = p.y + Math.sin(p.angle) * 18;
  const z0 = 14;
  const vz0 = 175;
  const gravity = 520;
  const airTime = (vz0 + Math.sqrt(vz0 * vz0 + 2 * gravity * z0)) / gravity;
  const blastRadius = 145;

  ctx.save();

  // Subtle ground line connecting throw origin to landing point
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Predicted parabolic trajectory arc
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    const frac = i / steps;
    const t = frac * airTime;
    const z = Math.max(0, z0 + vz0 * t - 0.5 * gravity * t * t);
    const px = startX + (target.x - startX) * frac;
    const py = startY + (target.y - startY) * frac - z;
    ctx.fillStyle = `rgba(251, 191, 36, ${0.35 + frac * 0.5})`;
    ctx.beginPath();
    ctx.arc(px, py, 2 + Math.sin(frac * Math.PI) * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blast radius ring around landing point
  ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
  ctx.beginPath();
  ctx.arc(target.x, target.y, blastRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 7]);
  ctx.beginPath();
  ctx.arc(target.x, target.y, blastRadius, timeSec * 0.9, timeSec * 0.9 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Landing reticle center marker
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(target.x, target.y, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.arc(target.x, target.y, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawGrenade(ctx: CanvasRenderingContext2D, gr: GrenadeEntity): void {
  ctx.save();
  const fuseProgress = 1 - gr.fuseTimer / gr.maxFuse;
  const flash = Math.sin(fuseProgress * 28) > 0;

  // 1. Airborne Trajectory Arc Trail
  if (gr.trail.length > 1) {
    for (let i = 0; i < gr.trail.length; i++) {
      const pt = gr.trail[i];
      const frac = (i + 1) / gr.trail.length;
      ctx.fillStyle = `rgba(251, 191, 36, ${frac * 0.35})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.5 + frac * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. Predicted Landing Zone & Blast Radius Ring
  const zoneX = gr.z > 2 ? gr.targetX : gr.x;
  const zoneY = gr.z > 2 ? gr.targetY : gr.y;
  ctx.strokeStyle = flash ? 'rgba(239, 68, 68, 0.65)' : 'rgba(245, 158, 11, 0.35)';
  ctx.lineWidth = 1.75;
  ctx.setLineDash([9, 6]);
  ctx.beginPath();
  ctx.arc(zoneX, zoneY, gr.blastRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Fuse countdown ring around detonation point
  ctx.strokeStyle = flash ? 'rgba(239, 68, 68, 0.9)' : 'rgba(251, 191, 36, 0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(
    zoneX,
    zoneY,
    13,
    -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * Math.min(1, fuseProgress)
  );
  ctx.stroke();

  // Ground shadow directly beneath grenade
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(gr.x, gr.y + 4, 6, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Grenade body elevated by z height
  const airScale = 1 + Math.min(0.38, gr.z * 0.007);
  ctx.translate(gr.x, gr.y - gr.z);
  ctx.scale(airScale, airScale);
  ctx.rotate(gr.rotation);

  const grSprite = getThrowableSprite('grenade');
  if (grSprite) {
    drawSpriteCentered(ctx, grSprite, 0, 0);
    if (flash) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 7.6, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#3f6212';
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = flash ? '#ef4444' : '#a3e635';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-2, -7.5, 4, 3);
  }
  ctx.restore();
}

function drawFlare(ctx: CanvasRenderingContext2D, fl: FlareEntity, timeSec: number): void {
  ctx.save();

  // Airborne / initial spark ribbon trail
  if (fl.trail.length > 1 && (fl.airborne || fl.burnTimer > fl.maxBurnTime - 1.2)) {
    for (let i = 0; i < fl.trail.length; i++) {
      const pt = fl.trail[i];
      const frac = (i + 1) / fl.trail.length;
      ctx.fillStyle = `rgba(251, 113, 133, ${frac * 0.48})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.4 + frac * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Remaining burn timer arc subtly etched around ground flare
  const burnRatio = Math.max(0, Math.min(1, fl.burnTimer / fl.maxBurnTime));
  if (!fl.airborne) {
    ctx.strokeStyle = `rgba(251, 113, 133, ${0.28 + 0.25 * burnRatio})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(
      fl.x,
      fl.y,
      12,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * burnRatio
    );
    ctx.stroke();
  }

  // Ground shadow directly beneath flare
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(fl.x, fl.y + 3, 6.5, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  const airScale = 1 + Math.min(0.35, fl.z * 0.008);
  ctx.translate(fl.x, fl.y - fl.z);
  ctx.scale(airScale, airScale);
  ctx.rotate(fl.rotation);

  const flSprite = getThrowableSprite('flare');
  if (flSprite) {
    drawSpriteCentered(ctx, flSprite, 0, 0);
  } else {
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(-6.5, -2.1, 10.5, 4.2);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(4, -2.1, 2.5, 4.2);
  }

  // Burning magnesium flare flame tip
  const flicker =
    0.85 +
    0.2 *
      Math.sin(timeSec * 32 + fl.flickerSeed) *
      Math.cos(timeSec * 19 + fl.flickerSeed);
  const flameFade = Math.min(1, fl.burnTimer / 1.4);
  const coronaR = 9 * flicker * (0.45 + 0.55 * flameFade);

  const grad = ctx.createRadialGradient(6.5, 0, 1, 6.5, 0, coronaR);
  grad.addColorStop(0, '#fff1f2');
  grad.addColorStop(0.4, '#fb7185');
  grad.addColorStop(0.75, 'rgba(251, 146, 60, 0.55)');
  grad.addColorStop(1, 'rgba(251, 113, 133, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(6.5, 0, coronaR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(6.5, 0, 2.4 * flameFade, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawProjectile(ctx: CanvasRenderingContext2D, pr: Projectile): void {
  ctx.save();
  const speed = Math.hypot(pr.vx, pr.vy);
  const tailLen =
    speed > 1
      ? Math.min(
          Math.max(12, pr.distanceTraveled),
          Math.max(18, Math.min(54, speed * (pr.isSniperShot ? 0.052 : 0.036)))
        )
      : 0;

  if (tailLen > 1 && speed > 1) {
    const ux = pr.vx / speed;
    const uy = pr.vy / speed;
    const tailX = pr.x - ux * tailLen;
    const tailY = pr.y - uy * tailLen;
    const grad = ctx.createLinearGradient(tailX, tailY, pr.x, pr.y);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.55, pr.color);
    grad.addColorStop(1, '#ffffff');
    ctx.strokeStyle = grad;
    ctx.lineWidth = pr.thickness * 1.15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(pr.x, pr.y);
    ctx.stroke();
  } else {
    ctx.strokeStyle = pr.color;
    ctx.lineWidth = pr.thickness;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pr.prevX, pr.prevY);
    ctx.lineTo(pr.x, pr.y);
    ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(pr.x, pr.y, pr.thickness * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParticle(ctx: CanvasRenderingContext2D, pt: Particle): void {
  const ratio = Math.max(0, pt.life / pt.maxLife);
  ctx.save();
  ctx.globalAlpha = pt.alpha * ratio;

  if (pt.kind === 'flash') {
    const r = pt.size * (1.25 - ratio * 0.35);
    const grad = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, Math.max(4, r));
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, pt.color);
    grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(4, r), 0, Math.PI * 2);
    ctx.fill();
  } else if (pt.kind === 'fireball') {
    const r = Math.max(4, pt.size * (1.45 - ratio * 0.6));
    const grad = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, r);
    grad.addColorStop(0, '#fef9c3');
    grad.addColorStop(0.45, pt.color);
    grad.addColorStop(0.82, 'rgba(194, 65, 12, 0.55)');
    grad.addColorStop(1, 'rgba(24, 24, 27, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (pt.kind === 'ring') {
    const r = pt.size * (1.4 - ratio * 0.8);
    ctx.strokeStyle = pt.color;
    ctx.lineWidth = 3 * ratio;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(2, r), 0, Math.PI * 2);
    ctx.stroke();
  } else if (pt.kind === 'blood') {
    const velAngle = Math.atan2(pt.vy, pt.vx);
    ctx.translate(pt.x, pt.y);
    ctx.rotate(velAngle);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(1.2, pt.size * 1.45 * ratio), Math.max(0.8, pt.size * 0.75 * ratio), 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (pt.kind === 'casing') {
    ctx.globalAlpha = pt.alpha;
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.angle ?? 0);
    const len = pt.size || 5.4;
    if (pt.casingKind === 'shotgun_shell') {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(-len * 0.5, -1.6, len * 0.72, 3.2);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(len * 0.22, -1.6, len * 0.28, 3.2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.fillRect(-len * 0.4, -1.1, len * 0.5, 0.9);
    } else {
      ctx.fillStyle = pt.color;
      ctx.fillRect(-len * 0.5, -1.3, len, 2.6);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(-len * 0.35, -0.8, len * 0.4, 0.9);
    }
  } else if (pt.kind === 'debris') {
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.angle ?? 0);
    ctx.fillStyle = pt.color;
    ctx.fillRect(-pt.size * 0.55, -pt.size * 0.36, pt.size * 1.1, pt.size * 0.72);
  } else if (pt.kind === 'smoke') {
    const r = Math.max(2, pt.size * (1.55 - ratio * 0.55));
    const grad = ctx.createRadialGradient(pt.x, pt.y, r * 0.15, pt.x, pt.y, r);
    grad.addColorStop(0, pt.color);
    grad.addColorStop(0.65, pt.color);
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(
      pt.x,
      pt.y,
      Math.max(0.8, pt.size * ratio),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.restore();
}

function drawReticle(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const mx = state.mouseScreenX;
  const my = state.mouseScreenY;
  const p = state.player;
  const gap = Math.max(4, Math.min(38, p.visualCrosshairGap));

  ctx.save();
  ctx.translate(mx, my);

  if (p.reloading) {
    const prog = 1 - p.reloadTimer / p.reloadDuration;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
    ctx.stroke();
  } else {
    const baseColor =
      state.crosshairColor === 'emerald'
        ? '#34d399'
        : state.crosshairColor === 'white'
        ? '#f8fafc'
        : '#f59e0b';

    const tickColor = p.ads ? '#34d399' : '#f8fafc';
    const tickWidth = p.ads ? 2 : 1.75;
    const len = p.ads ? 8.5 : 7;

    const drawTicks = () => {
      ctx.beginPath();
      ctx.moveTo(-gap - len, 0);
      ctx.lineTo(-gap, 0);
      ctx.moveTo(gap, 0);
      ctx.lineTo(gap + len, 0);
      ctx.moveTo(0, -gap - len);
      ctx.lineTo(0, -gap);
      ctx.moveTo(0, gap);
      ctx.lineTo(0, gap + len);
      ctx.stroke();
    };

    // Dark contrast backing so ticks stay legible over muzzle flashes & light floors
    ctx.strokeStyle = 'rgba(10, 14, 20, 0.75)';
    ctx.lineWidth = tickWidth + 2;
    ctx.lineCap = 'round';
    drawTicks();

    ctx.strokeStyle = tickColor;
    ctx.lineWidth = tickWidth;
    drawTicks();

    ctx.fillStyle = 'rgba(10, 14, 20, 0.8)';
    ctx.beginPath();
    ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.ads ? '#34d399' : baseColor;
    ctx.beginPath();
    ctx.arc(0, 0, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  if (state.hitMarkerTimer > 0) {
    ctx.strokeStyle = state.hitMarkerKill ? '#ef4444' : '#f59e0b';
    ctx.lineWidth = 2;
    const d1 = 5;
    const d2 = 12;
    ctx.beginPath();
    ctx.moveTo(-d2, -d2);
    ctx.lineTo(-d1, -d1);
    ctx.moveTo(d2, -d2);
    ctx.lineTo(d1, -d1);
    ctx.moveTo(-d2, d2);
    ctx.lineTo(-d1, d1);
    ctx.moveTo(d2, d2);
    ctx.lineTo(d1, d1);
    ctx.stroke();
  }

  ctx.restore();
}
