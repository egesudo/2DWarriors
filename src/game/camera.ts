import { clamp, lerp } from './collision';
import { Vec2 } from './types';

export class CameraSystem {
  public x = 0;
  public y = 0;
  public zoom = 1;
  public shakeTrauma = 0;
  public shakeOffsetX = 0;
  public shakeOffsetY = 0;

  private viewportW = 1280;
  private viewportH = 720;

  public setViewport(width: number, height: number): void {
    this.viewportW = Math.max(1, width);
    this.viewportH = Math.max(1, height);
  }

  public snapTo(x: number, y: number, mapWidth: number, mapHeight: number): void {
    const halfW = this.viewportW / (2 * this.zoom);
    const halfH = this.viewportH / (2 * this.zoom);
    this.x = clamp(x, halfW, Math.max(halfW, mapWidth - halfW));
    this.y = clamp(y, halfH, Math.max(halfH, mapHeight - halfH));
    this.shakeTrauma = 0;
    this.shakeOffsetX = 0;
    this.shakeOffsetY = 0;
  }

  public addShake(amount: number, enabled: boolean): void {
    if (!enabled) return;
    this.shakeTrauma = Math.min(18, this.shakeTrauma + amount);
  }

  public update(
    dt: number,
    playerX: number,
    playerY: number,
    mouseScreenX: number,
    mouseScreenY: number,
    ads: boolean,
    mapWidth: number,
    mapHeight: number,
    lookAheadScale = 1
  ): void {
    const targetZoom = ads ? 1.075 : 1.0;
    this.zoom = lerp(this.zoom, targetZoom, Math.min(1, dt * 8));

    // Calculate normalized cursor offset from viewport center (-1..1)
    const normX = clamp((mouseScreenX - this.viewportW * 0.5) / (this.viewportW * 0.5), -1, 1);
    const normY = clamp((mouseScreenY - this.viewportH * 0.5) / (this.viewportH * 0.5), -1, 1);

    const lookDistance = (ads ? 195 : 105) * lookAheadScale;
    const targetX = playerX + normX * lookDistance;
    const targetY = playerY + normY * lookDistance;

    const smooth = Math.min(1, dt * 7.5);
    this.x = lerp(this.x, targetX, smooth);
    this.y = lerp(this.y, targetY, smooth);

    const halfW = this.viewportW / (2 * this.zoom);
    const halfH = this.viewportH / (2 * this.zoom);

    if (mapWidth > halfW * 2) {
      this.x = clamp(this.x, halfW - 40, mapWidth - halfW + 40);
    } else {
      this.x = mapWidth * 0.5;
    }
    if (mapHeight > halfH * 2) {
      this.y = clamp(this.y, halfH - 40, mapHeight - halfH + 40);
    } else {
      this.y = mapHeight * 0.5;
    }

    if (this.shakeTrauma > 0.05) {
      const angle = Math.random() * Math.PI * 2;
      this.shakeOffsetX = Math.cos(angle) * this.shakeTrauma;
      this.shakeOffsetY = Math.sin(angle) * this.shakeTrauma;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 28);
    } else {
      this.shakeTrauma = 0;
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }
  }

  public screenToWorld(screenX: number, screenY: number): Vec2 {
    return {
      x: (screenX - this.viewportW * 0.5) / this.zoom + this.x,
      y: (screenY - this.viewportH * 0.5) / this.zoom + this.y,
    };
  }

  public worldToScreen(worldX: number, worldY: number): Vec2 {
    return {
      x: (worldX - this.x) * this.zoom + this.viewportW * 0.5,
      y: (worldY - this.y) * this.zoom + this.viewportH * 0.5,
    };
  }

  public getViewportWorldRect(): { x: number; y: number; width: number; height: number } {
    const w = this.viewportW / this.zoom;
    const h = this.viewportH / this.zoom;
    return {
      x: this.x - w * 0.5,
      y: this.y - h * 0.5,
      width: w,
      height: h,
    };
  }
}
