import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TUNING } from '../config/tuning';
import type { TowerSite } from '../logic/mapgen';
import { newRepair, stageFraction, stageSecondsForTier, type RepairState } from '../logic/repair';
import { DEPTH } from '../systems/lighting';

export type TowerStatus = 'dead' | 'repairing' | 'online';

export class Tower {
  status: TowerStatus = 'dead';
  repair: RepairState = newRepair();
  jammed = false;
  /** Current light radius; grows when the tower comes online. */
  lightRadius = 0;
  sprite: Phaser.GameObjects.Image;
  private glow: Phaser.GameObjects.Image;
  private beacon: Phaser.GameObjects.Image;
  private ring: Phaser.GameObjects.Graphics;
  turret: Phaser.GameObjects.Image | null = null;
  turretCooldown = 0;
  private sparkTimer = Math.random() * 2;
  private pulse = 0;
  readonly stageSeconds: number;

  constructor(
    private scene: Phaser.Scene,
    readonly site: TowerSite,
    readonly index: number,
  ) {
    this.sprite = scene.add.image(site.x, site.y, 'tower-off').setDepth(DEPTH.pads);
    this.glow = scene.add.image(site.x, site.y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.glow).setTint(PALETTE.towerLight).setAlpha(0);
    this.beacon = scene.add
      .image(site.x + 42, site.y - 42, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(DEPTH.glow)
      .setTint(site.final ? 0xff2a4a : PALETTE.enemy)
      .setScale(site.final ? 0.9 : 0.5);
    this.ring = scene.add.graphics().setDepth(DEPTH.worldUi);
    this.stageSeconds = stageSecondsForTier(site.tier, TUNING.repair.baseStageSeconds, TUNING.repair.perTierStageSeconds) * (site.final ? 1.25 : 1);
  }

  get x() {
    return this.site.x;
  }
  get y() {
    return this.site.y;
  }
  get final() {
    return this.site.final;
  }
  get online() {
    return this.status === 'online';
  }

  bringOnline(): void {
    this.status = 'online';
    this.sprite.setTexture('tower-on');
    this.beacon.setTint(PALETTE.towerLight).setScale(0.6);
    this.scene.tweens.add({ targets: this, lightRadius: TUNING.tower.lightRadius, duration: 1400, ease: 'Cubic.easeOut' });
    this.scene.tweens.add({ targets: this.glow, alpha: 0.22, duration: 1400 });
  }

  addTurret(): void {
    if (this.turret) return;
    this.turret = this.scene.add.image(this.x, this.y - 2, 'turret').setDepth(DEPTH.units + 0.2);
  }

  update(dt: number, time: number, playerNear: boolean, locked: boolean): void {
    this.pulse += dt;
    if (this.status !== 'online') {
      // Dead towers blink a red beacon and spit the odd spark.
      const blink = (Math.sin(time * (this.final ? 5 : 3) + this.index) + 1) / 2;
      this.beacon.setAlpha(0.25 + blink * 0.6);
      this.sparkTimer -= dt;
      if (this.sparkTimer <= 0) {
        this.sparkTimer = 1.2 + Math.random() * 2.5;
        this.scene.events.emit('tower-spark', this.x + (Math.random() - 0.5) * 60, this.y + (Math.random() - 0.5) * 60);
      }
    } else {
      this.beacon.setAlpha(0.6 + Math.sin(time * 2 + this.index) * 0.25);
      this.glow.setScale((this.lightRadius * 2) / 64);
    }
    this.drawRing(time, playerNear, locked);
  }

  private drawRing(time: number, playerNear: boolean, locked: boolean): void {
    const g = this.ring;
    g.clear();
    if (this.status === 'online') return;
    const r = TUNING.repair.ringRadius;
    const color = locked ? 0x8a8f96 : this.jammed ? PALETTE.jammer : this.final ? 0xff6a7a : PALETTE.towerLight;
    const baseAlpha = playerNear ? 0.9 : 0.35;
    // Dashed outer ring that slowly turns.
    const dashes = 28;
    g.lineStyle(2, color, baseAlpha * 0.7);
    for (let i = 0; i < dashes; i += 1) {
      const a0 = (i / dashes) * Math.PI * 2 + time * 0.25;
      const a1 = a0 + (Math.PI * 2) / dashes / 2;
      g.beginPath();
      g.arc(this.x, this.y, r, a0, a1);
      g.strokePath();
    }
    if (locked) return;
    // Stage segments: finished stages solid, current stage filling.
    const stages = TUNING.repair.stages;
    const gap = 0.08;
    for (let s = 0; s < stages; s++) {
      const a0 = -Math.PI / 2 + (s / stages) * Math.PI * 2 + gap;
      const full = (Math.PI * 2) / stages - gap * 2;
      g.lineStyle(7, 0x0b1216, 0.7 * baseAlpha);
      g.beginPath();
      g.arc(this.x, this.y, r + 12, a0, a0 + full);
      g.strokePath();
      let frac = 0;
      if (s < this.repair.stagesDone) frac = 1;
      else if (s === this.repair.stagesDone) frac = stageFraction(this.repair);
      if (frac > 0) {
        g.lineStyle(5, color, Math.min(1, baseAlpha + 0.2));
        g.beginPath();
        g.arc(this.x, this.y, r + 12, a0, a0 + full * frac);
        g.strokePath();
      }
    }
  }

  destroy(): void {
    this.sprite.destroy();
    this.glow.destroy();
    this.beacon.destroy();
    this.ring.destroy();
    this.turret?.destroy();
  }
}
