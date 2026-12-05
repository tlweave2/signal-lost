import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { DRONES, TUNING, type DroneKind } from '../config/tuning';
import { arrive, avoidCircle, orbit, separation, steer } from '../logic/steering';
import { dist, norm, type Vec } from '../logic/vec';
import { DEPTH } from '../systems/lighting';

export type DroneState = 'patrol' | 'hunt' | 'search';

export interface DroneWorld {
  player: { x: number; y: number; alive: boolean; dashing: boolean };
  /** How far away drones can spot the player right now (depends on the flashlight). */
  detectRange: number;
  playerInTowerLight: boolean;
  towerLights: readonly { x: number; y: number; r: number }[];
  /** Tower the player is repairing (jammers go here), or null. */
  repairTarget: Vec | null;
  finalTower: Vec;
  flares: readonly Vec[];
  neighbors(d: Drone): Vec[];
  fireBolt(x: number, y: number, angle: number, speed: number, damage: number): void;
  spawn(kind: DroneKind, x: number, y: number, parent?: Drone): void;
  hitPlayer(d: Drone, damage: number): void;
  worldW: number;
  worldH: number;
  time: number;
}

const EYE_COLOR: Record<DroneKind, number> = {
  scout: PALETTE.enemy,
  gunner: PALETTE.enemy,
  jammer: PALETTE.jammer,
  carrier: PALETTE.carrier,
  guardian: PALETTE.enemy,
};

export class Drone extends Phaser.Physics.Arcade.Sprite {
  kind: DroneKind = 'scout';
  hp = 1;
  maxHp = 1;
  state: DroneState = 'patrol';
  private vel = { x: 0, y: 0 };
  private home = { x: 0, y: 0 };
  private wander = { x: 0, y: 0 };
  private lastKnown = { x: 0, y: 0 };
  aggro = 0;
  private lostFor = 0;
  private fireTimer = 0;
  private spawnTimer = 0;
  private contactCooldown = 0;
  private clockwise = true;
  private frameClock = 0;
  private flashTime = 0;
  private chargeTime = 0;
  private chargeCooldown = 0;
  private ringTimer = 0;
  private burstTimer = 0;
  phase = 1;
  children = 0;
  parent: Drone | null = null;
  jamming = false;
  /** Set when this drone came from a repair wave (it hunts the tower area). */
  wave = false;
  eye!: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image | null = null;
  knock = { x: 0, y: 0 };

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0, 'scout-0');
  }

  reset(kind: DroneKind, x: number, y: number, hpScale: number, state: DroneState): void {
    const spec = DRONES[kind];
    this.kind = kind;
    this.maxHp = this.hp = Math.round(spec.hp * (kind === 'guardian' ? 1 : hpScale));
    this.state = state;
    this.setPosition(x, y);
    this.setActive(true).setVisible(true).setAlpha(1).clearTint();
    this.home = { x, y };
    this.wander = { x, y };
    this.lastKnown = { x, y };
    this.vel = { x: 0, y: 0 };
    this.knock = { x: 0, y: 0 };
    this.aggro = state === 'hunt' ? 8 : 0;
    this.lostFor = 0;
    this.fireTimer = 0.8 + Math.random() * 1.2;
    this.spawnTimer = 2;
    this.contactCooldown = 0;
    this.clockwise = Math.random() < 0.5;
    this.frameClock = Math.random() * 10;
    this.phase = 1;
    this.children = 0;
    this.parent = null;
    this.jamming = false;
    this.wave = false;
    this.chargeTime = 0;
    this.chargeCooldown = 4;
    this.ringTimer = 2;
    this.burstTimer = 2;
    this.setDepth(kind === 'guardian' ? DEPTH.units + 0.5 : DEPTH.units);
    this.setTexture(kind === 'guardian' ? 'guardian-core' : `${kind}-0`);
    this.setOrigin(0.5);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.enable = true;
    const w = this.width;
    body.setCircle(spec.radius, w / 2 - spec.radius, this.height / 2 - spec.radius);
    if (!this.eye) this.eye = this.scene.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.glow);
    const eyeScale = { scout: 0.45, gunner: 0.55, jammer: 0.8, carrier: 0.8, guardian: 2.6 }[kind];
    this.eye.setTint(EYE_COLOR[kind]).setScale(eyeScale).setVisible(true).setAlpha(0.9);
    if (kind === 'guardian') {
      this.ring = this.scene.add.image(x, y, 'guardian-ring').setDepth(DEPTH.units + 0.4);
    }
  }

  get spec() {
    return DRONES[this.kind];
  }

  hurt(amount: number, fromAngle: number): boolean {
    this.hp -= amount;
    this.flashTime = 0.06;
    this.setTintFill(0xffffff);
    const push = this.kind === 'guardian' ? 0 : this.kind === 'carrier' ? 60 : 210;
    this.knock.x += Math.cos(fromAngle) * push;
    this.knock.y += Math.sin(fromAngle) * push;
    if (this.state !== 'hunt') {
      this.state = 'hunt';
      this.aggro = 5;
    }
    return this.hp <= 0;
  }

  /** Alert this drone to a noise or sighting at a point. */
  alert(x: number, y: number, seconds = 4): void {
    this.lastKnown = { x, y };
    this.state = 'hunt';
    this.aggro = Math.max(this.aggro, seconds);
  }

  kill(): void {
    this.setActive(false).setVisible(false);
    (this.body as Phaser.Physics.Arcade.Body).enable = false;
    this.eye?.setVisible(false);
    this.ring?.destroy();
    this.ring = null;
    if (this.parent) this.parent.children = Math.max(0, this.parent.children - 1);
  }

  tick(dt: number, w: DroneWorld): void {
    const spec = this.spec;
    this.contactCooldown = Math.max(0, this.contactCooldown - dt);
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      if (this.flashTime <= 0) this.clearTint();
    }

    const p = w.player;
    const dPlayer = dist(this, p);
    const sees = p.alive && dPlayer < w.detectRange;
    if (sees) {
      this.lastKnown = { x: p.x, y: p.y };
      this.state = 'hunt';
      this.lostFor = 0;
    }
    this.aggro = Math.max(0, this.aggro - dt);
    if (this.aggro > 0 && p.alive) this.lastKnown = { x: p.x, y: p.y };

    if (this.state === 'hunt' && !sees && this.aggro <= 0) {
      this.lostFor += dt;
      if (this.lostFor > TUNING.detection.loseTrackSeconds) this.state = 'search';
    }
    if (this.state === 'search' && dist(this, this.lastKnown) < 40) {
      this.state = 'patrol';
      this.home = { x: this.x, y: this.y };
    }

    // Flares pull scouts, gunners and carriers away from everything else.
    let lure: Vec | null = null;
    if (this.kind !== 'jammer' && this.kind !== 'guardian') {
      for (const f of w.flares) if (dist(this, f) < 760) lure = f;
    }

    let desired = { x: 0, y: 0 };
    const target = lure ?? (this.state === 'patrol' ? this.wander : this.lastKnown);
    this.jamming = false;

    switch (this.kind) {
      case 'scout':
        desired = lure || this.state !== 'patrol' ? arrive(this, target, spec.speed) : this.patrol(spec.speed * 0.45);
        break;
      case 'gunner':
        if (this.state === 'hunt' && !lure) {
          desired = orbit(this, target, 270, spec.speed, this.clockwise);
          this.tryFire(dt, w, dPlayer, sees, 1.7, 340, 8);
        } else desired = lure ? arrive(this, lure, spec.speed) : this.state === 'search' ? arrive(this, target, spec.speed) : this.patrol(spec.speed * 0.5);
        break;
      case 'jammer': {
        const t = w.repairTarget;
        if (t) {
          desired = orbit(this, t, 105, spec.speed, this.clockwise);
          this.jamming = dist(this, t) < 190;
        } else if (this.state === 'hunt') {
          desired = orbit(this, target, 230, spec.speed * 0.8, this.clockwise);
          this.tryFire(dt, w, dPlayer, sees, 2.6, 260, 6);
        } else desired = this.patrol(spec.speed * 0.5);
        break;
      }
      case 'carrier':
        if (this.state !== 'patrol' || lure) {
          desired = orbit(this, target, 330, spec.speed, this.clockwise);
          this.spawnTimer -= dt;
          if (this.spawnTimer <= 0 && this.children < 5) {
            this.spawnTimer = 4.2;
            for (let i = 0; i < 2; i++) {
              const a = Math.random() * Math.PI * 2;
              w.spawn('scout', this.x + Math.cos(a) * 30, this.y + Math.sin(a) * 30, this);
            }
          }
        } else desired = this.patrol(spec.speed * 0.6);
        break;
      case 'guardian':
        desired = this.guardian(dt, w, dPlayer);
        break;
    }

    // Scouts won't enter tower light.
    if (this.kind === 'scout') {
      for (const l of w.towerLights) {
        const push = avoidCircle(this, l, l.r, 70);
        desired.x += push.x * spec.speed * 2.2;
        desired.y += push.y * spec.speed * 2.2;
      }
    }

    const sep = separation(this, w.neighbors(this), spec.radius * 2.6);
    desired.x += sep.x * spec.speed * 0.9;
    desired.y += sep.y * spec.speed * 0.9;

    const accel = this.kind === 'scout' ? 900 : this.kind === 'guardian' ? 500 : 520;
    if (this.chargeTime <= 0) this.vel = steer(this.vel, desired, accel, dt);
    const kd = Math.exp(-dt * 7);
    this.knock.x *= kd;
    this.knock.y *= kd;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(this.vel.x + this.knock.x, this.vel.y + this.knock.y);

    // Keep drones inside the world.
    const m = 30;
    if (this.x < m || this.x > w.worldW - m || this.y < m || this.y > w.worldH - m) {
      this.vel.x += (this.x < m ? 1 : this.x > w.worldW - m ? -1 : 0) * 200 * dt * 10;
      this.vel.y += (this.y < m ? 1 : this.y > w.worldH - m ? -1 : 0) * 200 * dt * 10;
    }

    // Face movement (gunners and the guardian face the player when hunting).
    const faceTarget = (this.kind === 'gunner' || this.kind === 'carrier') && this.state === 'hunt' ? p : null;
    const faceAngle = faceTarget ? Math.atan2(faceTarget.y - this.y, faceTarget.x - this.x) : Math.atan2(this.vel.y, this.vel.x);
    if (this.kind !== 'guardian' && Math.hypot(this.vel.x, this.vel.y) > 5) this.rotation = Phaser.Math.Angle.RotateTo(this.rotation, faceAngle, dt * 8);

    // Rotor animation.
    if (this.kind !== 'guardian') {
      this.frameClock += dt * 30;
      this.setTexture(`${this.kind}-${Math.floor(this.frameClock) % 2}`);
    }

    // Contact damage.
    if (p.alive && this.contactCooldown <= 0 && dPlayer < spec.radius + 15) {
      w.hitPlayer(this, spec.contactDamage);
      this.contactCooldown = 0.9;
      const away = norm({ x: this.x - p.x, y: this.y - p.y });
      this.knock.x += away.x * 380;
      this.knock.y += away.y * 380;
    }

    // Eye glow follows the sensor position.
    const eyeOffset = { scout: 9, gunner: 2, jammer: 0, carrier: 20, guardian: 0 }[this.kind];
    this.eye.setPosition(this.x + Math.cos(this.rotation) * eyeOffset, this.y + Math.sin(this.rotation) * eyeOffset);
    this.eye.setAlpha(this.jamming ? 0.6 + Math.sin(w.time * 20) * 0.4 : 0.85);
    if (this.ring) this.ring.setPosition(this.x, this.y).setRotation(this.ring.rotation + dt * (0.4 + this.phase * 0.35));
  }

  private patrol(speed: number): { x: number; y: number } {
    if (dist(this, this.wander) < 30) {
      const a = Math.random() * Math.PI * 2;
      const r = 80 + Math.random() * 220;
      this.wander = { x: this.home.x + Math.cos(a) * r, y: this.home.y + Math.sin(a) * r };
    }
    return arrive(this, this.wander, speed, 60);
  }

  private tryFire(dt: number, w: DroneWorld, dPlayer: number, sees: boolean, interval: number, speed: number, damage: number) {
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && w.player.alive && dPlayer < 560 && (sees || this.aggro > 0)) {
      this.fireTimer = interval * (0.8 + Math.random() * 0.4);
      const lead = 0.25;
      const a = Math.atan2(w.player.y - this.y, w.player.x - this.x) + (Math.random() - 0.5) * lead;
      w.fireBolt(this.x + Math.cos(a) * 22, this.y + Math.sin(a) * 22, a, speed, damage);
    }
  }

  private guardian(dt: number, w: DroneWorld, dPlayer: number): { x: number; y: number } {
    const ratio = this.hp / this.maxHp;
    this.phase = ratio < 0.33 ? 3 : ratio < 0.66 ? 2 : 1;
    const p = w.player;
    this.rotation += dt * 0.3;
    this.jamming = dist(this, w.finalTower) < 900;

    this.ringTimer -= dt;
    if (this.ringTimer <= 0) {
      this.ringTimer = this.phase === 3 ? 1.7 : 2.5;
      const n = this.phase === 1 ? 14 : 18;
      const off = Math.random() * Math.PI;
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * Math.PI * 2;
        w.fireBolt(this.x + Math.cos(a) * 70, this.y + Math.sin(a) * 70, a, 230, 10);
      }
    }
    if (this.phase >= 2) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0 && p.alive) {
        this.burstTimer = 1.8;
        const a = Math.atan2(p.y - this.y, p.x - this.x);
        for (let i = -1; i <= 1; i++) w.fireBolt(this.x + Math.cos(a) * 70, this.y + Math.sin(a) * 70, a + i * 0.12, 380, 10);
      }
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.children < 6) {
        this.spawnTimer = 6;
        for (let i = 0; i < 2; i++) w.spawn('scout', this.x + (Math.random() - 0.5) * 80, this.y + (Math.random() - 0.5) * 80, this);
      }
    }
    if (this.phase === 3) {
      this.chargeCooldown -= dt;
      if (this.chargeTime > 0) {
        this.chargeTime -= dt;
      } else if (this.chargeCooldown <= 0 && p.alive && dPlayer < 700) {
        this.chargeCooldown = 4.5;
        this.chargeTime = 0.75;
        const d = norm({ x: p.x - this.x, y: p.y - this.y });
        this.vel = { x: d.x * 560, y: d.y * 560 };
      }
    }
    // Hold a wide orbit around the final tower while pressing the player.
    const anchor = { x: (w.finalTower.x * 2 + p.x) / 3, y: (w.finalTower.y * 2 + p.y) / 3 };
    return orbit(this, anchor, 240, this.spec.speed, this.clockwise);
  }
}
