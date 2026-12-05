import Phaser from 'phaser';
import { PALETTE } from './palette';

/**
 * All art is drawn in code with the Canvas 2D API at boot, so the game ships
 * with no image files and every sprite shares one palette.
 */

type Ctx = CanvasRenderingContext2D;

function make(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: Ctx, w: number, h: number) => void): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`could not create texture ${key}`);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, w, h);
  draw(ctx, w, h);
  tex.refresh();
}

/** Seeded noise so textures look the same on every load. */
function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shadow(ctx: Ctx, x: number, y: number, rx: number, ry: number, alpha = 0.4) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  ctx.translate(-x, -y);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function metal(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, light: string, dark: string) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  return g;
}

function glowDot(ctx: Ctx, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.25, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// ---------------------------------------------------------------- lights & fx

function drawLights(scene: Phaser.Scene) {
  make(scene, 'light-radial', 256, 256, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.3)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });

  // Flashlight cone: origin at the left middle, pointing right.
  make(scene, 'light-cone', 512, 512, (ctx, w, h) => {
    const ox = 6;
    const oy = h / 2;
    const half = (62 / 2) * (Math.PI / 180);
    ctx.filter = 'blur(10px)';
    const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, w - 20);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.85, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, w - 24, -half, half);
    ctx.closePath();
    ctx.fill();
    ctx.filter = 'none';
  });

  make(scene, 'glow', 64, 64, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,255,255,0.7)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });

  make(scene, 'spark', 24, 6, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    roundRect(ctx, 0, 1, w, h - 2, 2);
    ctx.fill();
  });

  make(scene, 'smoke', 64, 64, (ctx, w) => {
    const rnd = prng(11);
    for (let i = 0; i < 9; i++) {
      const x = w / 2 + (rnd() - 0.5) * 22;
      const y = w / 2 + (rnd() - 0.5) * 22;
      const r = 12 + rnd() * 10;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  make(scene, 'ring', 128, 128, (ctx, w) => {
    ctx.strokeStyle = 'rgba(255,255,255,1)';
    ctx.lineWidth = 5;
    ctx.filter = 'blur(2px)';
    ctx.beginPath();
    ctx.arc(w / 2, w / 2, w / 2 - 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.filter = 'none';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, w / 2, w / 2 - 8, 0, Math.PI * 2);
    ctx.stroke();
  });

  make(scene, 'dot', 8, 8, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(4, 4, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  make(scene, 'shard', 10, 6, (ctx) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, 3);
    ctx.lineTo(6, 0);
    ctx.lineTo(10, 3);
    ctx.lineTo(5, 6);
    ctx.closePath();
    ctx.fill();
  });

  make(scene, 'bullet-player', 34, 10, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,190,90,0)');
    g.addColorStop(0.6, 'rgba(255,200,110,0.7)');
    g.addColorStop(1, 'rgba(255,250,230,1)');
    ctx.fillStyle = g;
    roundRect(ctx, 0, h / 2 - 2, w, 4, 2);
    ctx.fill();
    ctx.fillStyle = '#fffdf0';
    roundRect(ctx, w - 10, h / 2 - 1.5, 10, 3, 1.5);
    ctx.fill();
  });

  make(scene, 'bullet-enemy', 22, 22, (ctx, w) => {
    glowDot(ctx, w / 2, w / 2, w / 2, 'rgba(255,60,80,0.9)');
    ctx.fillStyle = '#fff1f2';
    ctx.beginPath();
    ctx.arc(w / 2, w / 2, 2.6, 0, Math.PI * 2);
    ctx.fill();
  });

  make(scene, 'arc', 64, 16, (ctx, w, h) => {
    const rnd = prng(5);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    for (let x = 6; x < w; x += 6) ctx.lineTo(x, h / 2 + (rnd() - 0.5) * 12);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
  });
}

// ---------------------------------------------------------------- ground

function drawGround(scene: Phaser.Scene) {
  const S = 512;
  make(scene, 'ground', S, S, (ctx) => {
    ctx.fillStyle = PALETTE.ground;
    ctx.fillRect(0, 0, S, S);
    const rnd = prng(2026);
    const wrapBlob = (x: number, y: number, r: number, color: string) => {
      for (const dx of [-S, 0, S])
        for (const dy of [-S, 0, S]) {
          const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
          g.addColorStop(0, color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
        }
    };
    for (let i = 0; i < 26; i++) wrapBlob(rnd() * S, rnd() * S, 40 + rnd() * 90, 'rgba(37,56,42,0.55)');
    for (let i = 0; i < 18; i++) wrapBlob(rnd() * S, rnd() * S, 30 + rnd() * 70, 'rgba(18,26,22,0.6)');
    for (let i = 0; i < 12; i++) wrapBlob(rnd() * S, rnd() * S, 20 + rnd() * 50, 'rgba(58,52,38,0.35)');
    // grass blades
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const len = 2 + rnd() * 5;
      const a = -Math.PI / 2 + (rnd() - 0.5) * 1.2;
      const shade = 40 + Math.floor(rnd() * 40);
      ctx.strokeStyle = `rgba(${shade - 10},${shade + 25},${shade},${0.25 + rnd() * 0.35})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    // specks and small stones
    for (let i = 0; i < 900; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const v = Math.floor(70 + rnd() * 60);
      ctx.fillStyle = `rgba(${v},${v - 4},${v - 14},${0.12 + rnd() * 0.2})`;
      ctx.fillRect(x, y, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
    }
  });

  make(scene, 'road-grain', 128, 128, (ctx, w) => {
    const rnd = prng(77);
    ctx.fillStyle = PALETTE.dirt;
    ctx.fillRect(0, 0, w, w);
    for (let i = 0; i < 700; i++) {
      const v = Math.floor(40 + rnd() * 50);
      ctx.fillStyle = `rgba(${v + 15},${v + 8},${v - 6},${0.25 + rnd() * 0.3})`;
      ctx.fillRect(rnd() * w, rnd() * w, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  });
}

// ---------------------------------------------------------------- player

function drawPlayer(scene: Phaser.Scene) {
  for (let frame = 0; frame < 4; frame++) {
    make(scene, `player-${frame}`, 72, 72, (ctx) => {
      const cx = 32;
      const cy = 36;
      const phase = [0, 1, 0, -1][frame];
      shadow(ctx, cx + 2, cy + 3, 22, 18, 0.45);

      // legs
      ctx.fillStyle = '#20262c';
      roundRect(ctx, cx - 4 + phase * 6, cy - 11, 12, 7, 3);
      ctx.fill();
      roundRect(ctx, cx - 4 - phase * 6, cy + 4, 12, 7, 3);
      ctx.fill();
      ctx.fillStyle = '#111417';
      roundRect(ctx, cx + 4 + phase * 6, cy - 11, 5, 7, 2);
      ctx.fill();
      roundRect(ctx, cx + 4 - phase * 6, cy + 4, 5, 7, 2);
      ctx.fill();

      // backpack + antenna
      ctx.fillStyle = metal(ctx, cx - 20, cy - 12, cx - 6, cy + 12, '#4a5743', '#2c3528');
      roundRect(ctx, cx - 21, cy - 11, 13, 22, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(cx - 19, cy - 3, 3, 6);
      ctx.strokeStyle = '#9aa3ab';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx - 17, cy - 9);
      ctx.lineTo(cx - 27, cy - 19);
      ctx.stroke();
      glowDot(ctx, cx - 27, cy - 19, 4, 'rgba(255,80,90,0.9)');

      // body (jacket) with hi-vis bands
      ctx.fillStyle = metal(ctx, cx - 10, cy - 16, cx + 10, cy + 16, '#3c4b5a', '#232d37');
      ctx.beginPath();
      ctx.ellipse(cx - 1, cy, 11, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff9a2e';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy - 14);
      ctx.lineTo(cx - 6, cy + 14);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,200,0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy - 13);
      ctx.lineTo(cx - 6, cy + 13);
      ctx.stroke();

      // arms reaching to the rifle
      ctx.strokeStyle = '#334150';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx + 12, cy - 3);
      ctx.moveTo(cx, cy + 12);
      ctx.lineTo(cx + 20, cy + 2);
      ctx.stroke();
      ctx.fillStyle = '#c99b78';
      ctx.beginPath();
      ctx.arc(cx + 12, cy - 2, 2.8, 0, Math.PI * 2);
      ctx.arc(cx + 20, cy + 2, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // rifle
      ctx.fillStyle = '#1b1f24';
      roundRect(ctx, cx + 4, cy - 2.5, 30, 5, 2);
      ctx.fill();
      ctx.fillStyle = '#2b3138';
      ctx.fillRect(cx + 10, cy - 4, 8, 2);
      ctx.fillStyle = '#4a525b';
      ctx.fillRect(cx + 30, cy - 1.5, 6, 3);

      // helmet with headlamp
      const hg = ctx.createRadialGradient(cx - 1, cy - 4, 1, cx + 1, cy, 10);
      hg.addColorStop(0, '#ffe08a');
      hg.addColorStop(0.5, '#f2b630');
      hg.addColorStop(1, '#a8740f');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(cx + 1, cy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,40,0,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy);
      ctx.lineTo(cx + 9, cy);
      ctx.stroke();
      ctx.fillStyle = '#e9edf0';
      roundRect(ctx, cx + 8, cy - 2.5, 3.5, 5, 1);
      ctx.fill();
    });
  }
}

// ---------------------------------------------------------------- drones

function rotor(ctx: Ctx, x: number, y: number, r: number, frame: number) {
  ctx.fillStyle = 'rgba(20,24,30,0.9)';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  const blur = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
  blur.addColorStop(0, 'rgba(160,175,190,0.25)');
  blur.addColorStop(1, 'rgba(160,175,190,0.05)');
  ctx.fillStyle = blur;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,210,220,0.5)';
  ctx.lineWidth = 1.5;
  const a = frame * (Math.PI / 4);
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  ctx.lineTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
  ctx.stroke();
}

function drawDrones(scene: Phaser.Scene) {
  for (let f = 0; f < 2; f++) {
    // Scout: a small dart with twin rear rotors.
    make(scene, `scout-${f}`, 56, 56, (ctx) => {
      const c = 28;
      shadow(ctx, c + 4, c + 6, 18, 14, 0.35);
      rotor(ctx, c - 10, c - 12, 8, f);
      rotor(ctx, c - 10, c + 12, 8, f);
      ctx.fillStyle = metal(ctx, c - 14, c - 10, c + 14, c + 10, PALETTE.hullLight, PALETTE.hullDark);
      ctx.beginPath();
      ctx.moveTo(c + 17, c);
      ctx.lineTo(c - 12, c - 11);
      ctx.lineTo(c - 6, c);
      ctx.lineTo(c - 12, c + 11);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,59,78,0.7)';
      ctx.beginPath();
      ctx.moveTo(c - 4, c);
      ctx.lineTo(c + 10, c);
      ctx.stroke();
      glowDot(ctx, c + 9, c, 6, 'rgba(255,59,78,0.95)');
    });

    // Gunner: square chassis, four rotors, forward barrel.
    make(scene, `gunner-${f}`, 72, 72, (ctx) => {
      const c = 36;
      shadow(ctx, c + 4, c + 7, 26, 20, 0.35);
      ctx.strokeStyle = '#2a2f37';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(c - 15, c - 15);
      ctx.lineTo(c + 15, c + 15);
      ctx.moveTo(c + 15, c - 15);
      ctx.lineTo(c - 15, c + 15);
      ctx.stroke();
      for (const [dx, dy] of [
        [-16, -16],
        [16, -16],
        [-16, 16],
        [16, 16],
      ])
        rotor(ctx, c + dx, c + dy, 10, f);
      ctx.fillStyle = metal(ctx, c - 11, c - 11, c + 11, c + 11, '#565f6e', PALETTE.hullDark);
      roundRect(ctx, c - 11, c - 11, 22, 22, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#16191e';
      roundRect(ctx, c + 6, c - 3, 22, 6, 2);
      ctx.fill();
      ctx.fillStyle = '#3a414c';
      ctx.fillRect(c + 24, c - 2, 5, 4);
      ctx.fillStyle = 'rgba(255,170,60,0.9)';
      ctx.fillRect(c - 9, c - 9, 4, 4);
      glowDot(ctx, c + 2, c, 6.5, 'rgba(255,59,78,0.95)');
    });

    // Jammer: a diamond with a pulsing coil.
    make(scene, `jammer-${f}`, 72, 72, (ctx) => {
      const c = 36;
      shadow(ctx, c + 4, c + 7, 24, 20, 0.35);
      rotor(ctx, c - 18, c, 9, f);
      rotor(ctx, c + 18, c, 9, f);
      ctx.fillStyle = metal(ctx, c, c - 18, c, c + 18, '#4f4660', '#221d2b');
      ctx.beginPath();
      ctx.moveTo(c, c - 18);
      ctx.lineTo(c + 13, c);
      ctx.lineTo(c, c + 18);
      ctx.lineTo(c - 13, c);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(192,75,255,0.85)';
      ctx.lineWidth = 1.5;
      for (const r of [5, 9]) {
        ctx.beginPath();
        ctx.arc(c, c, r + f, 0, Math.PI * 2);
        ctx.stroke();
      }
      glowDot(ctx, c, c, 6, 'rgba(210,110,255,0.95)');
      ctx.strokeStyle = '#a7a0b5';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(c, c - 18);
      ctx.lineTo(c, c - 26);
      ctx.stroke();
      glowDot(ctx, c, c - 27, 3.5, 'rgba(192,75,255,0.95)');
    });

    // Carrier: a heavy hexagon hauling scouts.
    make(scene, `carrier-${f}`, 120, 120, (ctx) => {
      const c = 60;
      shadow(ctx, c + 6, c + 10, 46, 38, 0.4);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        ctx.strokeStyle = '#2a2f37';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(c, c);
        ctx.lineTo(c + Math.cos(a) * 38, c + Math.sin(a) * 38);
        ctx.stroke();
        rotor(ctx, c + Math.cos(a) * 40, c + Math.sin(a) * 40, 12, (f + i) % 2);
      }
      ctx.fillStyle = metal(ctx, c - 28, c - 28, c + 28, c + 28, '#5c5a55', '#24211d');
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.lineTo(c + Math.cos(a) * 29, c + Math.sin(a) * 29);
      }
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,122,42,0.55)';
      ctx.lineWidth = 5;
      for (let k = -60; k < 60; k += 14) {
        ctx.beginPath();
        ctx.moveTo(c + k, c - 40);
        ctx.lineTo(c + k + 30, c + 40);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = '#17181b';
      roundRect(ctx, c - 14, c - 10, 28, 20, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,122,42,0.9)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      glowDot(ctx, c + 20, c, 7, 'rgba(255,59,78,0.95)');
    });
  }

  // Guardian: one frame; its ring of plates rotates in code.
  make(scene, 'guardian-core', 200, 200, (ctx) => {
    const c = 100;
    shadow(ctx, c + 8, c + 12, 80, 66, 0.45);
    ctx.fillStyle = metal(ctx, c - 50, c - 50, c + 50, c + 50, '#454b56', '#14171c');
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      ctx.lineTo(c + Math.cos(a) * 52, c + Math.sin(a) * 52);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.strokeStyle = 'rgba(255,59,78,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 22, c + Math.sin(a) * 22);
      ctx.lineTo(c + Math.cos(a) * 46, c + Math.sin(a) * 46);
      ctx.stroke();
    }
    ctx.fillStyle = '#0d0f12';
    ctx.beginPath();
    ctx.arc(c, c, 22, 0, Math.PI * 2);
    ctx.fill();
    glowDot(ctx, c, c, 20, 'rgba(255,40,60,0.95)');
  });

  make(scene, 'guardian-ring', 240, 240, (ctx) => {
    const c = 120;
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2 + 0.06;
      const a1 = ((i + 1) / 12) * Math.PI * 2 - 0.06;
      ctx.fillStyle = i % 3 === 0 ? '#5a3238' : '#3a3f48';
      ctx.beginPath();
      ctx.arc(c, c, 112, a0, a1);
      ctx.arc(c, c, 92, a1, a0, true);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (i % 3 === 0) glowDot(ctx, c + Math.cos((a0 + a1) / 2) * 102, c + Math.sin((a0 + a1) / 2) * 102, 7, 'rgba(255,59,78,0.9)');
    }
  });
}

// ---------------------------------------------------------------- towers

function drawTowers(scene: Phaser.Scene) {
  for (const online of [false, true]) {
    make(scene, online ? 'tower-on' : 'tower-off', 176, 176, (ctx) => {
      const c = 88;
      shadow(ctx, c + 10, c + 14, 74, 60, 0.5);
      // concrete pad
      ctx.fillStyle = metal(ctx, 20, 20, 156, 156, '#5a6067', '#3a3f45');
      roundRect(ctx, 24, 24, 128, 128, 10);
      ctx.fill();
      const rnd = prng(41);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        let x = 30 + rnd() * 116;
        let y = 30 + rnd() * 116;
        ctx.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          x += (rnd() - 0.5) * 24;
          y += (rnd() - 0.5) * 24;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // hazard edge
      ctx.save();
      roundRect(ctx, 24, 24, 128, 128, 10);
      ctx.clip();
      ctx.strokeStyle = 'rgba(240,190,40,0.35)';
      ctx.lineWidth = 6;
      for (let k = -150; k < 200; k += 18) {
        ctx.beginPath();
        ctx.moveTo(k, 0);
        ctx.lineTo(k + 176, 176);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = metal(ctx, 34, 34, 142, 142, '#555b62', '#41464c');
      roundRect(ctx, 34, 34, 108, 108, 6);
      ctx.fill();

      // lattice legs + bracing
      const steel = online ? '#a6b4c0' : '#6d7782';
      ctx.strokeStyle = steel;
      ctx.lineWidth = 3;
      const legs = [
        [46, 46],
        [130, 46],
        [130, 130],
        [46, 130],
      ];
      ctx.beginPath();
      legs.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.stroke();
      ctx.lineWidth = 1.4;
      for (const inset of [16, 28]) {
        ctx.strokeRect(46 + inset, 46 + inset, 84 - inset * 2, 84 - inset * 2);
      }
      ctx.beginPath();
      for (const [x, y] of legs) {
        ctx.moveTo(x, y);
        ctx.lineTo(c, c);
      }
      ctx.moveTo(46, 46);
      ctx.lineTo(130, 130);
      ctx.moveTo(130, 46);
      ctx.lineTo(46, 130);
      ctx.stroke();
      for (const [x, y] of legs) {
        ctx.fillStyle = '#2b3036';
        ctx.fillRect(x - 6, y - 6, 12, 12);
        ctx.fillStyle = steel;
        ctx.fillRect(x - 3, y - 3, 6, 6);
      }

      // equipment box + cable
      ctx.fillStyle = '#2d3a33';
      roundRect(ctx, 36, 104, 22, 30, 3);
      ctx.fill();
      ctx.fillStyle = online ? '#5ef2ff' : '#ff4d5e';
      ctx.fillRect(40, 108, 4, 4);
      ctx.strokeStyle = '#161a1e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(58, 118);
      ctx.quadraticCurveTo(72, 120, c - 6, c + 6);
      ctx.stroke();

      // mast top + dish
      ctx.fillStyle = metal(ctx, c - 12, c - 12, c + 12, c + 12, '#c7d0d8', '#5b646e');
      ctx.beginPath();
      ctx.arc(c, c, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = metal(ctx, c, c - 20, c + 24, c + 20, '#e1e7ec', '#7d8892');
      ctx.beginPath();
      ctx.ellipse(c + 14, c - 14, 15, 9, -Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4b545d';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (online) {
        for (const [x, y] of legs) glowDot(ctx, x, y, 9, 'rgba(94,242,255,0.9)');
        glowDot(ctx, c, c, 16, 'rgba(94,242,255,0.95)');
      } else {
        glowDot(ctx, 130, 46, 6, 'rgba(255,77,94,0.6)');
      }
    });
  }
}

// ---------------------------------------------------------------- props

function drawProps(scene: Phaser.Scene) {
  for (let v = 0; v < 4; v++) {
    make(scene, `tree-${v}`, 128, 128, (ctx) => {
      const rnd = prng(100 + v);
      const c = 64;
      shadow(ctx, c + 12, c + 16, 54, 44, 0.55);
      const blobs = 7 + Math.floor(rnd() * 4);
      for (let layer = 0; layer < 3; layer++) {
        for (let i = 0; i < blobs; i++) {
          const a = rnd() * Math.PI * 2;
          const d = rnd() * (26 - layer * 7);
          const r = 18 + rnd() * 12 - layer * 4;
          const x = c + Math.cos(a) * d - layer * 3;
          const y = c + Math.sin(a) * d - layer * 3;
          const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
          const base = [
            ['#2f4a33', '#16261a'],
            ['#3b5a3d', '#1d3121'],
            ['#4c6e48', '#24402a'],
          ][layer];
          g.addColorStop(0, base[0]);
          g.addColorStop(1, base[1]);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = `rgba(120,160,110,${0.1 + rnd() * 0.15})`;
        ctx.fillRect(c - 30 + rnd() * 56, c - 30 + rnd() * 56, 2, 2);
      }
    });

    make(scene, `rock-${v}`, 96, 96, (ctx) => {
      const rnd = prng(200 + v);
      const c = 48;
      shadow(ctx, c + 7, c + 9, 40, 30, 0.5);
      const pts: [number, number][] = [];
      const n = 8 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = 30 + rnd() * 10;
        pts.push([c + Math.cos(a) * r, c + Math.sin(a) * r * 0.85]);
      }
      ctx.fillStyle = metal(ctx, c - 30, c - 30, c + 30, c + 30, '#7b7f80', '#33373a');
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // facets
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const [x, y] = pts[Math.floor(rnd() * pts.length)];
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(c + (rnd() - 0.5) * 16, c + (rnd() - 0.5) * 16);
        ctx.stroke();
      }
      // moss
      for (let i = 0; i < 6; i++) {
        const g = ctx.createRadialGradient(c - 10 + rnd() * 20, c - 14 + rnd() * 10, 0, c, c - 8, 12);
        g.addColorStop(0, 'rgba(70,100,60,0.45)');
        g.addColorStop(1, 'rgba(70,100,60,0)');
        ctx.fillStyle = g;
        ctx.fillRect(c - 30, c - 30, 60, 50);
      }
    });

    make(scene, `bush-${v}`, 64, 64, (ctx) => {
      const rnd = prng(300 + v);
      const c = 32;
      shadow(ctx, c + 4, c + 6, 24, 18, 0.4);
      for (let i = 0; i < 9; i++) {
        const x = c + (rnd() - 0.5) * 22;
        const y = c + (rnd() - 0.5) * 22;
        const r = 8 + rnd() * 6;
        const g = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, r);
        g.addColorStop(0, '#46603f');
        g.addColorStop(1, '#1c2b1d');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  make(scene, 'crate', 56, 56, (ctx) => {
    const c = 28;
    shadow(ctx, c + 5, c + 6, 26, 22, 0.5);
    ctx.fillStyle = metal(ctx, 8, 8, 48, 48, '#7a5a36', '#4a361f');
    roundRect(ctx, 8, 8, 40, 40, 3);
    ctx.fill();
    ctx.strokeStyle = '#2f2213';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineWidth = 1.2;
    for (let y = 16; y < 48; y += 8) {
      ctx.beginPath();
      ctx.moveTo(9, y);
      ctx.lineTo(47, y);
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(46, 46);
    ctx.stroke();
  });

  make(scene, 'pole', 64, 64, (ctx) => {
    const c = 32;
    shadow(ctx, c + 8, c + 10, 14, 10, 0.5);
    ctx.fillStyle = '#4a3524';
    ctx.fillRect(c - 26, c - 3, 52, 6);
    ctx.fillStyle = '#9aa3ab';
    for (const x of [-22, -8, 8, 22]) {
      ctx.beginPath();
      ctx.arc(c + x, c, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = metal(ctx, c - 9, c - 9, c + 9, c + 9, '#6b4d33', '#3a2817');
    ctx.beginPath();
    ctx.arc(c, c, 9, 0, Math.PI * 2);
    ctx.fill();
  });

  make(scene, 'wreck', 128, 128, (ctx) => {
    const c = 64;
    shadow(ctx, c + 8, c + 10, 52, 30, 0.5);
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(-0.15);
    ctx.fillStyle = metal(ctx, -48, -22, 48, 22, '#6a4a3a', '#2e1f18');
    roundRect(ctx, -48, -22, 96, 44, 12);
    ctx.fill();
    ctx.fillStyle = 'rgba(140,80,40,0.5)';
    for (let i = 0; i < 12; i++) ctx.fillRect(-40 + i * 7, -18 + ((i * 13) % 30), 5, 4);
    ctx.fillStyle = '#1a2229';
    roundRect(ctx, -18, -18, 34, 36, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,180,200,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.lineTo(10, 12);
    ctx.moveTo(4, -14);
    ctx.lineTo(-10, 6);
    ctx.stroke();
    ctx.restore();
  });

  for (let v = 0; v < 4; v++) {
    make(scene, `tuft-${v}`, 32, 32, (ctx) => {
      const rnd = prng(400 + v);
      for (let i = 0; i < 14; i++) {
        const a = -Math.PI / 2 + (rnd() - 0.5) * 2;
        const l = 6 + rnd() * 9;
        ctx.strokeStyle = `rgba(${70 + rnd() * 30},${110 + rnd() * 40},${70 + rnd() * 20},0.75)`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(16, 20);
        ctx.quadraticCurveTo(16 + Math.cos(a) * l * 0.5 + 2, 20 + Math.sin(a) * l * 0.5, 16 + Math.cos(a) * l, 20 + Math.sin(a) * l);
        ctx.stroke();
      }
    });
    make(scene, `pebbles-${v}`, 32, 32, (ctx) => {
      const rnd = prng(500 + v);
      for (let i = 0; i < 6; i++) {
        const v2 = 80 + rnd() * 50;
        ctx.fillStyle = `rgb(${v2},${v2 - 4},${v2 - 12})`;
        ctx.beginPath();
        ctx.ellipse(6 + rnd() * 20, 6 + rnd() * 20, 1.5 + rnd() * 2.5, 1.2 + rnd() * 2, rnd() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    make(scene, `debris-${v}`, 40, 40, (ctx) => {
      const rnd = prng(600 + v);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = ['#5a5f66', '#6a4a30', '#3e4a52'][i % 3];
        ctx.save();
        ctx.translate(8 + rnd() * 24, 8 + rnd() * 24);
        ctx.rotate(rnd() * Math.PI);
        ctx.fillRect(-5, -1.5, 10 + rnd() * 6, 3);
        ctx.restore();
      }
    });
  }

  make(scene, 'puddle', 96, 64, (ctx) => {
    const g = ctx.createRadialGradient(48, 32, 4, 48, 32, 44);
    g.addColorStop(0, 'rgba(70,100,130,0.55)');
    g.addColorStop(0.7, 'rgba(30,50,70,0.5)');
    g.addColorStop(1, 'rgba(20,30,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(48, 32, 44, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,220,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(40, 26, 18, 6, -0.2, Math.PI, Math.PI * 1.8);
    ctx.stroke();
  });
}

// ---------------------------------------------------------------- pickups & items

function drawItems(scene: Phaser.Scene) {
  make(scene, 'cell', 32, 32, (ctx) => {
    glowDot(ctx, 16, 16, 16, 'rgba(157,255,106,0.35)');
    ctx.fillStyle = metal(ctx, 10, 6, 22, 26, '#3a4a3a', '#1a221a');
    roundRect(ctx, 10, 7, 12, 19, 3);
    ctx.fill();
    ctx.fillStyle = '#9dff6a';
    roundRect(ctx, 12, 12, 8, 12, 2);
    ctx.fill();
    ctx.fillStyle = '#c9d0d6';
    ctx.fillRect(13, 4, 6, 3);
  });

  make(scene, 'kit', 32, 32, (ctx) => {
    glowDot(ctx, 16, 16, 16, 'rgba(255,179,71,0.35)');
    ctx.fillStyle = metal(ctx, 6, 9, 26, 25, '#ffbf5e', '#c0741c');
    roundRect(ctx, 6, 9, 20, 15, 3);
    ctx.fill();
    ctx.strokeStyle = '#3a2410';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(11, 9);
    ctx.lineTo(11, 6);
    ctx.lineTo(21, 6);
    ctx.lineTo(21, 9);
    ctx.stroke();
    // wrench glyph
    ctx.strokeStyle = '#2a1a0a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(11, 21);
    ctx.lineTo(20, 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(20.5, 11.5, 2.5, 0, Math.PI * 2);
    ctx.stroke();
  });

  make(scene, 'flare', 20, 20, (ctx) => {
    ctx.fillStyle = '#b5223a';
    roundRect(ctx, 4, 8, 12, 4, 2);
    ctx.fill();
    glowDot(ctx, 16, 10, 5, 'rgba(255,90,122,1)');
  });

  make(scene, 'reticle', 40, 40, (ctx) => {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(20, 20, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of [
      [20, 2, 20, 8],
      [20, 32, 20, 38],
      [2, 20, 8, 20],
      [32, 20, 38, 20],
    ]) {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(19, 19, 2, 2);
  });

  make(scene, 'turret', 40, 40, (ctx) => {
    ctx.fillStyle = metal(ctx, 8, 8, 32, 32, '#9aa7b2', '#3e4750');
    ctx.beginPath();
    ctx.arc(20, 20, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1f24';
    roundRect(ctx, 20, 17, 18, 6, 2);
    ctx.fill();
    glowDot(ctx, 20, 20, 5, 'rgba(94,242,255,0.95)');
  });
}

// ---------------------------------------------------------------- upgrade icons

function drawIcons(scene: Phaser.Scene) {
  const icon = (key: string, draw: (ctx: Ctx) => void) =>
    make(scene, `icon-${key}`, 64, 64, (ctx) => {
      ctx.strokeStyle = '#5ef2ff';
      ctx.fillStyle = '#5ef2ff';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(94,242,255,0.8)';
      ctx.shadowBlur = 8;
      draw(ctx);
    });
  icon('fireRate', (ctx) => {
    for (const y of [20, 32, 44]) {
      ctx.beginPath();
      ctx.moveTo(14, y);
      ctx.lineTo(50, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(42, 12);
    ctx.lineTo(52, 32);
    ctx.lineTo(42, 52);
    ctx.stroke();
  });
  icon('damage', (ctx) => {
    ctx.beginPath();
    ctx.moveTo(36, 8);
    ctx.lineTo(18, 36);
    ctx.lineTo(32, 36);
    ctx.lineTo(26, 56);
    ctx.lineTo(46, 26);
    ctx.lineTo(32, 26);
    ctx.closePath();
    ctx.fill();
  });
  icon('pierce', (ctx) => {
    ctx.beginPath();
    ctx.moveTo(8, 32);
    ctx.lineTo(56, 32);
    ctx.moveTo(46, 22);
    ctx.lineTo(56, 32);
    ctx.lineTo(46, 42);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (const x of [22, 36]) {
      ctx.beginPath();
      ctx.arc(x, 32, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  icon('dash', (ctx) => {
    for (const [x, y] of [
      [10, 20],
      [6, 32],
      [10, 44],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 18, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(42, 32, 10, 0, Math.PI * 2);
    ctx.fill();
  });
  icon('battery', (ctx) => {
    ctx.strokeRect(14, 20, 34, 24);
    ctx.fillRect(48, 27, 5, 10);
    ctx.fillRect(19, 25, 7, 14);
    ctx.fillRect(28, 25, 7, 14);
    ctx.fillRect(37, 25, 6, 14);
  });
  icon('repairSpeed', (ctx) => {
    ctx.beginPath();
    ctx.moveTo(16, 48);
    ctx.lineTo(38, 26);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(42, 22, 9, Math.PI * 0.9, Math.PI * 2.6);
    ctx.stroke();
  });
  icon('maxHealth', (ctx) => {
    ctx.beginPath();
    ctx.moveTo(32, 10);
    ctx.lineTo(50, 18);
    ctx.lineTo(48, 36);
    ctx.quadraticCurveTo(44, 50, 32, 56);
    ctx.quadraticCurveTo(20, 50, 16, 36);
    ctx.lineTo(14, 18);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(32, 22);
    ctx.lineTo(32, 42);
    ctx.moveTo(22, 32);
    ctx.lineTo(42, 32);
    ctx.stroke();
  });
  icon('turret', (ctx) => {
    ctx.beginPath();
    ctx.arc(28, 36, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(34, 30);
    ctx.lineTo(54, 14);
    ctx.stroke();
    ctx.fillRect(14, 50, 28, 6);
  });
  icon('flare', (ctx) => {
    ctx.beginPath();
    ctx.moveTo(18, 50);
    ctx.lineTo(40, 28);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(44, 22, 8, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(44 + Math.cos(a) * 12, 22 + Math.sin(a) * 12);
      ctx.lineTo(44 + Math.cos(a) * 17, 22 + Math.sin(a) * 17);
      ctx.stroke();
    }
  });
}

export function generateTextures(scene: Phaser.Scene): void {
  drawLights(scene);
  drawGround(scene);
  drawPlayer(scene);
  drawDrones(scene);
  drawTowers(scene);
  drawProps(scene);
  drawItems(scene);
  drawIcons(scene);
}
