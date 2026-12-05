import Phaser from 'phaser';
import { TUNING } from '../config/tuning';
import { canSpend, stepBattery } from '../logic/battery';
import { baseStats, type PlayerStats } from '../logic/upgrades';
import { DEPTH } from '../systems/lighting';
import type { InputState } from '../systems/controls';

export class Player extends Phaser.Physics.Arcade.Sprite {
  health: number = TUNING.player.maxHealth;
  battery: number = TUNING.battery.max;
  stats: PlayerStats = baseStats(TUNING.player.maxHealth, TUNING.battery.max);
  lightOn = true;
  aim = 0;
  invuln = 0;
  fireCooldown = 0;
  dashTime = 0;
  dashCooldown = 0;
  private dashDir = { x: 0, y: 0 };
  private walkClock = 0;
  readonly radius = 15;
  headlamp: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, 'player-0');
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(32 / 72, 36 / 72).setDepth(DEPTH.units);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setCircle(this.radius, 32 - this.radius, 36 - this.radius);
    body.setCollideWorldBounds(true);
    this.headlamp = scene.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.glow).setScale(0.35).setTint(0xfff1c8);
  }

  get dashing(): boolean {
    return this.dashTime > 0;
  }

  get alive(): boolean {
    return this.health > 0;
  }

  /** Movement, aim, dash and battery. Returns true when a dash started this frame. */
  step(dt: number, input: InputState, inTowerLight: boolean): boolean {
    const body = this.body as Phaser.Physics.Arcade.Body;
    this.invuln = Math.max(0, this.invuln - dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.aim = input.aim;
    this.setRotation(this.aim);

    if (input.toggleLight) this.lightOn = !this.lightOn;
    if (this.battery <= 0.01 && !inTowerLight) this.lightOn = false;

    let dashed = false;
    if (input.dash && this.dashCooldown <= 0 && canSpend(this.battery, TUNING.player.dashBatteryCost)) {
      const mv = Math.hypot(input.moveX, input.moveY);
      this.dashDir = mv > 0.1 ? { x: input.moveX / mv, y: input.moveY / mv } : { x: Math.cos(this.aim), y: Math.sin(this.aim) };
      this.dashTime = TUNING.player.dashDuration * this.stats.dashDistanceMult;
      this.dashCooldown = TUNING.player.dashCooldown;
      this.battery -= TUNING.player.dashBatteryCost;
      this.invuln = Math.max(this.invuln, this.dashTime + 0.05);
      dashed = true;
    }

    if (this.dashTime > 0) {
      this.dashTime -= dt;
      body.setVelocity(this.dashDir.x * TUNING.player.dashSpeed, this.dashDir.y * TUNING.player.dashSpeed);
    } else {
      const speed = TUNING.player.speed;
      const tx = input.moveX * speed;
      const ty = input.moveY * speed;
      // Snappy but not instant acceleration.
      const k = 1 - Math.exp(-dt * 18);
      body.setVelocity(body.velocity.x + (tx - body.velocity.x) * k, body.velocity.y + (ty - body.velocity.y) * k);
    }

    const moving = Math.hypot(body.velocity.x, body.velocity.y) > 30;
    if (moving) {
      this.walkClock += dt * (this.dashing ? 22 : 11);
      this.setTexture(`player-${Math.floor(this.walkClock) % 4}`);
    } else {
      this.setTexture('player-0');
    }

    this.battery = stepBattery(this.battery, dt, {
      lightOn: this.lightOn,
      inTowerLight,
      max: this.stats.batteryMax,
      drainPerSecond: TUNING.battery.drainPerSecond,
      rechargeDark: TUNING.battery.rechargeDark,
      rechargeTowerLight: TUNING.battery.rechargeTowerLight,
    });

    // Flicker on low battery or low health so the warning sits on the player.
    const lowBattery = this.lightOn && this.battery < 18;
    const flicker = lowBattery && Math.random() < 0.12 ? 0.2 : 1;
    this.headlamp
      .setPosition(this.x + Math.cos(this.aim) * 9, this.y + Math.sin(this.aim) * 9)
      .setAlpha(this.lightOn ? 0.9 * flicker : 0.15);
    this.setAlpha(this.invuln > 0 && !this.dashing ? (Math.floor(this.invuln * 20) % 2 ? 0.45 : 1) : 1);
    return dashed;
  }

  /** Light intensity for the flashlight this frame (flickers near empty). */
  lightIntensity(): number {
    if (!this.lightOn) return 0;
    if (this.battery < 18) return Math.random() < 0.12 ? 0.25 : 0.85;
    return 1;
  }

  takeDamage(amount: number): boolean {
    if (this.invuln > 0 || !this.alive) return false;
    this.health = Math.max(0, this.health - amount);
    this.invuln = TUNING.player.invulnAfterHit;
    this.setTintFill(0xff4d5e);
    this.scene.time.delayedCall(80, () => this.clearTint());
    return true;
  }

  heal(amount: number): void {
    this.health = Math.min(this.stats.maxHealth, this.health + amount);
  }

  destroy(fromScene?: boolean): void {
    this.headlamp?.destroy();
    super.destroy(fromScene);
  }
}
