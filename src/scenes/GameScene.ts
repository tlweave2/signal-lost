import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { sfx } from '../audio/sfx';
import { DRONES, TUNING, type DroneKind } from '../config/tuning';
import { Drone, type DroneWorld } from '../entities/Drone';
import { Player } from '../entities/Player';
import { Tower } from '../entities/Tower';
import { buildWave, healthScale, maxPatrols, patrolInterval, unlockedKinds } from '../logic/difficulty';
import { generateMap, type MapData } from '../logic/mapgen';
import type { RunResult } from '../logic/records';
import { stageFraction, stepRepair } from '../logic/repair';
import { Rng } from '../logic/rng';
import { applyUpgrade, rollChoices, type UpgradeId } from '../logic/upgrades';
import { dist, inCone, type Vec } from '../logic/vec';
import { Controls, isTouchDevice, type InputState } from '../systems/controls';
import { DEPTH, Lighting } from '../systems/lighting';
import { RunEvent, runEvents, type RunConfig, type RunState, type TowerView } from '../systems/run';
import { DEBUG, getSettings } from '../systems/settingsStore';

class Bullet extends Phaser.Physics.Arcade.Image {
  life = 0;
  damage = 0;
  pierce = 0;
  hits = new Set<Drone>();
}

interface Salvage {
  img: Phaser.GameObjects.Image;
  kind: 'cell' | 'kit';
  life: number;
}

interface Flare {
  x: number;
  y: number;
  life: number;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
}

interface PendingSpawn {
  kind: DroneKind;
  at: number;
  near: Vec;
}

export class GameScene extends Phaser.Scene {
  private cfg!: RunConfig;
  private map!: MapData;
  private rng!: Rng;
  private player!: Player;
  private towers: Tower[] = [];
  private drones!: Phaser.Physics.Arcade.Group;
  private pBullets!: Phaser.Physics.Arcade.Group;
  private eBullets!: Phaser.Physics.Arcade.Group;
  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private blockers!: Phaser.Physics.Arcade.StaticGroup;
  private canopies: Phaser.GameObjects.Image[] = [];
  private salvage: Salvage[] = [];
  private flares: Flare[] = [];
  private pending: PendingSpawn[] = [];
  private lighting!: Lighting;
  private controls!: Controls;
  private coneGlow!: Phaser.GameObjects.Image;
  private fx!: Record<'warm' | 'red' | 'cyan' | 'purple' | 'orange' | 'smoke' | 'shards' | 'green', Phaser.GameObjects.Particles.ParticleEmitter>;
  private state!: RunState;
  private clock = 0;
  private patrolTimer = 4;
  private noiseTimer = 0;
  private trickleTimer = 0;
  private guardianSpawned = false;
  private guardian: Drone | null = null;
  private over = false;
  private hintsShown = new Set<string>();
  private god = false;
  private debugText: Phaser.GameObjects.Text | null = null;
  private grid = new Map<number, Drone[]>();
  private activeDrones: Drone[] = [];
  private heartbeatTimer = 0;
  private wasWorking = false;
  private touch = false;

  constructor() {
    super('Game');
  }

  init(cfg: RunConfig): void {
    this.cfg = cfg;
    this.towers = [];
    this.canopies = [];
    this.salvage = [];
    this.flares = [];
    this.pending = [];
    this.clock = 0;
    this.patrolTimer = 5;
    this.noiseTimer = 0;
    this.trickleTimer = 0;
    this.guardianSpawned = false;
    this.guardian = null;
    this.over = false;
    this.hintsShown = new Set();
    this.god = false;
    this.debugText = null;
    this.heartbeatTimer = 0;
    this.wasWorking = false;
  }

  create(): void {
    this.touch = isTouchDevice();
    const towerCount = this.cfg.mode === 'short' ? 3 : 7;
    this.map = generateMap(this.cfg.seed, { towerCount });
    this.rng = new Rng(this.cfg.seed ^ 0x5bd1e995);
    const { width: W, height: H } = this.map;
    this.physics.world.setBounds(0, 0, W, H);
    this.cameras.main.setBounds(0, 0, W, H).setBackgroundColor(PALETTE.night);

    this.buildWorld();

    this.player = new Player(this, this.map.start.x, this.map.start.y);
    this.player.rotation = -Math.PI / 4;
    this.coneGlow = this.add
      .image(0, 0, 'light-cone')
      .setOrigin(6 / 512, 0.5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(PALETTE.flashlight)
      .setDepth(DEPTH.glow)
      .setAlpha(0.1);

    this.drones = this.physics.add.group({ classType: Drone, maxSize: TUNING.spawns.maxDrones + 20, runChildUpdate: false });
    this.pBullets = this.physics.add.group({ classType: Bullet, maxSize: 160, runChildUpdate: false });
    this.eBullets = this.physics.add.group({ classType: Bullet, maxSize: 200, runChildUpdate: false });

    this.physics.add.collider(this.player, this.blockers);
    this.physics.add.overlap(this.pBullets, this.drones, (b, d) => this.onBulletHitDrone(b as Bullet, d as Drone));
    this.physics.add.overlap(this.eBullets, this.player, (_p, b) => this.onBoltHitPlayer(b as Bullet));
    this.physics.add.overlap(this.pBullets, this.solids, (b) => this.onBulletHitWall(b as Bullet));
    this.physics.add.overlap(this.eBullets, this.solids, (b) => this.onBulletHitWall(b as Bullet));

    this.createFx();
    this.lighting = new Lighting(this, W, H);
    this.lighting.reveal(this.map.start.x, this.map.start.y, 420);
    this.controls = new Controls(this);

    const cam = this.cameras.main;
    cam.startFollow(this.player, true, 0.09, 0.09);
    cam.fadeIn(800, 0, 0, 0);
    this.applyCameraFx();

    this.scale.on('resize', this.onResize, this);
    this.events.on('tower-spark', (x: number, y: number) => {
      this.fx.warm.explode(6, x, y);
      this.lighting.flash(x, y, 60, 0.15, PALETTE.muzzle, 0.35);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
    // Keys pressed while an overlay had focus must not leak into the run.
    this.events.on(Phaser.Scenes.Events.RESUME, () => this.input.keyboard?.resetKeys());
    runEvents.on(RunEvent.UpgradeChosen, this.onUpgradeChosen, this);

    this.state = this.makeState();
    this.registry.set('run', this.state);
    this.scene.launch('Hud', { state: this.state });
    this.scene.bringToTop('Hud');

    sfx.startAmbience();
    this.time.delayedCall(600, () =>
      this.hint('move', this.touch ? 'Left stick moves. Right stick aims and fires.' : 'WASD to move. Aim with the mouse, click to shoot.', 6000),
    );
    this.time.delayedCall(1200, () =>
      runEvents.emit(RunEvent.Banner, {
        title: 'THE VALLEY IS DARK',
        sub: `Restore ${towerCount} radio towers. The farthest is the final stand.`,
        tone: 'info',
      }),
    );

    if (DEBUG) this.setupDebug();
  }

  // ------------------------------------------------------------------ world

  private buildWorld(): void {
    const { width: W, height: H } = this.map;
    this.add.tileSprite(0, 0, W, H, 'ground').setOrigin(0).setDepth(DEPTH.ground);

    // Dirt roads: a dark edge, the track, then tire ruts.
    const roads = this.add.graphics().setDepth(DEPTH.roads);
    const strokeRoad = (width: number, color: number, alpha: number, offset = 0) => {
      roads.lineStyle(width, color, alpha);
      for (const road of this.map.roads) {
        roads.beginPath();
        road.forEach((p, i) => {
          let ox = 0;
          let oy = 0;
          if (offset !== 0 && i > 0) {
            const prev = road[i - 1];
            const len = Math.hypot(p.x - prev.x, p.y - prev.y) || 1;
            ox = (-(p.y - prev.y) / len) * offset;
            oy = ((p.x - prev.x) / len) * offset;
          }
          if (i === 0) roads.moveTo(p.x + ox, p.y + oy);
          else roads.lineTo(p.x + ox, p.y + oy);
        });
        roads.strokePath();
      }
    };
    strokeRoad(66, 0x1c1812, 0.55);
    strokeRoad(54, 0x3a3426, 0.9);
    strokeRoad(40, 0x433b2b, 0.6);
    strokeRoad(5, 0x2a241a, 0.8, 12);
    strokeRoad(5, 0x2a241a, 0.8, -12);
    for (const road of this.map.roads) for (const p of road) roads.fillStyle(0x433b2b, 0.9).fillCircle(p.x, p.y, 26);

    for (const d of this.map.decor) {
      const key = d.kind === 'puddle' ? 'puddle' : `${d.kind}-${d.variant}`;
      const img = this.add.image(d.x, d.y, key).setDepth(DEPTH.decor).setRotation(d.kind === 'tuft' ? 0 : d.rot).setScale(d.scale);
      if (d.kind === 'bush') img.setDepth(DEPTH.canopy - 0.5);
    }

    this.solids = this.physics.add.staticGroup();
    this.blockers = this.physics.add.staticGroup();
    for (const o of this.map.obstacles) {
      let key: string;
      let scale = 1;
      switch (o.kind) {
        case 'tree':
          key = `tree-${o.variant}`;
          scale = o.r / 40;
          break;
        case 'rock':
          key = `rock-${o.variant}`;
          scale = o.r / 34;
          break;
        case 'crate':
          key = 'crate';
          scale = o.r / 20;
          break;
        case 'pole':
          key = 'pole';
          break;
        case 'wreck':
          key = 'wreck';
          scale = o.r / 44;
          break;
      }
      const img = this.add.image(o.x, o.y, key).setRotation(o.rot).setScale(scale);
      if (o.kind === 'tree') {
        img.setDepth(DEPTH.canopy);
        this.canopies.push(img);
      } else img.setDepth(DEPTH.units - 0.5);
      // Collision body: trees block only at the trunk.
      const bodyR = o.kind === 'tree' ? o.r * 0.32 : o.kind === 'wreck' ? o.r * 0.8 : o.r * 0.85;
      const zone = this.add.zone(o.x, o.y, bodyR * 2, bodyR * 2);
      this.physics.add.existing(zone, true);
      (zone.body as Phaser.Physics.Arcade.StaticBody).setCircle(bodyR);
      this.blockers.add(zone);
      if (o.kind !== 'tree') this.solids.add(zone);
    }

    this.map.towers.forEach((site, i) => this.towers.push(new Tower(this, site, i)));
  }

  private createFx(): void {
    const mk = (key: string, tint: number, cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig) =>
      this.add
        .particles(0, 0, key, { emitting: false, blendMode: 'ADD', tint, ...cfg })
        .setDepth(DEPTH.glow);
    const sparks: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = {
      speed: { min: 120, max: 420 },
      lifespan: { min: 180, max: 480 },
      scale: { start: 1, end: 0.2 },
      alpha: { start: 1, end: 0 },
      rotate: 0,
      angle: { min: 0, max: 360 },
    };
    this.fx = {
      warm: mk('spark', 0xffc46b, sparks),
      red: mk('spark', 0xff4d5e, sparks),
      cyan: mk('spark', PALETTE.towerLight, { ...sparks, speed: { min: 150, max: 600 }, lifespan: { min: 300, max: 900 } }),
      purple: mk('spark', PALETTE.jammer, sparks),
      orange: mk('spark', PALETTE.carrier, sparks),
      green: mk('dot', PALETTE.salvage, { ...sparks, speed: { min: 40, max: 160 } }),
      smoke: this.add
        .particles(0, 0, 'smoke', {
          emitting: false,
          speed: { min: 10, max: 60 },
          lifespan: { min: 600, max: 1300 },
          scale: { start: 0.8, end: 2.2 },
          alpha: { start: 0.55, end: 0 },
          tint: 0x6b7178,
        })
        .setDepth(DEPTH.bullets),
      shards: this.add
        .particles(0, 0, 'shard', {
          emitting: false,
          speed: { min: 80, max: 300 },
          lifespan: { min: 400, max: 900 },
          scale: { start: 1.2, end: 0.6 },
          alpha: { start: 1, end: 0 },
          rotate: { min: 0, max: 360 },
          tint: 0x59616d,
        })
        .setDepth(DEPTH.bullets),
    };
  }

  private applyCameraFx(): void {
    const cam = this.cameras.main;
    if (this.renderer.type !== Phaser.WEBGL || !cam.postFX) return;
    cam.postFX.clear();
    if (getSettings().bloom) cam.postFX.addBloom(0xffffff, 1, 1, 1.1, 1.2, 4);
    cam.postFX.addVignette(0.5, 0.5, 0.92, 0.32);
  }

  private onResize(size: Phaser.Structs.Size): void {
    this.lighting?.resize(size.width, size.height);
  }

  // ------------------------------------------------------------------ state for HUD

  private makeState(): RunState {
    return {
      config: this.cfg,
      map: this.map,
      health: this.player.health,
      maxHealth: this.player.stats.maxHealth,
      battery: this.player.battery,
      batteryMax: this.player.stats.batteryMax,
      lightOn: this.player.lightOn,
      flares: 0,
      flaresUnlocked: false,
      stats: this.player.stats,
      towers: this.towers.map((t) => this.towerView(t)),
      towersOnline: 0,
      elapsed: 0,
      dronesDestroyed: 0,
      damageTaken: 0,
      lightOnSeconds: 0,
      player: { x: this.player.x, y: this.player.y },
      cameraView: { x: 0, y: 0, w: 1, h: 1 },
      explored: (x, y) => this.lighting.isExplored(x, y),
      guardian: null,
      nearTower: null,
      over: false,
    };
  }

  private towerView(t: Tower): TowerView {
    return {
      x: t.x,
      y: t.y,
      final: t.final,
      state: t.status,
      stagesDone: t.repair.stagesDone,
      stageFraction: stageFraction(t.repair),
      jammed: t.jammed,
      locked: this.isLocked(t),
    };
  }

  private isLocked(t: Tower): boolean {
    return t.final && this.towers.some((o) => !o.final && !o.online);
  }

  private syncState(): void {
    const s = this.state;
    const p = this.player;
    s.health = p.health;
    s.maxHealth = p.stats.maxHealth;
    s.battery = p.battery;
    s.batteryMax = p.stats.batteryMax;
    s.lightOn = p.lightOn;
    s.flares = p.stats.flareCharges;
    s.flaresUnlocked = p.stats.flaresUnlocked;
    s.stats = p.stats;
    s.towers = this.towers.map((t) => this.towerView(t));
    s.towersOnline = this.towers.filter((t) => t.online).length;
    s.elapsed = this.clock;
    s.player = { x: p.x, y: p.y };
    const v = this.cameras.main.worldView;
    s.cameraView = { x: v.x, y: v.y, w: v.width, h: v.height };
    s.guardian = this.guardian && this.guardian.active ? { hp: Math.max(0, this.guardian.hp), maxHp: this.guardian.maxHp } : null;
    const near = this.towers.find((t) => !t.online && dist(t, p) < TUNING.repair.ringRadius + 80);
    s.nearTower = near ? this.towerView(near) : null;
    s.over = this.over;
  }

  // ------------------------------------------------------------------ main loop

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05);
    if (this.over) {
      this.drawLights(dt);
      this.updateDrones(dt);
      return;
    }
    this.clock += dt;
    const p = this.player;
    const cam = this.cameras.main;
    const input = this.controls.read(p.x - cam.worldView.x, p.y - cam.worldView.y);

    if (input.pause) {
      this.scene.pause();
      this.scene.launch('Pause');
      return;
    }

    const inTowerLight = this.towers.some((t) => t.online && dist(t, p) < t.lightRadius);
    const lightWas = p.lightOn;
    if (p.step(dt, input, inTowerLight)) {
      sfx.dash();
      this.fx.smoke.explode(4, p.x, p.y);
    }
    if (p.lightOn !== lightWas) sfx.lightToggle(p.lightOn);
    if (p.lightOn) this.state.lightOnSeconds += dt;

    if (input.firing) this.tryFire();
    if (input.flare) this.throwFlare();

    this.updateTowers(dt, input);
    this.updateDrones(dt);
    this.updateTurrets(dt);
    this.updateBullets(dt);
    this.updateSalvage(dt);
    this.updateFlares(dt);
    this.updateSpawns(dt);
    this.updateCanopies();
    this.drawLights(dt);
    this.updateCamera();
    this.updateHints();

    // Low health: heartbeat.
    if (p.health / p.stats.maxHealth < 0.3) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = 0.9;
        sfx.heartbeat();
      }
    }

    this.syncState();
    if (this.debugText) this.updateDebug();
  }

  private tryFire(): void {
    const p = this.player;
    if (p.fireCooldown > 0 || p.dashing) return;
    p.fireCooldown = TUNING.gun.fireInterval * p.stats.fireIntervalMult;
    const spread = (TUNING.gun.spreadDeg * Math.PI) / 180;
    const a = p.aim + (Math.random() - 0.5) * spread;
    const mx = p.x + Math.cos(p.aim) * 34;
    const my = p.y + Math.sin(p.aim) * 34;
    this.spawnBullet(this.pBullets, mx, my, a, TUNING.gun.bulletSpeed, TUNING.gun.bulletDamage * p.stats.damageMult, p.stats.pierce, 'bullet-player', TUNING.gun.bulletLife);
    this.lighting.flash(mx, my, 110, 0.06, PALETTE.muzzle, 0.55);
    this.fx.warm.explode(2, mx, my);
    sfx.shoot();
    if (getSettings().screenShake) this.cameras.main.shake(40, 0.0016);
    // Gunshots are loud: drones nearby hear them even in the dark.
    if (this.noiseTimer <= 0) {
      this.noiseTimer = 0.3;
      for (const d of this.activeDrones) if (dist(d, p) < TUNING.detection.gunshotRange) d.alert(p.x, p.y, 2);
    }
  }

  private spawnBullet(group: Phaser.Physics.Arcade.Group, x: number, y: number, angle: number, speed: number, damage: number, pierce: number, key: string, life: number): void {
    const b = group.get(x, y, key) as Bullet | null;
    if (!b) return;
    b.setActive(true).setVisible(true).setTexture(key).setPosition(x, y).setRotation(angle).setDepth(DEPTH.glow).setBlendMode(Phaser.BlendModes.ADD);
    const body = b.body as Phaser.Physics.Arcade.Body;
    body.enable = true;
    body.setCircle(key === 'bullet-player' ? 4 : 6, key === 'bullet-player' ? 26 : 5, key === 'bullet-player' ? 1 : 5);
    body.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    b.life = life;
    b.damage = damage;
    b.pierce = pierce;
    b.hits.clear();
  }

  private killBullet(b: Bullet): void {
    b.setActive(false).setVisible(false);
    (b.body as Phaser.Physics.Arcade.Body).enable = false;
  }

  private onBulletHitDrone(b: Bullet, d: Drone): void {
    if (!b.active || !d.active || b.hits.has(d)) return;
    b.hits.add(d);
    const angle = b.rotation;
    const dead = d.hurt(b.damage, angle);
    sfx.hit();
    this.fx.warm.explode(4, b.x, b.y);
    if (dead) this.destroyDrone(d);
    if (b.pierce > 0) b.pierce -= 1;
    else this.killBullet(b);
  }

  private onBulletHitWall(b: Bullet): void {
    if (!b.active) return;
    this.fx.warm.explode(3, b.x, b.y);
    this.killBullet(b);
  }

  private onBoltHitPlayer(b: Bullet): void {
    if (!b.active) return;
    this.killBullet(b);
    this.damagePlayer(b.damage, b.x, b.y);
    this.fx.red.explode(6, b.x, b.y);
  }

  private damagePlayer(amount: number, fromX: number, fromY: number): void {
    const p = this.player;
    if (this.god || !p.takeDamage(amount)) return;
    this.state.damageTaken += amount;
    sfx.hurt();
    if (getSettings().screenShake) this.cameras.main.shake(140, 0.007);
    runEvents.emit(RunEvent.Hurt, Math.atan2(fromY - p.y, fromX - p.x));
    if (!p.alive) this.lose();
  }

  // ------------------------------------------------------------------ towers

  private updateTowers(dt: number, input: InputState): void {
    const p = this.player;
    let working = false;
    let workingTower: Tower | null = null;
    for (const t of this.towers) {
      const near = dist(t, p) < TUNING.repair.ringRadius;
      const locked = this.isLocked(t);
      t.jammed = false;
      if (!t.online) {
        for (const d of this.activeDrones) {
          if (d.jamming && ((d.kind === 'jammer' && dist(d, t) < 190) || (d.kind === 'guardian' && t.final))) t.jammed = true;
        }
        const isWorking = near && input.repairHeld && !locked && p.alive;
        if (isWorking) {
          working = true;
          workingTower = t;
          if (t.status === 'dead') t.status = 'repairing';
          if (t.final && this.cfg.mode === 'full' && !this.guardianSpawned) this.spawnGuardian(t);
        }
        if (t.status === 'repairing' || isWorking) {
          const step = stepRepair(t.repair, dt, {
            stages: TUNING.repair.stages,
            stageSeconds: t.stageSeconds,
            speedMultiplier: p.stats.repairSpeedMult,
            decayPerSecond: TUNING.repair.decayPerSecond,
            working: isWorking,
            jammed: t.jammed,
          });
          const before = t.repair.stagesDone;
          t.repair = step.state;
          if (step.stageCompleted && !step.finished) this.onStageComplete(t, before + 1);
          if (step.finished) this.onTowerOnline(t);
          if (isWorking && t.jammed && Math.random() < dt * 3) {
            sfx.jam();
            this.fx.purple.explode(3, t.x + (Math.random() - 0.5) * 50, t.y + (Math.random() - 0.5) * 50);
          }
          if (isWorking && !t.jammed && Math.random() < dt * 6) this.fx.cyan.explode(1, t.x + (Math.random() - 0.5) * 30, t.y + (Math.random() - 0.5) * 30);
        }
      }
      t.update(dt, this.clock, near, locked);
    }
    sfx.setRepairHum(working && !!workingTower && !workingTower.jammed, workingTower ? stageFraction(workingTower.repair) : 0);
    if (working !== this.wasWorking) this.wasWorking = working;

    // Final stand: a steady trickle while the last tower is worked.
    if (working && workingTower?.final) {
      this.trickleTimer -= dt;
      if (this.trickleTimer <= 0) {
        this.trickleTimer = this.cfg.mode === 'full' ? 2.4 : 3.4;
        const kinds = unlockedKinds(this.onlineCount(), this.cfg.mode === 'full');
        this.queueSpawn(this.rng.pick(kinds.filter((k) => k !== 'carrier')), workingTower, 0);
      }
    }
  }

  private onlineCount(): number {
    return this.towers.filter((t) => t.online).length;
  }

  private onStageComplete(t: Tower, stage: number): void {
    sfx.stageComplete();
    this.time.delayedCall(250, () => sfx.alarm());
    this.lighting.flash(t.x, t.y, 260, 0.5, PALETTE.towerLight, 0.5);
    this.fx.cyan.explode(30, t.x, t.y);
    if (getSettings().screenShake) this.cameras.main.shake(160, 0.004);
    runEvents.emit(RunEvent.Banner, { title: `STAGE ${stage} OF 3 COMPLETE`, sub: 'The swarm heard the signal. Wave incoming.', tone: 'warn' });
    const wave = buildWave(
      { towersOnline: this.onlineCount(), totalTowers: this.towers.length, stage, isFinalTower: t.final, fullRun: this.cfg.mode === 'full' },
      this.rng,
    );
    wave.forEach((kind, i) => this.queueSpawn(kind, t, 0.6 + i * 0.35));
  }

  private onTowerOnline(t: Tower): void {
    t.bringOnline();
    sfx.towerOnline();
    this.lighting.flash(t.x, t.y, 700, 1.4, PALETTE.towerLight, 0.7);
    this.fx.cyan.explode(80, t.x, t.y);
    if (getSettings().screenShake) this.cameras.main.shake(400, 0.006);
    // Fog peels back in a widening ring.
    for (let i = 1; i <= 8; i++) this.time.delayedCall(i * 110, () => this.lighting.reveal(t.x, t.y, (TUNING.tower.revealRadius * i) / 8));
    // The burst of light shreds scouts caught near the tower.
    for (const d of [...this.activeDrones]) {
      if (d.kind === 'scout' && dist(d, t) < TUNING.tower.lightRadius) {
        if (d.hurt(999, Math.atan2(d.y - t.y, d.x - t.x))) this.destroyDrone(d);
      }
    }
    if (this.player.stats.turretLevel > 0) t.addTurret();
    // The restored signal patches the player up.
    this.player.heal(TUNING.salvage.towerHeal);

    if (t.final) {
      this.win();
      return;
    }
    const online = this.onlineCount();
    const remaining = this.towers.length - online;
    runEvents.emit(RunEvent.Banner, {
      title: 'TOWER ONLINE',
      sub: remaining === 1 ? 'Final tower unlocked. It will not go quietly.' : `${online} of ${this.towers.length} towers restored.`,
      tone: 'good',
    });
    if (online === 1) this.time.delayedCall(2500, () => this.hint('light', "Scouts won't enter tower light. Use it as a base, and recharge your battery there.", 7000));
    // Offer an upgrade after the light finishes sweeping out.
    this.time.delayedCall(1300, () => {
      if (this.over) return;
      const choices = rollChoices(this.player.stats, this.rng, 3);
      if (choices.length === 0) return;
      this.scene.pause();
      this.scene.launch('Upgrade', { choices });
    });
  }

  private onUpgradeChosen(id: UpgradeId): void {
    const p = this.player;
    const beforeMax = p.stats.maxHealth;
    p.stats = applyUpgrade(p.stats, id);
    if (p.stats.maxHealth > beforeMax) p.heal(p.stats.maxHealth - beforeMax);
    if (id === 'turret') this.towers.filter((t) => t.online).forEach((t) => t.addTurret());
    if (id === 'flare') this.time.delayedCall(400, () => this.hint('flare', this.touch ? 'Tap FLARE to throw one.' : 'Press Q to throw a flare where you aim.', 5000));
    this.scene.resume();
  }

  private updateTurrets(dt: number): void {
    const level = this.player.stats.turretLevel;
    if (level <= 0) return;
    for (const t of this.towers) {
      if (!t.online || !t.turret) continue;
      t.turretCooldown -= dt;
      let best: Drone | null = null;
      let bestD: number = TUNING.tower.turretRange;
      for (const d of this.activeDrones) {
        const dd = dist(d, t);
        if (dd < bestD) {
          bestD = dd;
          best = d;
        }
      }
      if (!best) continue;
      const a = Math.atan2(best.y - t.y, best.x - t.x);
      t.turret.rotation = Phaser.Math.Angle.RotateTo(t.turret.rotation, a, dt * 10);
      if (t.turretCooldown <= 0) {
        t.turretCooldown = TUNING.tower.turretInterval / level;
        const mx = t.x + Math.cos(a) * 20;
        const my = t.y + Math.sin(a) * 20;
        this.spawnBullet(this.pBullets, mx, my, a, 900, TUNING.tower.turretDamage * (1 + (level - 1) * 0.3), 0, 'bullet-player', 0.5);
        this.lighting.flash(mx, my, 70, 0.05, PALETTE.towerLight, 0.4);
      }
    }
  }

  // ------------------------------------------------------------------ drones

  private droneWorld(): DroneWorld {
    const p = this.player;
    const playerInTowerLight = this.towers.some((t) => t.online && dist(t, p) < t.lightRadius);
    let detectRange: number = p.lightOn ? TUNING.detection.lightOnRange : TUNING.detection.lightOffRange;
    if (!p.alive) detectRange = 0;
    const repairTower = this.towers.find((t) => !t.online && t.status === 'repairing' && dist(t, p) < 600) ?? null;
    const finalTower = this.towers.find((t) => t.final)!;
    return {
      player: { x: p.x, y: p.y, alive: p.alive && !this.over, dashing: p.dashing },
      detectRange,
      playerInTowerLight,
      towerLights: this.towers.filter((t) => t.online && t.lightRadius > 10).map((t) => ({ x: t.x, y: t.y, r: t.lightRadius })),
      repairTarget: repairTower ? { x: repairTower.x, y: repairTower.y } : null,
      finalTower: { x: finalTower.x, y: finalTower.y },
      flares: this.flares.map((f) => ({ x: f.x, y: f.y })),
      neighbors: (d) => this.neighbors(d),
      fireBolt: (x, y, a, speed, dmg) => {
        this.spawnBullet(this.eBullets, x, y, a, speed, dmg, 0, 'bullet-enemy', 3);
        sfx.enemyShoot();
        this.lighting.flash(x, y, 60, 0.08, PALETTE.enemy, 0.4);
      },
      spawn: (kind, x, y, parent) => this.spawnDrone(kind, x, y, 'hunt', parent),
      hitPlayer: (d, dmg) => {
        this.damagePlayer(dmg, d.x, d.y);
        this.fx.red.explode(8, (d.x + p.x) / 2, (d.y + p.y) / 2);
      },
      worldW: this.map.width,
      worldH: this.map.height,
      time: this.clock,
    };
  }

  private rebuildGrid(): void {
    this.grid.clear();
    this.activeDrones = [];
    for (const obj of this.drones.getChildren()) {
      const d = obj as Drone;
      if (!d.active) continue;
      this.activeDrones.push(d);
      const k = this.cellKey(d.x, d.y);
      const list = this.grid.get(k);
      if (list) list.push(d);
      else this.grid.set(k, [d]);
    }
  }

  private cellKey(x: number, y: number): number {
    return Math.floor(x / 96) * 10000 + Math.floor(y / 96);
  }

  private neighbors(d: Drone): Vec[] {
    const out: Vec[] = [];
    const cx = Math.floor(d.x / 96);
    const cy = Math.floor(d.y / 96);
    for (let gx = cx - 1; gx <= cx + 1; gx++)
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const list = this.grid.get(gx * 10000 + gy);
        if (list) for (const o of list) if (o !== d) out.push(o);
      }
    return out;
  }

  private updateDrones(dt: number): void {
    this.rebuildGrid();
    const world = this.droneWorld();
    for (const d of this.activeDrones) d.tick(dt, world);
    this.noiseTimer -= dt;
  }

  private spawnDrone(kind: DroneKind, x: number, y: number, state: 'patrol' | 'hunt', parent?: Drone): Drone | null {
    if (kind !== 'guardian' && this.activeDrones.length >= TUNING.spawns.maxDrones) return null;
    const d = this.drones.get(x, y) as Drone | null;
    if (!d) return null;
    d.reset(kind, x, y, healthScale(this.onlineCount()), state);
    if (parent) {
      d.parent = parent;
      parent.children += 1;
    }
    if (state === 'hunt') d.alert(this.player.x, this.player.y, 6);
    this.activeDrones.push(d);
    this.fx.smoke.explode(2, x, y);
    return d;
  }

  private destroyDrone(d: Drone): void {
    if (!d.active) return;
    const big = d.kind === 'carrier' || d.kind === 'guardian';
    const x = d.x;
    const y = d.y;
    const color = d.kind === 'jammer' ? 'purple' : d.kind === 'carrier' ? 'orange' : 'red';
    this.fx[color].explode(big ? 50 : 18, x, y);
    this.fx.warm.explode(big ? 30 : 10, x, y);
    this.fx.shards.explode(big ? 24 : 7, x, y);
    this.fx.smoke.explode(big ? 10 : 3, x, y);
    this.lighting.flash(x, y, big ? 420 : 170, big ? 0.6 : 0.25, d.kind === 'jammer' ? PALETTE.jammer : PALETTE.muzzle, 0.6);
    sfx.explode(big ? 2 : 1);
    if (getSettings().screenShake) this.cameras.main.shake(big ? 380 : 70, big ? 0.012 : 0.0025);
    this.state.dronesDestroyed += 1;
    d.kill();
    const idx = this.activeDrones.indexOf(d);
    if (idx >= 0) this.activeDrones.splice(idx, 1);

    // Salvage.
    const drops = d.kind === 'guardian' ? 8 : d.kind === 'carrier' ? 3 : 1;
    for (let i = 0; i < drops; i++) {
      const r = Math.random();
      const kind = r < TUNING.salvage.kitDropChance * (big ? 3 : 1) ? 'kit' : r < TUNING.salvage.cellDropChance + (big ? 0.4 : 0) ? 'cell' : null;
      if (kind) this.dropSalvage(kind, x + (Math.random() - 0.5) * (big ? 80 : 10), y + (Math.random() - 0.5) * (big ? 80 : 10));
    }

    if (d === this.guardian) {
      this.guardian = null;
      runEvents.emit(RunEvent.Banner, { title: 'GUARDIAN DOWN', sub: 'Finish the repair.', tone: 'good' });
      this.time.timeScale = 0.4;
      this.time.delayedCall(300, () => (this.time.timeScale = 1));
    }
  }

  private spawnGuardian(t: Tower): void {
    this.guardianSpawned = true;
    const a = this.rng.range(0, Math.PI * 2);
    const x = Phaser.Math.Clamp(t.x + Math.cos(a) * 750, 120, this.map.width - 120);
    const y = Phaser.Math.Clamp(t.y + Math.sin(a) * 750, 120, this.map.height - 120);
    this.guardian = this.spawnDrone('guardian', x, y, 'hunt');
    sfx.guardianRoar();
    if (getSettings().screenShake) this.cameras.main.shake(700, 0.008);
    runEvents.emit(RunEvent.Banner, { title: 'GUARDIAN INBOUND', sub: 'It jams the final tower. Bring it down.', tone: 'warn' });
  }

  // ------------------------------------------------------------------ spawning

  private queueSpawn(kind: DroneKind, near: Vec, delay: number): void {
    this.pending.push({ kind, at: this.clock + delay, near: { x: near.x, y: near.y } });
  }

  /** A point near `around` but off-screen and out of tower light. */
  private darkPointNear(around: Vec, minD: number, maxD: number): Vec {
    const v = this.cameras.main.worldView;
    for (let i = 0; i < 30; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const d = this.rng.range(minD, maxD);
      const p = { x: around.x + Math.cos(a) * d, y: around.y + Math.sin(a) * d };
      if (p.x < 60 || p.y < 60 || p.x > this.map.width - 60 || p.y > this.map.height - 60) continue;
      if (this.towers.some((t) => t.online && dist(t, p) < t.lightRadius + 90)) continue;
      const onScreen = p.x > v.x - 40 && p.x < v.right + 40 && p.y > v.y - 40 && p.y < v.bottom + 40;
      if (onScreen && i < 24) continue;
      return p;
    }
    return { x: Phaser.Math.Clamp(around.x + maxD, 60, this.map.width - 60), y: Phaser.Math.Clamp(around.y, 60, this.map.height - 60) };
  }

  private updateSpawns(dt: number): void {
    // Queued wave drones.
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i];
      if (this.clock >= s.at) {
        this.pending.splice(i, 1);
        const pos = this.darkPointNear(s.near, 620, 860);
        const d = this.spawnDrone(s.kind, pos.x, pos.y, 'hunt');
        if (d) d.wave = true;
      }
    }

    // Ambient patrols in the dark; more as towers come online.
    this.patrolTimer -= dt;
    if (this.patrolTimer <= 0 && this.clock > 6) {
      const online = this.onlineCount();
      this.patrolTimer = patrolInterval(online, TUNING.spawns.patrolInterval, TUNING.spawns.patrolIntervalMin);
      const patrols = this.activeDrones.filter((d) => !d.wave && d.kind !== 'guardian').length;
      if (patrols < maxPatrols(online, TUNING.spawns.maxPatrols, TUNING.spawns.maxPatrolsPerTower)) {
        const kinds = unlockedKinds(online, this.cfg.mode === 'full').filter((k) => k !== 'carrier' || online >= 4);
        const kind = this.rng.weighted(kinds, (k) => (k === 'scout' ? 6 : k === 'gunner' ? 3 : 1));
        const pos = this.darkPointNear(this.player, 750, 1300);
        const group = kind === 'scout' ? this.rng.int(2, 3 + Math.floor(online / 2)) : 1;
        for (let i = 0; i < group; i++) this.spawnDrone(kind, pos.x + (Math.random() - 0.5) * 60, pos.y + (Math.random() - 0.5) * 60, 'patrol');
      }
    }
  }

  // ------------------------------------------------------------------ bullets, salvage, flares

  private updateBullets(dt: number): void {
    for (const group of [this.pBullets, this.eBullets]) {
      for (const obj of group.getChildren()) {
        const b = obj as Bullet;
        if (!b.active) continue;
        b.life -= dt;
        if (b.life <= 0 || b.x < 0 || b.y < 0 || b.x > this.map.width || b.y > this.map.height) this.killBullet(b);
      }
    }
  }

  private dropSalvage(kind: 'cell' | 'kit', x: number, y: number): void {
    const img = this.add.image(x, y, kind).setDepth(DEPTH.pickups);
    this.tweens.add({ targets: img, scale: { from: 0.2, to: 1 }, duration: 250, ease: 'Back.easeOut' });
    this.salvage.push({ img, kind, life: TUNING.salvage.lifetime });
    if (!this.hintsShown.has('salvage')) this.hint('salvage', 'Grab salvage before it fades. Cells refill your battery.', 5000);
  }

  private updateSalvage(dt: number): void {
    const p = this.player;
    for (let i = this.salvage.length - 1; i >= 0; i--) {
      const s = this.salvage[i];
      s.life -= dt;
      const d = dist(s.img, p);
      if (d < 110 && p.alive) {
        const pull = (1 - d / 110) * 600 * dt;
        s.img.x += ((p.x - s.img.x) / (d || 1)) * pull;
        s.img.y += ((p.y - s.img.y) / (d || 1)) * pull;
      }
      if (d < 26 && p.alive) {
        if (s.kind === 'cell') p.battery = Math.min(p.stats.batteryMax, p.battery + TUNING.battery.cellRestore);
        else p.heal(TUNING.salvage.kitHeal);
        sfx.pickup(s.kind);
        this.fx.green.explode(10, s.img.x, s.img.y);
        s.img.destroy();
        this.salvage.splice(i, 1);
        continue;
      }
      s.img.rotation += dt * 1.5;
      if (s.life < 2) s.img.setAlpha(Math.floor(s.life * 8) % 2 ? 0.25 : 1);
      if (s.life <= 0) {
        s.img.destroy();
        this.salvage.splice(i, 1);
      }
    }
  }

  private throwFlare(): void {
    const p = this.player;
    if (!p.stats.flaresUnlocked || p.stats.flareCharges <= 0) return;
    p.stats = { ...p.stats, flareCharges: p.stats.flareCharges - 1 };
    const tx = Phaser.Math.Clamp(p.x + Math.cos(p.aim) * TUNING.flare.throwDistance, 40, this.map.width - 40);
    const ty = Phaser.Math.Clamp(p.y + Math.sin(p.aim) * TUNING.flare.throwDistance, 40, this.map.height - 40);
    const img = this.add.image(p.x, p.y, 'flare').setDepth(DEPTH.glow);
    const glow = this.add.image(p.x, p.y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(PALETTE.flareLight).setDepth(DEPTH.glow).setScale(0.5);
    const f: Flare = { x: tx, y: ty, life: TUNING.flare.duration, img, glow };
    this.tweens.add({ targets: [img, glow], x: tx, y: ty, duration: 380, ease: 'Quad.easeOut' });
    this.tweens.add({ targets: img, rotation: 8, duration: 380 });
    this.tweens.add({ targets: glow, scale: (TUNING.flare.radius * 2) / 64 / 2.2, duration: 500, delay: 300 });
    this.flares.push(f);
    sfx.flare();
  }

  private updateFlares(dt: number): void {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.life -= dt;
      f.glow.setAlpha(0.35 + Math.random() * 0.15);
      if (Math.random() < dt * 20) this.fx.red.explode(1, f.x, f.y);
      if (f.life <= 0) {
        f.img.destroy();
        f.glow.destroy();
        this.flares.splice(i, 1);
      }
    }
  }

  private updateCanopies(): void {
    const p = this.player;
    for (const c of this.canopies) {
      const d = Math.abs(c.x - p.x) + Math.abs(c.y - p.y);
      c.setAlpha(d < 70 ? 0.55 : 1);
    }
  }

  // ------------------------------------------------------------------ lighting & camera

  private drawLights(dt: number): void {
    const L = this.lighting;
    const p = this.player;
    L.begin();
    // Online towers.
    for (const t of this.towers) {
      if (t.online && t.lightRadius > 5) L.radial(t.x, t.y, t.lightRadius * 1.25, 1);
      else L.radial(t.x + 42, t.y - 42, 40, 0.5);
    }
    // Flares.
    for (const f of this.flares) L.radial(f.x, f.y, TUNING.flare.radius * (0.9 + Math.random() * 0.15), 1);
    // The player's own small pool of light, and the flashlight.
    if (p.active) {
      L.radial(p.x, p.y, TUNING.player.personalLightRadius * (p.lightOn ? 1 : 0.75), p.lightOn ? 0.9 : 0.55);
      const k = p.lightIntensity();
      if (k > 0) L.cone(p.x, p.y, p.aim, TUNING.player.flashlightRange, k);
      this.coneGlow
        .setPosition(p.x, p.y)
        .setRotation(p.aim)
        .setScale(TUNING.player.flashlightRange / 500)
        .setAlpha(0.13 * k);
      // Explore as you go: the flashlight reveals farther than the dark.
      if (p.lightOn) {
        L.reveal(p.x + Math.cos(p.aim) * 200, p.y + Math.sin(p.aim) * 200, 260);
        L.reveal(p.x, p.y, 220);
      } else L.reveal(p.x, p.y, 170);
    }
    // Bullets carry a little light with them.
    let budget = 40;
    for (const obj of this.pBullets.getChildren()) {
      const b = obj as Bullet;
      if (b.active && budget-- > 0) L.radial(b.x, b.y, 50, 0.5);
    }
    for (const obj of this.eBullets.getChildren()) {
      const b = obj as Bullet;
      if (b.active && budget-- > 0) L.radial(b.x, b.y, 40, 0.4);
    }
    for (const s of this.salvage) L.radial(s.img.x, s.img.y, 40, 0.5);
    L.drawTemps(dt);
  }

  private updateCamera(): void {
    const cam = this.cameras.main;
    const p = this.player;
    // Look ahead toward the aim so you see what you're shooting at.
    const look = this.controls.usingPad ? 110 : 90;
    const ox = -Math.cos(p.aim) * look;
    const oy = -Math.sin(p.aim) * look;
    cam.followOffset.x += (ox - cam.followOffset.x) * 0.06;
    cam.followOffset.y += (oy - cam.followOffset.y) * 0.06;
  }

  // ------------------------------------------------------------------ hints

  private hint(id: string, text: string, ms: number): void {
    if (this.hintsShown.has(id) || this.over) return;
    this.hintsShown.add(id);
    runEvents.emit(RunEvent.Hint, { text, ms });
  }

  private updateHints(): void {
    const p = this.player;
    if (this.clock > 8) this.hint('flashlight', this.touch ? 'Tap LIGHT to switch your flashlight. Drones spot it from far away.' : 'F switches your flashlight. Drones spot it from far away.', 7000);
    if (this.clock > 22) this.hint('dash', this.touch ? 'Tap DASH to dodge through danger.' : 'SPACE dashes through danger. It costs a little battery.', 5000);
    const near = this.towers.find((t) => !t.online && dist(t, p) < 360);
    if (near && !this.isLocked(near) && this.onlineCount() === 0)
      this.hint('repair', this.touch ? 'Stand in the ring to repair. Each stage calls a wave.' : 'Stand in the ring and hold E to repair. Each stage calls a wave.', 7000);
    if (near && this.isLocked(near)) this.hint('locked', 'This is the final tower. Restore the others first.', 5000);
    if (p.battery < 30 && p.lightOn) this.hint('battery', 'Battery low. Switch the light off to recharge, or stand in tower light.', 6000);
  }

  // ------------------------------------------------------------------ end of run

  private win(): void {
    this.over = true;
    sfx.setRepairHum(false);
    runEvents.emit(RunEvent.Banner, { title: 'SIGNAL RESTORED', sub: 'The valley is lit. The swarm falls silent.', tone: 'good' });
    const drones = [...this.activeDrones];
    drones.forEach((d, i) => this.time.delayedCall(100 + i * 70, () => this.destroyDrone(d)));
    this.lighting.flash(this.player.x, this.player.y, 1600, 2.5, PALETTE.towerLight, 0.4);
    this.tweens.add({ targets: this.lighting, darknessAlpha: 0.55, duration: 2500 });
    this.time.delayedCall(3600, () => this.finish(true));
  }

  private lose(): void {
    if (this.over) return;
    this.over = true;
    sfx.setRepairHum(false);
    const p = this.player;
    this.fx.red.explode(40, p.x, p.y);
    this.fx.smoke.explode(12, p.x, p.y);
    sfx.explode(2);
    p.setVisible(false);
    p.headlamp.setVisible(false);
    (p.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    this.coneGlow.setVisible(false);
    this.time.timeScale = 0.5;
    this.tweens.timeScale = 0.5;
    this.physics.world.timeScale = 2;
    runEvents.emit(RunEvent.Banner, { title: 'SIGNAL LOST', sub: 'The dark takes the valley.', tone: 'warn' });
    this.time.delayedCall(1300, () => this.finish(false));
  }

  private finish(won: boolean): void {
    this.time.timeScale = 1;
    this.tweens.timeScale = 1;
    this.physics.world.timeScale = 1;
    const result: RunResult = {
      mode: this.cfg.mode,
      map: this.cfg.map,
      won,
      seconds: this.clock,
      damageTaken: this.state.damageTaken,
      lightOnSeconds: this.state.lightOnSeconds,
      dronesDestroyed: this.state.dronesDestroyed,
      towersOnline: this.onlineCount(),
    };
    this.cameras.main.fadeOut(600, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.stop('Hud');
      this.scene.start('End', { result, config: this.cfg });
    });
  }

  private cleanup(): void {
    runEvents.off(RunEvent.UpgradeChosen, this.onUpgradeChosen, this);
    this.scale.off('resize', this.onResize, this);
    this.events.off('tower-spark');
    sfx.setRepairHum(false);
    sfx.stopAmbience();
    this.lighting?.destroy();
    this.towers.forEach((t) => t.destroy());
  }

  // ------------------------------------------------------------------ debug tools

  private setupDebug(): void {
    const kb = this.input.keyboard!;
    kb.on('keydown-BACKTICK', () => {
      if (this.debugText) {
        this.debugText.destroy();
        this.debugText = null;
      } else {
        this.debugText = this.add
          .text(10, 120, '', { fontFamily: 'monospace', fontSize: '12px', color: '#9dff6a', backgroundColor: 'rgba(0,0,0,0.6)', padding: { x: 6, y: 4 } })
          .setScrollFactor(0)
          .setDepth(1000);
      }
    });
    kb.on('keydown-ONE', () => {
      if (!this.debugText) return;
      const t = this.towers.find((x) => !x.online && dist(x, this.player) < 300);
      if (t) t.repair = { progress: t.repair.stagesDone + 0.99, stagesDone: t.repair.stagesDone };
    });
    kb.on('keydown-TWO', () => this.debugText && [...this.activeDrones].forEach((d) => d.kind !== 'guardian' && this.destroyDrone(d)));
    kb.on('keydown-THREE', () => this.debugText && (this.god = !this.god));
    kb.on('keydown-FOUR', () => {
      if (!this.debugText) return;
      const t = this.towers.find((x) => !x.online && !this.isLocked(x));
      if (t) this.player.setPosition(t.x, t.y + 60);
    });
  }

  private updateDebug(): void {
    const t = this.debugText!;
    t.setText(
      [
        `fps ${this.game.loop.actualFps.toFixed(0)}  drones ${this.activeDrones.length}  pending ${this.pending.length}`,
        `god ${this.god}  battery ${this.player.battery.toFixed(0)}  online ${this.onlineCount()}/${this.towers.length}`,
        `seed ${this.cfg.seed}`,
        '1 finish stage (near tower)  2 kill drones  3 god  4 warp to tower',
      ].join('\n'),
    );
  }

  /** Used by the HUD minimap and arrows. */
  getDroneDots(): Vec[] {
    return this.activeDrones.filter((d) => inCone(this.player, this.player.aim, Math.PI, 2000, d)).map((d) => ({ x: d.x, y: d.y }));
  }

  /** Total drones alive, for the debug overlay and tests. */
  get droneCount(): number {
    return this.activeDrones.length;
  }

  /** Used by the end screen when it needs the drone specs. */
  static readonly droneSpecs = DRONES;
}
