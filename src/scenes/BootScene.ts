import Phaser from 'phaser';
import { generateTextures } from '../art/textures';
import { applyAudio } from '../systems/settingsStore';

/** Draws every texture once, then hands over to the menu. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    generateTextures(this);
    applyAudio();
    this.scene.start('Menu');
  }
}
