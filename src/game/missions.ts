import { distance } from './collision';
import { ENEMY_ARCHETYPES } from './config';
import {
  EnemyEntity,
  EnemyType,
  MissionConfig,
  ObjectiveNode,
  Pickup,
  PickupKind,
  Vec2,
} from './types';

let entityUidCounter = 1;
export function nextUid(prefix: string): string {
  return `${prefix}_${entityUidCounter++}`;
}

export function createEnemyEntity(
  type: EnemyType,
  x: number,
  y: number,
  patrolPoints: Vec2[] = [],
  alerted = false,
  focusObjective = false
): EnemyEntity {
  const cfg = ENEMY_ARCHETYPES[type];
  return {
    id: nextUid('en'),
    type,
    x,
    y,
    vx: 0,
    vy: 0,
    radius: cfg.radius,
    angle: Math.random() * Math.PI * 2,
    hp: cfg.maxHp,
    maxHp: cfg.maxHp,
    aiState: alerted ? 'ALERTED' : 'PATROL',
    alerted,
    lastKnownPlayerPos: null,
    patrolPoints,
    patrolIndex: 0,
    stateTimer: 0.5 + Math.random(),
    fireCooldown: 0.6 + Math.random() * 0.6,
    burstRemaining: 0,
    burstTimer: 0,
    telegraphTimer: 0,
    strafeDir: Math.random() < 0.5 ? 1 : -1,
    hitFlash: 0,
    muzzleFlashTimer: 0,
    walkPhase: Math.random() * 10,
    aimTargetPos: null,
    bossPhase: 0,
    focusObjective,
  };
}

export interface MissionCallbacks {
  onObjectiveEvent: (bannerText: string) => void;
  onWaveSurvived?: (waveNumber: number) => void;
  onSpawnEnemy: (enemy: EnemyEntity) => void;
  onSpawnPickup: (pickup: Pickup) => void;
  onVictory: () => void;
  onFail: (reason: string) => void;
}

export class MissionManager {
  private config: MissionConfig;
  private callbacks: MissionCallbacks;
  public stage = 1;
  public wave = 1;
  public holdTimer = 0;
  public betweenWaveTimer = 0;
  private pendingSpawns: { delay: number; type: EnemyType; focusObjective?: boolean }[] = [];
  private finished = false;
  private bossSpawned = false;

  constructor(config: MissionConfig, callbacks: MissionCallbacks) {
    this.config = config;
    this.callbacks = callbacks;
  }

  public start(spawnInitialEnemy: (enemy: EnemyEntity) => void): void {
    this.stage = 1;
    this.wave = 1;
    this.holdTimer = 0;
    this.betweenWaveTimer = 0;
    this.pendingSpawns = [];
    this.finished = false;
    this.bossSpawned = false;

    if (this.config.isEndless) {
      this.queueEndlessWave(1);
    } else if (this.config.id === 'convoy_bastion') {
      this.queueDefenseWave(1);
    } else {
      for (const spec of this.config.initialEnemies) {
        spawnInitialEnemy(
          createEnemyEntity(
            spec.type,
            spec.x,
            spec.y,
            spec.patrol ?? [],
            false,
            spec.focusObjective
          )
        );
      }
    }
  }

  private pickFarSpawnPoint(playerPos: Vec2): Vec2 {
    const pts = this.config.spawnPoints;
    const sorted = [...pts].sort(
      (a, b) =>
        distance(b.x, b.y, playerPos.x, playerPos.y) -
        distance(a.x, a.y, playerPos.x, playerPos.y)
    );
    const pool = sorted.slice(0, Math.min(2, sorted.length));
    return pool[Math.floor(Math.random() * pool.length)] ?? pts[0];
  }

  private queueReinforcements(
    entries: { delay: number; type: EnemyType; focusObjective?: boolean }[]
  ): void {
    this.pendingSpawns.push(...entries);
  }

  private queueDefenseWave(waveNum: number): void {
    const count = 6 + waveNum * 3;
    const entries: { delay: number; type: EnemyType; focusObjective?: boolean }[] = [];
    for (let i = 0; i < count; i++) {
      let type: EnemyType = 'rifleman';
      const roll = Math.random();
      if (waveNum >= 3 && roll < 0.2) type = 'heavy';
      else if (waveNum >= 2 && roll < 0.42) type = 'breacher';
      else if (waveNum >= 2 && roll < 0.58) type = 'sniper';
      entries.push({
        delay: i * 0.55,
        type,
        focusObjective: i % 2 === 0,
      });
    }
    this.queueReinforcements(entries);
    this.callbacks.onObjectiveEvent(`Assault Wave ${waveNum} / 3 — Defend Generator Core`);
  }

  private queueEndlessWave(waveNum: number): void {
    const count = 5 + Math.floor(waveNum * 2.2);
    const entries: { delay: number; type: EnemyType }[] = [];

    for (let i = 0; i < count; i++) {
      let type: EnemyType = 'rifleman';
      const roll = Math.random();
      if (waveNum >= 4 && roll < 0.16) type = 'heavy';
      else if (waveNum >= 3 && roll < 0.34) type = 'sniper';
      else if (waveNum >= 2 && roll < 0.62) type = 'breacher';
      entries.push({ delay: i * 0.48, type });
    }

    if (waveNum % 5 === 0) {
      entries.push({ delay: 1.6, type: 'boss' });
      this.callbacks.onObjectiveEvent(`Wave ${waveNum} — Iron Warden Commander Deployed`);
    } else {
      this.callbacks.onObjectiveEvent(`Wave ${waveNum} Incoming`);
    }

    this.queueReinforcements(entries);
  }

  private spawnSupplyDrop(cx: number, cy: number): void {
    const drops: { kind: PickupKind; dx: number; dy: number; amount: number }[] = [
      { kind: 'medkit', dx: -54, dy: -22, amount: 35 },
      { kind: 'ammo', dx: 54, dy: -22, amount: 1 },
      { kind: 'armor', dx: 0, dy: 50, amount: 25 },
    ];
    for (const d of drops) {
      this.callbacks.onSpawnPickup({
        id: nextUid('pk'),
        kind: d.kind,
        x: cx + d.dx,
        y: cy + d.dy,
        radius: 16,
        amount: d.amount,
        bobPhase: Math.random() * Math.PI * 2,
        ttl: 45,
      });
    }
  }

  public onObjectiveNodeCompleted(node: ObjectiveNode): void {
    if (this.finished) return;

    if (this.config.id === 'radar_blackout' && node.kind === 'relay') {
      this.queueReinforcements([
        { delay: 0.4, type: 'breacher' },
        { delay: 0.9, type: 'rifleman' },
        { delay: 1.5, type: 'sniper' },
      ]);
      this.callbacks.onObjectiveEvent(`${node.label} Destroyed`);
    } else if (this.config.id === 'iron_extraction' && node.kind === 'demo_charge') {
      this.queueReinforcements([
        { delay: 0.3, type: 'breacher' },
        { delay: 0.8, type: 'breacher' },
        { delay: 1.4, type: 'heavy' },
      ]);
      this.callbacks.onObjectiveEvent(`Charge Armed at ${node.label}`);
    } else if (this.config.id === 'depot_breach' && node.kind === 'terminal') {
      this.queueReinforcements([
        { delay: 0.3, type: 'breacher' },
        { delay: 0.9, type: 'rifleman' },
      ]);
      this.callbacks.onObjectiveEvent(`${node.label} Hacked`);
    }
  }

  public update(
    dt: number,
    enemies: EnemyEntity[],
    nodes: ObjectiveNode[],
    playerPos: Vec2
  ): { title: string; detail: string } {
    if (this.finished) {
      return { title: 'Mission Complete', detail: 'Sector secured' };
    }

    // Process pending reinforcement spawns
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      this.pendingSpawns[i].delay -= dt;
      if (this.pendingSpawns[i].delay <= 0) {
        const spec = this.pendingSpawns.splice(i, 1)[0];
        const pt = this.pickFarSpawnPoint(playerPos);
        const jitterX = (Math.random() - 0.5) * 40;
        const jitterY = (Math.random() - 0.5) * 40;
        this.callbacks.onSpawnEnemy(
          createEnemyEntity(
            spec.type,
            pt.x + jitterX,
            pt.y + jitterY,
            [],
            true,
            spec.focusObjective
          )
        );
      }
    }

    // Endless survival logic
    if (this.config.isEndless) {
      if (enemies.length === 0 && this.pendingSpawns.length === 0) {
        if (this.betweenWaveTimer <= 0) {
          this.betweenWaveTimer = 3.2;
          this.spawnSupplyDrop(this.config.mapWidth * 0.5, this.config.mapHeight * 0.5);
          this.callbacks.onWaveSurvived?.(this.wave);
          this.callbacks.onObjectiveEvent(`Wave ${this.wave} Cleared · Supply Drop Ready`);
        } else {
          this.betweenWaveTimer -= dt;
          if (this.betweenWaveTimer <= 0) {
            this.wave++;
            this.queueEndlessWave(this.wave);
          }
        }
      }
      const detail =
        this.betweenWaveTimer > 0
          ? `Supply Drop Ready · Next wave in ${Math.ceil(this.betweenWaveTimer)}s`
          : `Hostiles Remaining: ${enemies.length + this.pendingSpawns.length}`;
      return {
        title: `Survive Wave ${this.wave}`,
        detail,
      };
    }

    // Mission 1: Depot Breach (with Stage 3 Protect the Relay!)
    if (this.config.id === 'depot_breach') {
      const uplink = nodes.find((n) => n.id === 'term_north');
      if (this.stage === 1) {
        if (enemies.length <= 3) {
          this.stage = 2;
          nodes.forEach((n) => {
            if (n.kind === 'terminal') n.active = true;
          });
          this.callbacks.onObjectiveEvent('Terminals Unlocked — Hack Both Consoles [E]');
        }
        return {
          title: 'Clear Freight Yard Garrison',
          detail: `Reduce garrison (${enemies.length} active) to unlock terminals`,
        };
      }

      if (this.stage === 2) {
        const doneCount = nodes.filter((n) => n.kind === 'terminal' && n.completed).length;
        if (doneCount >= 2) {
          this.stage = 3;
          this.holdTimer = 22;
          if (uplink) {
            uplink.protectActive = true;
            uplink.hp = uplink.maxHp;
          }
          this.queueReinforcements([
            { delay: 0.4, type: 'rifleman', focusObjective: true },
            { delay: 1.0, type: 'breacher', focusObjective: true },
            { delay: 2.0, type: 'rifleman', focusObjective: true },
            { delay: 3.5, type: 'heavy', focusObjective: false },
            { delay: 5.5, type: 'breacher', focusObjective: true },
            { delay: 7.2, type: 'rifleman', focusObjective: true },
          ]);
          this.callbacks.onObjectiveEvent('Protect North Uplink Relay Against Counter-Attack');
        }
        return {
          title: 'Hack Supply Terminals [E]',
          detail: `Terminals hacked: ${doneCount} / 2`,
        };
      }

      if (this.stage === 3) {
        if (uplink && uplink.hp <= 0) {
          this.finished = true;
          this.callbacks.onFail('North Uplink Relay was destroyed');
          return { title: 'Uplink Destroyed', detail: 'Objective lost' };
        }
        this.holdTimer = Math.max(0, this.holdTimer - dt);
        const totalLeft = enemies.length + this.pendingSpawns.length;
        if (this.holdTimer <= 0 && totalLeft === 0) {
          if (uplink) uplink.protectActive = false;
          this.finished = true;
          this.callbacks.onVictory();
        }
        return {
          title: 'Protect North Uplink Relay',
          detail:
            this.holdTimer > 0
              ? `Defend uplink: ${Math.ceil(this.holdTimer)}s · Hostiles: ${totalLeft}`
              : `Eliminate remaining hostiles: ${totalLeft}`,
        };
      }
    }

    // Mission 2: Radar Blackout
    if (this.config.id === 'radar_blackout') {
      const relays = nodes.filter((n) => n.kind === 'relay');
      const destroyed = relays.filter((n) => n.completed).length;
      if (this.stage === 1) {
        if (destroyed >= relays.length) {
          this.stage = 2;
          if (enemies.length + this.pendingSpawns.length < 3) {
            this.queueReinforcements([
              { delay: 0.4, type: 'heavy' },
              { delay: 1.0, type: 'rifleman' },
            ]);
          }
          this.callbacks.onObjectiveEvent('All Relays Destroyed — Eliminate Warden Squad');
        }
        return {
          title: 'Destroy Power Relays',
          detail: `Relays destroyed: ${destroyed} / ${relays.length} (shoot or grenade)`,
        };
      }

      if (this.stage === 2) {
        const totalLeft = enemies.length + this.pendingSpawns.length;
        if (totalLeft === 0) {
          this.finished = true;
          this.callbacks.onVictory();
        }
        return {
          title: 'Eliminate Warden Response Squad',
          detail: `Hostiles remaining: ${totalLeft}`,
        };
      }
    }

    // Mission 3: Iron Extraction (with Boss Finale!)
    if (this.config.id === 'iron_extraction') {
      const charges = nodes.filter((n) => n.kind === 'demo_charge');
      const armedCount = charges.filter((n) => n.completed).length;
      const extractPad = nodes.find((n) => n.kind === 'extraction');
      const bossAlive = enemies.some((e) => e.type === 'boss');

      if (this.stage === 1) {
        if (armedCount >= charges.length) {
          this.stage = 2;
          if (!this.bossSpawned) {
            this.bossSpawned = true;
            const bossX = extractPad ? extractPad.x : this.config.mapWidth * 0.5;
            const bossY = (extractPad ? extractPad.y : 200) + 110;
            this.callbacks.onSpawnEnemy(
              createEnemyEntity('boss', bossX, bossY, [], true, false)
            );
            this.queueReinforcements([
              { delay: 0.6, type: 'breacher' },
              { delay: 1.4, type: 'sniper' },
            ]);
          }
          this.callbacks.onObjectiveEvent('Iron Warden Commander Blocking Extraction!');
        }
        return {
          title: 'Plant Demolition Charges [E]',
          detail: `Refinery cores armed: ${armedCount} / ${charges.length}`,
        };
      }

      if (this.stage === 2) {
        if (!bossAlive && this.pendingSpawns.length === 0) {
          this.stage = 3;
          if (extractPad) extractPad.active = true;
          this.callbacks.onObjectiveEvent('Commander Defeated — Reach Northern Helipad');
        }
        return {
          title: 'Defeat Iron Warden Commander',
          detail: 'Eliminate the Commander to unlock the Extraction Helipad',
        };
      }

      if (this.stage === 3 && extractPad) {
        if (extractPad.completed) {
          this.finished = true;
          this.callbacks.onVictory();
        }
        const pct = Math.round(extractPad.progress * 100);
        return {
          title: 'Reach Northern Extraction Helipad',
          detail:
            pct > 0
              ? `Holding Extraction Zone: ${pct}%`
              : 'Move to the green Helipad and hold position',
        };
      }
    }

    // Mission 4: Convoy Bastion (Protect Generator Core across 3 waves)
    if (this.config.id === 'convoy_bastion') {
      const core = nodes.find((n) => n.kind === 'protect_core');
      if (core && core.hp <= 0) {
        this.finished = true;
        this.callbacks.onFail('Supply Generator Core was destroyed');
        return { title: 'Core Destroyed', detail: 'Objective lost' };
      }

      const totalLeft = enemies.length + this.pendingSpawns.length;
      if (totalLeft === 0) {
        if (this.wave >= 3) {
          this.finished = true;
          this.callbacks.onWaveSurvived?.(this.wave);
          this.callbacks.onVictory();
          return { title: 'Convoy Secured', detail: 'All waves repelled' };
        }
        if (this.betweenWaveTimer <= 0) {
          this.betweenWaveTimer = 4.0;
          this.spawnSupplyDrop(
            core?.x ?? this.config.mapWidth * 0.5,
            core?.y ?? this.config.mapHeight * 0.5
          );
          this.callbacks.onWaveSurvived?.(this.wave);
          this.callbacks.onObjectiveEvent(
            `Wave ${this.wave} Repelled · Repair Core [E] & Resupply`
          );
        } else {
          this.betweenWaveTimer -= dt;
          if (this.betweenWaveTimer <= 0) {
            this.wave++;
            this.queueDefenseWave(this.wave);
          }
        }
      }

      return {
        title: `Defend Generator Core (Wave ${this.wave} / 3)`,
        detail:
          this.betweenWaveTimer > 0
            ? `Hold [E] near Core to repair · Next wave in ${Math.ceil(this.betweenWaveTimer)}s`
            : `Hostiles remaining: ${totalLeft}`,
      };
    }

    return { title: this.config.title, detail: '' };
  }
}
