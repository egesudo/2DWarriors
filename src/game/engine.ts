import { updateEnemiesAI } from './ai';
import { AudioManager } from './audio';
import { CameraSystem } from './camera';
import {
  clamp,
  distance,
  hasLineOfSight,
  resolveActorMovement,
  segmentIntersectsCircle,
  segmentIntersectsRect,
} from './collision';
import { ENEMY_ARCHETYPES, MISSIONS, WEAPON_SLOTS, WEAPONS } from './config';
import { InputManager } from './input';
import { MissionManager, nextUid } from './missions';
import { NavGrid } from './pathfinding';
import { renderGameFrame } from './renderer';
import {
  CombatNotification,
  CombatNotificationKind,
  DamageIndicator,
  Decal,
  DyingEnemy,
  EnemyEntity,
  FloatingText,
  GameSettings,
  GrenadeEntity,
  HudSnapshot,
  MissionConfig,
  MissionId,
  MissionRank,
  MissionSummary,
  ObjectiveNode,
  Obstacle,
  Particle,
  Pickup,
  PlayerEntity,
  Projectile,
  WeaponSlot,
} from './types';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionEnd: (summary: MissionSummary) => void;
  onPauseToggle: () => void;
  onMiniMapToggle: () => void;
  onBannerEvent: (message: string) => void;
  onCombatNotification?: (notification: CombatNotification) => void;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;
  private settings: GameSettings;

  private audio: AudioManager;
  private camera: CameraSystem;
  private input: InputManager;
  private missionManager!: MissionManager;
  private missionConfig!: MissionConfig;
  private navGrid!: NavGrid;
  private playerFlowField!: Int16Array;
  private objectiveFlowField: Int16Array | null = null;
  private flowRebuildTimer = 0;

  private player!: PlayerEntity;
  private enemies: EnemyEntity[] = [];
  private dyingEnemies: DyingEnemy[] = [];
  private obstacles: Obstacle[] = [];
  private objectiveNodes: ObjectiveNode[] = [];
  private pickups: Pickup[] = [];
  private projectiles: Projectile[] = [];
  private grenades: GrenadeEntity[] = [];
  private particles: Particle[] = [];
  private decals: Decal[] = [];
  private floatingTexts: FloatingText[] = [];
  private damageIndicators: DamageIndicator[] = [];

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private running = false;
  private paused = false;
  private ended = false;

  private elapsedSec = 0;
  private score = 0;
  private combo = 1;
  private comboTimer = 0;
  private readonly comboDuration = 4.2;
  private kills = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private playerNoiseRadius = 0;

  private hitMarkerTimer = 0;
  private hitMarkerKill = false;
  private recentKillStreak = 0;
  private recentKillTimer = 0;
  private hudSyncTimer = 0;
  private semiTriggerLocked = false;

  private objectiveTitle = '';
  private objectiveDetail = '';

  constructor(
    canvas: HTMLCanvasElement,
    settings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
    this.settings = settings;
    this.callbacks = callbacks;

    this.audio = new AudioManager(settings);
    this.camera = new CameraSystem();
    this.input = new InputManager(canvas, {
      onWeaponSwitch: (slot) => this.switchWeapon(slot),
      onWeaponCycle: (delta) => this.cycleWeapon(delta),
      onReload: () => this.startReload(),
      onGrenadeAimStart: () => this.startGrenadeAim(),
      onGrenadeAimRelease: () => this.releaseGrenadeThrow(),
      onGrenadeAimCancel: () => this.cancelGrenadeAim(),
      onPauseToggle: () => {
        if (!this.ended && this.running) {
          this.callbacks.onPauseToggle();
        }
      },
      onMiniMapToggle: () => {
        if (!this.ended && this.running) {
          this.callbacks.onMiniMapToggle();
        }
      },
      onInteractPressed: () => this.handleInteractPress(),
      onFirstGesture: () => this.audio.unlock(),
    });

    this.handleResize();
    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = (): void => {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.camera.setViewport(width, height);
  };

  public updateSettings(settings: GameSettings): void {
    this.settings = settings;
    this.audio.updateSettings(settings);
  }

  public startMission(missionId: MissionId): void {
    const cfg = MISSIONS[missionId];
    this.missionConfig = cfg;

    this.enemies = [];
    this.dyingEnemies = [];
    this.obstacles = cfg.obstacles.map((o) => ({ ...o, hitFlash: 0 }));
    this.objectiveNodes = cfg.objectiveNodes.map((n) => ({
      ...n,
      progress: 0,
      hitFlash: 0,
    }));
    this.pickups = [];
    this.projectiles = [];
    this.grenades = [];
    this.particles = [];
    this.decals = [];
    this.floatingTexts = [];
    this.damageIndicators = [];

    this.player = {
      x: cfg.playerSpawn.x,
      y: cfg.playerSpawn.y,
      vx: 0,
      vy: 0,
      radius: 15,
      angle: 0,
      hp: 100,
      maxHp: 100,
      armor: 30,
      maxArmor: 50,
      stamina: 100,
      maxStamina: 100,
      sprinting: false,
      ads: false,
      activeSlot: 1,
      weapons: {
        rifle: { id: 'rifle', mag: WEAPONS.rifle.magSize, reserve: WEAPONS.rifle.startReserve },
        shotgun: { id: 'shotgun', mag: WEAPONS.shotgun.magSize, reserve: WEAPONS.shotgun.startReserve },
        pistol: { id: 'pistol', mag: WEAPONS.pistol.magSize, reserve: WEAPONS.pistol.startReserve },
        smg: { id: 'smg', mag: WEAPONS.smg.magSize, reserve: WEAPONS.smg.startReserve },
      },
      grenades: 3,
      maxGrenades: 4,
      reloading: false,
      reloadTimer: 0,
      reloadDuration: 1,
      lastShotTimeMs: 0,
      recoilBloom: 0,
      moveSpread: 0,
      currentSpread: WEAPONS.rifle.hipSpreadRad,
      visualCrosshairGap: 10.5,
      muzzleFlashTimer: 0,
      muzzleFlashWeapon: 'rifle',
      weaponRecoilOffset: 0,
      weaponSwitchAnim: 0,
      grenadeThrowAnim: 0,
      grenadeAiming: false,
      grenadeAimTarget: null,
      hitFlash: 0,
      invulnTimer: 0,
      walkPhase: 0,
    };

    this.navGrid = new NavGrid(cfg.mapWidth, cfg.mapHeight, this.obstacles);
    this.playerFlowField = this.navGrid.buildFlowField(this.player.x, this.player.y);
    this.objectiveFlowField = null;
    this.flowRebuildTimer = 0;

    this.elapsedSec = 0;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.kills = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.playerNoiseRadius = 0;
    this.hitMarkerTimer = 0;
    this.recentKillStreak = 0;
    this.recentKillTimer = 0;
    this.hudSyncTimer = 0;
    this.semiTriggerLocked = false;
    this.paused = false;
    this.ended = false;
    this.running = true;

    this.missionManager = new MissionManager(cfg, {
      onObjectiveEvent: (msg) => {
        this.callbacks.onBannerEvent(msg);
      },
      onWaveSurvived: (waveNum) => {
        this.emitNotification('wave', 'Wave Survived', `Wave ${waveNum} Cleared`);
      },
      onSpawnEnemy: (enemy) => {
        this.enemies.push(enemy);
      },
      onSpawnPickup: (pickup) => {
        this.pickups.push(pickup);
      },
      onVictory: () => this.finishMission(true),
      onFail: (reason) => this.finishMission(false, reason),
    });

    this.missionManager.start((enemy) => this.enemies.push(enemy));
    this.camera.snapTo(this.player.x, this.player.y, cfg.mapWidth, cfg.mapHeight);
    this.input.setGameplayActive(true);
    this.callbacks.onBannerEvent(`${cfg.code}: ${cfg.title}`);

    this.pushHudSnapshot();
    this.startLoop();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.cancelGrenadeAim();
    }
    this.input.setGameplayActive(!paused && !this.ended);
    if (!paused) {
      this.lastTimestamp = performance.now();
    }
  }

  public selectWeaponSlot(slot: WeaponSlot): void {
    this.switchWeapon(slot);
  }

  public stop(): void {
    this.running = false;
    this.input.setGameplayActive(false);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public destroy(): void {
    this.stop();
    this.input.destroy();
    window.removeEventListener('resize', this.handleResize);
  }

  private startLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(0.05, Math.max(0, rawDt));

      if (!this.paused && !this.ended) {
        this.update(dt, now);
      }
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private getActiveProtectTarget(): ObjectiveNode | null {
    return (
      this.objectiveNodes.find((n) => n.protectActive && n.hp > 0) ?? null
    );
  }

  private update(dt: number, nowMs: number): void {
    this.elapsedSec += dt;
    this.playerNoiseRadius = Math.max(0, this.playerNoiseRadius - dt * 320);
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);

    if (this.recentKillTimer > 0) {
      this.recentKillTimer -= dt;
      if (this.recentKillTimer <= 0) {
        this.recentKillStreak = 0;
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    this.updatePlayer(dt, nowMs);
    this.updateCamera(dt);
    this.updateObjectives(dt);
    this.updatePickups(dt);

    const protectTarget = this.getActiveProtectTarget();

    // Refresh shared BFS navigation flow fields periodically (~5.5 Hz)
    this.flowRebuildTimer -= dt;
    if (this.flowRebuildTimer <= 0) {
      this.flowRebuildTimer = 0.18;
      this.playerFlowField = this.navGrid.buildFlowField(this.player.x, this.player.y);
      this.objectiveFlowField = protectTarget
        ? this.navGrid.buildFlowField(protectTarget.x, protectTarget.y)
        : null;
    }

    updateEnemiesAI(
      dt,
      this.enemies,
      this.player,
      this.obstacles,
      this.navGrid,
      this.playerFlowField,
      protectTarget,
      this.objectiveFlowField,
      this.missionConfig.mapWidth,
      this.missionConfig.mapHeight,
      this.playerNoiseRadius,
      (ev) => {
        const angle = ev.angle + (Math.random() - 0.5) * ev.spreadRad;
        const speed = ev.speed;
        const barrelTip = ev.enemy.radius + 16;
        const sx = ev.enemy.x + Math.cos(ev.angle) * barrelTip;
        const sy = ev.enemy.y + Math.sin(ev.angle) * barrelTip;
        this.projectiles.push({
          id: nextUid('pr'),
          fromPlayer: false,
          x: sx,
          y: sy,
          prevX: sx,
          prevY: sy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          damage: ev.damage,
          armorPiercing: ev.isSniper ? 0.5 : ev.isBossShot ? 0.35 : 0.2,
          distanceTraveled: 0,
          maxRange: ev.isSniper ? 900 : 720,
          color: ev.isSniper ? '#f43f5e' : ev.isBossShot ? '#fbbf24' : '#fb923c',
          thickness: ev.isSniper ? 3.2 : ev.isBossShot ? 3.0 : 2.2,
          isSniperShot: ev.isSniper,
        });
        if (ev.isSniper) this.audio.playSniperShot();
        else if (ev.isBossShot) this.audio.playBossCannon();
        else this.audio.playShoot(ev.enemy.type === 'breacher' ? 'shotgun' : 'rifle', true);
      }
    );

    this.updateProjectiles(dt);
    this.updateGrenades(dt);
    this.updateParticlesAndEffects(dt);

    const objStatus = this.missionManager.update(
      dt,
      this.enemies,
      this.objectiveNodes,
      { x: this.player.x, y: this.player.y }
    );
    this.objectiveTitle = objStatus.title;
    this.objectiveDetail = objStatus.detail;

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.06) {
      this.hudSyncTimer = 0;
      this.pushHudSnapshot();
    }
  }

  private updatePlayer(dt: number, nowMs: number): void {
    const p = this.player;
    p.muzzleFlashTimer = Math.max(0, p.muzzleFlashTimer - dt);
    p.weaponRecoilOffset = Math.max(0, p.weaponRecoilOffset - dt * 28);
    p.weaponSwitchAnim = Math.max(0, p.weaponSwitchAnim - dt / 0.18);
    p.grenadeThrowAnim = Math.max(0, p.grenadeThrowAnim - dt / 0.26);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 5);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);

    const mouseWorld = this.camera.screenToWorld(
      this.input.mouseScreenX,
      this.input.mouseScreenY
    );
    p.angle = Math.atan2(mouseWorld.y - p.y, mouseWorld.x - p.x);

    p.ads = this.input.rightMouseDown && !p.grenadeAiming;

    const move = this.input.getMovementVector();
    const isMoving = move.x !== 0 || move.y !== 0;
    const wantsSprint = this.input.isSprintHeld() && isMoving && !p.ads && !p.reloading && !p.grenadeAiming;

    if (wantsSprint && p.stamina > 2) {
      p.sprinting = true;
      p.stamina = Math.max(0, p.stamina - dt * 28);
    } else {
      p.sprinting = false;
      p.stamina = Math.min(p.maxStamina, p.stamina + dt * (isMoving ? 15 : 24));
    }

    let speed = p.activeSlot === 3 ? 242 : 225; // Sidearm pistol grants crisp mobility
    if (p.ads) speed *= 0.64;
    else if (p.sprinting) speed *= 1.44;
    if (p.reloading) speed *= 0.85;
    if (p.grenadeAiming) speed *= 0.86;

    p.vx = move.x * speed;
    p.vy = move.y * speed;

    if (isMoving) {
      p.walkPhase += dt * (p.sprinting ? 16 : 11);
      if (p.sprinting) {
        this.playerNoiseRadius = Math.max(this.playerNoiseRadius, 165);
      }
    }

    const next = resolveActorMovement(
      p.x + p.vx * dt,
      p.y + p.vy * dt,
      p.radius,
      this.obstacles,
      this.missionConfig.mapWidth,
      this.missionConfig.mapHeight
    );
    p.x = next.x;
    p.y = next.y;

    const activeWeaponId = WEAPON_SLOTS[p.activeSlot - 1];
    const activeWeaponCfg = WEAPONS[activeWeaponId];
    const targetMoveSpread = !isMoving
      ? 0
      : p.sprinting
      ? activeWeaponCfg.sprintSpreadRad
      : activeWeaponCfg.moveSpreadRad * (p.ads ? activeWeaponCfg.adsMoveMultiplier : 1);

    const moveLerpRate = targetMoveSpread > p.moveSpread ? 14 : 9;
    p.moveSpread += (targetMoveSpread - p.moveSpread) * (1 - Math.exp(-moveLerpRate * dt));
    if (Math.abs(targetMoveSpread - p.moveSpread) < 0.0004) {
      p.moveSpread = targetMoveSpread;
    }

    const recoilRecovery = (!isMoving ? 0.28 : 0.2) * (p.ads ? 1.25 : 1);
    p.recoilBloom = Math.max(0, p.recoilBloom - dt * recoilRecovery);

    const stanceBaseSpread = p.ads
      ? activeWeaponCfg.adsSpreadRad
      : activeWeaponCfg.hipSpreadRad;
    p.currentSpread = stanceBaseSpread + p.moveSpread + p.recoilBloom;

    const targetGap = clamp(3.5 + p.currentSpread * 128, 4, 38);
    const gapLerpRate = targetGap > p.visualCrosshairGap ? 18 : 11;
    p.visualCrosshairGap +=
      (targetGap - p.visualCrosshairGap) * (1 - Math.exp(-gapLerpRate * dt));

    if (p.grenadeAiming) {
      p.grenadeAimTarget = this.computeGrenadeTarget(mouseWorld.x, mouseWorld.y);
    }

    if (p.reloading) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) {
        this.finishReload();
      }
    }

    if (!this.input.leftMouseDown) {
      this.semiTriggerLocked = false;
    } else if (!p.reloading && !p.grenadeAiming) {
      const weaponId = WEAPON_SLOTS[p.activeSlot - 1];
      const cfg = WEAPONS[weaponId];
      if (cfg.fireMode === 'semi' && this.semiTriggerLocked) {
        return;
      }
      if (nowMs - p.lastShotTimeMs >= cfg.fireRateMs) {
        this.fireActiveWeapon(nowMs);
        if (cfg.fireMode === 'semi') {
          this.semiTriggerLocked = true;
        }
      }
    }
  }

  private fireActiveWeapon(nowMs: number): void {
    const p = this.player;
    const weaponId = WEAPON_SLOTS[p.activeSlot - 1];
    const cfg = WEAPONS[weaponId];
    const inv = p.weapons[weaponId];

    if (inv.mag <= 0) {
      p.lastShotTimeMs = nowMs;
      this.audio.playEmptyClick();
      if (this.settings.autoReload && inv.reserve > 0) {
        this.startReload();
      }
      return;
    }

    inv.mag--;
    p.lastShotTimeMs = nowMs;
    p.muzzleFlashTimer = 0.055;
    this.shotsFired++;
    this.playerNoiseRadius = Math.max(this.playerNoiseRadius, weaponId === 'pistol' ? 360 : 460);

    if (inv.mag === 0 && this.settings.autoReload && inv.reserve > 0) {
      // Trigger auto-reload immediately after final round in mag
      window.setTimeout(() => {
        if (this.running && !this.paused && !this.ended && this.player.weapons[weaponId].mag === 0) {
          this.startReload();
        }
      }, 90);
    }

    const baseSpread = p.currentSpread;
    const totalSpread = baseSpread;
    const muzzleDist =
      weaponId === 'shotgun'
        ? p.radius + 17
        : weaponId === 'rifle'
        ? p.radius + 19
        : weaponId === 'smg'
        ? p.radius + 13
        : p.radius + 12;
    const sx = p.x + Math.cos(p.angle) * muzzleDist;
    const sy = p.y + Math.sin(p.angle) * muzzleDist;

    p.muzzleFlashWeapon = weaponId;
    p.weaponRecoilOffset =
      weaponId === 'shotgun' ? 8.5 : weaponId === 'rifle' ? 4.5 : weaponId === 'pistol' ? 3.5 : 3.2;

    for (let i = 0; i < cfg.pellets; i++) {
      const spreadOffset = (Math.random() - 0.5) * totalSpread;
      const shotAngle = p.angle + spreadOffset;
      this.projectiles.push({
        id: nextUid('pr'),
        fromPlayer: true,
        x: sx,
        y: sy,
        prevX: sx,
        prevY: sy,
        vx: Math.cos(shotAngle) * cfg.projectileSpeed,
        vy: Math.sin(shotAngle) * cfg.projectileSpeed,
        damage: cfg.damage,
        armorPiercing: cfg.armorPiercing,
        distanceTraveled: 0,
        maxRange: cfg.range,
        color: cfg.muzzleColor,
        thickness: weaponId === 'shotgun' ? 2.6 : weaponId === 'rifle' ? 2.4 : 2.1,
      });
    }

    // Muzzle gas & spark puff tailored to weapon
    if (!this.settings.reducedParticles) {
      const sparkCount = weaponId === 'shotgun' ? 4 : weaponId === 'rifle' ? 2 : 1;
      for (let i = 0; i < sparkCount; i++) {
        const cone = p.angle + (Math.random() - 0.5) * (weaponId === 'shotgun' ? 0.55 : 0.25);
        const spd = 120 + Math.random() * 140;
        this.particles.push({
          x: sx,
          y: sy,
          vx: Math.cos(cone) * spd,
          vy: Math.sin(cone) * spd,
          size: weaponId === 'shotgun' ? 3 : 2,
          color: cfg.muzzleColor,
          alpha: 0.85,
          life: 0.08 + Math.random() * 0.05,
          maxLife: 0.13,
          drag: 0.08,
          kind: 'spark',
        });
      }
      if (weaponId === 'shotgun' || weaponId === 'rifle') {
        const smokeCount = weaponId === 'shotgun' ? 2 : 1;
        for (let i = 0; i < smokeCount; i++) {
          const cone = p.angle + (Math.random() - 0.5) * 0.35;
          const spd = 45 + Math.random() * 45;
          this.particles.push({
            x: sx,
            y: sy,
            vx: Math.cos(cone) * spd,
            vy: Math.sin(cone) * spd,
            size: weaponId === 'shotgun' ? 7 : 5,
            color: '#94a3b8',
            alpha: 0.35,
            life: 0.24,
            maxLife: 0.24,
            drag: 0.15,
            kind: 'smoke',
          });
        }
      }
    }

    const ejectAngle = p.angle + Math.PI * 0.5 + (Math.random() - 0.5) * 0.4;
    this.addDecal({
      x: p.x + Math.cos(ejectAngle) * (10 + Math.random() * 10),
      y: p.y + Math.sin(ejectAngle) * (10 + Math.random() * 10),
      angle: Math.random() * Math.PI * 2,
      kind: 'casing',
      size: weaponId === 'shotgun' ? 7 : 5.5,
      alpha: 0.78,
      color: weaponId === 'shotgun' ? '#b91c1c' : '#d97706',
    });

    p.recoilBloom = Math.min(
      cfg.maxRecoilRad,
      p.recoilBloom + cfg.recoilPerShotRad * (p.ads ? 0.65 : 1)
    );
    p.currentSpread = (p.ads ? cfg.adsSpreadRad : cfg.hipSpreadRad) + p.moveSpread + p.recoilBloom;
    const postShotGap = clamp(3.5 + p.currentSpread * 128, 4, 38);
    p.visualCrosshairGap += (postShotGap - p.visualCrosshairGap) * 0.45;
    this.camera.addShake(cfg.shakeAmount, this.settings.screenShake);
    this.audio.playShoot(weaponId, false);
    this.pushHudSnapshot();
  }

  private cycleWeapon(delta: 1 | -1): void {
    const nextSlot = (((this.player.activeSlot - 1 + delta + 4) % 4) + 1) as WeaponSlot;
    this.switchWeapon(nextSlot);
  }

  private switchWeapon(slot: WeaponSlot): void {
    if (this.paused || this.ended) return;
    if (this.player.activeSlot === slot) return;

    this.cancelGrenadeAim();
    this.player.activeSlot = slot;
    this.player.reloading = false;
    this.player.reloadTimer = 0;
    this.player.recoilBloom = 0;
    this.player.weaponRecoilOffset = 0;
    this.player.weaponSwitchAnim = 1;

    const weaponId = WEAPON_SLOTS[slot - 1];
    const nextCfg = WEAPONS[weaponId];
    this.player.currentSpread =
      (this.player.ads ? nextCfg.adsSpreadRad : nextCfg.hipSpreadRad) +
      this.player.moveSpread;
    this.audio.playReload(false);
    this.pushHudSnapshot();
  }

  private startReload(): void {
    if (this.paused || this.ended) return;
    const p = this.player;
    if (p.reloading || p.grenadeAiming) return;

    const weaponId = WEAPON_SLOTS[p.activeSlot - 1];
    const cfg = WEAPONS[weaponId];
    const inv = p.weapons[weaponId];

    if (inv.mag >= cfg.magSize || inv.reserve <= 0) return;

    p.reloading = true;
    p.reloadDuration = cfg.reloadTimeSec;
    p.reloadTimer = cfg.reloadTimeSec;
    this.audio.playReload(false);
    this.pushHudSnapshot();
  }

  private finishReload(): void {
    const p = this.player;
    const weaponId = WEAPON_SLOTS[p.activeSlot - 1];
    const cfg = WEAPONS[weaponId];
    const inv = p.weapons[weaponId];

    const needed = cfg.magSize - inv.mag;
    const loaded = Math.min(needed, inv.reserve);
    inv.mag += loaded;
    inv.reserve -= loaded;
    p.reloading = false;
    p.reloadTimer = 0;

    if (weaponId !== 'shotgun') {
      const dropAngle = p.angle - Math.PI * 0.65 + (Math.random() - 0.5) * 0.4;
      this.addDecal({
        x: p.x + Math.cos(dropAngle) * 12,
        y: p.y + Math.sin(dropAngle) * 12,
        angle: p.angle + (Math.random() - 0.5) * 1.1,
        kind: 'mag',
        size: weaponId === 'smg' ? 8 : 7,
        alpha: 0.72,
      });
    }

    this.audio.playReload(true);
    this.pushHudSnapshot();
  }

  private computeGrenadeTarget(mouseWorldX: number, mouseWorldY: number): { x: number; y: number } {
    const p = this.player;
    const rawDist = distance(p.x, p.y, mouseWorldX, mouseWorldY);
    const dist = clamp(rawDist, 85, 340);
    let tx = clamp(p.x + Math.cos(p.angle) * dist, 30, this.missionConfig.mapWidth - 30);
    let ty = clamp(p.y + Math.sin(p.angle) * dist, 30, this.missionConfig.mapHeight - 30);

    const startX = p.x + Math.cos(p.angle) * 18;
    const startY = p.y + Math.sin(p.angle) * 18;
    let bestT = 1;
    for (const obs of this.obstacles) {
      if (obs.hp <= 0 || !obs.blocksSight) continue;
      const hit = segmentIntersectsRect(startX, startY, tx, ty, obs.x, obs.y, obs.w, obs.h);
      if (hit && hit.t < bestT) {
        bestT = hit.t;
      }
    }
    if (bestT < 1) {
      const safeDist = Math.max(24, distance(startX, startY, tx, ty) * bestT - 10);
      const aimDir = Math.atan2(ty - startY, tx - startX);
      tx = clamp(startX + Math.cos(aimDir) * safeDist, 30, this.missionConfig.mapWidth - 30);
      ty = clamp(startY + Math.sin(aimDir) * safeDist, 30, this.missionConfig.mapHeight - 30);
    }

    return { x: tx, y: ty };
  }

  private startGrenadeAim(): void {
    if (this.paused || this.ended) return;
    const p = this.player;
    if (p.grenades <= 0) {
      this.audio.playEmptyClick();
      return;
    }
    if (p.grenadeAiming) return;

    p.grenadeAiming = true;
    p.reloading = false;
    p.reloadTimer = 0;
    const mouseWorld = this.camera.screenToWorld(
      this.input.mouseScreenX,
      this.input.mouseScreenY
    );
    p.grenadeAimTarget = this.computeGrenadeTarget(mouseWorld.x, mouseWorld.y);
    this.audio.playGrenadePin();
  }

  private cancelGrenadeAim(): void {
    if (!this.player) return;
    this.player.grenadeAiming = false;
    this.player.grenadeAimTarget = null;
  }

  private releaseGrenadeThrow(): void {
    const p = this.player;
    if (!p || !p.grenadeAiming) return;
    p.grenadeAiming = false;

    if (this.paused || this.ended || p.grenades <= 0) {
      p.grenadeAimTarget = null;
      return;
    }

    const mouseWorld = this.camera.screenToWorld(
      this.input.mouseScreenX,
      this.input.mouseScreenY
    );
    const target = p.grenadeAimTarget ?? this.computeGrenadeTarget(mouseWorld.x, mouseWorld.y);
    p.grenadeAimTarget = null;

    p.grenades--;
    p.grenadeThrowAnim = 1;

    const startX = p.x + Math.cos(p.angle) * 18;
    const startY = p.y + Math.sin(p.angle) * 18;
    const z0 = 14;
    const vz0 = 175;
    const gravity = 520;
    const airTime = (vz0 + Math.sqrt(vz0 * vz0 + 2 * gravity * z0)) / gravity;

    this.grenades.push({
      id: nextUid('gr'),
      x: startX,
      y: startY,
      vx: (target.x - startX) / airTime,
      vy: (target.y - startY) / airTime,
      z: z0,
      vz: vz0,
      airborne: true,
      bounced: false,
      fuseTimer: 1.25,
      maxFuse: 1.25,
      blastRadius: 145,
      damage: 140,
      rotation: 0,
      targetX: target.x,
      targetY: target.y,
      trail: [{ x: startX, y: startY }],
    });

    this.audio.playGrenadeThrow();
    this.pushHudSnapshot();
  }

  private handleInteractPress(): void {
    if (this.paused || this.ended) return;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      if (distance(this.player.x, this.player.y, pk.x, pk.y) <= 58) {
        if (this.collectPickup(pk)) {
          this.pickups.splice(i, 1);
        }
      }
    }
  }

  private updateObjectives(dt: number): void {
    const p = this.player;
    for (const node of this.objectiveNodes) {
      node.hitFlash = Math.max(0, (node.hitFlash ?? 0) - dt * 5);

      if (node.kind === 'protect_core' && node.protectActive && node.hp > 0) {
        const d = distance(p.x, p.y, node.x, node.y);
        if (d <= node.radius + 54 && this.input.interactHeld && node.hp < node.maxHp) {
          node.hp = Math.min(node.maxHp, node.hp + dt * 36);
        }
        continue;
      }

      if (!node.active || node.completed) continue;

      if (node.kind === 'terminal' || node.kind === 'demo_charge') {
        const d = distance(p.x, p.y, node.x, node.y);
        if (d <= node.radius + 46 && this.input.interactHeld) {
          node.progress = Math.min(1, node.progress + dt / 1.8);
          if (node.progress >= 1) {
            node.completed = true;
            this.score += 350;
            this.audio.playObjectiveComplete();
            this.missionManager.onObjectiveNodeCompleted(node);
          }
        } else {
          node.progress = Math.max(0, node.progress - dt * 0.4);
        }
      } else if (node.kind === 'extraction') {
        const d = distance(p.x, p.y, node.x, node.y);
        if (d <= node.radius) {
          node.progress = Math.min(1, node.progress + dt / 2.2);
          if (node.progress >= 1) {
            node.completed = true;
          }
        } else {
          node.progress = Math.max(0, node.progress - dt * 0.5);
        }
      }
    }
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.ttl -= dt;
      if (pk.ttl <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }
      if (distance(this.player.x, this.player.y, pk.x, pk.y) <= this.player.radius + pk.radius + 10) {
        if (this.collectPickup(pk)) {
          this.pickups.splice(i, 1);
        }
      }
    }
  }

  private collectPickup(pk: Pickup): boolean {
    const p = this.player;
    if (pk.kind === 'medkit') {
      if (p.hp >= p.maxHp) return false;
      p.hp = Math.min(p.maxHp, p.hp + pk.amount);
      this.spawnFloatingText(p.x, p.y - 24, `+${pk.amount} HP`, '#34d399');
    } else if (pk.kind === 'armor') {
      if (p.armor >= p.maxArmor) return false;
      p.armor = Math.min(p.maxArmor, p.armor + pk.amount);
      this.spawnFloatingText(p.x, p.y - 24, `+${pk.amount} ARMOR`, '#38bdf8');
    } else if (pk.kind === 'grenade') {
      if (p.grenades >= p.maxGrenades) return false;
      p.grenades = Math.min(p.maxGrenades, p.grenades + 1);
      this.spawnFloatingText(p.x, p.y - 24, '+1 FRAG', '#fb923c');
    } else if (pk.kind === 'ammo') {
      for (const wId of WEAPON_SLOTS) {
        const cfg = WEAPONS[wId];
        const inv = p.weapons[wId];
        inv.reserve = Math.min(cfg.maxReserve, inv.reserve + Math.ceil(cfg.magSize * 0.85));
      }
      if (p.grenades < p.maxGrenades && Math.random() < 0.45) {
        p.grenades++;
      }
      this.spawnFloatingText(p.x, p.y - 24, '+AMMO', '#fbbf24');
    }

    this.audio.playPickup();
    return true;
  }

  private updateProjectiles(dt: number): void {
    const protectTarget = this.getActiveProtectTarget();

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.prevX = pr.x;
      pr.prevY = pr.y;

      const stepX = pr.vx * dt;
      const stepY = pr.vy * dt;
      const nextX = pr.x + stepX;
      const nextY = pr.y + stepY;

      if (
        nextX < 12 ||
        nextX > this.missionConfig.mapWidth - 12 ||
        nextY < 12 ||
        nextY > this.missionConfig.mapHeight - 12
      ) {
        this.spawnImpactSparks(pr.x, pr.y, '#94a3b8', 4);
        this.projectiles.splice(i, 1);
        continue;
      }

      let bestObsT = 1.01;
      let hitObs: Obstacle | null = null;
      let hitObsX = nextX;
      let hitObsY = nextY;

      for (const obs of this.obstacles) {
        if (obs.hp <= 0 || !obs.blocksBullets) continue;
        const hit = segmentIntersectsRect(pr.prevX, pr.prevY, nextX, nextY, obs.x, obs.y, obs.w, obs.h);
        if (hit && hit.t < bestObsT) {
          bestObsT = hit.t;
          hitObs = obs;
          hitObsX = hit.x;
          hitObsY = hit.y;
        }
      }

      let hitNode: ObjectiveNode | null = null;
      let bestNodeT = bestObsT;
      if (pr.fromPlayer) {
        for (const node of this.objectiveNodes) {
          if (node.kind !== 'relay' || node.completed || !node.active) continue;
          const t = segmentIntersectsCircle(
            pr.prevX,
            pr.prevY,
            nextX,
            nextY,
            node.x,
            node.y,
            node.radius * 0.78
          );
          if (t !== null && t < bestNodeT) {
            bestNodeT = t;
            hitNode = node;
          }
        }
      }

      if (pr.fromPlayer) {
        let hitEnemy: EnemyEntity | null = null;
        let bestEnemyT = bestNodeT;
        for (const en of this.enemies) {
          const t = segmentIntersectsCircle(pr.prevX, pr.prevY, nextX, nextY, en.x, en.y, en.radius + 2);
          if (t !== null && t < bestEnemyT) {
            bestEnemyT = t;
            hitEnemy = en;
          }
        }

        if (hitEnemy) {
          this.shotsHit++;
          const dmg = this.player.ads ? Math.round(pr.damage * 1.12) : pr.damage;
          this.damageEnemy(
            hitEnemy,
            dmg,
            pr.prevX + stepX * bestEnemyT,
            pr.prevY + stepY * bestEnemyT,
            Math.atan2(stepY, stepX)
          );
          this.projectiles.splice(i, 1);
          continue;
        }

        if (hitNode) {
          this.shotsHit++;
          const hx = pr.prevX + stepX * bestNodeT;
          const hy = pr.prevY + stepY * bestNodeT;
          this.damageRelayNode(hitNode, pr.damage, hx, hy);
          this.projectiles.splice(i, 1);
          continue;
        }
      } else {
        // Enemy projectile vs Protected Objective
        if (protectTarget && protectTarget.hp > 0) {
          const tObj = segmentIntersectsCircle(
            pr.prevX,
            pr.prevY,
            nextX,
            nextY,
            protectTarget.x,
            protectTarget.y,
            protectTarget.radius * 0.85
          );
          if (tObj !== null && tObj < bestObsT) {
            protectTarget.hp = Math.max(0, protectTarget.hp - pr.damage);
            protectTarget.hitFlash = 0.2;
            this.spawnImpactSparks(
              pr.prevX + stepX * tObj,
              pr.prevY + stepY * tObj,
              '#fbbf24',
              4
            );
            this.projectiles.splice(i, 1);
            continue;
          }
        }

        // Enemy projectile vs Player
        const t = segmentIntersectsCircle(
          pr.prevX,
          pr.prevY,
          nextX,
          nextY,
          this.player.x,
          this.player.y,
          this.player.radius
        );
        if (t !== null && t < bestObsT) {
          this.damagePlayer(pr.damage, pr.armorPiercing, pr.prevX, pr.prevY);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (hitObs) {
        this.damageObstacle(hitObs, pr.damage, hitObsX, hitObsY);
        this.projectiles.splice(i, 1);
        continue;
      }

      pr.x = nextX;
      pr.y = nextY;
      pr.distanceTraveled += Math.hypot(stepX, stepY);
      if (pr.distanceTraveled >= pr.maxRange) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const gr = this.grenades[i];
      gr.fuseTimer -= dt;
      gr.rotation += dt * (gr.airborne ? 10 : 4);

      gr.vz -= 520 * dt;
      gr.z += gr.vz * dt;
      if (gr.z <= 0) {
        gr.z = 0;
        if (gr.airborne) {
          gr.airborne = false;
          gr.bounced = true;
          gr.vz = 75;
          gr.vx *= 0.22;
          gr.vy *= 0.22;
          this.audio.playGrenadeBounce();
          this.spawnImpactSparks(gr.x, gr.y, '#94a3b8', 3);
        } else {
          gr.vz = Math.abs(gr.vz) > 25 ? -gr.vz * 0.35 : 0;
          gr.vx *= 0.5;
          gr.vy *= 0.5;
        }
      }

      const nextX = clamp(gr.x + gr.vx * dt, 24, this.missionConfig.mapWidth - 24);
      const nextY = clamp(gr.y + gr.vy * dt, 24, this.missionConfig.mapHeight - 24);
      let deflected = false;

      for (const obs of this.obstacles) {
        if (obs.hp <= 0) continue;
        if (gr.airborne && !obs.blocksSight && gr.z > 10) continue;
        const hitX = segmentIntersectsRect(gr.x, gr.y, nextX, gr.y, obs.x, obs.y, obs.w, obs.h);
        if (hitX) {
          gr.vx = -gr.vx * 0.45;
          deflected = true;
        }
        const hitY = segmentIntersectsRect(gr.x, gr.y, gr.x, nextY, obs.x, obs.y, obs.w, obs.h);
        if (hitY) {
          gr.vy = -gr.vy * 0.45;
          deflected = true;
        }
      }

      if (deflected) {
        this.audio.playGrenadeBounce();
        this.spawnImpactSparks(gr.x, gr.y, '#cbd5e1', 3);
      }

      gr.x = clamp(gr.x + gr.vx * dt, 24, this.missionConfig.mapWidth - 24);
      gr.y = clamp(gr.y + gr.vy * dt, 24, this.missionConfig.mapHeight - 24);

      if (!gr.airborne) {
        gr.vx *= Math.pow(0.06, dt);
        gr.vy *= Math.pow(0.06, dt);
        gr.targetX = gr.x;
        gr.targetY = gr.y;
      } else if (deflected) {
        gr.targetX = clamp(gr.x + gr.vx * Math.min(gr.fuseTimer, 0.35), 24, this.missionConfig.mapWidth - 24);
        gr.targetY = clamp(gr.y + gr.vy * Math.min(gr.fuseTimer, 0.35), 24, this.missionConfig.mapHeight - 24);
      }

      const lastTrail = gr.trail[gr.trail.length - 1];
      if (!lastTrail || distance(gr.x, gr.y, lastTrail.x, lastTrail.y) >= 10) {
        gr.trail.push({ x: gr.x, y: gr.y });
        if (gr.trail.length > 16) gr.trail.shift();
      }

      if (gr.fuseTimer <= 0) {
        this.detonateExplosion(gr.x, gr.y, gr.blastRadius, gr.damage, true);
        this.grenades.splice(i, 1);
      }
    }
  }

  private detonateExplosion(
    x: number,
    y: number,
    radius: number,
    maxDamage: number,
    canHurtPlayer: boolean
  ): void {
    this.audio.playExplosion();
    this.camera.addShake(14, this.settings.screenShake);
    this.playerNoiseRadius = Math.max(this.playerNoiseRadius, 720);

    this.addDecal({
      x,
      y,
      angle: Math.random() * Math.PI * 2,
      kind: 'scorch',
      size: radius * 0.48,
      alpha: 0.9,
    });

    // Core detonation flash
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: radius * 0.5,
      color: '#fef9c3',
      alpha: 0.95,
      life: 0.14,
      maxLife: 0.14,
      drag: 1,
      kind: 'flash',
    });

    // Double shockwave rings
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: radius,
      color: '#fb923c',
      alpha: 0.92,
      life: 0.34,
      maxLife: 0.34,
      drag: 1,
      kind: 'ring',
    });
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: radius * 0.65,
      color: '#fef08a',
      alpha: 0.85,
      life: 0.22,
      maxLife: 0.22,
      drag: 1,
      kind: 'ring',
    });

    const sparkCount = this.settings.reducedParticles ? 10 : 28;
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 110 + Math.random() * 310;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3 + Math.random() * 5,
        color: i % 3 === 0 ? '#fef08a' : i % 2 === 0 ? '#fbbf24' : '#ef4444',
        alpha: 1,
        life: 0.25 + Math.random() * 0.3,
        maxLife: 0.55,
        drag: 0.08,
        kind: 'spark',
      });
    }
    const smokeCount = this.settings.reducedParticles ? 5 : 14;
    for (let i = 0; i < smokeCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 85;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 16 + Math.random() * 14,
        color: i % 2 === 0 ? '#334155' : '#475569',
        alpha: 0.6,
        life: 0.65 + Math.random() * 0.5,
        maxLife: 1.15,
        drag: 0.2,
        kind: 'smoke',
      });
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const en = this.enemies[i];
      const d = distance(x, y, en.x, en.y);
      if (d <= radius) {
        const falloff = 1 - (d / radius) * 0.65;
        const dmg = Math.round(maxDamage * falloff);
        this.damageEnemy(en, dmg, en.x, en.y, Math.atan2(en.y - y, en.x - x));
      }
    }

    for (const obs of this.obstacles) {
      if (obs.hp <= 0 || !obs.destructible) continue;
      const cx = obs.x + obs.w * 0.5;
      const cy = obs.y + obs.h * 0.5;
      const d = distance(x, y, cx, cy);
      if (d <= radius + Math.max(obs.w, obs.h) * 0.4) {
        const falloff = 1 - Math.min(0.7, d / (radius + 40));
        this.damageObstacle(obs, Math.round(maxDamage * falloff), cx, cy);
      }
    }

    for (const node of this.objectiveNodes) {
      if (node.kind === 'relay' && !node.completed && node.active) {
        const d = distance(x, y, node.x, node.y);
        if (d <= radius + node.radius) {
          this.damageRelayNode(node, Math.round(maxDamage * 0.85), node.x, node.y);
        }
      }
    }

    if (canHurtPlayer) {
      const dp = distance(x, y, this.player.x, this.player.y);
      if (dp <= radius && hasLineOfSight(x, y, this.player.x, this.player.y, this.obstacles, true)) {
        const falloff = 1 - (dp / radius) * 0.65;
        this.damagePlayer(Math.round(maxDamage * 0.55 * falloff), 0.5, x, y);
      }
    }
  }

  private damageObstacle(obs: Obstacle, dmg: number, hx: number, hy: number): void {
    obs.hitFlash = 0.12;
    const isWood = obs.kind === 'wood_crate';
    const isDusty = obs.kind === 'concrete_wall' || obs.kind === 'sandbag';
    this.spawnImpactSparks(
      hx,
      hy,
      isWood ? '#b45309' : obs.kind === 'fuel_barrel' ? '#fbbf24' : '#cbd5e1',
      5
    );
    if (isDusty && !this.settings.reducedParticles) {
      this.particles.push({
        x: hx,
        y: hy,
        vx: (Math.random() - 0.5) * 35,
        vy: (Math.random() - 0.5) * 35,
        size: 5 + Math.random() * 4,
        color: obs.kind === 'sandbag' ? '#a8a29e' : '#94a3b8',
        alpha: 0.42,
        life: 0.28,
        maxLife: 0.28,
        drag: 0.16,
        kind: 'smoke',
      });
    }
    if (!obs.destructible) return;

    obs.hp -= dmg;
    if (obs.hp <= 0) {
      obs.hp = 0;
      const cx = obs.x + obs.w * 0.5;
      const cy = obs.y + obs.h * 0.5;
      if (obs.explosive) {
        this.detonateExplosion(cx, cy, 160, 155, true);
      } else {
        for (let i = 0; i < 6; i++) {
          this.addDecal({
            x: cx + (Math.random() - 0.5) * 34,
            y: cy + (Math.random() - 0.5) * 34,
            angle: Math.random() * Math.PI * 2,
            kind: 'splinter',
            size: 10 + Math.random() * 8,
            alpha: 0.8,
          });
        }
        const roll = Math.random();
        if (roll < 0.78) {
          const kind = roll < 0.3 ? 'medkit' : roll < 0.65 ? 'ammo' : 'armor';
          this.pickups.push({
            id: nextUid('pk'),
            kind,
            x: cx,
            y: cy,
            radius: 15,
            amount: kind === 'medkit' ? 30 : kind === 'armor' ? 20 : 1,
            bobPhase: Math.random() * Math.PI * 2,
            ttl: 40,
          });
        }
      }
    }
  }

  private damageRelayNode(node: ObjectiveNode, dmg: number, hx: number, hy: number): void {
    node.hp = Math.max(0, node.hp - dmg);
    this.hitMarkerTimer = 0.09;
    this.hitMarkerKill = false;
    this.audio.playHitMarker(false);
    this.spawnImpactSparks(hx, hy, '#ef4444', 6);
    if (this.settings.showDamageNumbers) {
      this.spawnFloatingText(hx, hy - 10, `${dmg}`, '#f87171');
    }
    if (node.hp <= 0 && !node.completed) {
      node.completed = true;
      this.score += 400;
      this.audio.playObjectiveComplete();
      this.detonateExplosion(node.x, node.y, 115, 70, false);
      this.missionManager.onObjectiveNodeCompleted(node);
    }
  }

  private damageEnemy(
    en: EnemyEntity,
    dmg: number,
    hx: number,
    hy: number,
    impactAngle?: number
  ): void {
    en.hp -= dmg;
    en.hitFlash = 0.14;
    en.alerted = true;
    en.lastKnownPlayerPos = { x: this.player.x, y: this.player.y };

    const killed = en.hp <= 0;
    const hitDir = impactAngle ?? Math.atan2(en.y - this.player.y, en.x - this.player.x);
    this.hitMarkerTimer = 0.12;
    this.hitMarkerKill = killed;
    this.audio.playHitMarker(killed);
    this.spawnImpactSparks(hx, hy, '#fca5a5', killed ? 5 : 2);
    this.spawnBloodSpray(hx, hy, hitDir, killed ? 9 : 4);

    if (killed || Math.random() < 0.55) {
      this.addDecal({
        x: en.x + Math.cos(hitDir) * (8 + Math.random() * 12),
        y: en.y + Math.sin(hitDir) * (8 + Math.random() * 12),
        angle: hitDir + (Math.random() - 0.5) * 0.5,
        kind: 'blood',
        size: killed ? 8 + Math.random() * 5 : 4.5 + Math.random() * 3,
        alpha: killed ? 0.52 : 0.36,
        stretch: 1.45 + Math.random() * 0.7,
      });
    }

    if (this.settings.showDamageNumbers) {
      this.spawnFloatingText(en.x, en.y - en.radius - 10, `${dmg}`, this.player.ads ? '#fbbf24' : '#f8fafc');
    }

    if (killed) {
      const idx = this.enemies.indexOf(en);
      if (idx !== -1) this.enemies.splice(idx, 1);

      this.kills++;
      this.combo = Math.min(5, this.combo + 0.5);
      this.comboTimer = this.comboDuration;
      const pts = Math.round(ENEMY_ARCHETYPES[en.type].scoreValue * this.combo);
      this.score += pts;

      this.recentKillStreak++;
      this.recentKillTimer = 2.4;
      if (this.recentKillStreak === 1) {
        this.emitNotification('kill', 'Enemy Eliminated', `${ENEMY_ARCHETYPES[en.type].label} · +${pts}`);
      } else if (this.recentKillStreak === 2) {
        this.emitNotification('multikill', 'Double Kill', `+${pts} pts`);
      } else if (this.recentKillStreak === 3) {
        this.emitNotification('multikill', 'Triple Kill', `+${pts} pts`);
      } else {
        this.emitNotification('multikill', `Multi-Kill ×${this.recentKillStreak}`, `+${pts} pts`);
      }

      // Spawn grounded enemy collapse sequence that lingers briefly before fading
      this.dyingEnemies.push({
        type: en.type,
        x: en.x,
        y: en.y,
        vx: Math.cos(hitDir) * 125,
        vy: Math.sin(hitDir) * 125,
        radius: en.radius,
        angle: en.angle,
        knockAngle: hitDir,
        spinRate: (Math.random() < 0.5 ? 1 : -1) * 2.1,
        elapsed: 0,
        collapseDur: 0.36,
        lingerDur: 3.4,
        fadeDur: 1.1,
        bloodSize: en.type === 'boss' ? 28 : en.type === 'heavy' ? 18 : 15,
      });
      if (this.dyingEnemies.length > 24) {
        this.dyingEnemies.shift();
      }

      this.spawnFloatingText(en.x, en.y - 26, `+${pts}`, '#fbbf24');

      if (en.type === 'boss') {
        this.detonateExplosion(en.x, en.y, 130, 0, false);
        this.pickups.push(
          { id: nextUid('pk'), kind: 'medkit', x: en.x - 24, y: en.y, radius: 15, amount: 45, bobPhase: 0, ttl: 45 },
          { id: nextUid('pk'), kind: 'armor', x: en.x + 24, y: en.y, radius: 15, amount: 30, bobPhase: 1, ttl: 45 },
          { id: nextUid('pk'), kind: 'ammo', x: en.x, y: en.y + 24, radius: 15, amount: 1, bobPhase: 2, ttl: 45 }
        );
      } else {
        const dropRoll = Math.random();
        if (dropRoll < 0.36) {
          const kind =
            dropRoll < 0.14 ? 'medkit' : dropRoll < 0.28 ? 'ammo' : dropRoll < 0.33 ? 'armor' : 'grenade';
          this.pickups.push({
            id: nextUid('pk'),
            kind,
            x: en.x,
            y: en.y,
            radius: 14,
            amount: kind === 'medkit' ? 25 : kind === 'armor' ? 20 : 1,
            bobPhase: Math.random() * Math.PI * 2,
            ttl: 30,
          });
        }
      }
    }
  }

  private damagePlayer(rawDmg: number, armorPiercing: number, srcX: number, srcY: number): void {
    const p = this.player;
    if (p.invulnTimer > 0 || this.ended) return;

    let hpDmg = rawDmg;
    if (p.armor > 0) {
      const absorbed = Math.min(p.armor, Math.round(rawDmg * (1 - armorPiercing) * 0.72));
      p.armor -= absorbed;
      hpDmg = Math.max(2, rawDmg - absorbed);
    }

    p.hp = Math.max(0, p.hp - hpDmg);
    p.hitFlash = 0.2;
    p.invulnTimer = 0.08;

    this.combo = 1;
    this.comboTimer = 0;

    const angleFromPlayer = Math.atan2(srcY - p.y, srcX - p.x);
    this.damageIndicators.push({
      angleFromPlayer,
      life: 0.65,
      maxLife: 0.65,
    });

    this.camera.addShake(5.5, this.settings.screenShake);
    this.audio.playPlayerHurt();

    if (p.hp <= 0) {
      this.finishMission(false, 'Operative eliminated in combat');
    }
  }

  private spawnImpactSparks(x: number, y: number, color: string, count: number): void {
    const actualCount = this.settings.reducedParticles ? Math.max(1, Math.ceil(count * 0.45)) : count;
    for (let i = 0; i < actualCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2 + Math.random() * 2,
        color,
        alpha: 0.9,
        life: 0.14 + Math.random() * 0.14,
        maxLife: 0.28,
        drag: 0.12,
        kind: 'spark',
      });
    }
  }

  private spawnBloodSpray(x: number, y: number, angle: number, count: number): void {
    const actualCount = this.settings.reducedParticles ? Math.max(2, Math.ceil(count * 0.45)) : count;
    for (let i = 0; i < actualCount; i++) {
      const ang = angle + (Math.random() - 0.5) * 1.05;
      const spd = 75 + Math.random() * 175;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 2.8,
        color: i % 2 === 0 ? '#dc2626' : '#991b1b',
        alpha: 0.92,
        life: 0.18 + Math.random() * 0.16,
        maxLife: 0.34,
        drag: 0.08,
        kind: 'blood',
      });
    }
  }

  private emitNotification(
    kind: CombatNotificationKind,
    title: string,
    subtitle?: string
  ): void {
    this.callbacks.onCombatNotification?.({
      id: nextUid('nt'),
      kind,
      title,
      subtitle,
    });
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -36,
      text,
      color,
      life: 0.75,
      maxLife: 0.75,
    });
  }

  private addDecal(d: Decal): void {
    this.decals.push(d);
    if (this.decals.length > 180) {
      this.decals.shift();
    }
  }

  private updateParticlesAndEffects(dt: number): void {
    for (const obs of this.obstacles) {
      obs.hitFlash = Math.max(0, obs.hitFlash - dt);
    }

    for (let i = this.dyingEnemies.length - 1; i >= 0; i--) {
      const de = this.dyingEnemies[i];
      de.elapsed += dt;
      if (de.elapsed < de.collapseDur) {
        de.x = clamp(de.x + de.vx * dt, 24, this.missionConfig.mapWidth - 24);
        de.y = clamp(de.y + de.vy * dt, 24, this.missionConfig.mapHeight - 24);
        de.vx *= Math.pow(0.03, dt);
        de.vy *= Math.pow(0.03, dt);
        de.angle += de.spinRate * dt;
      }
      if (de.elapsed >= de.collapseDur + de.lingerDur + de.fadeDur) {
        this.addDecal({
          x: de.x,
          y: de.y,
          angle: de.knockAngle,
          kind: 'blood',
          size: de.bloodSize * 0.72,
          alpha: 0.32,
          stretch: 1.2,
        });
        this.dyingEnemies.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(pt.drag, dt);
      pt.vy *= Math.pow(pt.drag, dt);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
    }

    for (let i = this.damageIndicators.length - 1; i >= 0; i--) {
      const ind = this.damageIndicators[i];
      ind.life -= dt;
      if (ind.life <= 0) {
        this.damageIndicators.splice(i, 1);
      }
    }
  }

  private updateCamera(dt: number): void {
    const lookAheadScale = this.settings.cameraLookAhead === 'compact' ? 0.55 : 1;
    this.camera.update(
      dt,
      this.player.x,
      this.player.y,
      this.input.mouseScreenX,
      this.input.mouseScreenY,
      this.player.ads,
      this.missionConfig.mapWidth,
      this.missionConfig.mapHeight,
      lookAheadScale
    );
  }

  private computeNearbyPrompt(): string | null {
    const p = this.player;
    for (const node of this.objectiveNodes) {
      if (node.kind === 'protect_core' && node.protectActive && node.hp > 0 && node.hp < node.maxHp) {
        if (distance(p.x, p.y, node.x, node.y) <= node.radius + 54) {
          return `Hold [E] Repair ${node.label}`;
        }
      }
      if (!node.active || node.completed) continue;
      if (node.kind === 'terminal' || node.kind === 'demo_charge') {
        if (distance(p.x, p.y, node.x, node.y) <= node.radius + 46) {
          return node.kind === 'terminal'
            ? `Hold [E] Hack ${node.label}`
            : `Hold [E] Plant Charge at ${node.label}`;
        }
      }
    }
    return null;
  }

  private pushHudSnapshot(): void {
    const p = this.player;
    const activeId = WEAPON_SLOTS[p.activeSlot - 1];
    const activeCfg = WEAPONS[activeId];
    const activeInv = p.weapons[activeId];
    const protectTarget = this.getActiveProtectTarget();
    const activeBoss = this.enemies.find((e) => e.type === 'boss') ?? null;

    this.callbacks.onHudUpdate({
      missionId: this.missionConfig.id,
      missionTitle: this.missionConfig.title,
      hp: Math.ceil(p.hp),
      maxHp: p.maxHp,
      armor: Math.ceil(p.armor),
      maxArmor: p.maxArmor,
      stamina: Math.round(p.stamina),
      maxStamina: p.maxStamina,
      sprinting: p.sprinting,
      ads: p.ads,
      activeSlot: p.activeSlot,
      activeWeaponName: activeCfg.name,
      activeWeaponShort: activeCfg.shortName,
      mag: activeInv.mag,
      magSize: activeCfg.magSize,
      reserve: activeInv.reserve,
      weapons: WEAPON_SLOTS.map((id) => ({
        slot: WEAPONS[id].slot,
        id,
        shortName: WEAPONS[id].shortName,
        mag: p.weapons[id].mag,
        reserve: p.weapons[id].reserve,
      })),
      grenades: p.grenades,
      maxGrenades: p.maxGrenades,
      reloading: p.reloading,
      reloadProgress: p.reloading ? 1 - p.reloadTimer / p.reloadDuration : 0,
      objectiveTitle: this.objectiveTitle,
      objectiveDetail: this.objectiveDetail,
      protectTarget: protectTarget
        ? {
            label: protectTarget.label,
            hp: Math.ceil(protectTarget.hp),
            maxHp: protectTarget.maxHp,
          }
        : null,
      bossInfo: activeBoss
        ? {
            label: ENEMY_ARCHETYPES.boss.label,
            hp: Math.ceil(activeBoss.hp),
            maxHp: activeBoss.maxHp,
          }
        : null,
      remainingEnemies: this.enemies.length,
      wave: this.missionManager.wave,
      isEndless: this.missionConfig.isEndless,
      score: this.score,
      combo: Math.floor(this.combo * 10) / 10,
      comboTimerRatio: this.combo > 1 ? Math.max(0, this.comboTimer / this.comboDuration) : 0,
      elapsedSec: this.elapsedSec,
      kills: this.kills,
      interactPrompt: this.computeNearbyPrompt(),
      miniMap: {
        mapWidth: this.missionConfig.mapWidth,
        mapHeight: this.missionConfig.mapHeight,
        radarRadius: 750,
        player: { x: p.x, y: p.y, angle: p.angle },
        cameraView: this.camera.getViewportWorldRect(),
        floorZones: this.missionConfig.floorZones.map((z) => ({
          x: z.x,
          y: z.y,
          w: z.w,
          h: z.h,
          kind: z.kind,
        })),
        obstacles: this.obstacles
          .filter((o) => o.hp > 0)
          .map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h, kind: o.kind })),
        enemies: this.enemies
          .filter(
            (e) =>
              e.type === 'boss' || distance(p.x, p.y, e.x, e.y) <= 750
          )
          .map((e) => ({ x: e.x, y: e.y, type: e.type })),
        objectives: this.objectiveNodes.map((n) => ({
          x: n.x,
          y: n.y,
          kind: n.kind,
          active: n.active,
          completed: n.completed,
          protectActive: n.protectActive,
        })),
        pickups: this.pickups.map((pk) => ({ x: pk.x, y: pk.y, kind: pk.kind })),
      },
    });
  }

  private finishMission(victory: boolean, failReason?: string): void {
    if (this.ended) return;
    this.ended = true;
    this.input.setGameplayActive(false);

    const accuracy =
      this.shotsFired > 0 ? Math.min(100, Math.round((this.shotsHit / this.shotsFired) * 100)) : 0;

    let finalScore = this.score;
    if (victory) {
      const timeBonus = Math.max(0, Math.round((this.missionConfig.parTimeSec - this.elapsedSec) * 12));
      const hpBonus = Math.round(this.player.hp * 6);
      finalScore += 600 + timeBonus + hpBonus;
      this.audio.playVictory();
      this.emitNotification('mission', 'Mission Completed', this.missionConfig.title);
    } else {
      this.audio.playGameOver();
    }

    let rank: MissionRank = 'C';
    if (victory) {
      if (this.elapsedSec <= this.missionConfig.parTimeSec && accuracy >= 38 && this.player.hp >= 60) {
        rank = 'S';
      } else if (this.elapsedSec <= this.missionConfig.parTimeSec * 1.25 && accuracy >= 28) {
        rank = 'A';
      } else if (this.elapsedSec <= this.missionConfig.parTimeSec * 1.6) {
        rank = 'B';
      }
    } else if (this.missionConfig.isEndless) {
      if (this.missionManager.wave >= 8) rank = 'S';
      else if (this.missionManager.wave >= 5) rank = 'A';
      else if (this.missionManager.wave >= 3) rank = 'B';
    }

    this.pushHudSnapshot();
    this.callbacks.onMissionEnd({
      missionId: this.missionConfig.id,
      missionTitle: this.missionConfig.title,
      victory,
      failReason,
      score: finalScore,
      kills: this.kills,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      accuracy,
      elapsedSec: this.elapsedSec,
      waveReached: this.missionManager.wave,
      rank,
      isNewBest: false,
      unlockedNextMission: null,
    });
  }

  private render(): void {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;

    renderGameFrame(this.ctx, width, height, this.camera, {
      mapWidth: this.missionConfig.mapWidth,
      mapHeight: this.missionConfig.mapHeight,
      floorZones: this.missionConfig.floorZones,
      obstacles: this.obstacles,
      lights: this.missionConfig.lights,
      decals: this.decals,
      objectiveNodes: this.objectiveNodes,
      pickups: this.pickups,
      enemies: this.enemies,
      dyingEnemies: this.dyingEnemies,
      player: this.player,
      projectiles: this.projectiles,
      grenades: this.grenades,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      damageIndicators: this.damageIndicators,
      mouseScreenX: this.input.mouseScreenX,
      mouseScreenY: this.input.mouseScreenY,
      hitMarkerTimer: this.hitMarkerTimer,
      hitMarkerKill: this.hitMarkerKill,
      timeSec: this.elapsedSec,
      crosshairColor: this.settings.crosshairColor,
    });
  }
}
