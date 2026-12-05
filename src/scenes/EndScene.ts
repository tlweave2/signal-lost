import Phaser from 'phaser';
import { FONT, MONO, PALETTE } from '../art/palette';
import { sfx } from '../audio/sfx';
import { formatTime, isGhost, type RecordUpdate, type RunResult } from '../logic/records';
import { recordRun } from '../systems/settingsStore';
import type { RunConfig } from '../systems/run';
import { FocusList, NeonButton, panel, title } from '../ui/widgets';

/** Run summary with records, then retry or back to the menu. */
export class EndScene extends Phaser.Scene {
  private result!: RunResult;
  private config!: RunConfig;
  private update0!: RecordUpdate;
  private recorded = false;

  constructor() {
    super('End');
  }

  init(data: { result: RunResult; config: RunConfig }): void {
    this.result = data.result;
    this.config = data.config;
    this.recorded = false;
  }

  create(): void {
    if (!this.recorded) {
      this.update0 = recordRun(this.result);
      this.recorded = true;
    }
    this.game.canvas.style.cursor = 'default';
    this.draw();
    this.scale.on('resize', this.redraw, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', this.redraw, this));
  }

  private redraw(): void {
    this.children.removeAll(true);
    this.draw();
  }

  private draw(): void {
    const { width, height } = this.scale;
    const r = this.result;
    const won = r.won;
    const u = this.update0;
    this.cameras.main.fadeIn(500, 0, 0, 0);
    this.add.tileSprite(0, 0, width, height, 'ground').setOrigin(0).setTint(won ? 0x3f6a6a : 0x3a2a2e);
    this.add.rectangle(0, 0, width, height, 0x05080d, 0.75).setOrigin(0);
    this.add.image(width / 2, height * 0.22, 'glow').setTint(won ? PALETTE.towerLight : PALETTE.enemy).setScale(9, 3).setAlpha(0.25).setBlendMode(Phaser.BlendModes.ADD);

    const narrow = width < 640;
    title(this, width / 2, height * 0.16, won ? 'SIGNAL RESTORED' : 'SIGNAL LOST', narrow ? 34 : 60, won ? PALETTE.uiCyan : PALETTE.uiRed);
    this.add
      .text(width / 2, height * 0.16 + (narrow ? 38 : 54), `${this.config.mode === 'full' ? 'FULL RUN' : 'QUICK RUN'} · ${this.config.map.toUpperCase()} MAP${this.config.map === 'random' ? ` · SEED ${this.config.seed}` : ''}`, { fontFamily: FONT, fontSize: '15px', color: PALETTE.uiDim })
      .setOrigin(0.5)
      .setLetterSpacing(3);

    const pw = Math.min(460, width - 30);
    const py = height * 0.5;
    this.add.existing(panel(this, width / 2, py, pw, 230));
    const total = this.config.mode === 'full' ? 7 : 3;
    const rows: [string, string, string?][] = [
      ['TIME', formatTime(r.seconds), u.newBest ? 'NEW BEST' : undefined],
      ['TOWERS', `${r.towersOnline} / ${total}`],
      ['DRONES DESTROYED', `${r.dronesDestroyed}`],
      ['DAMAGE TAKEN', `${Math.round(r.damageTaken)}`],
      ['LIGHT ON', `${r.seconds > 0 ? Math.round((r.lightOnSeconds / r.seconds) * 100) : 0}% of the run`],
    ];
    rows.forEach(([label, value, tag], i) => {
      const y = py - 90 + i * 38;
      this.add.text(width / 2 - pw / 2 + 26, y, label, { fontFamily: FONT, fontSize: '17px', fontStyle: '700', color: PALETTE.uiDim }).setLetterSpacing(2);
      const v = this.add.text(width / 2 + pw / 2 - 26, y, value, { fontFamily: MONO, fontSize: '18px', color: PALETTE.uiText }).setOrigin(1, 0);
      if (tag) {
        const t = this.add.text(v.x - v.width - 12, y + 2, tag, { fontFamily: FONT, fontSize: '13px', fontStyle: '700', color: PALETTE.uiGreen }).setOrigin(1, 0).setLetterSpacing(2);
        this.tweens.add({ targets: t, alpha: { from: 1, to: 0.4 }, duration: 600, yoyo: true, repeat: -1 });
      }
    });

    const badges: string[] = [];
    if (u.earnedNoDamage) badges.push('UNTOUCHED · won without taking damage');
    if (u.earnedGhost) badges.push('GHOST · won with your light off most of the run');
    if (won && !u.earnedGhost && isGhost(r)) badges.push('GHOST run');
    let by = py + 140;
    for (const b of badges) {
      this.add.text(width / 2, by, `★ ${b}`, { fontFamily: FONT, fontSize: '16px', fontStyle: '700', color: PALETTE.uiWarm }).setOrigin(0.5);
      by += 26;
    }
    if (!won) {
      this.add.text(width / 2, by, this.tip(), { fontFamily: FONT, fontSize: '15px', color: PALETTE.uiDim, align: 'center', wordWrap: { width: pw } }).setOrigin(0.5, 0);
      by += 30;
    }

    const bw = narrow ? Math.min(300, width - 40) : 220;
    const bY = Math.min(height - 50, by + 50);
    const retry = new NeonButton(this, narrow ? width / 2 : width / 2 - bw / 2 - 12, narrow ? bY - 30 : bY, 'RUN AGAIN', () => this.go('Game'), { width: bw });
    const menu = new NeonButton(this, narrow ? width / 2 : width / 2 + bw / 2 + 12, narrow ? bY + 34 : bY, 'MENU', () => this.go('Menu'), { width: bw, accent: PALETTE.uiWarm });
    new FocusList(this, [retry, menu], () => this.go('Menu'));
    if (won) sfx.towerOnline();
  }

  private tip(): string {
    const tips = [
      'Tip: switch your light off to slip past patrols. Drones see it from far away.',
      'Tip: lit towers recharge your battery, and scouts will not enter their light.',
      'Tip: dash through a swarm instead of backing into a corner.',
      'Tip: clear the drones near a tower before you start the next stage.',
    ];
    return tips[Math.floor(this.result.seconds) % tips.length];
  }

  private go(key: 'Game' | 'Menu'): void {
    this.cameras.main.fadeOut(300, 0, 0, 0);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      if (key === 'Game') {
        const seed = this.config.map === 'random' ? Math.floor(Math.random() * 2 ** 31) : this.config.seed;
        this.scene.start('Game', { ...this.config, seed });
      } else this.scene.start('Menu');
    });
  }
}
