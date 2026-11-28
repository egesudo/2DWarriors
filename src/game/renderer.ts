import { CameraSystem } from './camera';
import { ENEMY_ARCHETYPES, WEAPON_SLOTS, WEAPONS } from './config';
import {
  DamageIndicator,
  Decal,
  DyingEnemy,
  EnemyEntity,
  FloatingText,
  FloorZone,
  GrenadeEntity,
  LightSource,
  ObjectiveNode,
  Obstacle,
  Particle,
  Pickup,
  PlayerEntity,
  Projectile,
  CrosshairColor,
} from './types';

export interface RenderState {
  mapWidth: number;
  mapHeight: number;
  floorZones: FloorZone[];
  obstacles: Obstacle[];
  lights: LightSource[];
  decals: Decal[];
  objectiveNodes: ObjectiveNode[];
  pickups: Pickup[];
  enemies: EnemyEntity[];
  dyingEnemies: DyingEnemy[];
  player: PlayerEntity;
  projectiles: Projectile[];
  grenades: GrenadeEntity[];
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

export function renderGameFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CameraSystem,
  state: RenderState
): void {
  ctx.save();

  ctx.fillStyle = '#0c1015';
  ctx.fillRect(0, 0, width, height);

  ctx.translate(width * 0.5 + camera.shakeOffsetX, height * 0.5 + camera.shakeOffsetY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  // 1. Arena Base Surface & Tactical Grid
  ctx.fillStyle = '#151b22';
  ctx.fillRect(0, 0, state.mapWidth, state.mapHeight);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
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

  // 2. Floor Zones (roads first, then structures)
  for (const zone of state.floorZones) {
    if (zone.kind === 'road') drawFloorZone(ctx, zone);
  }
  for (const zone of state.floorZones) {
    if (zone.kind !== 'road') drawFloorZone(ctx, zone);
  }

  // Perimeter Boundary
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, state.mapWidth - 8, state.mapHeight - 8);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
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

  // 5. Pickups
  for (const pk of state.pickups) {
    drawPickup(ctx, pk, state.timeSec);
  }

  // 6. Dying Enemies (animated collapse)
  for (const de of state.dyingEnemies) {
    drawDyingEnemy(ctx, de);
  }

  // 7. Obstacles / Cover
  for (const obs of state.obstacles) {
    if (obs.hp <= 0) continue;
    drawObstacle(ctx, obs, state.timeSec);
  }

  // 8. Laser Telegraphs (Sniper & Boss)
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
  }

  // 9. Enemies
  for (const en of state.enemies) {
    drawEnemy(ctx, en);
  }

  // 10. Grenade Aiming Trajectory Preview (below airborne grenades & player)
  if (state.player.grenadeAiming && state.player.grenadeAimTarget) {
    drawGrenadeAimPreview(ctx, state.player, state.player.grenadeAimTarget, state.timeSec);
  }

  // 11. Player Operative
  drawPlayer(ctx, state.player);

  // 12. Grenades
  for (const gr of state.grenades) {
    drawGrenade(ctx, gr);
  }

  // 12. Projectiles
  for (const pr of state.projectiles) {
    drawProjectile(ctx, pr);
  }

  // 13. Particles
  for (const pt of state.particles) {
    drawParticle(ctx, pt);
  }

  // 14. Floodlight Pools
  for (const light of state.lights) {
    const grad = ctx.createRadialGradient(light.x, light.y, 10, light.x, light.y, light.radius);
    grad.addColorStop(0, light.color);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(light.x, light.y, light.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 15. Floating Popups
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
    // Shoulder lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(zone.x, zone.y + 8);
      ctx.lineTo(zone.x + zone.w, zone.y + 8);
      ctx.moveTo(zone.x, zone.y + zone.h - 8);
      ctx.lineTo(zone.x + zone.w, zone.y + zone.h - 8);
    } else {
      ctx.moveTo(zone.x + 8, zone.y);
      ctx.lineTo(zone.x + 8, zone.y + zone.h);
      ctx.moveTo(zone.x + zone.w - 8, zone.y);
      ctx.lineTo(zone.x + zone.w - 8, zone.y + zone.h);
    }
    ctx.stroke();

    // Dashed amber centerline
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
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
    ctx.fillStyle = '#202832';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    // Steel bay floor beams
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let bx = zone.x + 48; bx < zone.x + zone.w; bx += 48) {
      ctx.moveTo(bx, zone.y);
      ctx.lineTo(bx, zone.y + zone.h);
    }
    ctx.stroke();
    ctx.strokeStyle = '#384656';
    ctx.lineWidth = 3;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
  } else if (zone.kind === 'warehouse') {
    ctx.fillStyle = '#1b222a';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = '#2b3542';
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
  } else if (zone.kind === 'hazard_lane') {
    ctx.fillStyle = '#1d242c';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
    ctx.setLineDash([]);
  } else if (zone.kind === 'helipad') {
    ctx.fillStyle = '#192420';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
    const cx = zone.x + zone.w * 0.5;
    const cy = zone.y + zone.h * 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '700 42px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(16, 185, 129, 0.35)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', cx, cy);
  } else {
    ctx.fillStyle = '#1f2730';
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = '#313c49';
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
  }

  if (zone.label) {
    ctx.font = '700 13px "Barlow Condensed", sans-serif';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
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
  ctx.globalAlpha = d.alpha;

  if (d.kind === 'casing') {
    ctx.fillStyle = d.color ?? '#d97706';
    const len = d.size || 5.5;
    ctx.fillRect(-len * 0.5, -1.3, len, 2.6);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillRect(-len * 0.35, -0.8, len * 0.4, 0.9);
  } else if (d.kind === 'scorch') {
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, d.size);
    grad.addColorStop(0, 'rgba(9, 11, 14, 0.9)');
    grad.addColorStop(0.55, 'rgba(24, 24, 27, 0.5)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, d.size, 0, Math.PI * 2);
    ctx.fill();
  } else if (d.kind === 'splinter') {
    ctx.fillStyle = '#78552b';
    ctx.fillRect(-d.size * 0.5, -2, d.size, 4);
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

  ctx.fillStyle = 'rgba(4, 7, 10, 0.45)';
  ctx.fillRect(obs.x + 7, obs.y + 9, obs.w, obs.h);

  if (obs.kind === 'container_olive' || obs.kind === 'container_slate') {
    const isOlive = obs.kind === 'container_olive';
    ctx.fillStyle = isOlive ? '#3f4a36' : '#2d3743';
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

    ctx.strokeStyle = isOlive ? 'rgba(20, 26, 16, 0.45)' : 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (obs.w >= obs.h) {
      for (let rx = obs.x + 14; rx < obs.x + obs.w - 8; rx += 16) {
        ctx.moveTo(rx, obs.y + 4);
        ctx.lineTo(rx, obs.y + obs.h - 4);
      }
    } else {
      for (let ry = obs.y + 14; ry < obs.y + obs.h - 8; ry += 16) {
        ctx.moveTo(obs.x + 4, ry);
        ctx.lineTo(obs.x + obs.w - 4, ry);
      }
    }
    ctx.stroke();

    ctx.strokeStyle = isOlive ? '#59674e' : '#475569';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);
  } else if (obs.kind === 'concrete_wall') {
    ctx.fillStyle = '#333d47';
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
    ctx.fillStyle = '#434f5c';
    ctx.fillRect(obs.x + 4, obs.y + 4, obs.w - 8, obs.h - 8);
    ctx.strokeStyle = '#556373';
    ctx.lineWidth = 2;
    ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
  } else if (obs.kind === 'sandbag') {
    ctx.fillStyle = '#6e624c';
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
    ctx.strokeStyle = '#473e30';
    ctx.lineWidth = 2;
    ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
    ctx.beginPath();
    if (obs.w >= obs.h) {
      for (let bx = obs.x + 18; bx < obs.x + obs.w - 8; bx += 22) {
        ctx.moveTo(bx, obs.y + 2);
        ctx.lineTo(bx, obs.y + obs.h - 2);
      }
    } else {
      for (let by = obs.y + 18; by < obs.y + obs.h - 8; by += 22) {
        ctx.moveTo(obs.x + 2, by);
        ctx.lineTo(obs.x + obs.w - 2, by);
      }
    }
    ctx.stroke();
  } else if (obs.kind === 'wood_crate') {
    ctx.fillStyle = obs.hitFlash > 0 ? '#d97706' : '#7c5832';
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
    ctx.strokeStyle = '#4a331b';
    ctx.lineWidth = 3;
    ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
    ctx.beginPath();
    ctx.moveTo(obs.x + 4, obs.y + 4);
    ctx.lineTo(obs.x + obs.w - 4, obs.y + obs.h - 4);
    ctx.moveTo(obs.x + obs.w - 4, obs.y + 4);
    ctx.lineTo(obs.x + 4, obs.y + obs.h - 4);
    ctx.stroke();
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
    ctx.fillStyle = obs.hitFlash > 0 ? '#fef08a' : '#991b1b';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    if (obs.hp < obs.maxHp * 0.5) {
      const pulse = 0.4 + 0.4 * Math.sin(timeSec * 14);
      ctx.strokeStyle = `rgba(251, 191, 36, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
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

  if (node.completed) {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = node.kind === 'relay' ? '#475569' : '#10b981';
    ctx.lineWidth = 2;
    ctx.stroke();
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

  ctx.fillStyle = '#242f3d';
  ctx.fillRect(x - radius * 0.72, y - radius * 0.72, radius * 1.44, radius * 1.44);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x - radius * 0.72, y - radius * 0.72, radius * 1.44, radius * 1.44);

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fill();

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
  ctx.restore();
}

function drawDyingEnemy(ctx: CanvasRenderingContext2D, de: DyingEnemy): void {
  const cfg = ENEMY_ARCHETYPES[de.type];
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

  // Dropped weapon resting beside fallen body
  ctx.save();
  ctx.rotate(de.knockAngle + collapse * 0.65);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(6 + collapse * 10, 6 + collapse * 5, de.type === 'sniper' ? 20 : 15, 3.4);
  ctx.fillStyle = '#334155';
  ctx.fillRect(9 + collapse * 10, 6.6 + collapse * 5, 7, 2);
  ctx.restore();

  // Slumped top-down torso & helmet
  ctx.rotate(de.angle);
  ctx.scale(1 + collapse * 0.14, 1 - collapse * 0.16);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(2, 3, de.radius * 0.96, de.radius * 0.84, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = cfg.bodyColor;
  ctx.beginPath();
  ctx.ellipse(0, 0, de.radius * 0.92, de.radius * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#090d12';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = cfg.helmetColor;
  ctx.beginPath();
  ctx.arc(3 - collapse * 3, collapse * 2, de.radius * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEnemy(ctx: CanvasRenderingContext2D, en: EnemyEntity): void {
  const cfg = ENEMY_ARCHETYPES[en.type];
  ctx.save();
  ctx.translate(en.x, en.y);

  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.arc(3, 5, en.radius + 1, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(en.angle);

  const stride = Math.sin(en.walkPhase) * 2.2;
  ctx.fillStyle = en.hitFlash > 0 ? '#ffffff' : cfg.bodyColor;
  ctx.beginPath();
  ctx.ellipse(0, stride * 0.3, en.radius * 0.78, en.radius * 0.98, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = en.type === 'boss' ? '#fbbf24' : '#0f172a';
  ctx.lineWidth = en.type === 'boss' ? 2.5 : 2;
  ctx.stroke();

  if (en.type === 'boss') {
    // Dual heavy twin-linked autocannons with armored cowling
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(5, -12, 16, 24);
    ctx.fillStyle = '#090d12';
    ctx.fillRect(10, -10.5, 30, 5.5);
    ctx.fillRect(10, 5, 30, 5.5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(14, -9.2, 18, 2.8);
    ctx.fillRect(14, 6.4, 18, 2.8);
    if (en.muzzleFlashTimer > 0) {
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
  } else {
    ctx.save();
    ctx.translate(0, 2);

    // Support & trigger arms
    ctx.strokeStyle = en.hitFlash > 0 ? '#fecaca' : cfg.bodyColor;
    ctx.lineWidth = en.type === 'heavy' ? 5.5 : 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(2, -9);
    ctx.lineTo(en.type === 'sniper' ? 22 : 19, -2);
    ctx.moveTo(2, 9);
    ctx.lineTo(9, 4);
    ctx.stroke();

    let muzzleX = 31;
    if (en.type === 'sniper') {
      muzzleX = 39;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-2, -2.2, 10, 4.4);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(8, -2.6, 17, 5.2);
      ctx.fillStyle = '#334155';
      ctx.fillRect(25, -1.2, 14, 2.4);
      // Mounted optic scope
      ctx.fillStyle = '#475569';
      ctx.fillRect(11, -3.5, 11, 2.6);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(20, -3.2, 2, 2);
    } else if (en.type === 'heavy') {
      muzzleX = 34;
      // Box magazine + heavy LMG shroud
      ctx.fillStyle = '#3f6212';
      ctx.fillRect(11, 2, 7, 6);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(4, -3.8, 22, 7.6);
      ctx.fillStyle = '#475569';
      ctx.fillRect(26, -2.2, 8, 4.4);
    } else if (en.type === 'breacher') {
      muzzleX = 30;
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(-1, -2.4, 9, 4.8);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(8, -3.2, 11, 6.4);
      ctx.fillStyle = '#9a3412';
      ctx.fillRect(19, -2.6, 7, 5.2);
      ctx.fillStyle = '#334155';
      ctx.fillRect(19, -1.5, 11, 3);
    } else {
      // Rifleman carbine
      muzzleX = 32;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-1, -2.2, 9, 4.4);
      ctx.fillStyle = '#334155';
      ctx.fillRect(14, 1.5, 4.5, 4.5);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(7, -2.8, 17, 5.6);
      ctx.fillStyle = '#475569';
      ctx.fillRect(24, -1.3, 8, 2.6);
    }

    if (en.muzzleFlashTimer > 0) {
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

  ctx.fillStyle = en.hitFlash > 0 ? '#fecaca' : cfg.helmetColor;
  ctx.beginPath();
  ctx.arc(2, 0, en.radius * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = cfg.accentColor;
  ctx.fillRect(en.radius * 0.25, -4, 4, 8);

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

  ctx.restore();
}

function drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerEntity): void {
  ctx.save();
  ctx.translate(p.x, p.y);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.beginPath();
  ctx.arc(3, 5, p.radius + 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.rotate(p.angle);

  const weaponId = WEAPON_SLOTS[p.activeSlot - 1];
  const weaponCfg = WEAPONS[weaponId];
  const stride = Math.sin(p.walkPhase) * 2.2;

  // Animation transforms: switch raise, reload cant, firing recoil kick, and throw swing
  const switchPull = p.weaponSwitchAnim;
  const reloadProgress = p.reloading ? 1 - p.reloadTimer / p.reloadDuration : 0;
  const reloadWave = p.reloading ? Math.sin(reloadProgress * Math.PI) : 0;
  const reloadCant = p.reloading
    ? reloadWave * (weaponId === 'shotgun' ? 0.22 : 0.34)
    : 0;
  const throwSwing = p.grenadeThrowAnim > 0 ? Math.sin(p.grenadeThrowAnim * Math.PI) : 0;
  const recoil = p.weaponRecoilOffset;

  // Draw tactical torso & shoulders underneath weapon rig
  ctx.fillStyle = p.hitFlash > 0 ? '#fca5a5' : '#334155';
  ctx.beginPath();
  ctx.ellipse(0, stride * 0.25, p.radius * 0.78, p.radius * 1.02, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Tactical plate carrier vest
  ctx.fillStyle = p.hitFlash > 0 ? '#fecaca' : '#1e293b';
  ctx.fillRect(-5, -8, 12, 16);

  // Weapon & articulated arm rig
  ctx.save();
  ctx.translate(-recoil - switchPull * 7, 2);
  ctx.rotate(reloadCant + switchPull * 0.42);

  // Support left hand position (pumps shotgun, drops mag during reload, or grips forend)
  let leftHandX = weaponId === 'pistol' ? 14 : weaponId === 'smg' ? 18 : 21;
  let leftHandY = weaponId === 'pistol' ? 1 : -2.5;
  if (p.reloading) {
    if (weaponId === 'shotgun') {
      leftHandX = 20 + Math.sin(reloadProgress * Math.PI * 4) * 3.5;
    } else {
      leftHandX = 14 - reloadWave * 7;
      leftHandY = -2 + reloadWave * 5;
    }
  }

  // Right arm (either gripping trigger/grip or swinging forward on grenade throw)
  const rightHandX = weaponId === 'pistol' ? 12 : 9;
  const rightHandY = weaponId === 'pistol' ? 2 : 4.5;

  // Left arm sleeve + gloved hand
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2, -10);
  ctx.lineTo(leftHandX, leftHandY);
  ctx.stroke();

  // Draw Weapon Silhouette by Class
  let muzzleTipX = 33;
  if (weaponId === 'rifle') {
    muzzleTipX = 34;
    // Stock
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-2, -2.5, 10, 5);
    // Curved mag protruding
    ctx.fillStyle = '#334155';
    ctx.fillRect(14, 1.5, 5, 5);
    // Receiver & handguard
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(7, -3, 18, 6);
    ctx.fillStyle = '#475569';
    ctx.fillRect(10, -1.8, 15, 3.6);
    // Barrel & flash hider
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(25, -1.4, 9, 2.8);
    ctx.fillStyle = '#090d12';
    ctx.fillRect(32, -2, 2.5, 4);
  } else if (weaponId === 'shotgun') {
    muzzleTipX = 32;
    // Heavy wooden/polymer stock
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-2, -2.6, 10, 5.2);
    // Receiver
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(7, -3.4, 12, 6.8);
    // Ribbed pump forend
    const pumpShift = p.reloading ? Math.sin(reloadProgress * Math.PI * 4) * 3 : 0;
    ctx.fillStyle = '#78350f';
    ctx.fillRect(19 + pumpShift, -2.8, 8, 5.6);
    // Heavy barrel + tube
    ctx.fillStyle = '#334155';
    ctx.fillRect(19, -1.7, 13, 3.4);
  } else if (weaponId === 'pistol') {
    muzzleTipX = 27;
    // Compact frame + slide extended forward
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(11, -2.4, 16, 4.8);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(13, -1.6, 13, 3.2);
  } else {
    // Compact SMG
    muzzleTipX = 27;
    // Receiver + extended stick magazine
    ctx.fillStyle = '#334155';
    ctx.fillRect(14, 2, 4, 6);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(6, -3, 16, 6);
    ctx.fillStyle = '#475569';
    ctx.fillRect(9, -1.8, 13, 3.6);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(22, -1.5, 5, 3);
  }

  // Reload magazine / shell visual cue
  if (p.reloading && reloadProgress > 0.25 && reloadProgress < 0.78 && weaponId !== 'shotgun') {
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(leftHandX - 1.5, leftHandY - 2, 3, 5);
  }

  // Gloved hands gripping weapon
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(leftHandX, leftHandY, 3.1, 0, Math.PI * 2);
  ctx.fill();

  if (throwSwing <= 0.05 && !p.grenadeAiming) {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(2, 9);
    ctx.lineTo(rightHandX, rightHandY);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(rightHandX, rightHandY, 3.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Weapon-Specific Muzzle Flash
  if (p.muzzleFlashTimer > 0 && !p.reloading) {
    const flashWeapon = p.muzzleFlashWeapon;
    ctx.save();
    ctx.translate(muzzleTipX, 0);
    if (flashWeapon === 'shotgun') {
      // Wide intense blast cone
      ctx.fillStyle = 'rgba(249, 115, 22, 0.85)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(22, -10);
      ctx.lineTo(17, -2);
      ctx.lineTo(25, 0);
      ctx.lineTo(17, 2);
      ctx.lineTo(22, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(4, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (flashWeapon === 'rifle') {
      // 3-prong supersonic star flash
      ctx.fillStyle = weaponCfg.muzzleColor;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(15, -5.5);
      ctx.lineTo(11, -1);
      ctx.lineTo(18, 0);
      ctx.lineTo(11, 1);
      ctx.lineTo(15, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(3, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (flashWeapon === 'smg') {
      // Rapid compact side-vented flash
      ctx.fillStyle = weaponCfg.muzzleColor;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(10, -4.5);
      ctx.lineTo(8, 0);
      ctx.lineTo(13, 0);
      ctx.lineTo(8, 0);
      ctx.lineTo(10, 4.5);
      ctx.closePath();
      ctx.fill();
    } else {
      // Crisp pistol flash
      ctx.fillStyle = weaponCfg.muzzleColor;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(11, -3.5);
      ctx.lineTo(9, 0);
      ctx.lineTo(11, 3.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore(); // End weapon rig

  // Throwing arm pose: cocked back with grenade while holding G, or swinging forward on release
  if (p.grenadeAiming) {
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(2, 9);
    ctx.lineTo(-7, 15);
    ctx.stroke();

    ctx.fillStyle = '#3f6212';
    ctx.beginPath();
    ctx.arc(-8, 15.5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#a3e635';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  } else if (throwSwing > 0.05) {
    const armAngle = -0.35 + (1 - p.grenadeThrowAnim) * 1.45;
    const armLen = 15 + throwSwing * 7;
    const hx = Math.cos(armAngle) * armLen;
    const hy = 6 + Math.sin(armAngle) * armLen;
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(2, 9);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(hx, hy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Helmet + Visor on top of shoulders
  ctx.fillStyle = p.hitFlash > 0 ? '#fecaca' : '#1e293b';
  ctx.beginPath();
  ctx.arc(2, 0, p.radius * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = p.ads ? '#34d399' : p.grenadeAiming ? '#fb923c' : '#f59e0b';
  ctx.fillRect(p.radius * 0.28, -5, 4.5, 10);

  ctx.restore();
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

  ctx.fillStyle = '#3f6212';
  ctx.beginPath();
  ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = flash ? '#ef4444' : '#a3e635';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Fuse cap / lever detail
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-2, -7.5, 4, 3);
  ctx.restore();
}

function drawProjectile(ctx: CanvasRenderingContext2D, pr: Projectile): void {
  ctx.save();
  ctx.strokeStyle = pr.color;
  ctx.lineWidth = pr.thickness;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pr.prevX, pr.prevY);
  ctx.lineTo(pr.x, pr.y);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(pr.x, pr.y, pr.thickness * 0.65, 0, Math.PI * 2);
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
  } else {
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(
      pt.x,
      pt.y,
      Math.max(0.8, pt.size * (pt.kind === 'smoke' ? 1.6 - ratio * 0.6 : ratio)),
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
