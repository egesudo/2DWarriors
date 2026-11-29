export type GameScreenState =
  | 'MAIN_MENU'
  | 'MISSION_SELECT'
  | 'SETTINGS'
  | 'EXIT_STANDBY'
  | 'PLAYING'
  | 'PAUSED'
  | 'MISSION_COMPLETE'
  | 'GAME_OVER';

export type WeaponId = 'rifle' | 'shotgun' | 'pistol' | 'smg';
export type WeaponSlot = 1 | 2 | 3 | 4;

export type MissionId =
  | 'depot_breach'
  | 'radar_blackout'
  | 'iron_extraction'
  | 'convoy_bastion'
  | 'endless_survival';

export type EnemyType = 'rifleman' | 'breacher' | 'heavy' | 'sniper' | 'boss';

export type AIState =
  | 'PATROL'
  | 'ALERTED'
  | 'ENGAGE'
  | 'FLANK'
  | 'TAKE_COVER'
  | 'TELEGRAPH'
  | 'ATTACK_OBJECTIVE';

export type MapTheme =
  | 'industrial'
  | 'desert'
  | 'urban'
  | 'forest'
  | 'proving_ground';

export type ObstacleKind =
  | 'concrete_wall'
  | 'container_olive'
  | 'container_slate'
  | 'sandbag'
  | 'wood_crate'
  | 'fuel_barrel'
  | 'vehicle_wreck'
  | 'rubble'
  | 'machinery'
  | 'desert_rock'
  | 'forest_rock'
  | 'tree'
  | 'fallen_log';

export type PickupKind = 'medkit' | 'ammo' | 'armor' | 'grenade';

export type ObjectiveKind =
  | 'terminal'
  | 'relay'
  | 'demo_charge'
  | 'extraction'
  | 'protect_core';

export type HazardKind =
  | 'steam_vent'
  | 'sand_pit'
  | 'power_line'
  | 'tripwire'
  | 'shock_mine';

export type HazardPhase =
  | 'idle'
  | 'warning'
  | 'active'
  | 'triggered'
  | 'disabled';

export type MissionRank = 'S' | 'A' | 'B' | 'C';

export interface Vec2 {
  x: number;
  y: number;
}

export interface WeaponConfig {
  id: WeaponId;
  slot: WeaponSlot;
  name: string;
  shortName: string;
  fireMode: 'auto' | 'semi';
  damage: number;
  pellets: number;
  fireRateMs: number;
  magSize: number;
  startReserve: number;
  maxReserve: number;
  reloadTimeSec: number;
  projectileSpeed: number;
  hipSpreadRad: number;
  adsSpreadRad: number;
  moveSpreadRad: number;
  sprintSpreadRad: number;
  adsMoveMultiplier: number;
  recoilPerShotRad: number;
  maxRecoilRad: number;
  range: number;
  armorPiercing: number;
  shakeAmount: number;
  muzzleColor: string;
}

export interface WeaponInventorySlot {
  id: WeaponId;
  mag: number;
  reserve: number;
}

export interface EnemyArchetypeConfig {
  type: EnemyType;
  label: string;
  maxHp: number;
  speed: number;
  radius: number;
  engageRange: number;
  preferredMinDist: number;
  preferredMaxDist: number;
  fireCooldownSec: number;
  burstCount: number;
  burstIntervalSec: number;
  damage: number;
  projectileSpeed: number;
  spreadRad: number;
  telegraphSec: number;
  scoreValue: number;
  bodyColor: string;
  helmetColor: string;
  accentColor: string;
}

export interface Obstacle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: ObstacleKind;
  blocksSight: boolean;
  blocksBullets: boolean;
  destructible: boolean;
  hp: number;
  maxHp: number;
  explosive?: boolean;
  variant?: number;
  hitFlash: number;
}

export interface FloorZone {
  x: number;
  y: number;
  w: number;
  h: number;
  kind:
    | 'concrete'
    | 'helipad'
    | 'hazard_lane'
    | 'warehouse'
    | 'road'
    | 'building'
    | 'sand'
    | 'dune'
    | 'dirt_track'
    | 'ruined_floor'
    | 'grass_clearing'
    | 'range_lane';
  label?: string;
}

export interface LightSource {
  x: number;
  y: number;
  radius: number;
  color: string;
}

export interface ObjectiveNode {
  id: string;
  kind: ObjectiveKind;
  x: number;
  y: number;
  radius: number;
  label: string;
  hp: number;
  maxHp: number;
  progress: number;
  active: boolean;
  completed: boolean;
  protectActive?: boolean;
  hitFlash?: number;
}

export interface Pickup {
  id: string;
  kind: PickupKind;
  x: number;
  y: number;
  radius: number;
  amount: number;
  bobPhase: number;
  ttl: number;
}

export interface Hazard {
  id: string;
  kind: HazardKind;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  radius: number;
  phase: HazardPhase;
  timer: number;
  tickTimer: number;
  audioTimer: number;
  cycleOffset: number;
  rearmTimer: number;
}

export type HazardSpec = Omit<Hazard, 'tickTimer' | 'rearmTimer' | 'audioTimer'>;

export interface PlayerEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  stamina: number;
  maxStamina: number;
  sprinting: boolean;
  ads: boolean;
  activeSlot: WeaponSlot;
  weapons: Record<WeaponId, WeaponInventorySlot>;
  grenades: number;
  maxGrenades: number;
  flares: number;
  maxFlares: number;
  flareCooldown: number;
  flareLaunchAnim: number;
  reloading: boolean;
  reloadTimer: number;
  reloadDuration: number;
  lastShotTimeMs: number;
  recoilBloom: number;
  moveSpread: number;
  currentSpread: number;
  visualCrosshairGap: number;
  muzzleFlashTimer: number;
  muzzleFlashWeapon: WeaponId;
  weaponRecoilOffset: number;
  weaponSwitchAnim: number;
  grenadeThrowAnim: number;
  grenadeAiming: boolean;
  grenadeAimTarget: Vec2 | null;
  hitFlash: number;
  invulnTimer: number;
  walkPhase: number;
  hazardSlowTimer: number;
  hazardStunTimer: number;
  hazardDamageCooldown: number;
  shellInsertAnim?: number;
  sprintDustTimer?: number;
}

export interface EnemyEntity {
  id: string;
  type: EnemyType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  hp: number;
  maxHp: number;
  aiState: AIState;
  alerted: boolean;
  lastKnownPlayerPos: Vec2 | null;
  patrolPoints: Vec2[];
  patrolIndex: number;
  stateTimer: number;
  fireCooldown: number;
  burstRemaining: number;
  burstTimer: number;
  telegraphTimer: number;
  strafeDir: 1 | -1;
  hitFlash: number;
  muzzleFlashTimer: number;
  walkPhase: number;
  aimTargetPos: Vec2 | null;
  bossPhase?: number;
  focusObjective?: boolean;
  hazardSlowTimer?: number;
  hazardStunTimer?: number;
  hazardDamageCooldown?: number;
  flareLitTimer?: number;
  weaponRecoil?: number;
  hitStaggerTimer?: number;
}

export interface DyingEnemy {
  type: EnemyType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  knockAngle: number;
  spinRate: number;
  elapsed: number;
  collapseDur: number;
  lingerDur: number;
  fadeDur: number;
  bloodSize: number;
}

export interface Projectile {
  id: string;
  fromPlayer: boolean;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  damage: number;
  armorPiercing: number;
  distanceTraveled: number;
  maxRange: number;
  color: string;
  thickness: number;
  isSniperShot?: boolean;
}

export interface GrenadeEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  airborne: boolean;
  bounced: boolean;
  fuseTimer: number;
  maxFuse: number;
  blastRadius: number;
  damage: number;
  rotation: number;
  targetX: number;
  targetY: number;
  trail: Vec2[];
}

export interface FlareEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  airborne: boolean;
  bounced: boolean;
  burnTimer: number;
  maxBurnTime: number;
  lightRadius: number;
  flickerSeed: number;
  rotation: number;
  sparkTimer: number;
  trail: Vec2[];
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  drag: number;
  kind: 'spark' | 'smoke' | 'debris' | 'ring' | 'flash' | 'blood' | 'casing' | 'fireball';
  casingKind?: 'brass' | 'shotgun_shell';
  depositDrop?: boolean;
  angle?: number;
  spin?: number;
}

export interface Decal {
  x: number;
  y: number;
  angle: number;
  kind: 'casing' | 'scorch' | 'splinter' | 'blood' | 'puddle' | 'mag' | 'chip';
  size: number;
  alpha: number;
  stretch?: number;
  color?: string;
  casingKind?: 'brass' | 'shotgun_shell';
  ttl?: number;
  maxTtl?: number;
  seed?: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface DamageIndicator {
  angleFromPlayer: number;
  life: number;
  maxLife: number;
}

export type MissionDifficulty =
  | 'Standard'
  | 'Elevated'
  | 'High'
  | 'Intense'
  | 'Escalating';

export interface MissionConfig {
  id: MissionId;
  code: string;
  title: string;
  subtitle: string;
  theme: MapTheme;
  difficulty: MissionDifficulty;
  objectiveSummary: string;
  previewImage: string;
  briefing: string;
  isEndless: boolean;
  parTimeSec: number;
  mapWidth: number;
  mapHeight: number;
  playerSpawn: Vec2;
  floorZones: FloorZone[];
  obstacles: Omit<Obstacle, 'hitFlash'>[];
  lights: LightSource[];
  spawnPoints: Vec2[];
  objectiveNodes: Omit<ObjectiveNode, 'progress'>[];
  hazards: HazardSpec[];
  initialEnemies: { type: EnemyType; x: number; y: number; patrol?: Vec2[]; focusObjective?: boolean }[];
}

export interface HudSnapshot {
  missionId: MissionId;
  missionTitle: string;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  stamina: number;
  maxStamina: number;
  sprinting: boolean;
  ads: boolean;
  activeSlot: WeaponSlot;
  activeWeaponName: string;
  activeWeaponShort: string;
  mag: number;
  magSize: number;
  reserve: number;
  weapons: {
    slot: WeaponSlot;
    id: WeaponId;
    shortName: string;
    mag: number;
    reserve: number;
  }[];
  grenades: number;
  maxGrenades: number;
  flares: number;
  maxFlares: number;
  reloading: boolean;
  reloadProgress: number;
  objectiveTitle: string;
  objectiveDetail: string;
  protectTarget: {
    label: string;
    hp: number;
    maxHp: number;
  } | null;
  bossInfo: {
    label: string;
    hp: number;
    maxHp: number;
  } | null;
  remainingEnemies: number;
  wave: number;
  isEndless: boolean;
  score: number;
  combo: number;
  comboTimerRatio: number;
  elapsedSec: number;
  kills: number;
  interactPrompt: string | null;
  miniMap: MiniMapData;
}

export type CombatNotificationKind = 'kill' | 'multikill' | 'wave' | 'mission';

export interface CombatNotification {
  id: string;
  kind: CombatNotificationKind;
  title: string;
  subtitle?: string;
}

export interface MiniMapData {
  theme: MapTheme;
  mapWidth: number;
  mapHeight: number;
  radarRadius: number;
  player: { x: number; y: number; angle: number };
  cameraView: { x: number; y: number; width: number; height: number };
  floorZones: { x: number; y: number; w: number; h: number; kind: FloorZone['kind'] }[];
  obstacles: { x: number; y: number; w: number; h: number; kind: ObstacleKind }[];
  enemies: { x: number; y: number; type: EnemyType; flareLit?: boolean }[];
  flares: { x: number; y: number; radius: number }[];
  objectives: {
    x: number;
    y: number;
    kind: ObjectiveKind;
    active: boolean;
    completed: boolean;
    protectActive?: boolean;
  }[];
  pickups: { x: number; y: number; kind: PickupKind }[];
  hazards: {
    x: number;
    y: number;
    x2?: number;
    y2?: number;
    kind: HazardKind;
    phase: HazardPhase;
    radius: number;
  }[];
}

export interface MissionSummary {
  missionId: MissionId;
  missionTitle: string;
  victory: boolean;
  failReason?: string;
  score: number;
  kills: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  elapsedSec: number;
  waveReached: number;
  rank: MissionRank;
  isNewBest: boolean;
  unlockedNextMission: MissionId | null;
}

export type CrosshairColor = 'amber' | 'emerald' | 'white';

export interface GameSettings {
  masterVolume: number;
  sfxVolume: number;
  muted: boolean;
  screenShake: boolean;
  showDamageNumbers: boolean;
  reducedParticles: boolean;
  showMiniMapByDefault: boolean;
  cameraLookAhead: 'standard' | 'compact';
  autoReload: boolean;
  crosshairColor: CrosshairColor;
}

export interface MissionRecord {
  completed: boolean;
  bestScore: number;
  bestRank: MissionRank | null;
  bestTimeSec: number | null;
  bestWave?: number;
}

export interface PlayerProfile {
  unlockedMissions: MissionId[];
  records: Record<MissionId, MissionRecord>;
}
