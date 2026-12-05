import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { HudScene } from './scenes/HudScene';
import { UpgradeScene } from './scenes/UpgradeScene';
import { PauseScene } from './scenes/PauseScene';
import { EndScene } from './scenes/EndScene';
import { PALETTE } from './art/palette';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: PALETTE.night,
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, debug: false },
  },
  input: { gamepad: true, activePointers: 4 },
  render: { antialias: true, powerPreference: 'high-performance' },
  fps: { target: 60, smoothStep: true },
  scene: [BootScene, MenuScene, GameScene, HudScene, UpgradeScene, PauseScene, EndScene],
});

game.events.once(Phaser.Core.Events.READY, () => document.getElementById('boot')?.remove());

// Keep the window reachable from the console in debug builds.
if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
