import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TUNING } from '../config/tuning';

export interface PointLight {
  x: number;
  y: number;
  radius: number;
  /** 0..1 how strongly it cuts the darkness. */
  intensity: number;
}

interface TempLight extends PointLight {
  life: number;
  maxLife: number;
  glow: Phaser.GameObjects.Image;
}

export const DEPTH = {
  ground: 0,
  roads: 1,
  decor: 2,
  pads: 3,
  pickups: 4,
  units: 5,
  bullets: 6,
  canopy: 8,
  darkness: 10,
  glow: 11,
  fog: 12,
  worldUi: 13,
} as const;

/**
 * Darkness is a screen-sized render texture filled near-black every frame,
 * with lights erased out of it. Fog of war is a low-res world texture that
 * only ever gets cleared. Colored glow sprites sit between the two, so lights
 * tint the scene and nothing glows through unexplored fog.
 */
export class Lighting {
  private dark: Phaser.GameObjects.RenderTexture;
  private fog: Phaser.GameObjects.RenderTexture;
  private stampRadial: Phaser.GameObjects.Image;
  private stampCone: Phaser.GameObjects.Image;
  private temps: TempLight[] = [];
  private fogCols: number;
  private fogRows: number;
  private exploredGrid: Uint8Array;
  darknessAlpha = 0.94;

  constructor(
    private scene: Phaser.Scene,
    private worldW: number,
    private worldH: number,
  ) {
    const cam = scene.cameras.main;
    this.dark = scene.add.renderTexture(0, 0, cam.width, cam.height).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.darkness);
    const cell = TUNING.world.fogCell;
    this.fogCols = Math.ceil(worldW / cell);
    this.fogRows = Math.ceil(worldH / cell);
    this.exploredGrid = new Uint8Array(this.fogCols * this.fogRows);
    this.fog = scene.add.renderTexture(0, 0, this.fogCols, this.fogRows).setOrigin(0).setScale(cell).setDepth(DEPTH.fog);
    this.fog.fill(PALETTE.night, 1);
    this.stampRadial = scene.make.image({ key: 'light-radial', add: false });
    this.stampCone = scene.make.image({ key: 'light-cone', add: false }).setOrigin(6 / 512, 0.5);
  }

  resize(w: number, h: number): void {
    this.dark.resize(w, h);
  }

  /** Begin a frame: refill the darkness. */
  begin(): void {
    this.dark.clear();
    this.dark.fill(PALETTE.night, this.darknessAlpha);
  }

  private toScreen(x: number, y: number) {
    const v = this.scene.cameras.main.worldView;
    return { x: x - v.x, y: y - v.y };
  }

  radial(x: number, y: number, radius: number, intensity = 1): void {
    const v = this.scene.cameras.main.worldView;
    if (x + radius < v.x || x - radius > v.right || y + radius < v.y || y - radius > v.bottom) return;
    const p = this.toScreen(x, y);
    this.stampRadial.setPosition(p.x, p.y).setScale((radius * 2) / 256).setAlpha(intensity);
    this.dark.erase(this.stampRadial);
  }

  cone(x: number, y: number, angle: number, range: number, intensity = 1): void {
    const p = this.toScreen(x, y);
    this.stampCone.setPosition(p.x, p.y).setRotation(angle).setScale(range / 500).setAlpha(intensity);
    this.dark.erase(this.stampCone);
  }

  /** A short flash: muzzle, explosion, tower pulse. */
  flash(x: number, y: number, radius: number, duration: number, color: number, glowAlpha = 0.5): void {
    const glow = this.scene.add
      .image(x, y, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(color)
      .setDepth(DEPTH.glow)
      .setScale((radius * 2) / 64)
      .setAlpha(glowAlpha);
    this.temps.push({ x, y, radius, intensity: 1, life: duration, maxLife: duration, glow });
  }

  /** Erase all temporary lights and age them. */
  drawTemps(dt: number): void {
    for (let i = this.temps.length - 1; i >= 0; i--) {
      const t = this.temps[i];
      t.life -= dt;
      const k = Math.max(0, t.life / t.maxLife);
      if (k <= 0) {
        t.glow.destroy();
        this.temps.splice(i, 1);
        continue;
      }
      this.radial(t.x, t.y, t.radius * (0.6 + 0.4 * k), k);
      t.glow.setAlpha(t.glow.alpha * 0.92);
    }
  }

  /** Permanently clear fog in a circle (world coords). */
  reveal(x: number, y: number, radius: number): void {
    const cell = TUNING.world.fogCell;
    const cx = x / cell;
    const cy = y / cell;
    const r = radius / cell;
    this.stampRadial.setPosition(cx, cy).setScale((r * 2.4) / 256).setAlpha(1);
    this.fog.erase(this.stampRadial);
    const r2 = (r * 0.8) ** 2;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.fogCols - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(this.fogRows - 1, Math.ceil(cy + r));
    for (let gy = y0; gy <= y1; gy++)
      for (let gx = x0; gx <= x1; gx++) if ((gx - cx) ** 2 + (gy - cy) ** 2 <= r2) this.exploredGrid[gy * this.fogCols + gx] = 1;
  }

  isExplored(x: number, y: number): boolean {
    const cell = TUNING.world.fogCell;
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    if (gx < 0 || gy < 0 || gx >= this.fogCols || gy >= this.fogRows) return false;
    return this.exploredGrid[gy * this.fogCols + gx] === 1;
  }

  get worldSize() {
    return { w: this.worldW, h: this.worldH };
  }

  destroy(): void {
    this.temps.forEach((t) => t.glow.destroy());
    this.temps = [];
    this.stampRadial.destroy();
    this.stampCone.destroy();
  }
}
