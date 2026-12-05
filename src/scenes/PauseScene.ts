import Phaser from 'phaser';
import { FONT, PALETTE } from '../art/palette';
import { sfx } from '../audio/sfx';
import { openSettings } from '../ui/settingsPanel';
import { FocusList, NeonButton, panel } from '../ui/widgets';

/** Pause overlay over the paused game: resume, settings, restart or quit. */
export class PauseScene extends Phaser.Scene {
  private list!: FocusList;
  private modal = false;
  private padPrev: boolean[] = [];

  constructor() {
    super('Pause');
  }

  create(): void {
    this.modal = false;
    this.padPrev = this.input.gamepad?.pad1?.buttons.map((b) => b.pressed) ?? [];
    // Draw above the HUD.
    this.scene.bringToTop();
    const { width, height } = this.scale;
    sfx.setRepairHum(false);
    this.add.rectangle(0, 0, width, height, 0x020409, 0.7).setOrigin(0).setInteractive();
    this.add.existing(panel(this, width / 2, height / 2, 360, 360));
    this.add.text(width / 2, height / 2 - 140, 'PAUSED', { fontFamily: FONT, fontSize: '34px', fontStyle: '700', color: PALETTE.uiCyan }).setOrigin(0.5).setLetterSpacing(8);
    const y0 = height / 2 - 70;
    const resume = new NeonButton(this, width / 2, y0, 'RESUME', () => this.resume());
    const settings = new NeonButton(this, width / 2, y0 + 64, 'SETTINGS', () => {
      this.modal = true;
      this.list.enabled = false;
      openSettings(this, () => {
        this.modal = false;
        this.time.delayedCall(0, () => (this.list.enabled = true));
      }, { inRun: true });
    });
    const restart = new NeonButton(this, width / 2, y0 + 128, 'RESTART RUN', () => this.restart(), { accent: PALETTE.uiWarm });
    const quit = new NeonButton(this, width / 2, y0 + 192, 'QUIT TO MENU', () => this.quit(), { accent: PALETTE.uiRed });
    this.list = new FocusList(this, [resume, settings, restart, quit]);
    this.input.keyboard?.on('keydown-ESC', () => !this.modal && this.resume());
    this.input.keyboard?.on('keydown-P', () => !this.modal && this.resume());
  }

  update(): void {
    const pad = this.input.gamepad?.pad1;
    if (!pad) return;
    const pressed = pad.buttons.map((b) => b.pressed);
    if (!this.modal && ((pressed[9] && !this.padPrev[9]) || (pressed[1] && !this.padPrev[1]))) this.resume();
    this.padPrev = pressed;
  }

  private resume(): void {
    this.scene.stop();
    this.scene.resume('Game');
  }

  private restart(): void {
    const cfg = this.scene.get('Game').sys.settings.data;
    this.scene.stop('Hud');
    this.scene.stop('Game');
    this.scene.start('Game', cfg);
  }

  private quit(): void {
    this.scene.stop('Hud');
    this.scene.stop('Game');
    this.scene.start('Menu');
  }
}
