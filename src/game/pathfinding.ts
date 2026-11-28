import { clamp, normalize } from './collision';
import { Obstacle, Vec2 } from './types';

export class NavGrid {
  public readonly cellSize = 52;
  public readonly cols: number;
  public readonly rows: number;
  private blocked: Uint8Array;
  private distMap: Int16Array;
  private queue: Int32Array;

  constructor(mapWidth: number, mapHeight: number, obstacles: Obstacle[]) {
    this.cols = Math.ceil(mapWidth / this.cellSize);
    this.rows = Math.ceil(mapHeight / this.cellSize);
    const total = this.cols * this.rows;
    this.blocked = new Uint8Array(total);
    this.distMap = new Int16Array(total);
    this.queue = new Int32Array(total);
    this.rebuildObstacles(obstacles);
  }

  public rebuildObstacles(obstacles: Obstacle[]): void {
    this.blocked.fill(0);
    const pad = 14;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (obs.hp <= 0 || obs.destructible) continue;
      const minC = clamp(Math.floor((obs.x - pad) / this.cellSize), 0, this.cols - 1);
      const maxC = clamp(Math.floor((obs.x + obs.w + pad) / this.cellSize), 0, this.cols - 1);
      const minR = clamp(Math.floor((obs.y - pad) / this.cellSize), 0, this.rows - 1);
      const maxR = clamp(Math.floor((obs.y + obs.h + pad) / this.cellSize), 0, this.rows - 1);
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          this.blocked[r * this.cols + c] = 1;
        }
      }
    }
  }

  public buildFlowField(targetX: number, targetY: number): Int16Array {
    const field = new Int16Array(this.cols * this.rows);
    field.fill(-1);

    let startC = clamp(Math.floor(targetX / this.cellSize), 0, this.cols - 1);
    let startR = clamp(Math.floor(targetY / this.cellSize), 0, this.rows - 1);

    if (this.blocked[startR * this.cols + startC] === 1) {
      // Nudge to nearest unblocked neighbor
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dc, dr] of dirs) {
        const nc = clamp(startC + dc, 0, this.cols - 1);
        const nr = clamp(startR + dr, 0, this.rows - 1);
        if (this.blocked[nr * this.cols + nc] === 0) {
          startC = nc;
          startR = nr;
          break;
        }
      }
    }

    const startIdx = startR * this.cols + startC;
    field[startIdx] = 0;
    let head = 0;
    let tail = 0;
    this.queue[tail++] = startIdx;

    const neighbors = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    while (head < tail) {
      const idx = this.queue[head++];
      const r = Math.floor(idx / this.cols);
      const c = idx % this.cols;
      const nextDist = field[idx] + 1;

      for (let k = 0; k < 4; k++) {
        const nc = c + neighbors[k][0];
        const nr = r + neighbors[k][1];
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
        const nIdx = nr * this.cols + nc;
        if (this.blocked[nIdx] === 1 || field[nIdx] !== -1) continue;
        field[nIdx] = nextDist;
        this.queue[tail++] = nIdx;
      }
    }

    this.distMap.set(field);
    return field;
  }

  public getFlowDirection(field: Int16Array, x: number, y: number, fallbackTarget: Vec2): Vec2 {
    const c = clamp(Math.floor(x / this.cellSize), 0, this.cols - 1);
    const r = clamp(Math.floor(y / this.cellSize), 0, this.rows - 1);
    const currentDist = field[r * this.cols + c];

    if (currentDist === -1) {
      return normalize(fallbackTarget.x - x, fallbackTarget.y - y);
    }

    let bestDist = currentDist;
    let bestC = c;
    let bestR = r;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];

    for (let i = 0; i < dirs.length; i++) {
      const nc = c + dirs[i][0];
      const nr = r + dirs[i][1];
      if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;
      // Prevent diagonal corner clipping across blocked tiles
      if (dirs[i][0] !== 0 && dirs[i][1] !== 0) {
        if (
          this.blocked[r * this.cols + nc] === 1 ||
          this.blocked[nr * this.cols + c] === 1
        ) {
          continue;
        }
      }
      const d = field[nr * this.cols + nc];
      if (d !== -1 && d < bestDist) {
        bestDist = d;
        bestC = nc;
        bestR = nr;
      }
    }

    if (bestC === c && bestR === r) {
      return normalize(fallbackTarget.x - x, fallbackTarget.y - y);
    }

    const targetCenterX = (bestC + 0.5) * this.cellSize;
    const targetCenterY = (bestR + 0.5) * this.cellSize;
    return normalize(targetCenterX - x, targetCenterY - y);
  }
}
