import Phaser from 'phaser';
import { FONT, MONO, PALETTE } from '../art/palette';
import { TUNING } from '../config/tuning';
import { formatTime } from '../logic/records';
import { RunEvent, runEvents, type BannerEvent, type RunState } from '../systems/run';
import { isTouchDevice, touchState } from '../systems/controls';
import { getSettings } from '../systems/settingsStore';
import type { GameScene } from './GameScene';

const MINIMAP_REFRESH_MS = 250;

interface Stick {
  id: number;
  baseX: number;
  baseY: number;
  base: Phaser.GameObjects.Image;
  knob: Phaser.GameObjects.Image;
}

/** Everything drawn over the game in screen space: bars, minimap, arrows, banners, hints, touch controls. */
export class HudScene extends Phaser.Scene {
  private state!: RunState;
  private touch = false;

  private bars!: Phaser.GameObjects.Graphics;
  private healthText!: Phaser.GameObjects.Text;
  private batteryText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private towerText!: Phaser.GameObjects.Text;
  private flareText!: Phaser.GameObjects.Text;
  private promptText!: Phaser.GameObjects.Text;
  private fpsText!: Phaser.GameObjects.Text;
  private arrows!: Phaser.GameObjects.Graphics;
  private hurtFx!: Phaser.GameObjects.Graphics;
  private hurtFlash!: Phaser.GameObjects.Rectangle;
  private lowPulse!: Phaser.GameObjects.Rectangle;
  private reticle!: Phaser.GameObjects.Image;

  private mini!: Phaser.GameObjects.RenderTexture;
  private miniFog!: Phaser.GameObjects.Graphics;
  private miniDyn!: Phaser.GameObjects.Graphics;
  private miniFrame!: Phaser.GameObjects.Graphics;
  private miniSize = 170;
  private miniH = 170;
  private miniAt = 0;

  private bannerBox!: Phaser.GameObjects.Container;
  private bannerTitle!: Phaser.GameObjects.Text;
  private bannerSub!: Phaser.GameObjects.Text;
  private bannerQueue: BannerEvent[] = [];
  private bannerBusy = false;

  private hintBox!: Phaser.GameObjects.Container;
  private hintBg!: Phaser.GameObjects.Graphics;
  private hintText!: Phaser.GameObjects.Text;
  private hintTimer?: Phaser.Time.TimerEvent;

  private hurtAngles: { angle: number; life: number }[] = [];

  private moveStick: Stick | null = null;
  private aimStick: Stick | null = null;
  private touchButtons: Phaser.GameObjects.Container[] = [];

  constructor() {
    super('Hud');
  }

  init(data: { state: RunState }): void {
    this.state = data.state;
    this.hurtAngles = [];
    this.bannerQueue = [];
    this.bannerBusy = false;
    this.moveStick = null;
    this.aimStick = null;
    this.touchButtons = [];
  }

  create(): void {
    this.touch = isTouchDevice();
    touchState.active = this.touch;
    const mono = (size: number, color: string) => ({ fontFamily: MONO, fontSize: `${size}px`, color });
    const font = (size: number, color: string, bold = true) => ({ fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? '700' : '400' });

    this.lowPulse = this.add.rectangle(0, 0, 10, 10, 0xff2030, 0).setOrigin(0);
    this.hurtFlash = this.add.rectangle(0, 0, 10, 10, 0xff2030, 0).setOrigin(0);
    this.hurtFx = this.add.graphics();
    this.arrows = this.add.graphics();
    this.bars = this.add.graphics();
    this.healthText = this.add.text(0, 0, '', mono(12, PALETTE.uiText));
    this.batteryText = this.add.text(0, 0, '', mono(12, PALETTE.uiText));
    this.flareText = this.add.text(0, 0, '', font(15, '#ff8aa0'));
    this.timerText = this.add.text(0, 0, '', mono(22, PALETTE.uiText)).setOrigin(0.5, 0);
    this.towerText = this.add.text(0, 0, '', font(15, PALETTE.uiCyan)).setOrigin(0.5, 0).setLetterSpacing(3);
    this.promptText = this.add.text(0, 0, '', font(20, PALETTE.uiWarm)).setOrigin(0.5).setLetterSpacing(3);
    this.promptText.setShadow(0, 0, '#000000', 6, false, true);
    this.fpsText = this.add.text(0, 0, '', mono(11, PALETTE.uiGreen)).setOrigin(1, 1);

    this.mini = this.add.renderTexture(0, 0, this.miniSize, this.miniSize).setOrigin(0);
    this.miniFog = this.add.graphics();
    this.miniDyn = this.add.graphics();
    this.miniFrame = this.add.graphics();
    this.drawMiniBase();

    this.bannerTitle = this.add.text(0, 0, '', font(40, PALETTE.uiCyan)).setOrigin(0.5).setLetterSpacing(8);
    this.bannerSub = this.add.text(0, 44, '', font(18, PALETTE.uiText, false)).setOrigin(0.5);
    this.bannerBox = this.add.container(0, 0, [this.bannerTitle, this.bannerSub]).setAlpha(0);

    this.hintBg = this.add.graphics();
    this.hintText = this.add.text(0, 0, '', font(17, PALETTE.uiText, false)).setOrigin(0.5);
    this.hintBox = this.add.container(0, 0, [this.hintBg, this.hintText]).setAlpha(0);

    this.reticle = this.add.image(0, 0, 'reticle').setVisible(!this.touch).setDepth(100);
    if (this.touch) this.buildTouchControls();

    this.layout();
    this.scale.on('resize', this.layout, this);
    runEvents.on(RunEvent.Banner, this.queueBanner, this);
    runEvents.on(RunEvent.Hint, this.showHint, this);
    runEvents.on(RunEvent.HideHint, this.hideHint, this);
    runEvents.on(RunEvent.Hurt, this.onHurt, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanup, this);
  }

  private cleanup(): void {
    this.scale.off('resize', this.layout, this);
    runEvents.off(RunEvent.Banner, this.queueBanner, this);
    runEvents.off(RunEvent.Hint, this.showHint, this);
    runEvents.off(RunEvent.HideHint, this.hideHint, this);
    runEvents.off(RunEvent.Hurt, this.onHurt, this);
    this.game.canvas.style.cursor = 'default';
    Object.assign(touchState, { active: false, moveX: 0, moveY: 0, aiming: false, dash: false, toggleLight: false, flare: false, pause: false });
  }

  // ------------------------------------------------------------------ layout

  private layout(): void {
    const { width, height } = this.scale;
    const small = width < 700;
    this.miniSize = small ? 110 : 170;
    this.lowPulse.setSize(width, height);
    this.hurtFlash.setSize(width, height);
    this.timerText.setPosition(width / 2, 14);
    this.towerText.setPosition(width / 2, 44);
    this.promptText.setPosition(width / 2, height * (this.touch ? 0.62 : 0.7));
    this.fpsText.setPosition(width - 8, height - 6);
    this.miniH = Math.round((this.miniSize * this.state.map.height) / this.state.map.width);
    this.mini.resize(this.miniSize, this.miniH).setPosition(width - this.miniSize - 16, 16);
    this.drawMiniBase();
    this.bannerBox.setPosition(width / 2, height * 0.24);
    this.bannerTitle.setFontSize(small ? 26 : 40);
    this.hintBox.setPosition(width / 2, height - (this.touch ? 200 : 70));
    this.hintText.setWordWrapWidth(Math.min(560, width - 60));
    this.layoutTouch();
  }

  private drawMiniBase(): void {
    if (!this.mini || !this.state) return;
    const size = this.miniSize;
    const m = this.state.map;
    const sx = size / m.width;
    const sy = this.miniH / m.height;
    const g = this.make.graphics({}, false);
    g.fillStyle(0x0c1714, 1).fillRect(0, 0, size, this.miniH);
    g.lineStyle(Math.max(1.5, 18 * sx), 0x3a3426, 1);
    for (const road of m.roads) {
      g.beginPath();
      road.forEach((pt, i) => (i === 0 ? g.moveTo(pt.x * sx, pt.y * sy) : g.lineTo(pt.x * sx, pt.y * sy)));
      g.strokePath();
    }
    g.fillStyle(0x24302c, 1);
    for (const o of m.obstacles) if (o.kind !== 'tree') g.fillCircle(o.x * sx, o.y * sy, Math.max(1, o.r * sx));
    this.mini.clear().draw(g);
    g.destroy();
    this.miniAt = 0;
  }

  // ------------------------------------------------------------------ frame

  update(time: number, delta: number): void {
    const s = this.state;
    if (!s) return;
    const dt = delta / 1000;
    const { width, height } = this.scale;
    this.drawBars(s);
    this.timerText.setText(formatTime(s.elapsed));
    this.towerText.setText(`TOWERS ${s.towersOnline} / ${s.towers.length}`);
    this.flareText.setVisible(s.flaresUnlocked).setText(`FLARES ${s.flares}`);
    this.drawPrompt(s);
    this.drawArrows(s);
    this.drawHurt(dt);
    if (time > this.miniAt) {
      this.miniAt = time + MINIMAP_REFRESH_MS;
      this.drawMiniFog(s);
    }
    this.drawMiniDynamic(s, time);

    const low = s.health / s.maxHealth < 0.3 && !s.over;
    this.lowPulse.setFillStyle(0xff2030, low ? 0.06 + 0.05 * Math.sin(time / 180) : 0);

    const showFps = getSettings().showFps;
    this.fpsText.setVisible(showFps);
    if (showFps) this.fpsText.setText(`${this.game.loop.actualFps.toFixed(0)} fps`);

    if (!this.touch) {
      const p = this.input.activePointer;
      const overlay = this.scene.isActive('Pause') || this.scene.isActive('Upgrade');
      this.game.canvas.style.cursor = overlay || s.over ? 'default' : 'none';
      this.reticle.setPosition(p.x, p.y).setVisible(!overlay && !s.over && p.x > 0 && p.y > 0 && p.x < width && p.y < height);
      this.reticle.rotation += dt * 0.6;
    }
    if (this.touch && this.touchButtons[2]) this.touchButtons[2].setVisible(s.flaresUnlocked);
  }

  private drawBars(s: RunState): void {
    const g = this.bars;
    g.clear();
    const x = 18;
    let y = 18;
    const w = this.scale.width < 700 ? 150 : 230;
    const h = 14;
    const bar = (frac: number, color: number, label: string, text: Phaser.GameObjects.Text, value: string, glow: boolean) => {
      g.fillStyle(0x08121a, 0.85).fillRoundedRect(x - 6, y - 6, w + 12, h + 26, 6);
      g.fillStyle(0x1b262e, 1).fillRect(x, y + 14, w, h);
      g.fillStyle(color, 1).fillRect(x, y + 14, Math.max(0, w * frac), h);
      if (glow) {
        g.fillStyle(color, 0.25).fillRect(x, y + 12, Math.max(0, w * frac), h + 4);
      }
      // Segment ticks.
      g.lineStyle(1, 0x05080d, 0.8);
      for (let i = 1; i < 10; i++) g.lineBetween(x + (w * i) / 10, y + 14, x + (w * i) / 10, y + 14 + h);
      text.setPosition(x, y - 3).setText(`${label}  ${value}`);
      y += h + 34;
    };
    const hf = Phaser.Math.Clamp(s.health / s.maxHealth, 0, 1);
    const hColor = hf < 0.3 ? 0xff4d5e : hf < 0.6 ? 0xffc46b : 0x9dff6a;
    bar(hf, hColor, 'HEALTH', this.healthText, `${Math.ceil(s.health)}`, false);
    const bf = Phaser.Math.Clamp(s.battery / s.batteryMax, 0, 1);
    bar(bf, s.lightOn ? 0xffd8a0 : 0x5ef2ff, s.lightOn ? 'BATTERY · LIGHT ON' : 'BATTERY · DARK', this.batteryText, `${Math.floor(bf * 100)}%`, s.lightOn);
    this.flareText.setPosition(x, y - 4);
  }

  private drawPrompt(s: RunState): void {
    const t = s.nearTower;
    if (!t || s.over) {
      this.promptText.setText('');
      return;
    }
    let msg: string;
    let color: string = PALETTE.uiWarm;
    if (t.locked) {
      msg = 'FINAL TOWER LOCKED · RESTORE THE OTHERS FIRST';
      color = PALETTE.uiDim;
    } else if (t.jammed) {
      msg = 'SIGNAL JAMMED · DESTROY THE JAMMER';
      color = '#d68bff';
    } else {
      const stage = Math.min(t.stagesDone + 1, TUNING.repair.stages);
      const pct = Math.floor(t.stageFraction * 100);
      const action = this.touch ? 'STAND IN THE RING' : 'HOLD E';
      msg = t.stageFraction > 0 || t.stagesDone > 0 ? `REPAIRING · STAGE ${stage}/${TUNING.repair.stages} · ${pct}%` : `${action} TO REPAIR`;
    }
    this.promptText.setText(msg).setColor(color);
  }

  // ------------------------------------------------------------------ arrows to towers

  private drawArrows(s: RunState): void {
    const g = this.arrows;
    g.clear();
    if (s.over) return;
    const { width, height } = this.scale;
    const v = s.cameraView;
    const kx = width / v.w;
    const ky = height / v.h;
    const margin = 34;
    const px = (s.player.x - v.x) * kx;
    const py = (s.player.y - v.y) * ky;
    for (const t of s.towers) {
      if (t.state === 'online') continue;
      const sx = (t.x - v.x) * kx;
      const sy = (t.y - v.y) * ky;
      if (sx > 0 && sx < width && sy > 0 && sy < height) continue;
      const a = Math.atan2(sy - py, sx - px);
      // Push the arrow out to the screen edge along the ray from the player.
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const tx = dx > 0 ? (width - margin - px) / dx : (margin - px) / dx;
      const ty = dy > 0 ? (height - margin - py) / dy : (margin - py) / dy;
      const k = Math.min(Math.abs(tx), Math.abs(ty));
      let ax = px + dx * k;
      let ay = py + dy * k;
      // Keep arrows off the minimap in the top-right corner.
      const mx0 = this.mini.x - 30;
      const my1 = this.mini.y + this.miniH + 30;
      if (ax > mx0 && ay < my1) {
        if (ay <= margin + 1) ax = mx0;
        else ay = my1;
      }
      const color = t.locked ? 0x6c7a80 : t.state === 'repairing' ? 0x5ef2ff : t.final ? 0xff4d5e : 0xffc46b;
      const size = t.final ? 15 : 12;
      g.fillStyle(color, 0.25).fillCircle(ax, ay, size + 8);
      g.fillStyle(color, 1);
      g.fillTriangle(ax + dx * size, ay + dy * size, ax - dy * size * 0.7 - dx * size * 0.4, ay + dx * size * 0.7 - dy * size * 0.4, ax + dy * size * 0.7 - dx * size * 0.4, ay - dx * size * 0.7 - dy * size * 0.4);
      if (t.state === 'repairing') g.lineStyle(2, color, 1).strokeCircle(ax, ay, size + 8);
    }
  }

  // ------------------------------------------------------------------ minimap

  private miniPos(s: RunState, x: number, y: number): { x: number; y: number } {
    return { x: this.mini.x + (x / s.map.width) * this.miniSize, y: this.mini.y + (y / s.map.height) * this.miniH };
  }

  private drawMiniFog(s: RunState): void {
    const g = this.miniFog;
    g.clear();
    const n = 36;
    const nj = Math.max(1, Math.round((n * this.miniH) / this.miniSize));
    const cw = this.miniSize / n;
    const ch = this.miniH / nj;
    g.fillStyle(0x020406, 0.92);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < nj; j++) {
        const wx = ((i + 0.5) / n) * s.map.width;
        const wy = ((j + 0.5) / nj) * s.map.height;
        if (!s.explored(wx, wy)) g.fillRect(this.mini.x + i * cw, this.mini.y + j * ch, Math.ceil(cw), Math.ceil(ch));
      }
    }
  }

  private drawMiniDynamic(s: RunState, time: number): void {
    const g = this.miniDyn;
    g.clear();
    const size = this.miniSize;
    // Tower light pools.
    for (const t of s.towers) {
      const p = this.miniPos(s, t.x, t.y);
      if (t.state === 'online') {
        g.fillStyle(0x5ef2ff, 0.18).fillCircle(p.x, p.y, (TUNING.tower.lightRadius / s.map.width) * size);
        g.fillStyle(0x5ef2ff, 1).fillCircle(p.x, p.y, 3.5);
      } else {
        const color = t.locked ? 0x6c7a80 : t.final ? 0xff4d5e : 0xffc46b;
        const pulse = t.state === 'repairing' ? 1 + 0.4 * Math.sin(time / 120) : 1;
        g.lineStyle(1.5, color, 1).strokeCircle(p.x, p.y, 4 * pulse);
      }
    }
    // Drones the player can currently sense.
    const game = this.scene.get('Game') as GameScene | undefined;
    const dots = game && game.scene.isActive() ? game.getDroneDots() : [];
    g.fillStyle(0xff3b4e, 0.9);
    for (const d of dots) {
      if (Math.hypot(d.x - s.player.x, d.y - s.player.y) > 900) continue;
      const p = this.miniPos(s, d.x, d.y);
      g.fillCircle(p.x, p.y, 1.6);
    }
    // Camera view and player.
    const v = s.cameraView;
    const tl = this.miniPos(s, v.x, v.y);
    g.lineStyle(1, 0xe8f1f2, 0.35).strokeRect(tl.x, tl.y, (v.w / s.map.width) * size, (v.h / s.map.height) * this.miniH);
    const pp = this.miniPos(s, s.player.x, s.player.y);
    g.fillStyle(s.lightOn ? 0xffd8a0 : 0xe8f1f2, 1).fillCircle(pp.x, pp.y, 3);

    const f = this.miniFrame;
    f.clear();
    f.lineStyle(2, 0x5ef2ff, 0.55).strokeRoundedRect(this.mini.x - 2, this.mini.y - 2, size + 4, this.miniH + 4, 4);
  }

  // ------------------------------------------------------------------ hurt indicator

  private onHurt(angle: number): void {
    this.hurtAngles.push({ angle, life: 1 });
    this.hurtFlash.setFillStyle(0xff2030, 0.22);
    this.tweens.add({ targets: this.hurtFlash, fillAlpha: 0, duration: 260 });
  }

  private drawHurt(dt: number): void {
    const g = this.hurtFx;
    g.clear();
    const { width, height } = this.scale;
    const r = Math.min(width, height) * 0.36;
    for (let i = this.hurtAngles.length - 1; i >= 0; i--) {
      const h = this.hurtAngles[i];
      h.life -= dt * 1.4;
      if (h.life <= 0) {
        this.hurtAngles.splice(i, 1);
        continue;
      }
      g.lineStyle(10, 0xff3b4e, 0.7 * h.life);
      g.beginPath();
      g.arc(width / 2, height / 2, r, h.angle - 0.35, h.angle + 0.35);
      g.strokePath();
    }
  }

  // ------------------------------------------------------------------ banners and hints

  private queueBanner(e: BannerEvent): void {
    this.bannerQueue.push(e);
    if (!this.bannerBusy) this.nextBanner();
  }

  private nextBanner(): void {
    const e = this.bannerQueue.shift();
    if (!e) {
      this.bannerBusy = false;
      return;
    }
    this.bannerBusy = true;
    const color = e.tone === 'good' ? PALETTE.uiCyan : e.tone === 'warn' ? PALETTE.uiRed : PALETTE.uiWarm;
    this.bannerTitle.setText(e.title).setColor(color);
    this.bannerTitle.setShadow(0, 0, color, 20, false, true);
    this.bannerSub.setText(e.sub ?? '');
    this.bannerBox.setAlpha(0).setScale(1.15);
    this.tweens.add({
      targets: this.bannerBox,
      alpha: 1,
      scale: 1,
      duration: 260,
      ease: 'Cubic.out',
      onComplete: () =>
        this.tweens.add({ targets: this.bannerBox, alpha: 0, delay: this.bannerQueue.length ? 1300 : 2300, duration: 400, onComplete: () => this.nextBanner() }),
    });
  }

  private showHint(e: { text: string; ms: number }): void {
    this.hintTimer?.remove();
    this.hintText.setText(e.text);
    const w = this.hintText.width + 40;
    const h = this.hintText.height + 22;
    this.hintBg.clear();
    this.hintBg.fillStyle(0x08121a, 0.88).fillRoundedRect(-w / 2, -h / 2, w, h, 8);
    this.hintBg.lineStyle(1.5, 0xffc46b, 0.6).strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
    this.tweens.killTweensOf(this.hintBox);
    this.tweens.add({ targets: this.hintBox, alpha: 1, duration: 200 });
    this.hintTimer = this.time.delayedCall(e.ms, () => this.hideHint());
  }

  private hideHint(): void {
    this.tweens.killTweensOf(this.hintBox);
    this.tweens.add({ targets: this.hintBox, alpha: 0, duration: 300 });
  }

  // ------------------------------------------------------------------ touch controls

  private buildTouchControls(): void {
    this.input.addPointer(3);
    const mk = (tint: number) => {
      const base = this.add.image(0, 0, 'ring').setTint(tint).setAlpha(0.35).setScale(1.3).setVisible(false);
      const knob = this.add.image(0, 0, 'dot').setTint(tint).setAlpha(0.6).setScale(1.6).setVisible(false);
      return { base, knob };
    };
    const moveParts = mk(0xe8f1f2);
    const aimParts = mk(0xffc46b);
    const button = (label: string, color: string, onTap: () => void) => {
      const g = this.add.graphics();
      const c = Phaser.Display.Color.HexStringToColor(color).color;
      g.fillStyle(0x08121a, 0.6).fillCircle(0, 0, 32);
      g.lineStyle(2, c, 0.8).strokeCircle(0, 0, 32);
      const t = this.add.text(0, 0, label, { fontFamily: FONT, fontSize: '13px', fontStyle: '700', color }).setOrigin(0.5);
      const box = this.add.container(0, 0, [g, t]).setSize(68, 68).setInteractive();
      box.on('pointerdown', (p: Phaser.Input.Pointer) => {
        p.event?.stopPropagation?.();
        onTap();
        box.setScale(0.9);
      });
      box.on('pointerup', () => box.setScale(1));
      box.on('pointerout', () => box.setScale(1));
      this.touchButtons.push(box);
      return box;
    };
    button('DASH', PALETTE.uiCyan, () => (touchState.dash = true));
    button('LIGHT', PALETTE.uiWarm, () => (touchState.toggleLight = true));
    button('FLARE', '#ff8aa0', () => (touchState.flare = true));
    const pause = button('II', PALETTE.uiText, () => (touchState.pause = true));
    pause.setScale(0.8);

    const overButton = (p: Phaser.Input.Pointer) => this.touchButtons.some((b) => b.visible && Phaser.Math.Distance.Between(p.x, p.y, b.x, b.y) < 40);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (overButton(p)) return;
      const left = p.x < this.scale.width / 2;
      const parts = left ? moveParts : aimParts;
      if (left && this.moveStick) return;
      if (!left && this.aimStick) return;
      const stick: Stick = { id: p.id, baseX: p.x, baseY: p.y, ...parts };
      parts.base.setPosition(p.x, p.y).setVisible(true);
      parts.knob.setPosition(p.x, p.y).setVisible(true);
      if (left) this.moveStick = stick;
      else this.aimStick = stick;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      for (const stick of [this.moveStick, this.aimStick]) {
        if (!stick || stick.id !== p.id) continue;
        const max = 56;
        let dx = p.x - stick.baseX;
        let dy = p.y - stick.baseY;
        const l = Math.hypot(dx, dy);
        if (l > max) {
          dx = (dx / l) * max;
          dy = (dy / l) * max;
        }
        stick.knob.setPosition(stick.baseX + dx, stick.baseY + dy);
        if (stick === this.moveStick) {
          touchState.moveX = dx / max;
          touchState.moveY = dy / max;
        } else if (Math.hypot(dx, dy) > 14) {
          touchState.aimX = dx;
          touchState.aimY = dy;
          touchState.aiming = true;
        }
      }
    });
    const release = (p: Phaser.Input.Pointer) => {
      if (this.moveStick?.id === p.id) {
        this.moveStick.base.setVisible(false);
        this.moveStick.knob.setVisible(false);
        this.moveStick = null;
        touchState.moveX = 0;
        touchState.moveY = 0;
      }
      if (this.aimStick?.id === p.id) {
        this.aimStick.base.setVisible(false);
        this.aimStick.knob.setVisible(false);
        this.aimStick = null;
        touchState.aiming = false;
      }
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
  }

  private layoutTouch(): void {
    if (!this.touch || this.touchButtons.length === 0) return;
    const { width, height } = this.scale;
    const [dash, light, flare, pause] = this.touchButtons;
    dash.setPosition(width - 70, height - 190);
    light.setPosition(width - 150, height - 240);
    flare.setPosition(width - 70, height - 280);
    pause.setPosition(width / 2, 104);
    flare.setVisible(this.state?.flaresUnlocked ?? false);
  }
}
