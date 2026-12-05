import Phaser from 'phaser';
import { FONT, PALETTE } from '../art/palette';
import { sfx } from '../audio/sfx';

export interface ButtonOptions {
  width?: number;
  height?: number;
  fontSize?: number;
  accent?: string;
  sub?: string;
}

/** A glowing outlined button that works with mouse, touch and keyboard focus. */
export class NeonButton extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.Graphics;
  private label: Phaser.GameObjects.Text;
  private subLabel?: Phaser.GameObjects.Text;
  private focused = false;
  private readonly bw: number;
  private readonly bh: number;
  private readonly accent: number;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    text: string,
    private onPress: () => void,
    opts: ButtonOptions = {},
  ) {
    super(scene, x, y);
    this.bw = opts.width ?? 280;
    this.bh = opts.height ?? (opts.sub ? 64 : 50);
    this.accent = Phaser.Display.Color.HexStringToColor(opts.accent ?? PALETTE.uiCyan).color;
    this.bg = scene.add.graphics();
    this.label = scene.add
      .text(0, opts.sub ? -10 : 0, text, { fontFamily: FONT, fontSize: `${opts.fontSize ?? 22}px`, fontStyle: '700', color: PALETTE.uiText })
      .setOrigin(0.5)
      .setLetterSpacing(3);
    this.add([this.bg, this.label]);
    if (opts.sub) {
      this.subLabel = scene.add.text(0, 14, opts.sub, { fontFamily: FONT, fontSize: '14px', color: PALETTE.uiDim }).setOrigin(0.5);
      this.add(this.subLabel);
    }
    this.setSize(this.bw, this.bh);
    this.setInteractive({ useHandCursor: true });
    this.on('pointerover', () => this.setFocus(true));
    this.on('pointerout', () => this.setFocus(false));
    this.on('pointerup', () => this.press());
    this.draw();
    scene.add.existing(this);
  }

  setText(text: string, sub?: string): this {
    this.label.setText(text);
    if (sub !== undefined) this.subLabel?.setText(sub);
    return this;
  }

  setFocus(on: boolean): this {
    if (on && !this.focused) sfx.ui();
    this.focused = on;
    this.draw();
    return this;
  }

  press(): void {
    sfx.ui();
    this.scene.tweens.add({ targets: this, scale: { from: 0.96, to: 1 }, duration: 120 });
    this.onPress();
  }

  private draw(): void {
    const g = this.bg;
    const w = this.bw;
    const h = this.bh;
    g.clear();
    g.fillStyle(this.focused ? this.accent : 0x0a141b, this.focused ? 0.18 : 0.75);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 6);
    if (this.focused) {
      g.lineStyle(8, this.accent, 0.12);
      g.strokeRoundedRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 8);
    }
    g.lineStyle(2, this.accent, this.focused ? 1 : 0.45);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 6);
    // Corner ticks give the panel a field-equipment look.
    g.lineStyle(2, this.accent, 1);
    const t = 10;
    g.beginPath();
    g.moveTo(-w / 2, -h / 2 + t).lineTo(-w / 2, -h / 2).lineTo(-w / 2 + t, -h / 2);
    g.moveTo(w / 2 - t, h / 2).lineTo(w / 2, h / 2).lineTo(w / 2, h / 2 - t);
    g.strokePath();
  }
}

/** Arrow keys / gamepad d-pad move focus through a list of buttons; Enter or A presses. */
export class FocusList {
  private index = -1;
  private padPrev: boolean[] = [];
  private keyHandler: (e: KeyboardEvent) => void;
  enabled = true;

  constructor(
    private scene: Phaser.Scene,
    private buttons: NeonButton[],
    private onBack?: () => void,
  ) {
    this.keyHandler = (e: KeyboardEvent) => this.onKey(e.key);
    scene.input.keyboard?.on('keydown', this.keyHandler);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.pollPad, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
    buttons.forEach((b, i) => b.on('pointerover', () => (this.index = i)));
  }

  setButtons(buttons: NeonButton[]): void {
    this.buttons = buttons;
    this.index = -1;
    buttons.forEach((b, i) => b.on('pointerover', () => (this.index = i)));
  }

  private move(delta: number): void {
    if (this.buttons.length === 0) return;
    this.buttons[this.index]?.setFocus(false);
    this.index = this.index < 0 ? (delta > 0 ? 0 : this.buttons.length - 1) : (this.index + delta + this.buttons.length) % this.buttons.length;
    this.buttons[this.index].setFocus(true);
  }

  private onKey(key: string): void {
    if (!this.enabled || !this.scene.scene.isActive()) return;
    if (key === 'ArrowDown' || key === 's' || key === 'S' || key === 'Tab') this.move(1);
    else if (key === 'ArrowUp' || key === 'w' || key === 'W') this.move(-1);
    else if ((key === 'Enter' || key === ' ') && this.index >= 0) this.buttons[this.index]?.press();
    else if (key === 'Escape' && this.onBack) this.onBack();
  }

  private pollPad(): void {
    const pad = this.scene.input.gamepad?.pad1;
    if (!pad) return;
    if (!this.enabled) {
      this.padPrev = pad.buttons.map((b) => b.pressed);
      return;
    }
    const pressed = pad.buttons.map((b) => b.pressed);
    const edge = (i: number) => !!pressed[i] && !this.padPrev[i];
    const ly = pad.axes.length > 1 ? pad.axes[1].getValue() : 0;
    const stickDown = ly > 0.6;
    const stickUp = ly < -0.6;
    if (edge(13) || (stickDown && !this.padPrev[100])) this.move(1);
    if (edge(12) || (stickUp && !this.padPrev[101])) this.move(-1);
    if (edge(0)) {
      if (this.index < 0) this.move(1);
      else this.buttons[this.index]?.press();
    }
    if (edge(1) && this.onBack) this.onBack();
    this.padPrev = pressed;
    this.padPrev[100] = stickDown;
    this.padPrev[101] = stickUp;
  }

  destroy(): void {
    this.scene.input.keyboard?.off('keydown', this.keyHandler);
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.pollPad, this);
  }
}

/** A dark rounded panel with a thin cyan edge. */
export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, accent = 0x5ef2ff): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(0x08121a, 0.9);
  g.fillRoundedRect(x - w / 2, y - h / 2, w, h, 10);
  g.lineStyle(1.5, accent, 0.5);
  g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, 10);
  return g;
}

export function title(scene: Phaser.Scene, x: number, y: number, text: string, size = 64, color: string = PALETTE.uiCyan): Phaser.GameObjects.Text {
  const t = scene.add.text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: '700', color }).setOrigin(0.5);
  t.setLetterSpacing(Math.round(size / 8));
  t.setShadow(0, 0, color, 18, false, true);
  return t;
}
