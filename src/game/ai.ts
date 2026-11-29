import {
  angleDiff,
  castSightRay,
  distance,
  hasLineOfSight,
  normalize,
  resolveActorMovement,
} from './collision';
import { ENEMY_ARCHETYPES } from './config';
import { NavGrid } from './pathfinding';
import { EnemyEntity, ObjectiveNode, Obstacle, PlayerEntity, Vec2 } from './types';

export interface EnemyFireEvent {
  enemy: EnemyEntity;
  angle: number;
  spreadRad: number;
  damage: number;
  speed: number;
  isSniper: boolean;
  isBossShot?: boolean;
  targetObjectiveId?: string;
}

export function updateEnemiesAI(
  dt: number,
  enemies: EnemyEntity[],
  player: PlayerEntity,
  obstacles: Obstacle[],
  navGrid: NavGrid,
  playerFlowField: Int16Array,
  protectTarget: ObjectiveNode | null,
  objectiveFlowField: Int16Array | null,
  mapWidth: number,
  mapHeight: number,
  playerNoiseRadius: number,
  onEnemyFire: (ev: EnemyFireEvent) => void
): void {
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    const cfg = ENEMY_ARCHETYPES[enemy.type];

    enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 6);
    enemy.muzzleFlashTimer = Math.max(0, enemy.muzzleFlashTimer - dt);
    enemy.fireCooldown = Math.max(0, enemy.fireCooldown - dt);
    enemy.stateTimer = Math.max(0, enemy.stateTimer - dt);
    if (enemy.hazardSlowTimer) enemy.hazardSlowTimer = Math.max(0, enemy.hazardSlowTimer - dt);
    if (enemy.hazardStunTimer) enemy.hazardStunTimer = Math.max(0, enemy.hazardStunTimer - dt);
    if (enemy.hazardDamageCooldown) {
      enemy.hazardDamageCooldown = Math.max(0, enemy.hazardDamageCooldown - dt);
    }

    const distToPlayer = distance(enemy.x, enemy.y, player.x, player.y);
    const canSeePlayer =
      distToPlayer <= cfg.engageRange * 1.15 &&
      hasLineOfSight(enemy.x, enemy.y, player.x, player.y, obstacles, true);
    const hearsPlayer = distToPlayer <= playerNoiseRadius;

    if (canSeePlayer || hearsPlayer) {
      enemy.alerted = true;
      enemy.lastKnownPlayerPos = { x: player.x, y: player.y };
      if (canSeePlayer) {
        for (let j = 0; j < enemies.length; j++) {
          if (i === j) continue;
          const ally = enemies[j];
          if (!ally.alerted && distance(enemy.x, enemy.y, ally.x, ally.y) < 260) {
            ally.alerted = true;
            ally.lastKnownPlayerPos = { x: player.x, y: player.y };
          }
        }
      }
    }

    // Decide whether this unit targets the active Defense Objective or the Player
    let targetObjective: ObjectiveNode | null = null;
    if (protectTarget && protectTarget.protectActive && protectTarget.hp > 0) {
      const distToObj = distance(enemy.x, enemy.y, protectTarget.x, protectTarget.y);
      if (enemy.focusObjective && distToPlayer > 175) {
        targetObjective = protectTarget;
      } else if (!canSeePlayer && distToObj < distToPlayer) {
        targetObjective = protectTarget;
      }
    }

    const activeTargetX = targetObjective ? targetObjective.x : player.x;
    const activeTargetY = targetObjective ? targetObjective.y : player.y;

    // Handle active burst firing
    if (enemy.burstRemaining > 0) {
      enemy.burstTimer -= dt;
      if (enemy.burstTimer <= 0) {
        enemy.burstRemaining--;
        enemy.burstTimer = cfg.burstIntervalSec;
        const aimAngle = Math.atan2(activeTargetY - enemy.y, activeTargetX - enemy.x);
        enemy.angle = aimAngle;
        enemy.muzzleFlashTimer = 0.06;

        if (enemy.type === 'boss') {
          const bossPhase = enemy.bossPhase ?? 0;
          if (bossPhase % 2 === 0) {
            // Sweeping fan burst
            const fanOffset = (enemy.burstRemaining - 2) * 0.11;
            onEnemyFire({
              enemy,
              angle: aimAngle + fanOffset,
              spreadRad: 0.03,
              damage: cfg.damage,
              speed: cfg.projectileSpeed,
              isSniper: false,
              isBossShot: true,
              targetObjectiveId: targetObjective?.id,
            });
          } else {
            // Precision high-velocity cannon shot
            onEnemyFire({
              enemy,
              angle: aimAngle,
              spreadRad: 0.025,
              damage: Math.round(cfg.damage * 1.45),
              speed: cfg.projectileSpeed * 1.35,
              isSniper: false,
              isBossShot: true,
              targetObjectiveId: targetObjective?.id,
            });
          }
        } else {
          onEnemyFire({
            enemy,
            angle: aimAngle,
            spreadRad: cfg.spreadRad,
            damage: cfg.damage,
            speed: cfg.projectileSpeed,
            isSniper: enemy.type === 'sniper',
            targetObjectiveId: targetObjective?.id,
          });
        }
      }
    }

    // Handle Sniper / Heavy / Boss telegraph countdown
    if (enemy.aiState === 'TELEGRAPH') {
      enemy.vx *= 0.8;
      enemy.vy *= 0.8;
      const targetAngle = Math.atan2(activeTargetY - enemy.y, activeTargetX - enemy.x);
      enemy.angle +=
        angleDiff(enemy.angle, targetAngle) *
        Math.min(1, dt * (enemy.type === 'sniper' ? 3.8 : 5.5));
      const rayEndX = enemy.x + Math.cos(enemy.angle) * cfg.engageRange;
      const rayEndY = enemy.y + Math.sin(enemy.angle) * cfg.engageRange;
      enemy.aimTargetPos = castSightRay(enemy.x, enemy.y, rayEndX, rayEndY, obstacles);

      enemy.telegraphTimer -= dt;
      if (!canSeePlayer && !targetObjective && enemy.type === 'sniper' && enemy.telegraphTimer > 0.25) {
        enemy.aiState = 'ENGAGE';
        enemy.telegraphTimer = 0;
        enemy.aimTargetPos = null;
        enemy.fireCooldown = 0.7;
      } else if (enemy.telegraphTimer <= 0) {
        enemy.aimTargetPos = null;
        enemy.aiState = 'ENGAGE';
        enemy.fireCooldown = cfg.fireCooldownSec;
        if (enemy.type === 'boss') {
          enemy.bossPhase = ((enemy.bossPhase ?? 0) + 1) % 2;
          enemy.burstRemaining = enemy.bossPhase % 2 === 0 ? 5 : 3;
        } else {
          enemy.burstRemaining = cfg.burstCount;
        }
        enemy.burstTimer = 0;
      }
      continue;
    }

    let moveDirX = 0;
    let moveDirY = 0;
    let moveSpeed = cfg.speed;
    if ((enemy.hazardStunTimer ?? 0) > 0) {
      moveSpeed *= 0.28;
    } else if ((enemy.hazardSlowTimer ?? 0) > 0) {
      moveSpeed *= 0.54;
    }

    // Attacking friendly Defense Objective
    if (targetObjective) {
      enemy.alerted = true;
      const distObj = distance(enemy.x, enemy.y, targetObjective.x, targetObjective.y);
      const canSeeObj =
        distObj <= cfg.engageRange &&
        hasLineOfSight(enemy.x, enemy.y, targetObjective.x, targetObjective.y, obstacles, false);

      const toObj = normalize(targetObjective.x - enemy.x, targetObjective.y - enemy.y);
      enemy.angle += angleDiff(enemy.angle, Math.atan2(toObj.y, toObj.x)) * Math.min(1, dt * 8);

      if (!canSeeObj || distObj > Math.min(260, cfg.preferredMaxDist)) {
        enemy.aiState = 'ATTACK_OBJECTIVE';
        const flowDir = objectiveFlowField
          ? navGrid.getFlowDirection(objectiveFlowField, enemy.x, enemy.y, {
              x: targetObjective.x,
              y: targetObjective.y,
            })
          : toObj;
        moveDirX = flowDir.x;
        moveDirY = flowDir.y;
      } else {
        enemy.aiState = 'ATTACK_OBJECTIVE';
        moveDirX = -toObj.y * enemy.strafeDir * 0.45;
        moveDirY = toObj.x * enemy.strafeDir * 0.45;
        moveSpeed = cfg.speed * 0.45;

        if (enemy.fireCooldown <= 0 && enemy.burstRemaining <= 0) {
          enemy.fireCooldown = cfg.fireCooldownSec;
          enemy.burstRemaining = cfg.burstCount;
          enemy.burstTimer = 0;
        }
      }
    } else if (!enemy.alerted) {
      enemy.aiState = 'PATROL';
      if (enemy.patrolPoints.length > 1) {
        const pt = enemy.patrolPoints[enemy.patrolIndex];
        const d = distance(enemy.x, enemy.y, pt.x, pt.y);
        if (d < 22) {
          enemy.patrolIndex = (enemy.patrolIndex + 1) % enemy.patrolPoints.length;
        } else {
          const dir = normalize(pt.x - enemy.x, pt.y - enemy.y);
          moveDirX = dir.x;
          moveDirY = dir.y;
          moveSpeed = cfg.speed * 0.48;
          enemy.angle += angleDiff(enemy.angle, Math.atan2(dir.y, dir.x)) * Math.min(1, dt * 5);
        }
      }
    } else {
      const target = canSeePlayer
        ? { x: player.x, y: player.y }
        : enemy.lastKnownPlayerPos ?? { x: player.x, y: player.y };

      const toTarget = normalize(target.x - enemy.x, target.y - enemy.y);
      const desiredAngle = Math.atan2(toTarget.y, toTarget.x);
      enemy.angle += angleDiff(enemy.angle, desiredAngle) * Math.min(1, dt * 8);

      if (enemy.stateTimer <= 0) {
        enemy.strafeDir = Math.random() < 0.5 ? 1 : -1;
        enemy.stateTimer = 1.1 + Math.random() * 1.4;
      }

      if (!canSeePlayer) {
        enemy.aiState = 'ALERTED';
        // Use NavGrid BFS flow field to steer cleanly around containers & walls
        const flow = navGrid.getFlowDirection(playerFlowField, enemy.x, enemy.y, target);
        moveDirX = flow.x;
        moveDirY = flow.y;
      } else {
        const lowHpRetreat = enemy.type === 'rifleman' && enemy.hp < enemy.maxHp * 0.35;
        if (lowHpRetreat || distToPlayer < cfg.preferredMinDist) {
          enemy.aiState = lowHpRetreat ? 'TAKE_COVER' : 'ENGAGE';
          const perpX = -toTarget.y * enemy.strafeDir * 0.7;
          const perpY = toTarget.x * enemy.strafeDir * 0.7;
          const n = normalize(-toTarget.x * 0.7 + perpX, -toTarget.y * 0.7 + perpY);
          moveDirX = n.x;
          moveDirY = n.y;
          moveSpeed = cfg.speed * 0.85;
        } else if (distToPlayer > cfg.preferredMaxDist) {
          enemy.aiState = enemy.type === 'breacher' ? 'FLANK' : 'ENGAGE';
          const flankBias = enemy.type === 'breacher' ? 0.35 : 0.2;
          const perpX = -toTarget.y * enemy.strafeDir * flankBias;
          const perpY = toTarget.x * enemy.strafeDir * flankBias;
          const n = normalize(toTarget.x + perpX, toTarget.y + perpY);
          moveDirX = n.x;
          moveDirY = n.y;
        } else {
          enemy.aiState = 'ENGAGE';
          moveDirX = -toTarget.y * enemy.strafeDir;
          moveDirY = toTarget.x * enemy.strafeDir;
          moveSpeed = cfg.speed * (enemy.type === 'heavy' || enemy.type === 'boss' ? 0.42 : 0.6);
        }

        const clearShot = hasLineOfSight(enemy.x, enemy.y, player.x, player.y, obstacles, false);
        if (clearShot && enemy.fireCooldown <= 0 && enemy.burstRemaining <= 0) {
          if (cfg.telegraphSec > 0) {
            // Boss alternates quick fan volleys and telegraphed heavy bursts
            if (enemy.type === 'boss' && ((enemy.bossPhase ?? 0) % 2 === 0)) {
              enemy.fireCooldown = cfg.fireCooldownSec * 0.85;
              enemy.burstRemaining = 5;
              enemy.burstTimer = 0;
              enemy.bossPhase = 1;
            } else {
              enemy.aiState = 'TELEGRAPH';
              enemy.telegraphTimer = cfg.telegraphSec;
            }
          } else {
            enemy.fireCooldown = cfg.fireCooldownSec * (0.85 + Math.random() * 0.3);
            enemy.burstRemaining = cfg.burstCount;
            enemy.burstTimer = 0;
          }
        }
      }
    }

    // Boids soft separation so units never stack
    let sepX = 0;
    let sepY = 0;
    for (let j = 0; j < enemies.length; j++) {
      if (i === j) continue;
      const other = enemies[j];
      const d = distance(enemy.x, enemy.y, other.x, other.y);
      const minDist = enemy.radius + other.radius + 10;
      if (d > 0.01 && d < minDist) {
        const push = (minDist - d) / minDist;
        sepX += ((enemy.x - other.x) / d) * push * 1.4;
        sepY += ((enemy.y - other.y) / d) * push * 1.4;
      }
    }

    let hazardScale = 1;
    if ((enemy.hazardStunTimer ?? 0) > 0) hazardScale = 0.28;
    else if ((enemy.hazardSlowTimer ?? 0) > 0) hazardScale = 0.54;

    const totalVx = moveDirX * moveSpeed + sepX * 140 * hazardScale;
    const totalVy = moveDirY * moveSpeed + sepY * 140 * hazardScale;
    enemy.vx = totalVx;
    enemy.vy = totalVy;

    const nextPos: Vec2 = resolveActorMovement(
      enemy.x + totalVx * dt,
      enemy.y + totalVy * dt,
      enemy.radius,
      obstacles,
      mapWidth,
      mapHeight
    );

    if (distance(enemy.x, enemy.y, nextPos.x, nextPos.y) > 0.2) {
      enemy.walkPhase += dt * 10;
    }

    enemy.x = nextPos.x;
    enemy.y = nextPos.y;
  }
}
