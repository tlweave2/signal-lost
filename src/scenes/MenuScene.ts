import Phaser from 'phaser';
import { FONT, MONO, PALETTE } from '../art/palette';
import { sfx } from '../audio/sfx';
import { CLASSIC_SEED } from '../logic/mapgen';
import { formatTime, recordKey, emptyRecord } from '../logic/records';
import { getRecords } from '../systems/settingsStore';
import type { MapKind, RunConfig, RunMode } from '../systems/run';
import { isTouchDevice } from '../systems/controls';
import { openSettings } from '../ui/settingsPanel';
import { FocusList, NeonButton, panel, title } from '../ui/widgets';

/** Title screen: a living night scene behind the run choices. */
export class MenuScene extends Phaser.Scene {
  private mapKind: MapKind = 'classic';
  private list!: FocusList;
  private layer!: Phaser.GameObjects.Container;
  private backdrop!: Phaser.GameObjects.Container;
  private beam!: Phaser.GameObjects.Image;
  private modal: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Menu');
  }

  create(): void {
    this.modal = null;
    this.cameras.main.fadeIn(500, 0, 0, 0);
    this.buildBackdrop();
    this.buildMenu();
    this.scale.on('resize', this.rebuild, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', this.rebuild, this));
    // Browsers only allow sound after a gesture.
    this.input.once('pointerdown', () => sfx.unlock());
    this.input.keyboard?.once('keydown', () => sfx.unlock());
  }

  update(time: number): void {
    if (this.beam) this.beam.rotation = -Math.PI / 2 + Math.sin(time / 2600) * 0.9;
  }

  private rebuild(): void {
    this.backdrop.destroy();
    this.layer.destroy();
    this.list.destroy();
    this.buildBackdrop();
    this.buildMenu();
    if (this.modal) this.list.enabled = false;
  }

  private buildBackdrop(): void {
    const { width, height } = this.scale;
    const c = this.add.container(0, 0);
    this.backdrop = c;
    c.add(this.add.tileSprite(0, 0, width, height, 'ground').setOrigin(0).setTint(0x6f8a86));
    // A few props scattered across the field.
    const rng = new Phaser.Math.RandomDataGenerator(['signal']);
    for (let i = 0; i < 22; i++) {
      const key = rng.pick(['tree-0', 'tree-1', 'tree-2', 'rock-0', 'rock-1', 'bush-0', 'bush-2', 'tuft-1', 'pebbles-0']);
      c.add(this.add.image(rng.between(0, width), rng.between(0, height), key).setScale(rng.realInRange(0.7, 1.1)).setTint(0x8aa09c));
    }
    // The darkness, with a tower's sweeping beam cut out of it.
    const towerX = width * 0.78;
    const towerY = height * 0.66;
    const dark = this.add.renderTexture(0, 0, width, height).setOrigin(0);
    dark.fill(PALETTE.night, 0.9);
    const stamp = this.make.image({ key: 'light-radial', add: false });
    stamp.setScale(1.7).setPosition(towerX, towerY);
    dark.erase(stamp);
    c.add(dark);
    c.add(this.add.image(towerX, towerY, 'glow').setTint(PALETTE.towerLight).setBlendMode(Phaser.BlendModes.ADD).setScale(4).setAlpha(0.35));
    c.add(this.add.image(towerX, towerY - 10, 'tower-on').setScale(0.9));
    this.beam = this.add.image(towerX, towerY - 60, 'light-cone').setOrigin(6 / 512, 0.5).setScale(2.2, 1.2).setTint(PALETTE.towerLight).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.22);
    c.add(this.beam);
    // Drifting embers.
    const embers = this.add.particles(0, 0, 'spark', {
      x: { min: 0, max: width },
      y: height + 10,
      lifespan: 9000,
      speedY: { min: -30, max: -60 },
      speedX: { min: -10, max: 10 },
      scale: { start: 0.5, end: 0 },
      alpha: { start: 0.7, end: 0 },
      tint: [PALETTE.towerLight, PALETTE.flashlight],
      frequency: 260,
      blendMode: 'ADD',
    });
    embers.fastForward(9000);
    c.add(embers);
    // Hostile eyes drifting at the edge of the light.
    for (let i = 0; i < 5; i++) {
      const eye = this.add.image(rng.between(40, width * 0.55), rng.between(60, height - 60), 'glow').setTint(PALETTE.enemy).setScale(0.35).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: eye, x: eye.x + rng.between(-120, 120), y: eye.y + rng.between(-80, 80), alpha: { from: 0.9, to: 0.2 }, duration: rng.between(2500, 4500), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      c.add(eye);
    }
    const cam = this.cameras.main;
    if (this.renderer.type === Phaser.WEBGL && cam.postFX) {
      cam.postFX.clear();
      cam.postFX.addVignette(0.5, 0.5, 0.9, 0.35);
    }
  }

  private buildMenu(): void {
    const { width, height } = this.scale;
    const compact = width < 760;
    const c = this.add.container(0, 0);
    this.layer = c;
    const cx = compact ? width / 2 : Math.max(250, width * 0.3);
    let y = Math.max(90, height * 0.16);
    const t = title(this, cx, y, 'SIGNAL LOST', compact ? 46 : 72);
    c.add(t);
    this.tweens.add({ targets: t, alpha: { from: 1, to: 0.82 }, duration: 90, yoyo: true, repeat: -1, repeatDelay: 3800 });
    y += compact ? 44 : 60;
    c.add(this.add.text(cx, y, 'Repair the towers. Light the valley. Survive the swarm.', { fontFamily: FONT, fontSize: compact ? '15px' : '18px', color: PALETTE.uiDim, align: 'center', wordWrap: { width: width - 40 } }).setOrigin(0.5));

    y += compact ? 54 : 70;
    const gap = compact ? 62 : 72;
    const bw = compact ? Math.min(320, width - 40) : 340;
    const short = new NeonButton(this, cx, y, 'QUICK RUN', () => this.start('short'), { width: bw, sub: '3 towers · about 5 minutes' });
    const full = new NeonButton(this, cx, y + gap, 'FULL RUN', () => this.start('full'), { width: bw, sub: '7 towers · the guardian waits at the end', accent: PALETTE.uiWarm });
    const mapBtn: NeonButton = new NeonButton(this, cx, y + gap * 2, this.mapLabel(), () => {
      this.mapKind = this.mapKind === 'classic' ? 'random' : 'classic';
      mapBtn.setText(this.mapLabel(), this.mapSub());
      this.drawRecords();
    }, { width: bw, sub: this.mapSub(), fontSize: 18 });
    const how = new NeonButton(this, cx, y + gap * 3 - 4, 'HOW TO PLAY', () => this.openHowTo(), { width: bw, height: 44, fontSize: 18 });
    const set = new NeonButton(this, cx, y + gap * 3 + 48, 'SETTINGS', () => this.openModal((done) => openSettings(this, done)), { width: bw, height: 44, fontSize: 18 });
    const cred = new NeonButton(this, cx, y + gap * 3 + 100, 'CREDITS', () => this.openCredits(), { width: bw, height: 44, fontSize: 18 });
    const buttons = [short, full, mapBtn, how, set, cred];
    c.add(buttons);
    this.list = new FocusList(this, buttons);

    if (!compact) this.drawRecords();
    c.add(this.add.text(width - 12, height - 10, 'v0.1 · made with Phaser + TypeScript', { fontFamily: MONO, fontSize: '11px', color: PALETTE.uiDim }).setOrigin(1, 1).setAlpha(0.6));
  }

  private recordsText?: Phaser.GameObjects.Container;

  private drawRecords(): void {
    this.recordsText?.destroy();
    const { width, height } = this.scale;
    if (width < 760) return;
    const x = width * 0.74;
    const y = height * 0.22;
    const box = this.add.container(0, 0);
    this.recordsText = box;
    this.layer.add(box);
    box.add(panel(this, x, y + 70, 300, 170));
    box.add(this.add.text(x, y + 6, `RECORDS · ${this.mapKind.toUpperCase()} MAP`, { fontFamily: FONT, fontSize: '16px', fontStyle: '700', color: PALETTE.uiCyan }).setOrigin(0.5).setLetterSpacing(3));
    const records = getRecords();
    const line = (mode: RunMode, label: string, row: number) => {
      const r = records[recordKey(mode, this.mapKind)] ?? emptyRecord();
      const best = r.bestSeconds !== null ? formatTime(r.bestSeconds) : '--:--';
      const badges = [r.noDamageWin ? 'UNTOUCHED' : '', r.ghostWin ? 'GHOST' : ''].filter(Boolean).join(' · ');
      box.add(this.add.text(x - 130, y + 36 + row * 62, label, { fontFamily: FONT, fontSize: '17px', fontStyle: '700', color: PALETTE.uiText }));
      box.add(this.add.text(x + 130, y + 36 + row * 62, best, { fontFamily: MONO, fontSize: '17px', color: PALETTE.uiWarm }).setOrigin(1, 0));
      box.add(this.add.text(x - 130, y + 60 + row * 62, `${r.wins} wins / ${r.runs} runs${badges ? ` · ${badges}` : ''}`, { fontFamily: FONT, fontSize: '13px', color: PALETTE.uiDim }));
    };
    line('short', 'QUICK RUN', 0);
    line('full', 'FULL RUN', 1);
  }

  private mapLabel(): string {
    return `MAP: ${this.mapKind === 'classic' ? 'CLASSIC' : 'RANDOM'}`;
  }

  private mapSub(): string {
    return this.mapKind === 'classic' ? 'The same valley every time. Best for records.' : 'A new valley each run.';
  }

  private start(mode: RunMode): void {
    if (this.modal) return;
    sfx.unlock();
    const cfg: RunConfig = { mode, map: this.mapKind, seed: this.mapKind === 'classic' ? CLASSIC_SEED : Math.floor(Math.random() * 2 ** 31) };
    this.list.enabled = false;
    this.cameras.main.fadeOut(450, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Game', cfg));
  }

  private openModal(build: (done: () => void) => Phaser.GameObjects.Container): void {
    if (this.modal) return;
    this.list.enabled = false;
    this.modal = build(() => {
      this.modal = null;
      this.time.delayedCall(0, () => (this.list.enabled = true));
    });
  }

  private openText(heading: string, body: string[]): void {
    this.openModal((done) => {
      const { width, height } = this.scale;
      const w = Math.min(620, width - 24);
      const h = Math.min(height - 24, 120 + body.length * 30 + 60);
      const root = this.add.container(0, 0).setDepth(500);
      root.add(this.add.rectangle(0, 0, width, height, 0x000000, 0.6).setOrigin(0).setInteractive());
      root.add(panel(this, width / 2, height / 2, w, h));
      root.add(this.add.text(width / 2, height / 2 - h / 2 + 34, heading, { fontFamily: FONT, fontSize: '26px', fontStyle: '700', color: PALETTE.uiCyan }).setOrigin(0.5).setLetterSpacing(5));
      root.add(
        this.add
          .text(width / 2 - w / 2 + 28, height / 2 - h / 2 + 70, body.join('\n'), { fontFamily: FONT, fontSize: width < 520 ? '14px' : '17px', color: PALETTE.uiText, lineSpacing: 8, wordWrap: { width: w - 56 } })
          .setOrigin(0, 0),
      );
      let list: FocusList | null = null;
      const close = () => {
        list?.destroy();
        root.destroy();
        done();
      };
      const back = new NeonButton(this, width / 2, height / 2 + h / 2 - 38, 'BACK', close, { width: 200, height: 42, fontSize: 18, accent: PALETTE.uiWarm });
      root.add(back);
      list = new FocusList(this, [back], close);
      return root;
    });
  }

  private openHowTo(): void {
    const touch = isTouchDevice();
    this.openText('HOW TO PLAY', [
      'Find the dead radio towers and bring them back online.',
      touch ? 'Left stick moves. Right stick aims and fires.' : 'WASD moves. Aim with the mouse and click to shoot.',
      touch ? 'Stand inside a tower ring to repair it.' : 'Stand inside a tower ring and hold E to repair it.',
      'Each repair stage calls a drone wave. Hold the ring.',
      touch ? 'LIGHT switches your flashlight. DASH dodges.' : 'F switches your flashlight. SPACE dashes. Q throws a flare.',
      'Your light finds drones, and it lets drones find you.',
      'Lit towers recharge your battery. Scouts avoid their light.',
      'Pick an upgrade each time a tower comes online.',
      'Gamepad works too: sticks, RT fires, A dashes, X repairs, Y light.',
    ]);
  }

  private openCredits(): void {
    this.openText('CREDITS', [
      'Design, code, art and sound: Tim, built with Claude.',
      'Every sprite is drawn in code with the Canvas API.',
      'Every sound is synthesized live with the Web Audio API.',
      'Built with Phaser 3, TypeScript and Vite.',
      'No outside art or audio files are used.',
    ]);
  }
}
