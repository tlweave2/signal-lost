import Phaser from 'phaser';

/** One frame of player intent, the same whether it came from keyboard + mouse, gamepad or touch. */
export interface InputState {
  moveX: number;
  moveY: number;
  /** Aim angle in radians, world space. */
  aim: number;
  firing: boolean;
  dash: boolean;
  toggleLight: boolean;
  repairHeld: boolean;
  flare: boolean;
  pause: boolean;
}

/** Touch sticks write into this from the HUD scene. */
export interface TouchState {
  active: boolean;
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  aiming: boolean;
  dash: boolean;
  toggleLight: boolean;
  flare: boolean;
  pause: boolean;
}

export const touchState: TouchState = {
  active: false,
  moveX: 0,
  moveY: 0,
  aimX: 0,
  aimY: 0,
  aiming: false,
  dash: false,
  toggleLight: false,
  flare: false,
  pause: false,
};

export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0) && !window.matchMedia?.('(pointer: fine)').matches;
}

type KeyName = 'W' | 'A' | 'S' | 'D' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'SPACE' | 'SHIFT' | 'E' | 'F' | 'Q' | 'ESC' | 'P';

export class Controls {
  private keys: Record<KeyName, Phaser.Input.Keyboard.Key>;
  private lastAim = 0;
  private padButtonsPrev: boolean[] = [];
  usingPad = false;

  constructor(private scene: Phaser.Scene) {
    const kb = scene.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT,E,F,Q,ESC,P') as Record<KeyName, Phaser.Input.Keyboard.Key>;
    kb.addCapture('SPACE,UP,DOWN,LEFT,RIGHT');
    scene.input.mouse?.disableContextMenu();
  }

  read(playerScreenX: number, playerScreenY: number): InputState {
    const k = this.keys;
    const JD = Phaser.Input.Keyboard.JustDown;
    let mx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    let my = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);

    const pointer = this.scene.input.activePointer;
    let aim = Math.atan2(pointer.y - playerScreenY, pointer.x - playerScreenX);
    let firing = pointer.leftButtonDown() && !touchState.active;
    let dash = JD(k.SPACE) || JD(k.SHIFT) || (pointer.rightButtonDown() && pointer.getDuration() < 50);
    let toggleLight = JD(k.F);
    let repairHeld = k.E.isDown;
    let flare = JD(k.Q);
    let pause = JD(k.ESC) || JD(k.P);

    if (mx !== 0 || my !== 0 || pointer.isDown) this.usingPad = false;

    // Gamepad: left stick move, right stick aim, RT fire, A dash, X repair, Y light, LB flare, Start pause.
    const pad = this.scene.input.gamepad?.pad1;
    if (pad) {
      const deadzone = 0.22;
      const lx = pad.axes.length > 0 ? pad.axes[0].getValue() : 0;
      const ly = pad.axes.length > 1 ? pad.axes[1].getValue() : 0;
      const rx = pad.axes.length > 2 ? pad.axes[2].getValue() : 0;
      const ry = pad.axes.length > 3 ? pad.axes[3].getValue() : 0;
      const pressed = pad.buttons.map((b) => b.pressed);
      const edge = (i: number) => !!pressed[i] && !this.padButtonsPrev[i];
      if (Math.hypot(lx, ly) > deadzone) {
        mx = lx;
        my = ly;
        this.usingPad = true;
      }
      if (Math.hypot(rx, ry) > 0.3) {
        this.lastAim = Math.atan2(ry, rx);
        this.usingPad = true;
      }
      if (this.usingPad) {
        aim = this.lastAim;
        firing = firing || (pad.buttons[7]?.value ?? 0) > 0.3 || Math.hypot(rx, ry) > 0.6;
      }
      dash = dash || edge(0) || edge(4);
      repairHeld = repairHeld || !!pressed[2];
      toggleLight = toggleLight || edge(3);
      flare = flare || edge(5);
      pause = pause || edge(9);
      this.padButtonsPrev = pressed;
    }

    // Touch: virtual sticks from the HUD. Aiming with the right stick also fires.
    if (touchState.active) {
      if (Math.hypot(touchState.moveX, touchState.moveY) > 0.12) {
        mx = touchState.moveX;
        my = touchState.moveY;
      }
      if (touchState.aiming) {
        this.lastAim = Math.atan2(touchState.aimY, touchState.aimX);
        firing = true;
      } else if (Math.hypot(mx, my) > 0.12) {
        this.lastAim = Math.atan2(my, mx);
      }
      aim = this.lastAim;
      dash = dash || consume('dash');
      toggleLight = toggleLight || consume('toggleLight');
      flare = flare || consume('flare');
      pause = pause || consume('pause');
      repairHeld = true; // on touch, repair is automatic inside the ring
    }

    const l = Math.hypot(mx, my);
    if (l > 1) {
      mx /= l;
      my /= l;
    }
    if (!this.usingPad && !touchState.active) this.lastAim = aim;
    return { moveX: mx, moveY: my, aim, firing, dash, toggleLight, repairHeld, flare, pause };
  }
}

function consume(key: 'dash' | 'toggleLight' | 'flare' | 'pause'): boolean {
  const v = touchState[key];
  touchState[key] = false;
  return v;
}
