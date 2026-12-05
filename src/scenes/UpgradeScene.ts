import Phaser from 'phaser';
import { FONT, PALETTE } from '../art/palette';
import { sfx } from '../audio/sfx';
import { getUpgrade, type UpgradeId } from '../logic/upgrades';
import { RunEvent, runEvents, type RunState } from '../systems/run';

/** Pick one of three upgrades after a tower comes online. Keys 1–3, click, tap or gamepad. */
export class UpgradeScene extends Phaser.Scene {
  private choices: UpgradeId[] = [];
  private cards: Phaser.GameObjects.Container[] = [];
  private focus = 0;
  private chosen = false;
  private padPrev: boolean[] = [];
  private readyAt = 0;

  constructor() {
    super('Upgrade');
  }

  init(data: { choices: UpgradeId[] }): void {
    this.choices = data.choices;
    this.cards = [];
    this.focus = 0;
    this.chosen = false;
    this.padPrev = [];
  }

  create(): void {
    // Draw above the HUD.
    this.scene.bringToTop();
    const { width, height } = this.scale;
    // Ignore input for a moment so a held fire button doesn't pick by accident.
    this.readyAt = this.time.now + 450;
    sfx.ui();
    const shade = this.add.rectangle(0, 0, width, height, 0x020409, 0.72).setOrigin(0);
    shade.setAlpha(0);
    this.tweens.add({ targets: shade, alpha: 1, duration: 250 });
    const narrow = width < 760;
    const heading = this.add.text(width / 2, narrow ? 60 : height * 0.2, 'TOWER ONLINE · CHOOSE AN UPGRADE', { fontFamily: FONT, fontSize: narrow ? '20px' : '30px', fontStyle: '700', color: PALETTE.uiCyan }).setOrigin(0.5).setLetterSpacing(4);
    heading.setShadow(0, 0, PALETTE.uiCyan, 16, false, true);

    const state = this.registry.get('run') as RunState | undefined;
    const cw = narrow ? Math.min(340, width - 30) : 240;
    const ch = narrow ? 112 : 300;
    const gap = narrow ? 14 : 28;
    this.choices.forEach((id, i) => {
      const def = getUpgrade(id);
      const have = state?.stats.stacks[id] ?? 0;
      const x = narrow ? width / 2 : width / 2 + (i - (this.choices.length - 1) / 2) * (cw + gap);
      const y = narrow ? 120 + ch / 2 + i * (ch + gap) : height * 0.52;
      const c = this.add.container(x, y);
      const g = this.add.graphics();
      const icon = this.add.image(narrow ? -cw / 2 + 52 : 0, narrow ? 0 : -ch / 2 + 78, `icon-${id}`).setScale(narrow ? 1 : 1.4);
      const tx = narrow ? -cw / 2 + 100 : 0;
      const ox = narrow ? 0 : 0.5;
      const name = this.add.text(tx, narrow ? -30 : 10, def.name.toUpperCase(), { fontFamily: FONT, fontSize: '20px', fontStyle: '700', color: PALETTE.uiText }).setOrigin(ox, 0).setLetterSpacing(2);
      const blurb = this.add
        .text(tx, narrow ? -4 : 46, def.blurb, { fontFamily: FONT, fontSize: '16px', color: PALETTE.uiDim, align: narrow ? 'left' : 'center', wordWrap: { width: narrow ? cw - 116 : cw - 36 } })
        .setOrigin(ox, 0);
      const level = this.add
        .text(narrow ? cw / 2 - 12 : 0, narrow ? -ch / 2 + 10 : ch / 2 - 34, `${have > 0 ? `LEVEL ${have + 1}/${def.maxStacks}` : 'NEW'}`, { fontFamily: FONT, fontSize: '13px', fontStyle: '700', color: have > 0 ? PALETTE.uiWarm : PALETTE.uiGreen })
        .setOrigin(narrow ? 1 : 0.5, 0)
        .setLetterSpacing(2);
      const key = this.add.text(narrow ? -cw / 2 + 12 : -cw / 2 + 14, narrow ? -ch / 2 + 8 : -ch / 2 + 12, `${i + 1}`, { fontFamily: FONT, fontSize: '16px', fontStyle: '700', color: PALETTE.uiCyan });
      c.add([g, icon, name, blurb, level, key]);
      c.setSize(cw, ch).setInteractive({ useHandCursor: true });
      c.setData('g', g).setData('w', cw).setData('h', ch);
      c.on('pointerover', () => this.setFocus(i));
      c.on('pointerup', () => this.pick(i));
      c.setAlpha(0).setY(y + 30);
      this.tweens.add({ targets: c, alpha: 1, y, delay: 80 + i * 90, duration: 320, ease: 'Back.out' });
      this.cards.push(c);
    });
    this.add.text(width / 2, height - 30, narrow ? 'Tap a card' : 'Press 1, 2 or 3 · or click a card', { fontFamily: FONT, fontSize: '15px', color: PALETTE.uiDim }).setOrigin(0.5);
    this.setFocus(0);

    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= this.choices.length) this.pick(n - 1);
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'd' || e.key === 's') this.setFocus((this.focus + 1) % this.cards.length);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'a' || e.key === 'w') this.setFocus((this.focus - 1 + this.cards.length) % this.cards.length);
      else if (e.key === 'Enter' || e.key === ' ') this.pick(this.focus);
    });
  }

  update(): void {
    const pad = this.input.gamepad?.pad1;
    if (!pad) return;
    const pressed = pad.buttons.map((b) => b.pressed);
    const edge = (i: number) => !!pressed[i] && !this.padPrev[i];
    if (edge(15) || edge(13)) this.setFocus((this.focus + 1) % this.cards.length);
    if (edge(14) || edge(12)) this.setFocus((this.focus - 1 + this.cards.length) % this.cards.length);
    if (edge(0)) this.pick(this.focus);
    this.padPrev = pressed;
  }

  private setFocus(i: number): void {
    if (i !== this.focus) sfx.ui();
    this.focus = i;
    this.cards.forEach((c, j) => {
      const g = c.getData('g') as Phaser.GameObjects.Graphics;
      const w = c.getData('w') as number;
      const h = c.getData('h') as number;
      const on = j === i;
      g.clear();
      if (on) g.fillStyle(0x5ef2ff, 0.1).fillRoundedRect(-w / 2 - 6, -h / 2 - 6, w + 12, h + 12, 14);
      g.fillStyle(0x0a141b, 0.95).fillRoundedRect(-w / 2, -h / 2, w, h, 10);
      g.lineStyle(on ? 2.5 : 1.5, 0x5ef2ff, on ? 1 : 0.35).strokeRoundedRect(-w / 2, -h / 2, w, h, 10);
      c.setScale(on ? 1.03 : 1);
    });
  }

  private pick(i: number): void {
    if (this.chosen || this.time.now < this.readyAt) return;
    const id = this.choices[i];
    if (!id) return;
    this.chosen = true;
    sfx.pickup('cell');
    const card = this.cards[i];
    this.tweens.add({ targets: card, scale: 1.12, duration: 140, yoyo: true });
    this.cards.forEach((c, j) => j !== i && this.tweens.add({ targets: c, alpha: 0, duration: 200 }));
    this.time.delayedCall(320, () => {
      runEvents.emit(RunEvent.UpgradeChosen, id);
      this.scene.stop();
    });
  }
}
