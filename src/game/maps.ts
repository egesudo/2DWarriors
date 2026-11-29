import {
  EnemyType,
  FloorZone,
  HazardKind,
  HazardPhase,
  HazardSpec,
  LightSource,
  MapTheme,
  ObjectiveNode,
  Obstacle,
  ObstacleKind,
  Vec2,
} from './types';

export interface MapBlueprint {
  theme: MapTheme;
  mapWidth: number;
  mapHeight: number;
  playerSpawn: Vec2;
  floorZones: FloorZone[];
  obstacles: Omit<Obstacle, 'hitFlash'>[];
  lights: LightSource[];
  spawnPoints: Vec2[];
  objectiveNodes: Omit<ObjectiveNode, 'progress'>[];
  hazards: HazardSpec[];
  initialEnemies: {
    type: EnemyType;
    x: number;
    y: number;
    patrol?: Vec2[];
    focusObjective?: boolean;
  }[];
}

function hazard(
  id: string,
  kind: HazardKind,
  x: number,
  y: number,
  radius: number,
  cycleOffset = 0,
  x2?: number,
  y2?: number
): HazardSpec {
  const initialPhase: HazardPhase =
    kind === 'steam_vent' || kind === 'power_line' ? 'idle' : 'active';
  return {
    id,
    kind,
    x,
    y,
    x2,
    y2,
    radius,
    phase: initialPhase,
    timer: cycleOffset,
    cycleOffset,
  };
}

type ObstacleSpec = Omit<Obstacle, 'hitFlash'>;

function solid(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: ObstacleKind,
  variant = 0
): ObstacleSpec {
  const lowCover =
    kind === 'sandbag' ||
    kind === 'fallen_log' ||
    kind === 'rubble' ||
    kind === 'vehicle_wreck';
  return {
    id,
    x,
    y,
    w,
    h,
    kind,
    blocksSight: !lowCover,
    blocksBullets: true,
    destructible: false,
    hp: 999,
    maxHp: 999,
    variant,
  };
}

function crate(id: string, x: number, y: number, size = 52, hp = 68): ObstacleSpec {
  return {
    id,
    x,
    y,
    w: size,
    h: size,
    kind: 'wood_crate',
    blocksSight: false,
    blocksBullets: true,
    destructible: true,
    hp,
    maxHp: hp,
  };
}

function barrel(id: string, x: number, y: number): ObstacleSpec {
  return {
    id,
    x,
    y,
    w: 38,
    h: 38,
    kind: 'fuel_barrel',
    blocksSight: false,
    blocksBullets: true,
    destructible: true,
    hp: 45,
    maxHp: 45,
    explosive: true,
  };
}

function tree(id: string, cx: number, cy: number, trunk = 38, variant = 0): ObstacleSpec {
  return {
    id,
    x: cx - trunk * 0.5,
    y: cy - trunk * 0.5,
    w: trunk,
    h: trunk,
    kind: 'tree',
    blocksSight: true,
    blocksBullets: true,
    destructible: false,
    hp: 999,
    maxHp: 999,
    variant,
  };
}

// ---------------------------------------------------------------------------
// 1. INDUSTRIAL ZONE — Depot Breach (Sector 01)
// Factories, freight bays, shipping containers, machinery & loading docks
// ---------------------------------------------------------------------------
export const INDUSTRIAL_MAP: MapBlueprint = {
  theme: 'industrial',
  mapWidth: 1900,
  mapHeight: 1350,
  playerSpawn: { x: 150, y: 675 },
  floorZones: [
    { x: 0, y: 595, w: 1900, h: 160, kind: 'road', label: 'FREIGHT CORRIDOR' },
    { x: 55, y: 495, w: 260, h: 360, kind: 'concrete', label: 'WEST GATE' },
    { x: 410, y: 120, w: 460, h: 380, kind: 'building', label: 'FOUNDRY NORTH' },
    { x: 410, y: 850, w: 460, h: 380, kind: 'building', label: 'ASSEMBLY SOUTH' },
    { x: 930, y: 180, w: 420, h: 990, kind: 'warehouse', label: 'CONTAINER YARD' },
    { x: 1410, y: 170, w: 380, h: 1010, kind: 'hazard_lane', label: 'UPLINK DOCK' },
  ],
  obstacles: [
    // West entry sandbags & shipping containers
    solid('ind_s1', 325, 595, 32, 160, 'sandbag'),
    solid('ind_c1', 410, 260, 175, 68, 'container_olive', 0),
    solid('ind_c2', 410, 1020, 175, 68, 'container_slate', 1),
    // Foundry & Assembly industrial machinery blocks
    solid('ind_m1', 640, 210, 130, 82, 'machinery', 0),
    solid('ind_m2', 640, 1055, 130, 82, 'machinery', 1),
    solid('ind_r1', 515, 435, 90, 42, 'rubble', 0),
    solid('ind_r2', 515, 875, 90, 42, 'rubble', 1),
    // Central freight bay walls & stacked containers
    solid('ind_c3', 775, 440, 74, 175, 'container_slate', 0),
    solid('ind_c4', 775, 735, 74, 175, 'container_olive', 1),
    solid('ind_s2', 955, 605, 34, 140, 'sandbag'),
    solid('ind_w1', 1095, 160, 44, 240, 'concrete_wall'),
    solid('ind_w2', 1095, 950, 44, 240, 'concrete_wall'),
    solid('ind_m3', 1205, 585, 145, 180, 'machinery', 2),
    // East Uplink Dock fortifications
    solid('ind_c5', 1425, 420, 145, 56, 'container_olive', 2),
    solid('ind_c6', 1425, 875, 145, 56, 'container_slate', 0),
    solid('ind_s3', 1595, 420, 110, 32, 'sandbag'),
    solid('ind_s4', 1595, 900, 110, 32, 'sandbag'),
    // Destructible supply crates & explosive barrels
    crate('ind_cr1', 555, 545),
    crate('ind_cr2', 555, 750),
    crate('ind_cr3', 985, 330),
    crate('ind_cr4', 985, 965),
    crate('ind_cr5', 1435, 650),
    barrel('ind_fb1', 670, 655),
    barrel('ind_fb2', 1155, 445),
    barrel('ind_fb3', 1155, 865),
    barrel('ind_fb4', 1645, 655),
  ],
  lights: [
    { x: 200, y: 675, radius: 280, color: 'rgba(245, 158, 11, 0.14)' },
    { x: 650, y: 310, radius: 310, color: 'rgba(245, 158, 11, 0.12)' },
    { x: 650, y: 1040, radius: 310, color: 'rgba(245, 158, 11, 0.12)' },
    { x: 1580, y: 310, radius: 300, color: 'rgba(16, 185, 129, 0.13)' },
    { x: 1580, y: 1040, radius: 300, color: 'rgba(16, 185, 129, 0.13)' },
  ],
  spawnPoints: [
    { x: 1785, y: 130 },
    { x: 1785, y: 1220 },
    { x: 960, y: 105 },
    { x: 960, y: 1245 },
  ],
  objectiveNodes: [
    {
      id: 'term_north',
      kind: 'terminal',
      x: 1620,
      y: 280,
      radius: 30,
      label: 'North Uplink Relay',
      hp: 280,
      maxHp: 280,
      active: false,
      completed: false,
    },
    {
      id: 'term_south',
      kind: 'terminal',
      x: 1620,
      y: 1070,
      radius: 30,
      label: 'South Supply Terminal',
      hp: 100,
      maxHp: 100,
      active: false,
      completed: false,
    },
  ],
  hazards: [
    hazard('ind_hz1', 'steam_vent', 475, 675, 62, 0.2),
    hazard('ind_hz2', 'steam_vent', 700, 395, 58, 1.8),
    hazard('ind_hz3', 'steam_vent', 700, 955, 58, 3.1),
    hazard('ind_hz4', 'steam_vent', 1275, 430, 62, 0.9),
    hazard('ind_hz5', 'steam_vent', 1275, 920, 62, 2.5),
  ],
  initialEnemies: [
    { type: 'rifleman', x: 520, y: 378, patrol: [{ x: 520, y: 378 }, { x: 680, y: 378 }] },
    { type: 'rifleman', x: 520, y: 970, patrol: [{ x: 520, y: 970 }, { x: 680, y: 970 }] },
    { type: 'breacher', x: 900, y: 675 },
    { type: 'rifleman', x: 1020, y: 470 },
    { type: 'rifleman', x: 1020, y: 880 },
    { type: 'breacher', x: 1475, y: 320 },
    { type: 'rifleman', x: 1510, y: 675 },
    { type: 'breacher', x: 1475, y: 1020 },
    { type: 'heavy', x: 1735, y: 675 },
  ],
};

// ---------------------------------------------------------------------------
// 2. DESERT CONFLICT — Radar Blackout (Sector 02)
// Sand dunes, sandstone canyons, fortified military outposts & open sniper lanes
// ---------------------------------------------------------------------------
export const DESERT_MAP: MapBlueprint = {
  theme: 'desert',
  mapWidth: 2100,
  mapHeight: 1450,
  playerSpawn: { x: 185, y: 1245 },
  floorZones: [
    { x: 0, y: 660, w: 2100, h: 135, kind: 'dirt_track', label: 'SUPPLY TRACK' },
    { x: 1000, y: 0, w: 140, h: 1450, kind: 'dirt_track' },
    { x: 75, y: 1095, w: 260, h: 270, kind: 'concrete', label: 'DROP PAD' },
    { x: 260, y: 200, w: 540, h: 290, kind: 'dune', label: 'WEST DUNES' },
    { x: 860, y: 890, w: 540, h: 310, kind: 'dune', label: 'SOUTHERN RIDGE' },
    { x: 900, y: 520, w: 340, h: 360, kind: 'concrete', label: 'FORWARD OUTPOST' },
    { x: 1620, y: 160, w: 360, h: 390, kind: 'building', label: 'NORTH RADAR BUNKER' },
    { x: 1620, y: 950, w: 360, h: 390, kind: 'building', label: 'SOUTH COMMS BASE' },
  ],
  obstacles: [
    // Natural sandstone canyon rock outcrops
    solid('des_rk1', 420, 920, 140, 95, 'desert_rock', 0),
    solid('des_rk2', 310, 520, 120, 105, 'desert_rock', 1),
    solid('des_rk3', 710, 310, 125, 110, 'desert_rock', 2),
    solid('des_rk4', 735, 1020, 145, 95, 'desert_rock', 0),
    solid('des_rk5', 1355, 290, 130, 110, 'desert_rock', 1),
    solid('des_rk6', 1355, 1030, 135, 105, 'desert_rock', 2),
    // Central Forward Operating Base walls & sandbag trenches
    solid('des_w1', 915, 515, 110, 36, 'concrete_wall'),
    solid('des_w2', 1115, 515, 110, 36, 'concrete_wall'),
    solid('des_w3', 915, 865, 110, 36, 'concrete_wall'),
    solid('des_w4', 1115, 865, 110, 36, 'concrete_wall'),
    solid('des_s1', 590, 660, 34, 140, 'sandbag'),
    solid('des_s2', 1005, 360, 140, 32, 'sandbag'),
    solid('des_s3', 1005, 1075, 140, 32, 'sandbag'),
    solid('des_s4', 1480, 660, 34, 140, 'sandbag'),
    // Outpost military containers & radar bunkers
    solid('des_c1', 435, 385, 165, 56, 'container_olive', 0),
    solid('des_c2', 1015, 650, 120, 105, 'machinery', 0),
    solid('des_c3', 1575, 420, 60, 175, 'container_slate', 1),
    solid('des_c4', 1575, 860, 60, 175, 'container_olive', 2),
    solid('des_w5', 1650, 160, 220, 34, 'concrete_wall'),
    solid('des_w6', 1650, 1310, 220, 34, 'concrete_wall'),
    // Supply crates & explosive fuel drums
    crate('des_cr1', 515, 765),
    crate('des_cr2', 1275, 520),
    crate('des_cr3', 1275, 885),
    crate('des_cr4', 1730, 680),
    barrel('des_fb1', 610, 345),
    barrel('des_fb2', 1225, 695),
    barrel('des_fb3', 1665, 380),
    barrel('des_fb4', 1665, 1070),
  ],
  lights: [
    { x: 210, y: 1220, radius: 270, color: 'rgba(245, 158, 11, 0.14)' },
    { x: 500, y: 240, radius: 310, color: 'rgba(239, 68, 68, 0.12)' },
    { x: 1810, y: 270, radius: 320, color: 'rgba(239, 68, 68, 0.12)' },
    { x: 1810, y: 1200, radius: 320, color: 'rgba(239, 68, 68, 0.12)' },
  ],
  spawnPoints: [
    { x: 1965, y: 140 },
    { x: 1965, y: 1310 },
    { x: 140, y: 140 },
    { x: 1070, y: 110 },
  ],
  objectiveNodes: [
    {
      id: 'relay_nw',
      kind: 'relay',
      x: 500,
      y: 240,
      radius: 34,
      label: 'West Dune Relay',
      hp: 220,
      maxHp: 220,
      active: true,
      completed: false,
    },
    {
      id: 'relay_ne',
      kind: 'relay',
      x: 1810,
      y: 270,
      radius: 34,
      label: 'North Bunker Relay',
      hp: 240,
      maxHp: 240,
      active: true,
      completed: false,
    },
    {
      id: 'relay_se',
      kind: 'relay',
      x: 1810,
      y: 1200,
      radius: 34,
      label: 'South Comms Relay',
      hp: 240,
      maxHp: 240,
      active: true,
      completed: false,
    },
  ],
  hazards: [
    hazard('des_hz1', 'sand_pit', 540, 505, 82),
    hazard('des_hz2', 'sand_pit', 765, 725, 78),
    hazard('des_hz3', 'sand_pit', 1325, 725, 82),
    hazard('des_hz4', 'sand_pit', 1485, 470, 80),
    hazard('des_hz5', 'sand_pit', 1485, 975, 80),
  ],
  initialEnemies: [
    { type: 'rifleman', x: 580, y: 840 },
    { type: 'breacher', x: 640, y: 500 },
    { type: 'sniper', x: 650, y: 220 },
    { type: 'rifleman', x: 1070, y: 460 },
    { type: 'breacher', x: 1070, y: 960 },
    { type: 'sniper', x: 1700, y: 310 },
    { type: 'heavy', x: 1815, y: 725 },
    { type: 'rifleman', x: 1745, y: 1135 },
    { type: 'sniper', x: 1920, y: 1215 },
  ],
};

// ---------------------------------------------------------------------------
// 3. URBAN WARFARE — Iron Extraction (Sector 03)
// Ruined city streets, destroyed buildings, abandoned vehicles, rubble & helipad
// ---------------------------------------------------------------------------
export const URBAN_MAP: MapBlueprint = {
  theme: 'urban',
  mapWidth: 2100,
  mapHeight: 1550,
  playerSpawn: { x: 1050, y: 1410 },
  floorZones: [
    { x: 950, y: 310, w: 200, h: 1240, kind: 'road', label: 'CENTRAL AVENUE' },
    { x: 140, y: 685, w: 1820, h: 150, kind: 'road', label: 'CROSS STREET' },
    { x: 870, y: 1280, w: 360, h: 215, kind: 'concrete', label: 'SOUTH PLAZA' },
    { x: 200, y: 350, w: 620, h: 300, kind: 'ruined_floor', label: 'WEST APARTMENTS' },
    { x: 1280, y: 350, w: 620, h: 300, kind: 'ruined_floor', label: 'EAST MUNICIPAL' },
    { x: 200, y: 875, w: 620, h: 340, kind: 'ruined_floor', label: 'SOUTH COMMERCIAL' },
    { x: 1280, y: 875, w: 620, h: 340, kind: 'ruined_floor', label: 'TRANSIT BLOCK' },
    { x: 865, y: 75, w: 370, h: 255, kind: 'helipad', label: 'EXTRACTION PLAZA' },
  ],
  obstacles: [
    // Destroyed building walls (breached entryways on multiple sides)
    solid('urb_w1', 420, 350, 280, 36, 'concrete_wall'),
    solid('urb_w2', 420, 350, 36, 200, 'concrete_wall'),
    solid('urb_w3', 1400, 350, 280, 36, 'concrete_wall'),
    solid('urb_w4', 1644, 350, 36, 200, 'concrete_wall'),
    solid('urb_w5', 420, 960, 36, 240, 'concrete_wall'),
    solid('urb_w6', 420, 1164, 270, 36, 'concrete_wall'),
    solid('urb_w7', 1644, 960, 36, 240, 'concrete_wall'),
    solid('urb_w8', 1410, 1164, 270, 36, 'concrete_wall'),
    // Central checkpoint monument & ruined barricade
    solid('urb_mid', 970, 700, 160, 125, 'concrete_wall'),
    // Abandoned burned-out vehicles blocking street lanes
    solid('urb_v1', 835, 1020, 92, 46, 'vehicle_wreck', 0),
    solid('urb_v2', 1175, 1020, 92, 46, 'vehicle_wreck', 1),
    solid('urb_v3', 680, 735, 48, 92, 'vehicle_wreck', 2),
    solid('urb_v4', 1375, 735, 48, 92, 'vehicle_wreck', 0),
    solid('urb_v5', 790, 445, 92, 46, 'vehicle_wreck', 1),
    solid('urb_v6', 1220, 445, 92, 46, 'vehicle_wreck', 2),
    // Rubble piles & street sandbag barricades
    solid('urb_rb1', 595, 550, 105, 48, 'rubble', 0),
    solid('urb_rb2', 1400, 550, 105, 48, 'rubble', 1),
    solid('urb_rb3', 595, 925, 105, 48, 'rubble', 1),
    solid('urb_rb4', 1400, 925, 105, 48, 'rubble', 0),
    solid('urb_s1', 970, 1195, 160, 32, 'sandbag'),
    solid('urb_s2', 970, 390, 160, 32, 'sandbag'),
    // Urban supply crates & fuel hazards
    crate('urb_cr1', 520, 880),
    crate('urb_cr2', 1520, 880),
    crate('urb_cr3', 520, 450),
    crate('urb_cr4', 1520, 450),
    barrel('urb_fb1', 395, 745),
    barrel('urb_fb2', 1670, 745),
    barrel('urb_fb3', 1030, 550),
    barrel('urb_fb4', 1030, 960),
  ],
  lights: [
    { x: 1050, y: 1380, radius: 290, color: 'rgba(245, 158, 11, 0.14)' },
    { x: 310, y: 760, radius: 310, color: 'rgba(245, 158, 11, 0.13)' },
    { x: 1790, y: 760, radius: 310, color: 'rgba(245, 158, 11, 0.13)' },
    { x: 1050, y: 200, radius: 340, color: 'rgba(16, 185, 129, 0.16)' },
  ],
  spawnPoints: [
    { x: 155, y: 170 },
    { x: 1945, y: 170 },
    { x: 155, y: 1370 },
    { x: 1945, y: 1370 },
  ],
  objectiveNodes: [
    {
      id: 'demo_west',
      kind: 'demo_charge',
      x: 310,
      y: 760,
      radius: 32,
      label: 'West Munitions Vault',
      hp: 100,
      maxHp: 100,
      active: true,
      completed: false,
    },
    {
      id: 'demo_east',
      kind: 'demo_charge',
      x: 1790,
      y: 760,
      radius: 32,
      label: 'East Garrison Depot',
      hp: 100,
      maxHp: 100,
      active: true,
      completed: false,
    },
    {
      id: 'extract_pad',
      kind: 'extraction',
      x: 1050,
      y: 200,
      radius: 78,
      label: 'Extraction Helipad',
      hp: 100,
      maxHp: 100,
      active: false,
      completed: false,
    },
  ],
  hazards: [
    hazard('urb_hz1', 'power_line', 775, 755, 56, 0.0, 870, 795),
    hazard('urb_hz2', 'power_line', 1230, 755, 56, 2.2, 1325, 795),
    hazard('urb_hz3', 'power_line', 970, 895, 54, 1.1, 1130, 895),
    hazard('urb_hz4', 'power_line', 685, 610, 52, 3.0, 765, 650),
    hazard('urb_hz5', 'power_line', 1335, 610, 52, 1.6, 1415, 650),
  ],
  initialEnemies: [
    { type: 'rifleman', x: 740, y: 920 },
    { type: 'rifleman', x: 1320, y: 930 },
    { type: 'breacher', x: 1050, y: 1055 },
    { type: 'heavy', x: 375, y: 690 },
    { type: 'sniper', x: 615, y: 485 },
    { type: 'heavy', x: 1725, y: 690 },
    { type: 'sniper', x: 1475, y: 485 },
    { type: 'breacher', x: 915, y: 530 },
    { type: 'breacher', x: 1185, y: 530 },
  ],
};

// ---------------------------------------------------------------------------
// 4. FOREST AMBUSH — Convoy Bastion (Sector 04)
// Dense pine/oak woods, mossy boulders, fallen logs, winding trail & convoy clearing
// ---------------------------------------------------------------------------
export const FOREST_MAP: MapBlueprint = {
  theme: 'forest',
  mapWidth: 1900,
  mapHeight: 1450,
  playerSpawn: { x: 950, y: 815 },
  floorZones: [
    { x: 0, y: 650, w: 1900, h: 150, kind: 'dirt_track', label: 'WOODLAND TRAIL' },
    { x: 875, y: 0, w: 150, h: 1450, kind: 'dirt_track' },
    { x: 635, y: 465, w: 630, h: 520, kind: 'grass_clearing', label: 'AMBUSH CLEARING' },
    { x: 790, y: 605, w: 320, h: 240, kind: 'concrete', label: 'CORE PAD' },
    { x: 165, y: 185, w: 340, h: 300, kind: 'grass_clearing', label: 'NW GROVE' },
    { x: 1395, y: 965, w: 340, h: 300, kind: 'grass_clearing', label: 'SE GROVE' },
  ],
  obstacles: [
    // Sandbag defensive ring around central Generator Core (950, 725) with wide corner entryways
    solid('for_s1', 880, 540, 140, 32, 'sandbag'),
    solid('for_s2', 880, 880, 140, 32, 'sandbag'),
    solid('for_s3', 725, 665, 32, 120, 'sandbag'),
    solid('for_s4', 1143, 665, 32, 120, 'sandbag'),
    // Ambushed convoy truck wrecks along the dirt trail
    solid('for_v1', 425, 675, 102, 48, 'vehicle_wreck', 0),
    solid('for_v2', 1375, 725, 102, 48, 'vehicle_wreck', 1),
    // Fallen timber logs providing tactical low cover
    solid('for_l1', 595, 515, 120, 32, 'fallen_log', 0),
    solid('for_l2', 1185, 515, 120, 32, 'fallen_log', 1),
    solid('for_l3', 595, 905, 120, 32, 'fallen_log', 1),
    solid('for_l4', 1185, 905, 120, 32, 'fallen_log', 0),
    // Mossy woodland boulders
    solid('for_rk1', 445, 385, 95, 85, 'forest_rock', 0),
    solid('for_rk2', 1360, 385, 95, 85, 'forest_rock', 1),
    solid('for_rk3', 445, 985, 95, 85, 'forest_rock', 1),
    solid('for_rk4', 1360, 985, 95, 85, 'forest_rock', 0),
    // Dense perimeter & flanking tree clusters (tight trunk hitbox + leafy canopy)
    tree('for_t1', 240, 260, 40, 0),
    tree('for_t2', 350, 195, 38, 1),
    tree('for_t3', 625, 240, 42, 2),
    tree('for_t4', 735, 325, 38, 0),
    tree('for_t5', 1165, 325, 38, 1),
    tree('for_t6', 1275, 240, 42, 2),
    tree('for_t7', 1550, 210, 38, 0),
    tree('for_t8', 1660, 315, 42, 1),
    tree('for_t9', 235, 520, 40, 2),
    tree('for_t10', 1665, 530, 40, 0),
    tree('for_t11', 235, 930, 40, 1),
    tree('for_t12', 1665, 930, 40, 2),
    tree('for_t13', 260, 1180, 42, 0),
    tree('for_t14', 380, 1255, 38, 1),
    tree('for_t15', 630, 1190, 40, 2),
    tree('for_t16', 745, 1120, 38, 0),
    tree('for_t17', 1155, 1120, 38, 1),
    tree('for_t18', 1270, 1190, 40, 2),
    tree('for_t19', 1545, 1215, 42, 0),
    tree('for_t20', 1660, 1140, 38, 1),
    // Field supply crates & fuel drums
    crate('for_cr1', 535, 580),
    crate('for_cr2', 1315, 580),
    crate('for_cr3', 535, 815),
    crate('for_cr4', 1315, 815),
    barrel('for_fb1', 355, 725),
    barrel('for_fb2', 1510, 725),
    barrel('for_fb3', 950, 330),
    barrel('for_fb4', 950, 1085),
  ],
  lights: [
    { x: 950, y: 725, radius: 370, color: 'rgba(16, 185, 129, 0.14)' },
    { x: 475, y: 700, radius: 240, color: 'rgba(245, 158, 11, 0.11)' },
    { x: 1425, y: 740, radius: 240, color: 'rgba(245, 158, 11, 0.11)' },
  ],
  spawnPoints: [
    { x: 115, y: 725 },
    { x: 1785, y: 725 },
    { x: 950, y: 110 },
    { x: 950, y: 1340 },
    { x: 130, y: 140 },
    { x: 1770, y: 1310 },
  ],
  objectiveNodes: [
    {
      id: 'supply_core',
      kind: 'protect_core',
      x: 950,
      y: 725,
      radius: 36,
      label: 'Supply Generator Core',
      hp: 400,
      maxHp: 400,
      active: true,
      completed: false,
      protectActive: true,
    },
  ],
  hazards: [
    hazard('for_hz1', 'tripwire', 295, 655, 135, 0, 295, 795),
    hazard('for_hz2', 'tripwire', 1605, 655, 135, 0, 1605, 795),
    hazard('for_hz3', 'tripwire', 885, 420, 135, 0, 1015, 420),
    hazard('for_hz4', 'tripwire', 885, 1025, 135, 0, 1015, 1025),
    hazard('for_hz5', 'tripwire', 555, 470, 130, 0, 655, 415),
    hazard('for_hz6', 'tripwire', 1245, 1035, 130, 0, 1345, 980),
  ],
  initialEnemies: [],
};

// ---------------------------------------------------------------------------
// 5. MILITARY PROVING GROUND — Killbox Survival (Endless Mode)
// Mixed pillbox bunkers, range lanes, balanced cover & 6-point wave spawns
// ---------------------------------------------------------------------------
export const PROVING_GROUND_MAP: MapBlueprint = {
  theme: 'proving_ground',
  mapWidth: 1850,
  mapHeight: 1450,
  playerSpawn: { x: 925, y: 725 },
  floorZones: [
    { x: 0, y: 655, w: 1850, h: 140, kind: 'road', label: 'MAIN RANGE AXIS' },
    { x: 340, y: 240, w: 1170, h: 970, kind: 'concrete', label: 'PROVING APRON' },
    { x: 420, y: 290, w: 320, h: 250, kind: 'range_lane', label: 'ALPHA LANE' },
    { x: 1110, y: 290, w: 320, h: 250, kind: 'range_lane', label: 'BRAVO LANE' },
    { x: 420, y: 910, w: 320, h: 250, kind: 'range_lane', label: 'CHARLIE LANE' },
    { x: 1110, y: 910, w: 320, h: 250, kind: 'range_lane', label: 'DELTA LANE' },
    { x: 785, y: 585, w: 280, h: 280, kind: 'hazard_lane', label: 'SUPPLY DROP PAD' },
  ],
  obstacles: [
    // Four angled pillbox concrete bunkers surrounding the central arena
    solid('pg_b1', 425, 345, 165, 42, 'concrete_wall'),
    solid('pg_b2', 1260, 345, 165, 42, 'concrete_wall'),
    solid('pg_b3', 425, 1063, 165, 42, 'concrete_wall'),
    solid('pg_b4', 1260, 1063, 165, 42, 'concrete_wall'),
    // East & West heavy pillbox shields (wide flanking corridors)
    solid('pg_w1', 560, 645, 44, 160, 'concrete_wall'),
    solid('pg_w2', 1246, 645, 44, 160, 'concrete_wall'),
    // North & South fortified sandbag firing berms
    solid('pg_s1', 855, 420, 140, 32, 'sandbag'),
    solid('pg_s2', 855, 998, 140, 32, 'sandbag'),
    // Proving ground containers & target machinery
    solid('pg_c1', 355, 650, 56, 150, 'container_olive', 0),
    solid('pg_c2', 1439, 650, 56, 150, 'container_slate', 1),
    solid('pg_m1', 875, 225, 100, 66, 'machinery', 0),
    solid('pg_m2', 875, 1159, 100, 66, 'machinery', 1),
    // Ballistic rubble berms on diagonals
    solid('pg_r1', 675, 515, 76, 36, 'rubble', 0),
    solid('pg_r2', 1099, 515, 76, 36, 'rubble', 1),
    solid('pg_r3', 675, 899, 76, 36, 'rubble', 1),
    solid('pg_r4', 1099, 899, 76, 36, 'rubble', 0),
    // Supply crates & tactical trap barrels
    crate('pg_cr1', 735, 365),
    crate('pg_cr2', 1063, 365),
    crate('pg_cr3', 735, 1033),
    crate('pg_cr4', 1063, 1033),
    barrel('pg_fb1', 495, 705),
    barrel('pg_fb2', 1317, 705),
    barrel('pg_fb3', 906, 340),
    barrel('pg_fb4', 906, 1072),
  ],
  lights: [
    { x: 925, y: 725, radius: 400, color: 'rgba(245, 158, 11, 0.14)' },
    { x: 510, y: 390, radius: 290, color: 'rgba(148, 163, 184, 0.11)' },
    { x: 1340, y: 390, radius: 290, color: 'rgba(148, 163, 184, 0.11)' },
    { x: 510, y: 1060, radius: 290, color: 'rgba(148, 163, 184, 0.11)' },
    { x: 1340, y: 1060, radius: 290, color: 'rgba(148, 163, 184, 0.11)' },
  ],
  spawnPoints: [
    { x: 120, y: 145 },
    { x: 1730, y: 145 },
    { x: 120, y: 1305 },
    { x: 1730, y: 1305 },
    { x: 925, y: 105 },
    { x: 925, y: 1345 },
  ],
  objectiveNodes: [],
  hazards: [
    hazard('pg_hz1', 'shock_mine', 580, 465, 120),
    hazard('pg_hz2', 'shock_mine', 1270, 465, 120),
    hazard('pg_hz3', 'shock_mine', 580, 985, 120),
    hazard('pg_hz4', 'shock_mine', 1270, 985, 120),
    hazard('pg_hz5', 'shock_mine', 685, 725, 115),
    hazard('pg_hz6', 'shock_mine', 1165, 725, 115),
  ],
  initialEnemies: [],
};
