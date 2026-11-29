import { updateEnemiesAI } from './ai';
import { AudioManager } from './audio';
import { CameraSystem } from './camera';
import {
  clamp,
  distance,
  hasLineOfSight,
  pointToSegmentDistance,
  resolveActorMovement,
  segmentIntersectsCircle,
  segmentIntersectsRect,
  segmentsIntersect,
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
  FlareEntity,
  FloatingText,
  GameSettings,
  GrenadeEntity,
  Hazard,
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
  private hazards: Hazard[] = [];
  private pickups: Pickup[] = [];
  private projectiles: Projectile[] = [];
  private grenades: GrenadeEntity[] = [];
  private flares: FlareEntity[] = [];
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
      onFlareLaunch: () => this.launchFlare(),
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
    this.hazards = cfg.hazards.map((h) => ({
      ...h,
      tickTimer: 0,
      audioTimer: (h.cycleOffset * 0.37) % 0.45,
      rearmTimer: 0,
    }));
    this.pickups = [];
    this.projectiles = [];
    this.grenades = [];
    this.flares = [];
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
      flares: 3,
      maxFlares: 4,
      flareCooldown: 0,
      flareLaunchAnim: 0,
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
      hazardSlowTimer: 0,
      hazardStunTimer: 0,
      hazardDamageCooldown: 0,
      shellInsertAnim: 0,
      sprintDustTimer: 0,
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

    this.updateHazards(dt);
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

        ev.enemy.weaponRecoil =
          ev.enemy.type === 'boss' || ev.enemy.type === 'heavy' ? 6.5 : 4.2;
        if (!this.settings.reducedParticles && Math.random() < 0.7) {
          const ejectAng = ev.enemy.angle + Math.PI * 0.5 + (Math.random() - 0.5) * 0.4;
          const ejectSpd = 70 + Math.random() * 55;
          const isEnemyShotgun = ev.enemy.type === 'breacher';
          this.particles.push({
            x: ev.enemy.x + Math.cos(ev.enemy.angle) * 5,
            y: ev.enemy.y + Math.sin(ev.enemy.angle) * 5,
            vx: Math.cos(ejectAng) * ejectSpd,
            vy: Math.sin(ejectAng) * ejectSpd,
            size: isEnemyShotgun ? 6.2 : 5,
            color: isEnemyShotgun ? '#b91c1c' : '#d97706',
            alpha: 0.9,
            life: 0.22,
            maxLife: 0.22,
            drag: 0.06,
            kind: 'casing',
            casingKind: isEnemyShotgun ? 'shotgun_shell' : 'brass',
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() < 0.5 ? 1 : -1) * 16,
          });
        }
      }
    );

    for (const en of this.enemies) {
      if ((en.weaponRecoil ?? 0) > 0) {
        en.weaponRecoil = Math.max(0, (en.weaponRecoil ?? 0) - dt * 26);
      }
      if ((en.hitStaggerTimer ?? 0) > 0) {
        en.hitStaggerTimer = Math.max(0, (en.hitStaggerTimer ?? 0) - dt);
      }
    }

    this.updateProjectiles(dt);
    this.updateGrenades(dt);
    this.updateFlares(dt);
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
    p.flareCooldown = Math.max(0, p.flareCooldown - dt);
    p.flareLaunchAnim = Math.max(0, p.flareLaunchAnim - dt / 0.24);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 5);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.hazardSlowTimer = Math.max(0, p.hazardSlowTimer - dt);
    p.hazardStunTimer = Math.max(0, p.hazardStunTimer - dt);
    p.hazardDamageCooldown = Math.max(0, p.hazardDamageCooldown - dt);
    p.shellInsertAnim = Math.max(0, (p.shellInsertAnim ?? 0) - dt / 0.24);
    p.sprintDustTimer = Math.max(0, (p.sprintDustTimer ?? 0) - dt);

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
    if (p.hazardStunTimer > 0) speed *= 0.42;
    else if (p.hazardSlowTimer > 0) speed *= 0.58;

    p.vx = move.x * speed;
    p.vy = move.y * speed;

    if (isMoving) {
      p.walkPhase += dt * (p.sprinting ? 16 : 11);
      if (p.sprinting) {
        this.playerNoiseRadius = Math.max(this.playerNoiseRadius, 165);
        if (!this.settings.reducedParticles && (p.sprintDustTimer ?? 0) <= 0) {
          p.sprintDustTimer = 0.14;
          const dustColor =
            this.missionConfig.theme === 'desert'
              ? '#c29b6b'
              : this.missionConfig.theme === 'forest'
              ? '#5c6b53'
              : '#64748b';
          this.particles.push({
            x: p.x - move.x * 10 + (Math.random() - 0.5) * 8,
            y: p.y - move.y * 10 + (Math.random() - 0.5) * 8,
            vx: -move.x * (18 + Math.random() * 18) + (Math.random() - 0.5) * 18,
            vy: -move.y * (18 + Math.random() * 18) + (Math.random() - 0.5) * 18,
            size: 4.5 + Math.random() * 3,
            color: dustColor,
            alpha: 0.28,
            life: 0.24,
            maxLife: 0.24,
            drag: 0.22,
            kind: 'smoke',
          });
        }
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
        const reloadWeaponId = WEAPON_SLOTS[p.activeSlot - 1];
        if (reloadWeaponId === 'shotgun') {
          this.loadNextShotgunShell();
        } else {
          this.finishReload();
        }
      }
    }

    if (!this.input.leftMouseDown) {
      this.semiTriggerLocked = false;
    } else if (!p.grenadeAiming) {
      const weaponId = WEAPON_SLOTS[p.activeSlot - 1];
      const cfg = WEAPONS[weaponId];
      if (p.reloading && weaponId === 'shotgun' && p.weapons.shotgun.mag > 0) {
        p.reloading = false;
        p.reloadTimer = 0;
        this.pushHudSnapshot();
      }
      if (!p.reloading) {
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

    const ejectAngle = p.angle + Math.PI * 0.48 + (Math.random() - 0.5) * 0.45;
    const casingKind = weaponId === 'shotgun' ? 'shotgun_shell' : 'brass';
    const casingColor = weaponId === 'shotgun' ? '#b91c1c' : '#d97706';
    const casingSize = weaponId === 'shotgun' ? 6.8 : 5.4;
    if (this.settings.reducedParticles) {
      this.addDecal({
        x: p.x + Math.cos(ejectAngle) * (10 + Math.random() * 10),
        y: p.y + Math.sin(ejectAngle) * (10 + Math.random() * 10),
        angle: Math.random() * Math.PI * 2,
        kind: 'casing',
        casingKind,
        size: casingSize,
        alpha: 0.78,
        color: casingColor,
      });
    } else {
      const ejectSpeed = 90 + Math.random() * 65;
      const casingLife = 0.24 + Math.random() * 0.08;
      this.particles.push({
        x: p.x + Math.cos(p.angle) * 6,
        y: p.y + Math.sin(p.angle) * 6,
        vx: Math.cos(ejectAngle) * ejectSpeed,
        vy: Math.sin(ejectAngle) * ejectSpeed,
        size: casingSize,
        color: casingColor,
        alpha: 0.95,
        life: casingLife,
        maxLife: casingLife,
        drag: 0.05,
        kind: 'casing',
        casingKind,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() < 0.5 ? 1 : -1) * (16 + Math.random() * 12),
      });
    }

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
    this.audio.playWeaponSwitch(weaponId);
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

    const reloadDur = weaponId === 'shotgun' ? 0.34 : cfg.reloadTimeSec;
    p.reloading = true;
    p.reloadDuration = reloadDur;
    p.reloadTimer = reloadDur;
    if (weaponId === 'shotgun') {
      p.shellInsertAnim = 1;
    }
    this.audio.playReload('start', weaponId);
    this.pushHudSnapshot();
  }

  private loadNextShotgunShell(): void {
    const p = this.player;
    const cfg = WEAPONS.shotgun;
    const inv = p.weapons.shotgun;

    if (inv.mag < cfg.magSize && inv.reserve > 0) {
      inv.mag += 1;
      inv.reserve -= 1;
      p.shellInsertAnim = 1;
    }

    if (inv.mag < cfg.magSize && inv.reserve > 0) {
      p.reloadDuration = 0.34;
      p.reloadTimer = 0.34;
      this.audio.playReload('shell', 'shotgun');
    } else {
      p.reloading = false;
      p.reloadTimer = 0;
      this.audio.playReload('complete', 'shotgun');
    }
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

    this.audio.playReload('complete', weaponId);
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

  private launchFlare(): void {
    if (this.paused || this.ended) return;
    const p = this.player;
    if (p.flareCooldown > 0 || p.grenadeAiming) return;

    if (p.flares <= 0) {
      p.flareCooldown = 0.25;
      this.audio.playEmptyClick();
      this.spawnFloatingText(p.x, p.y - 24, 'NO FLARES', '#fb7185');
      return;
    }

    p.flares--;
    p.flareCooldown = 0.45;
    p.flareLaunchAnim = 1;

    const mouseWorld = this.camera.screenToWorld(
      this.input.mouseScreenX,
      this.input.mouseScreenY
    );
    const startX = p.x + Math.cos(p.angle) * 18;
    const startY = p.y + Math.sin(p.angle) * 18;
    const dx = mouseWorld.x - startX;
    const dy = mouseWorld.y - startY;
    const dist = Math.hypot(dx, dy);
    const maxDist = 470;
    const clampedDist = clamp(dist, 90, maxDist);
    const dirAngle = dist > 1 ? Math.atan2(dy, dx) : p.angle;
    const targetX = clamp(
      startX + Math.cos(dirAngle) * clampedDist,
      26,
      this.missionConfig.mapWidth - 26
    );
    const targetY = clamp(
      startY + Math.sin(dirAngle) * clampedDist,
      26,
      this.missionConfig.mapHeight - 26
    );

    const z0 = 14;
    const vz0 = 145;
    const gravity = 680;
    const airTime = (vz0 + Math.sqrt(vz0 * vz0 + 2 * gravity * z0)) / gravity;

    this.flares.push({
      id: nextUid('fl'),
      x: startX,
      y: startY,
      vx: (targetX - startX) / airTime,
      vy: (targetY - startY) / airTime,
      z: z0,
      vz: vz0,
      airborne: true,
      bounced: false,
      burnTimer: 12.0,
      maxBurnTime: 12.0,
      lightRadius: 295,
      flickerSeed: Math.random() * 100,
      rotation: dirAngle,
      sparkTimer: 0,
      trail: [{ x: startX, y: startY }],
    });

    // Quick-launch chemical muzzle pop sparks
    for (let i = 0; i < 6; i++) {
      const spAng = dirAngle + (Math.random() - 0.5) * 0.55;
      const spd = 95 + Math.random() * 110;
      const life = 0.16 + Math.random() * 0.12;
      this.particles.push({
        x: startX,
        y: startY,
        vx: Math.cos(spAng) * spd,
        vy: Math.sin(spAng) * spd,
        size: 2.6 + Math.random() * 1.8,
        color: i % 2 === 0 ? '#fda4af' : '#fb923c',
        alpha: 0.95,
        life,
        maxLife: life,
        drag: 0.12,
        kind: 'spark',
      });
    }

    this.audio.playFlareLaunch();
    this.pushHudSnapshot();
  }

  private updateFlares(dt: number): void {
    for (const en of this.enemies) {
      if ((en.flareLitTimer ?? 0) > 0) {
        en.flareLitTimer = Math.max(0, (en.flareLitTimer ?? 0) - dt);
      }
    }

    for (let i = this.flares.length - 1; i >= 0; i--) {
      const fl = this.flares[i];
      fl.burnTimer -= dt;
      if (fl.burnTimer <= 0) {
        this.flares.splice(i, 1);
        continue;
      }

      fl.rotation += dt * (fl.airborne ? 13 : 2.5);
      fl.vz -= 680 * dt;
      fl.z += fl.vz * dt;
      if (fl.z <= 0) {
        fl.z = 0;
        if (fl.airborne) {
          fl.airborne = false;
          fl.bounced = true;
          fl.vz = 58;
          fl.vx *= 0.28;
          fl.vy *= 0.28;
          this.audio.playFlareBounce();
        } else {
          fl.vz = Math.abs(fl.vz) > 22 ? -fl.vz * 0.3 : 0;
          fl.vx *= 0.48;
          fl.vy *= 0.48;
        }
      }

      const nextX = clamp(fl.x + fl.vx * dt, 22, this.missionConfig.mapWidth - 22);
      const nextY = clamp(fl.y + fl.vy * dt, 22, this.missionConfig.mapHeight - 22);
      let deflected = false;

      for (const obs of this.obstacles) {
        if (obs.hp <= 0) continue;
        if (fl.airborne && !obs.blocksSight && fl.z > 10) continue;
        if (segmentIntersectsRect(fl.x, fl.y, nextX, fl.y, obs.x, obs.y, obs.w, obs.h)) {
          fl.vx = -fl.vx * 0.42;
          deflected = true;
        }
        if (segmentIntersectsRect(fl.x, fl.y, fl.x, nextY, obs.x, obs.y, obs.w, obs.h)) {
          fl.vy = -fl.vy * 0.42;
          deflected = true;
        }
      }

      if (deflected) {
        this.audio.playFlareBounce();
      }

      fl.x = clamp(fl.x + fl.vx * dt, 22, this.missionConfig.mapWidth - 22);
      fl.y = clamp(fl.y + fl.vy * dt, 22, this.missionConfig.mapHeight - 22);

      if (!fl.airborne) {
        fl.vx *= Math.pow(0.03, dt);
        fl.vy *= Math.pow(0.03, dt);
      }

      const lastTrail = fl.trail[fl.trail.length - 1];
      if (!lastTrail || distance(fl.x, fl.y - fl.z, lastTrail.x, lastTrail.y) >= 8) {
        fl.trail.push({ x: fl.x, y: fl.y - fl.z });
        if (fl.trail.length > 14) fl.trail.shift();
      }

      // Crackling flare sparks & soft chemical smoke wisps
      fl.sparkTimer -= dt;
      if (fl.sparkTimer <= 0) {
        fl.sparkTimer = this.settings.reducedParticles ? 0.11 : 0.045;
        const sparkAng = Math.random() * Math.PI * 2;
        const sparkSpd = 28 + Math.random() * 68;
        const life = 0.18 + Math.random() * 0.16;
        this.particles.push({
          x: fl.x + (Math.random() - 0.5) * 4,
          y: fl.y - fl.z + (Math.random() - 0.5) * 4,
          vx: Math.cos(sparkAng) * sparkSpd,
          vy: Math.sin(sparkAng) * sparkSpd - 18,
          size: 2.2 + Math.random() * 1.8,
          color: Math.random() > 0.35 ? '#fb7185' : '#fde68a',
          alpha: 0.95,
          life,
          maxLife: life,
          drag: 0.16,
          kind: 'spark',
        });

        if (!this.settings.reducedParticles && Math.random() < 0.42) {
          this.particles.push({
            x: fl.x + (Math.random() - 0.5) * 5,
            y: fl.y - fl.z - 2,
            vx: (Math.random() - 0.5) * 16,
            vy: -22 - Math.random() * 16,
            size: 6 + Math.random() * 4,
            color: 'rgba(253, 164, 175, 0.55)',
            alpha: 0.32,
            life: 0.45,
            maxLife: 0.45,
            drag: 0.35,
            kind: 'smoke',
          });
        }
      }

      // Reveal enemies caught inside active illumination radius (blocked by sight-blocking cover)
      const activeFade = Math.min(1, fl.burnTimer / 1.5);
      const effectiveRadius = fl.lightRadius * 0.96 * (0.4 + 0.6 * activeFade);
      for (const en of this.enemies) {
        if (
          distance(fl.x, fl.y, en.x, en.y) <= effectiveRadius &&
          hasLineOfSight(fl.x, fl.y, en.x, en.y, this.obstacles)
        ) {
          en.flareLitTimer = 0.22;
        }
      }
    }
  }

  private handleInteractPress(): void {
    if (this.paused || this.ended) return;

    // Check disarmable mechanical hazards (Forest tripwires & Proving Ground shock mines)
    for (const hz of this.hazards) {
      if (hz.kind === 'tripwire' && hz.phase === 'active') {
        const seg = pointToSegmentDistance(
          this.player.x,
          this.player.y,
          hz.x,
          hz.y,
          hz.x2 ?? hz.x,
          hz.y2 ?? hz.y
        );
        if (seg.dist <= 58) {
          hz.phase = 'disabled';
          hz.rearmTimer = 0;
          this.score += 75;
          this.audio.playTrapDisarm({
            listenerX: this.player.x,
            listenerY: this.player.y,
            sourceX: seg.closestX,
            sourceY: seg.closestY,
            maxRange: 400,
          });
          this.spawnFloatingText(seg.closestX, seg.closestY - 14, 'DISARMED +75', '#34d399');
          this.pushHudSnapshot();
          return;
        }
      } else if (hz.kind === 'shock_mine' && (hz.phase === 'active' || hz.phase === 'warning')) {
        if (distance(this.player.x, this.player.y, hz.x, hz.y) <= 58) {
          hz.phase = 'disabled';
          hz.rearmTimer = 14;
          hz.timer = 0;
          this.score += 75;
          this.audio.playTrapDisarm({
            listenerX: this.player.x,
            listenerY: this.player.y,
            sourceX: hz.x,
            sourceY: hz.y,
            maxRange: 400,
          });
          this.spawnFloatingText(hz.x, hz.y - 14, 'DISABLED +75', '#34d399');
          this.pushHudSnapshot();
          return;
        }
      }
    }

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
      const restoredFlare = p.flares < p.maxFlares;
      if (restoredFlare) {
        p.flares = Math.min(p.maxFlares, p.flares + 1);
      }
      this.spawnFloatingText(
        p.x,
        p.y - 24,
        restoredFlare ? '+AMMO · +1 FLARE' : '+AMMO',
        restoredFlare ? '#fda4af' : '#fbbf24'
      );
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

      let hitHazard: Hazard | null = null;
      for (const hz of this.hazards) {
        if (hz.kind === 'tripwire' && hz.phase === 'active') {
          const x2 = hz.x2 ?? hz.x;
          const y2 = hz.y2 ?? hz.y;
          const wireHit = segmentsIntersect(pr.prevX, pr.prevY, nextX, nextY, hz.x, hz.y, x2, y2);
          const stakeA = segmentIntersectsCircle(pr.prevX, pr.prevY, nextX, nextY, hz.x, hz.y, 11);
          const stakeB = segmentIntersectsCircle(pr.prevX, pr.prevY, nextX, nextY, x2, y2, 11);
          if (wireHit || (stakeA !== null && stakeA < bestObsT) || (stakeB !== null && stakeB < bestObsT)) {
            hitHazard = hz;
            break;
          }
        } else if (hz.kind === 'shock_mine' && (hz.phase === 'active' || hz.phase === 'warning')) {
          const tMine = segmentIntersectsCircle(pr.prevX, pr.prevY, nextX, nextY, hz.x, hz.y, 16);
          if (tMine !== null && tMine < bestObsT) {
            hitHazard = hz;
            break;
          }
        }
      }

      if (hitHazard) {
        if (pr.fromPlayer) this.shotsHit++;
        this.triggerHazardExplosion(hitHazard);
        this.projectiles.splice(i, 1);
        continue;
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

    const fireballCount = this.settings.reducedParticles ? 3 : 6;
    for (let i = 0; i < fireballCount; i++) {
      const ang = (i / fireballCount) * Math.PI * 2 + Math.random() * 0.6;
      const spd = 25 + Math.random() * 75;
      const life = 0.22 + Math.random() * 0.14;
      this.particles.push({
        x: x + Math.cos(ang) * 6,
        y: y + Math.sin(ang) * 6,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 18 + Math.random() * 11,
        color: i % 3 === 0 ? '#fef08a' : i % 2 === 0 ? '#fb923c' : '#ea580c',
        alpha: 0.9,
        life,
        maxLife: life,
        drag: 0.18,
        kind: 'fireball',
      });
    }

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
    const smokeCount = this.settings.reducedParticles ? 4 : 11;
    for (let i = 0; i < smokeCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 32 + Math.random() * 92;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 14 + Math.random() * 12,
        color: i % 2 === 0 ? '#334155' : '#475569',
        alpha: 0.44,
        life: 0.55 + Math.random() * 0.4,
        maxLife: 0.95,
        drag: 0.18,
        kind: 'smoke',
      });
    }

    const debrisCount = this.settings.reducedParticles ? 3 : 9;
    for (let i = 0; i < debrisCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 140 + Math.random() * 210;
      const life = 0.32 + Math.random() * 0.24;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3.5 + Math.random() * 3.5,
        color: i % 3 === 0 ? '#78350f' : i % 2 === 0 ? '#334155' : '#475569',
        alpha: 0.92,
        life,
        maxLife: life,
        drag: 0.14,
        kind: 'debris',
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() < 0.5 ? 1 : -1) * (10 + Math.random() * 14),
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

    for (const hz of this.hazards) {
      if (hz.kind === 'tripwire' && hz.phase === 'active') {
        const seg = pointToSegmentDistance(x, y, hz.x, hz.y, hz.x2 ?? hz.x, hz.y2 ?? hz.y);
        if (seg.dist <= radius) {
          this.triggerHazardExplosion(hz);
        }
      } else if (hz.kind === 'shock_mine' && (hz.phase === 'active' || hz.phase === 'warning')) {
        if (distance(x, y, hz.x, hz.y) <= radius) {
          this.triggerHazardExplosion(hz);
        }
      }
    }
  }

  private damageObstacle(obs: Obstacle, dmg: number, hx: number, hy: number): void {
    obs.hitFlash = 0.12;
    const isWood = obs.kind === 'wood_crate' || obs.kind === 'tree' || obs.kind === 'fallen_log';
    const isStone =
      obs.kind === 'concrete_wall' ||
      obs.kind === 'sandbag' ||
      obs.kind === 'rubble' ||
      obs.kind === 'desert_rock' ||
      obs.kind === 'forest_rock';
    const isMetal =
      obs.kind === 'vehicle_wreck' ||
      obs.kind === 'machinery' ||
      obs.kind === 'container_olive' ||
      obs.kind === 'container_slate' ||
      obs.kind === 'fuel_barrel';

    const sparkColor = isWood
      ? '#92400e'
      : isMetal
      ? '#fde047'
      : obs.kind === 'desert_rock'
      ? '#d6b384'
      : '#cbd5e1';

    this.spawnImpactSparks(hx, hy, sparkColor, isMetal ? 7 : 5);
    if (!this.settings.reducedParticles && Math.random() < 0.45) {
      const chipTtl = 10 + Math.random() * 4;
      this.addDecal({
        x: hx + (Math.random() - 0.5) * 6,
        y: hy + (Math.random() - 0.5) * 6,
        angle: Math.random() * Math.PI * 2,
        kind: isWood ? 'splinter' : 'chip',
        size: isWood ? 6 + Math.random() * 4 : 3 + Math.random() * 2.5,
        alpha: 0.58,
        color: isWood ? '#78552b' : isMetal ? '#64748b' : '#475569',
        ttl: chipTtl,
        maxTtl: chipTtl,
      });
    }
    if (isStone && !this.settings.reducedParticles) {
      const dustColor =
        obs.kind === 'desert_rock'
          ? '#c29b6b'
          : obs.kind === 'sandbag'
          ? '#a8a29e'
          : obs.kind === 'forest_rock'
          ? '#6b7280'
          : '#94a3b8';
      this.particles.push({
        x: hx,
        y: hy,
        vx: (Math.random() - 0.5) * 38,
        vy: (Math.random() - 0.5) * 38,
        size: 5 + Math.random() * 4,
        color: dustColor,
        alpha: 0.36,
        life: 0.26,
        maxLife: 0.26,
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
    en.hitStaggerTimer = 0.15;
    en.alerted = true;
    en.lastKnownPlayerPos = { x: this.player.x, y: this.player.y };

    const killed = en.hp <= 0;
    const hitDir = impactAngle ?? Math.atan2(en.y - this.player.y, en.x - this.player.x);
    this.hitMarkerTimer = 0.12;
    this.hitMarkerKill = killed;
    this.audio.playHitMarker(killed);
    this.spawnImpactSparks(hx, hy, '#fca5a5', killed ? 5 : 2);
    this.spawnBloodSpray(hx, hy, hitDir, killed ? 12 : 4);

    if (!killed && en.type !== 'boss') {
      const stagger = Math.min(7.5, 2 + dmg * 0.075);
      const staggered = resolveActorMovement(
        en.x + Math.cos(hitDir) * stagger,
        en.y + Math.sin(hitDir) * stagger,
        en.radius,
        this.obstacles,
        this.missionConfig.mapWidth,
        this.missionConfig.mapHeight
      );
      en.x = staggered.x;
      en.y = staggered.y;
    }

    if (killed || Math.random() < 0.55) {
      const ttl = killed ? 20 + Math.random() * 5 : 14 + Math.random() * 5;
      this.addDecal({
        x: en.x + Math.cos(hitDir) * (8 + Math.random() * 12),
        y: en.y + Math.sin(hitDir) * (8 + Math.random() * 12),
        angle: hitDir + (Math.random() - 0.5) * 0.5,
        kind: 'blood',
        size: killed ? 8 + Math.random() * 5 : 4.5 + Math.random() * 3,
        alpha: killed ? 0.56 : 0.38,
        stretch: 1.45 + Math.random() * 0.7,
        ttl,
        maxTtl: ttl,
      });
    }

    if (killed) {
      const puddleTtl = 19 + Math.random() * 6;
      this.addDecal({
        x: en.x + Math.cos(hitDir) * 5,
        y: en.y + Math.sin(hitDir) * 5,
        angle: hitDir,
        kind: 'puddle',
        size: en.type === 'boss' ? 34 : en.type === 'heavy' ? 24 : 20,
        alpha: 0.74,
        seed: Math.random() * 100,
        ttl: puddleTtl,
        maxTtl: puddleTtl,
      });

      // Wall/cover proximity splatter when killed near solid obstacles
      for (const obs of this.obstacles) {
        if (obs.hp <= 0 || !obs.blocksBullets) continue;
        const cx = clamp(en.x, obs.x, obs.x + obs.w);
        const cy = clamp(en.y, obs.y, obs.y + obs.h);
        const distToWall = Math.hypot(en.x - cx, en.y - cy);
        if (distToWall <= en.radius + 44) {
          const wallAngle = Math.atan2(cy - en.y, cx - en.x);
          const splatCount = this.settings.reducedParticles ? 1 : 3;
          for (let s = 0; s < splatCount; s++) {
            const wallTtl = 18 + Math.random() * 6;
            this.addDecal({
              x: cx + (Math.random() - 0.5) * 14,
              y: cy + (Math.random() - 0.5) * 14,
              angle: wallAngle + (Math.random() - 0.5) * 0.5,
              kind: 'blood',
              size: 4 + Math.random() * 3.5,
              alpha: 0.66,
              stretch: 1.5,
              ttl: wallTtl,
              maxTtl: wallTtl,
            });
          }
          break;
        }
      }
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
      const ang = angle + (Math.random() - 0.5) * 1.1;
      const spd = 85 + Math.random() * 195;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 2.8,
        color: i % 2 === 0 ? '#dc2626' : '#991b1b',
        alpha: 0.92,
        life: 0.2 + Math.random() * 0.18,
        maxLife: 0.38,
        drag: 0.08,
        kind: 'blood',
        depositDrop: !this.settings.reducedParticles || i % 2 === 0,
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
    if (this.decals.length > 260) {
      const pruneIdx = this.decals.findIndex((item) => item.kind !== 'puddle');
      if (pruneIdx !== -1) {
        this.decals.splice(pruneIdx, 1);
      } else {
        this.decals.shift();
      }
    }
  }

  private updateParticlesAndEffects(dt: number): void {
    for (const obs of this.obstacles) {
      obs.hitFlash = Math.max(0, obs.hitFlash - dt);
    }

    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      if (d.ttl !== undefined) {
        d.ttl -= dt;
        if (d.ttl <= 0) {
          this.decals.splice(i, 1);
        }
      }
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
        this.dyingEnemies.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      const nextX = pt.x + pt.vx * dt;
      const nextY = pt.y + pt.vy * dt;

      if (pt.kind === 'blood') {
        let hitWall = false;
        for (const obs of this.obstacles) {
          if (obs.hp <= 0 || !obs.blocksBullets) continue;
          const hit = segmentIntersectsRect(pt.x, pt.y, nextX, nextY, obs.x, obs.y, obs.w, obs.h);
          if (hit) {
            const wallTtl = 18 + Math.random() * 6;
            this.addDecal({
              x: hit.x,
              y: hit.y,
              angle: Math.atan2(pt.vy, pt.vx),
              kind: 'blood',
              size: 3.4 + Math.random() * 2.6,
              alpha: 0.68,
              stretch: 1.45,
              ttl: wallTtl,
              maxTtl: wallTtl,
            });
            pt.x = hit.x;
            pt.y = hit.y;
            pt.vx *= -0.15;
            pt.vy *= -0.15;
            pt.depositDrop = false;
            hitWall = true;
            break;
          }
        }
        if (!hitWall) {
          pt.x = nextX;
          pt.y = nextY;
        }
      } else {
        pt.x = nextX;
        pt.y = nextY;
      }

      pt.vx *= Math.pow(pt.drag, dt);
      pt.vy *= Math.pow(pt.drag, dt);
      if (pt.spin !== undefined && pt.angle !== undefined) {
        pt.angle += pt.spin * dt;
      }

      if (
        pt.kind === 'blood' &&
        pt.depositDrop &&
        (Math.hypot(pt.vx, pt.vy) < 45 || pt.life <= 0)
      ) {
        const dropTtl = 16 + Math.random() * 6;
        this.addDecal({
          x: pt.x,
          y: pt.y,
          angle: Math.atan2(pt.vy, pt.vx),
          kind: 'blood',
          size: 2.8 + Math.random() * 2.4,
          alpha: 0.56,
          stretch: 1.3,
          ttl: dropTtl,
          maxTtl: dropTtl,
        });
        pt.depositDrop = false;
      }

      if (pt.life <= 0) {
        if (pt.kind === 'casing') {
          this.addDecal({
            x: clamp(pt.x, 16, this.missionConfig.mapWidth - 16),
            y: clamp(pt.y, 16, this.missionConfig.mapHeight - 16),
            angle: pt.angle ?? Math.random() * Math.PI * 2,
            kind: 'casing',
            casingKind: pt.casingKind,
            size: pt.size,
            alpha: 0.78,
            color: pt.color,
          });
        }
        this.particles.splice(i, 1);
      }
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

  private updateHazards(dt: number): void {
    const p = this.player;

    for (const hz of this.hazards) {
      hz.tickTimer = Math.max(0, hz.tickTimer - dt);
      hz.audioTimer = Math.max(0, hz.audioTimer - dt);

      if (hz.kind === 'steam_vent') {
        hz.timer += dt;
        const cycle = hz.timer % 6.7;
        const nextPhase = cycle < 3.4 ? 'idle' : cycle < 4.5 ? 'warning' : 'active';
        if (nextPhase !== hz.phase) {
          hz.phase = nextPhase;
          if (nextPhase === 'warning') {
            hz.audioTimer = 0.25;
            this.audio.playSteamHiss({
              listenerX: p.x,
              listenerY: p.y,
              sourceX: hz.x,
              sourceY: hz.y,
              maxRange: 700,
              boostRadius: hz.radius,
            });
          } else if (nextPhase === 'active') {
            hz.audioTimer = 0;
          }
        }

        if (hz.phase === 'idle') {
          if (hz.audioTimer <= 0) {
            hz.audioTimer = 1.35;
            this.audio.playSteamValveTick({
              listenerX: p.x,
              listenerY: p.y,
              sourceX: hz.x,
              sourceY: hz.y,
              maxRange: 320,
            });
          }
        } else if (hz.phase === 'warning') {
          if (!this.settings.reducedParticles && Math.random() < dt * 8) {
            this.particles.push({
              x: hz.x + (Math.random() - 0.5) * 26,
              y: hz.y + (Math.random() - 0.5) * 26,
              vx: (Math.random() - 0.5) * 35,
              vy: -25 - Math.random() * 25,
              size: 5 + Math.random() * 4,
              color: '#cbd5e1',
              alpha: 0.35,
              life: 0.35,
              maxLife: 0.35,
              drag: 0.2,
              kind: 'smoke',
            });
          }
        } else if (hz.phase === 'active') {
          if (hz.audioTimer <= 0) {
            hz.audioTimer = 0.28;
            this.audio.playSteamVentActive({
              listenerX: p.x,
              listenerY: p.y,
              sourceX: hz.x,
              sourceY: hz.y,
              maxRange: 620,
              boostRadius: hz.radius,
            });
          }
          if (Math.random() < dt * (this.settings.reducedParticles ? 6 : 16)) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 25 + Math.random() * 55;
            this.particles.push({
              x: hz.x + (Math.random() - 0.5) * 18,
              y: hz.y + (Math.random() - 0.5) * 18,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 18,
              size: 10 + Math.random() * 10,
              color: '#e2e8f0',
              alpha: 0.42,
              life: 0.45,
              maxLife: 0.45,
              drag: 0.14,
              kind: 'smoke',
            });
          }

          if (hz.tickTimer <= 0) {
            hz.tickTimer = 0.42;
            if (distance(p.x, p.y, hz.x, hz.y) <= hz.radius + p.radius * 0.5) {
              this.applyHazardDamagePlayer(8, hz.x, hz.y);
              p.hazardSlowTimer = Math.max(p.hazardSlowTimer, 0.28);
            }
            for (let i = this.enemies.length - 1; i >= 0; i--) {
              const en = this.enemies[i];
              if (distance(en.x, en.y, hz.x, hz.y) <= hz.radius + en.radius * 0.5) {
                this.damageEnemy(en, 11, en.x, en.y, Math.atan2(en.y - hz.y, en.x - hz.x));
                en.hazardSlowTimer = Math.max(en.hazardSlowTimer ?? 0, 0.3);
              }
            }
          }
        }
      } else if (hz.kind === 'sand_pit') {
        if (!this.settings.reducedParticles && Math.random() < dt * 4) {
          const ang = Math.random() * Math.PI * 2;
          const r = hz.radius * (0.35 + Math.random() * 0.55);
          this.particles.push({
            x: hz.x + Math.cos(ang) * r,
            y: hz.y + Math.sin(ang) * r,
            vx: -Math.sin(ang) * 42 - Math.cos(ang) * 18,
            vy: Math.cos(ang) * 42 - Math.sin(ang) * 18,
            size: 3 + Math.random() * 2.5,
            color: '#d6b384',
            alpha: 0.4,
            life: 0.42,
            maxLife: 0.42,
            drag: 0.3,
            kind: 'smoke',
          });
        }

        const dp = distance(p.x, p.y, hz.x, hz.y);
        if (hz.audioTimer <= 0) {
          if (dp <= 380) {
            const insidePit = dp <= hz.radius;
            hz.audioTimer = insidePit ? 0.36 : 0.65;
            this.audio.playSandSwirl(insidePit ? 1.0 : 0.48, {
              listenerX: p.x,
              listenerY: p.y,
              sourceX: hz.x,
              sourceY: hz.y,
              maxRange: 380,
              boostRadius: hz.radius,
            });
          } else {
            hz.audioTimer = 0.4;
          }
        }
        if (dp <= hz.radius) {
          p.hazardSlowTimer = Math.max(p.hazardSlowTimer, 0.14);
          if (p.sprinting) {
            p.stamina = Math.max(0, p.stamina - dt * 14);
          }
          if (dp > 8) {
            const pull = (1 - dp / hz.radius) * 34 + 12;
            const nx = (hz.x - p.x) / dp;
            const ny = (hz.y - p.y) / dp;
            const pulled = resolveActorMovement(
              p.x + nx * pull * dt,
              p.y + ny * pull * dt,
              p.radius,
              this.obstacles,
              this.missionConfig.mapWidth,
              this.missionConfig.mapHeight
            );
            p.x = pulled.x;
            p.y = pulled.y;
          }
        }

        for (const en of this.enemies) {
          const de = distance(en.x, en.y, hz.x, hz.y);
          if (de <= hz.radius) {
            en.hazardSlowTimer = Math.max(en.hazardSlowTimer ?? 0, 0.16);
            if (de > 8) {
              const pull = (1 - de / hz.radius) * 30 + 10;
              const nx = (hz.x - en.x) / de;
              const ny = (hz.y - en.y) / de;
              const pulled = resolveActorMovement(
                en.x + nx * pull * dt,
                en.y + ny * pull * dt,
                en.radius,
                this.obstacles,
                this.missionConfig.mapWidth,
                this.missionConfig.mapHeight
              );
              en.x = pulled.x;
              en.y = pulled.y;
            }
          }
        }
      } else if (hz.kind === 'power_line') {
        hz.timer += dt;
        const cycle = hz.timer % 5.55;
        const nextPhase = cycle < 3.0 ? 'idle' : cycle < 3.95 ? 'warning' : 'active';
        const mx = (hz.x + (hz.x2 ?? hz.x)) * 0.5;
        const my = (hz.y + (hz.y2 ?? hz.y)) * 0.5;
        const pSeg = pointToSegmentDistance(p.x, p.y, hz.x, hz.y, hz.x2 ?? hz.x, hz.y2 ?? hz.y);

        if (nextPhase !== hz.phase) {
          hz.phase = nextPhase;
          if (nextPhase === 'active') {
            hz.audioTimer = 0.22;
            this.audio.playElectricZap({
              listenerX: p.x,
              listenerY: p.y,
              sourceX: pSeg.closestX,
              sourceY: pSeg.closestY,
              maxRange: 780,
              boostRadius: hz.radius,
            });
          } else if (nextPhase === 'warning') {
            hz.audioTimer = 0;
          }
        }

        if (hz.phase === 'idle') {
          if (hz.audioTimer <= 0) {
            hz.audioTimer = 0.9;
            this.audio.playPowerHum(false, {
              listenerX: p.x,
              listenerY: p.y,
              sourceX: pSeg.closestX,
              sourceY: pSeg.closestY,
              maxRange: 320,
            });
          }
        } else if (hz.phase === 'warning') {
          if (hz.audioTimer <= 0) {
            hz.audioTimer = 0.32;
            this.audio.playPowerHum(true, {
              listenerX: p.x,
              listenerY: p.y,
              sourceX: pSeg.closestX,
              sourceY: pSeg.closestY,
              maxRange: 440,
              boostRadius: hz.radius,
            });
          }
          if (!this.settings.reducedParticles && Math.random() < dt * 7) {
            this.spawnImpactSparks(
              hz.x + ((hz.x2 ?? hz.x) - hz.x) * Math.random(),
              hz.y + ((hz.y2 ?? hz.y) - hz.y) * Math.random(),
              '#38bdf8',
              1
            );
          }
        } else if (hz.phase === 'active') {
          if (hz.audioTimer <= 0) {
            hz.audioTimer = 0.24;
            this.audio.playElectricArcLoop({
              listenerX: p.x,
              listenerY: p.y,
              sourceX: pSeg.closestX,
              sourceY: pSeg.closestY,
              maxRange: 540,
              boostRadius: hz.radius,
            });
          }
          if (!this.settings.reducedParticles && Math.random() < dt * 10) {
            this.spawnImpactSparks(
              mx + (Math.random() - 0.5) * hz.radius,
              my + (Math.random() - 0.5) * hz.radius,
              '#7dd3fc',
              1
            );
          }

          if ((pSeg.dist <= hz.radius || distance(p.x, p.y, mx, my) <= hz.radius) && p.hazardDamageCooldown <= 0) {
            p.hazardDamageCooldown = 0.55;
            p.hazardStunTimer = Math.max(p.hazardStunTimer, 0.45);
            this.applyHazardDamagePlayer(14, mx, my);
            this.spawnImpactSparks(p.x, p.y, '#38bdf8', 5);
          }

          for (let i = this.enemies.length - 1; i >= 0; i--) {
            const en = this.enemies[i];
            const eSeg = pointToSegmentDistance(en.x, en.y, hz.x, hz.y, hz.x2 ?? hz.x, hz.y2 ?? hz.y);
            if (
              (eSeg.dist <= hz.radius || distance(en.x, en.y, mx, my) <= hz.radius) &&
              (en.hazardDamageCooldown ?? 0) <= 0
            ) {
              en.hazardDamageCooldown = 0.55;
              en.hazardStunTimer = Math.max(en.hazardStunTimer ?? 0, 0.55);
              this.spawnImpactSparks(en.x, en.y, '#38bdf8', 5);
              this.damageEnemy(en, 22, en.x, en.y, Math.atan2(en.y - my, en.x - mx));
            }
          }
        }
      } else if (hz.kind === 'tripwire') {
        if (hz.phase !== 'active') continue;
        const x2 = hz.x2 ?? hz.x;
        const y2 = hz.y2 ?? hz.y;
        const pSeg = pointToSegmentDistance(p.x, p.y, hz.x, hz.y, x2, y2);

        if (hz.audioTimer <= 0) {
          if (pSeg.dist <= 280) {
            hz.audioTimer = 0.24 + Math.min(0.45, (pSeg.dist / 280) * 0.45);
            this.audio.playTripwireBuzz({
              listenerX: p.x,
              listenerY: p.y,
              sourceX: pSeg.closestX,
              sourceY: pSeg.closestY,
              maxRange: 280,
              boostRadius: 85,
            });
          } else {
            hz.audioTimer = 0.35;
          }
        }

        let tripped = pSeg.dist <= p.radius + 7;
        if (!tripped) {
          for (const en of this.enemies) {
            if (pointToSegmentDistance(en.x, en.y, hz.x, hz.y, x2, y2).dist <= en.radius + 7) {
              tripped = true;
              break;
            }
          }
        }
        if (tripped) {
          this.triggerHazardExplosion(hz);
        }
      } else if (hz.kind === 'shock_mine') {
        if (hz.phase === 'disabled') {
          if (hz.rearmTimer > 0) {
            hz.rearmTimer -= dt;
            if (hz.rearmTimer <= 0) {
              hz.rearmTimer = 0;
              hz.phase = 'active';
              hz.timer = 0;
              hz.audioTimer = 0.25;
            }
          }
        } else if (hz.phase === 'active') {
          const dp = distance(p.x, p.y, hz.x, hz.y);
          if (hz.audioTimer <= 0) {
            if (dp <= 310) {
              hz.audioTimer = 0.42 + (dp / 310) * 0.55;
              this.audio.playMineTick(false, {
                listenerX: p.x,
                listenerY: p.y,
                sourceX: hz.x,
                sourceY: hz.y,
                maxRange: 310,
                boostRadius: 90,
              });
            } else {
              hz.audioTimer = 0.35;
            }
          }

          let triggered = dp <= 38;
          if (!triggered) {
            for (const en of this.enemies) {
              if (distance(en.x, en.y, hz.x, hz.y) <= 38) {
                triggered = true;
                break;
              }
            }
          }
          if (triggered) {
            hz.phase = 'warning';
            hz.timer = 0.55;
            hz.audioTimer = 0.13;
            this.audio.playMineChirp({
              listenerX: p.x,
              listenerY: p.y,
              sourceX: hz.x,
              sourceY: hz.y,
              maxRange: 640,
              boostRadius: 95,
            });
          }
        } else if (hz.phase === 'warning') {
          hz.timer -= dt;
          if (hz.audioTimer <= 0 && hz.timer > 0) {
            hz.audioTimer = Math.max(0.08, 0.08 + (hz.timer / 0.55) * 0.08);
            this.audio.playMineTick(true, {
              listenerX: p.x,
              listenerY: p.y,
              sourceX: hz.x,
              sourceY: hz.y,
              maxRange: 480,
              boostRadius: 110,
            });
          }
          if (hz.timer <= 0) {
            this.triggerHazardExplosion(hz);
          }
        }
      }
    }
  }

  private applyHazardDamagePlayer(dmg: number, srcX: number, srcY: number): void {
    const prevInvuln = this.player.invulnTimer;
    this.player.invulnTimer = 0;
    this.damagePlayer(dmg, 0.4, srcX, srcY);
    this.player.invulnTimer = Math.max(prevInvuln, 0.08);
  }

  private triggerHazardExplosion(hz: Hazard): void {
    if (hz.kind === 'tripwire') {
      if (hz.phase !== 'active') return;
      hz.phase = 'triggered';
      hz.rearmTimer = 0;
      const mx = (hz.x + (hz.x2 ?? hz.x)) * 0.5;
      const my = (hz.y + (hz.y2 ?? hz.y)) * 0.5;
      this.detonateExplosion(mx, my, hz.radius, 115, true);
    } else if (hz.kind === 'shock_mine') {
      if (hz.phase === 'disabled' || hz.phase === 'triggered') return;
      hz.phase = 'disabled';
      hz.rearmTimer = 14;
      hz.timer = 0;

      this.audio.playShockBlast({
        listenerX: this.player.x,
        listenerY: this.player.y,
        sourceX: hz.x,
        sourceY: hz.y,
        maxRange: 860,
        boostRadius: hz.radius,
      });
      this.camera.addShake(8, this.settings.screenShake);
      this.addDecal({
        x: hz.x,
        y: hz.y,
        angle: Math.random() * Math.PI * 2,
        kind: 'scorch',
        size: hz.radius * 0.35,
        alpha: 0.72,
      });

      this.particles.push({
        x: hz.x,
        y: hz.y,
        vx: 0,
        vy: 0,
        size: hz.radius,
        color: '#38bdf8',
        alpha: 0.9,
        life: 0.32,
        maxLife: 0.32,
        drag: 1,
        kind: 'ring',
      });
      this.spawnImpactSparks(hz.x, hz.y, '#7dd3fc', 14);

      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const en = this.enemies[i];
        const d = distance(hz.x, hz.y, en.x, en.y);
        if (d <= hz.radius) {
          const falloff = 1 - (d / hz.radius) * 0.55;
          en.hazardStunTimer = Math.max(en.hazardStunTimer ?? 0, 0.9);
          this.damageEnemy(en, Math.round(75 * falloff), en.x, en.y, Math.atan2(en.y - hz.y, en.x - hz.x));
        }
      }

      const dp = distance(hz.x, hz.y, this.player.x, this.player.y);
      if (dp <= hz.radius) {
        const falloff = 1 - (dp / hz.radius) * 0.6;
        this.player.hazardStunTimer = Math.max(this.player.hazardStunTimer, 0.55);
        this.applyHazardDamagePlayer(Math.round(42 * falloff), hz.x, hz.y);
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
    for (const hz of this.hazards) {
      if (hz.kind === 'tripwire' && hz.phase === 'active') {
        const seg = pointToSegmentDistance(p.x, p.y, hz.x, hz.y, hz.x2 ?? hz.x, hz.y2 ?? hz.y);
        if (seg.dist <= 58) {
          return 'Press [E] Disarm Tripwire';
        }
      } else if (hz.kind === 'shock_mine' && (hz.phase === 'active' || hz.phase === 'warning')) {
        if (distance(p.x, p.y, hz.x, hz.y) <= 58) {
          return 'Press [E] Disable Shock Mine';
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
      flares: p.flares,
      maxFlares: p.maxFlares,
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
        theme: this.missionConfig.theme,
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
              e.type === 'boss' ||
              (e.flareLitTimer ?? 0) > 0 ||
              distance(p.x, p.y, e.x, e.y) <= 750
          )
          .map((e) => ({
            x: e.x,
            y: e.y,
            type: e.type,
            flareLit: (e.flareLitTimer ?? 0) > 0,
          })),
        flares: this.flares.map((fl) => ({
          x: fl.x,
          y: fl.y,
          radius: fl.lightRadius,
        })),
        objectives: this.objectiveNodes.map((n) => ({
          x: n.x,
          y: n.y,
          kind: n.kind,
          active: n.active,
          completed: n.completed,
          protectActive: n.protectActive,
        })),
        pickups: this.pickups.map((pk) => ({ x: pk.x, y: pk.y, kind: pk.kind })),
        hazards: this.hazards.map((hz) => ({
          x: hz.x,
          y: hz.y,
          x2: hz.x2,
          y2: hz.y2,
          kind: hz.kind,
          phase: hz.phase,
          radius: hz.radius,
        })),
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
      theme: this.missionConfig.theme,
      mapWidth: this.missionConfig.mapWidth,
      mapHeight: this.missionConfig.mapHeight,
      floorZones: this.missionConfig.floorZones,
      obstacles: this.obstacles,
      lights: this.missionConfig.lights,
      decals: this.decals,
      objectiveNodes: this.objectiveNodes,
      hazards: this.hazards,
      pickups: this.pickups,
      enemies: this.enemies,
      dyingEnemies: this.dyingEnemies,
      player: this.player,
      projectiles: this.projectiles,
      grenades: this.grenades,
      flares: this.flares,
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
