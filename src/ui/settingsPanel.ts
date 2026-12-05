import Phaser from 'phaser';
import { FONT, PALETTE } from '../art/palette';
import { getSettings, updateSettings } from '../systems/settingsStore';
import type { Settings } from '../logic/settings';
import { FocusList, NeonButton, panel } from './widgets';

type VolumeKey = 'masterVolume' | 'sfxVolume' | 'ambienceVolume';
type ToggleKey = 'screenShake' | 'bloom' | 'showFps';

/** A modal settings panel. Volumes step by 10% (wrapping), toggles flip. */
export function openSettings(scene: Phaser.Scene, onClose: () => void, opts: { inRun?: boolean } = {}): Phaser.GameObjects.Container {
  const { width, height } = scene.scale;
  const cx = width / 2;
  const cy = height / 2;
  const root = scene.add.container(0, 0).setDepth(500);
  const shade = scene.add.rectangle(0, 0, width, height, 0x000000, 0.6).setOrigin(0).setInteractive();
  root.add(shade);
  const rows = 7;
  const rowH = 54;
  const h = rows * rowH + 120;
  root.add(panel(scene, cx, cy, 440, h));
  root.add(scene.add.text(cx, cy - h / 2 + 36, 'SETTINGS', { fontFamily: FONT, fontSize: '28px', fontStyle: '700', color: PALETTE.uiCyan }).setOrigin(0.5).setLetterSpacing(6));

  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const onOff = (v: boolean) => (v ? 'ON' : 'OFF');
  const vol = (key: VolumeKey, label: string) => {
    const b: NeonButton = new NeonButton(scene, cx, 0, `${label}  ${pct(getSettings()[key])}`, () => {
      const cur = getSettings()[key];
      const next = cur >= 0.999 ? 0 : Math.min(1, Math.round((cur + 0.1) * 10) / 10);
      updateSettings({ [key]: next } as Partial<Settings>);
      b.setText(`${label}  ${pct(next)}`);
    }, { width: 360, height: 44, fontSize: 18 });
    return b;
  };
  const toggle = (key: ToggleKey, label: string, note?: string) => {
    const text = () => `${label}  ${onOff(getSettings()[key])}${note ? `  ${note}` : ''}`;
    const b: NeonButton = new NeonButton(scene, cx, 0, text(), () => {
      updateSettings({ [key]: !getSettings()[key] } as Partial<Settings>);
      b.setText(text());
    }, { width: 360, height: 44, fontSize: 18 });
    return b;
  };

  let list: FocusList | null = null;
  const close = () => {
    list?.destroy();
    root.destroy();
    onClose();
  };
  const buttons = [
    vol('masterVolume', 'MASTER'),
    vol('sfxVolume', 'EFFECTS'),
    vol('ambienceVolume', 'AMBIENCE'),
    toggle('screenShake', 'SCREEN SHAKE'),
    toggle('bloom', 'BLOOM', opts.inRun ? '(next run)' : undefined),
    toggle('showFps', 'FPS COUNTER'),
    new NeonButton(scene, cx, 0, 'BACK', close, { width: 360, height: 44, fontSize: 18, accent: PALETTE.uiWarm }),
  ];
  buttons.forEach((b, i) => {
    b.y = cy - h / 2 + 90 + i * rowH;
    root.add(b);
  });
  list = new FocusList(scene, buttons, close);
  return root;
}
