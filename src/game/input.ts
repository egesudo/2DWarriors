import { WeaponSlot } from './types';

export interface InputCallbacks {
  onWeaponSwitch: (slot: WeaponSlot) => void;
  onWeaponCycle: (delta: 1 | -1) => void;
  onReload: () => void;
  onGrenadeAimStart: () => void;
  onGrenadeAimRelease: () => void;
  onGrenadeAimCancel: () => void;
  onFlareLaunch: () => void;
  onPauseToggle: () => void;
  onMiniMapToggle: () => void;
  onInteractPressed: () => void;
  onFirstGesture: () => void;
}

export class InputManager {
  private keysDown = new Set<string>();
  public mouseScreenX = 0;
  public mouseScreenY = 0;
  public leftMouseDown = false;
  public rightMouseDown = false;
  public interactHeld = false;
  private grenadeKeyHeld = false;

  private canvas: HTMLCanvasElement;
  private callbacks: InputCallbacks;
  private active = false;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.mouseScreenX = canvas.width / 2;
    this.mouseScreenY = canvas.height / 2;
    this.bind();
  }

  public setGameplayActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.clearHeldInputs();
    }
  }

  public clearHeldInputs(): void {
    this.keysDown.clear();
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.interactHeld = false;
    if (this.grenadeKeyHeld) {
      this.grenadeKeyHeld = false;
      this.callbacks.onGrenadeAimCancel();
    }
  }

  public isKeyDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  public getMovementVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) y -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) y += 1;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) x -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) x += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  public isSprintHeld(): boolean {
    return this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onFirstGesture();

    if (e.code === 'Escape') {
      e.preventDefault();
      this.callbacks.onPauseToggle();
      return;
    }

    if (!this.active) return;

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    const wasDown = this.keysDown.has(e.code);
    this.keysDown.add(e.code);

    if (!wasDown) {
      if (e.code === 'Digit1') this.callbacks.onWeaponSwitch(1);
      else if (e.code === 'Digit2') this.callbacks.onWeaponSwitch(2);
      else if (e.code === 'Digit3') this.callbacks.onWeaponSwitch(3);
      else if (e.code === 'Digit4') this.callbacks.onWeaponSwitch(4);
      else if (e.code === 'KeyR') this.callbacks.onReload();
      else if (e.code === 'KeyG') {
        this.grenadeKeyHeld = true;
        this.callbacks.onGrenadeAimStart();
      }
      else if (e.code === 'KeyF') this.callbacks.onFlareLaunch();
      else if (e.code === 'KeyM') this.callbacks.onMiniMapToggle();
      else if (e.code === 'KeyE') {
        this.interactHeld = true;
        this.callbacks.onInteractPressed();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
    if (e.code === 'KeyE') {
      this.interactHeld = false;
    } else if (e.code === 'KeyG' && this.grenadeKeyHeld) {
      this.grenadeKeyHeld = false;
      if (this.active) {
        this.callbacks.onGrenadeAimRelease();
      } else {
        this.callbacks.onGrenadeAimCancel();
      }
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
  };

  private handleMouseDown = (e: MouseEvent): void => {
    this.callbacks.onFirstGesture();
    if (!this.active) return;

    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;

    if (e.button === 0) {
      this.leftMouseDown = true;
    } else if (e.button === 2) {
      e.preventDefault();
      if (this.grenadeKeyHeld) {
        this.grenadeKeyHeld = false;
        this.callbacks.onGrenadeAimCancel();
      }
      this.rightMouseDown = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.leftMouseDown = false;
    else if (e.button === 2) this.rightMouseDown = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (!this.active) return;
    if (Math.abs(e.deltaY) < 4) return;
    this.callbacks.onWeaponCycle(e.deltaY > 0 ? 1 : -1);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleBlur = (): void => {
    this.clearHeldInputs();
  };

  private bind(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: true });
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }
}
