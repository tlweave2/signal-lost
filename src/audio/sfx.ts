/**
 * All sound is synthesized with the Web Audio API, so there are no audio files.
 * One shared instance; it starts once the player has interacted with the page.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private ambBus!: GainNode;
  private noise!: AudioBuffer;
  private humOsc: OscillatorNode[] = [];
  private humGain: GainNode | null = null;
  private ambienceNodes: AudioNode[] = [];
  private lastPlayed = new Map<string, number>();
  private volumes = { master: 0.8, sfx: 0.9, ambience: 0.6 };

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.ambBus = this.ctx.createGain();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.sfxBus.connect(this.master);
    this.ambBus.connect(this.master);
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.applyVolumes();
  }

  setVolumes(master: number, sfx: number, ambience: number): void {
    this.volumes = { master, sfx, ambience };
    this.applyVolumes();
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volumes.master, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.volumes.sfx * 0.7, t, 0.05);
    this.ambBus.gain.setTargetAtTime(this.volumes.ambience * 0.5, t, 0.05);
  }

  /** Rate limit so 30 drones dying in one frame don't clip. */
  private gate(key: string, minGap: number): boolean {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    const last = this.lastPlayed.get(key) ?? -1;
    if (now - last < minGap) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private env(gain: GainNode, t: number, attack: number, peak: number, decay: number) {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, peak: number, bus?: AudioNode, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, 0.005, peak, dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(dur: number, peak: number, filterType: BiquadFilterType, f0: number, f1: number, q = 1, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.004, peak, dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  shoot() {
    if (!this.gate('shoot', 0.03)) return;
    this.burst(0.09, 0.35, 'bandpass', 2400, 600, 0.8);
    this.tone('square', 420, 120, 0.07, 0.08);
  }

  enemyShoot() {
    if (!this.gate('eshoot', 0.06)) return;
    this.tone('sawtooth', 900, 300, 0.12, 0.06);
  }

  hit() {
    if (!this.gate('hit', 0.025)) return;
    this.tone('triangle', 1400, 500, 0.05, 0.12);
  }

  explode(size = 1) {
    if (!this.gate(`boom${size > 1.5 ? 'big' : ''}`, 0.04)) return;
    this.burst(0.35 * size, 0.55, 'lowpass', 2200, 80, 0.7);
    this.tone('sine', 140, 40, 0.3 * size, 0.35);
  }

  hurt() {
    if (!this.gate('hurt', 0.1)) return;
    this.tone('sawtooth', 220, 70, 0.22, 0.25);
    this.burst(0.15, 0.25, 'lowpass', 900, 200);
  }

  dash() {
    if (!this.gate('dash', 0.05)) return;
    this.burst(0.22, 0.3, 'bandpass', 600, 3200, 1.4);
  }

  pickup(kind: 'cell' | 'kit') {
    if (!this.gate('pickup', 0.04)) return;
    const base = kind === 'cell' ? 660 : 520;
    this.tone('sine', base, base * 1.5, 0.08, 0.18);
    this.tone('sine', base * 1.5, base * 2, 0.1, 0.14, undefined, 0.06);
  }

  lightToggle(on: boolean) {
    if (!this.gate('light', 0.05)) return;
    this.tone('square', on ? 1800 : 1200, on ? 2200 : 900, 0.03, 0.08);
  }

  stageComplete() {
    [523, 659, 784].forEach((f, i) => this.tone('triangle', f, f, 0.25, 0.18, undefined, i * 0.08));
  }

  towerOnline() {
    this.burst(1.2, 0.25, 'bandpass', 300, 4000, 2);
    [392, 494, 587, 784].forEach((f, i) => this.tone('sine', f * 0.5, f, 1.4, 0.16, undefined, i * 0.12));
    this.tone('triangle', 1568, 1568, 1.2, 0.08, undefined, 0.5);
  }

  alarm() {
    if (!this.gate('alarm', 0.8)) return;
    for (let i = 0; i < 3; i++) {
      this.tone('square', 880, 880, 0.12, 0.08, undefined, i * 0.28);
      this.tone('square', 660, 660, 0.12, 0.08, undefined, i * 0.28 + 0.14);
    }
  }

  jam() {
    if (!this.gate('jam', 0.5)) return;
    this.burst(0.3, 0.15, 'bandpass', 3000, 2000, 6);
  }

  flare() {
    this.burst(0.6, 0.35, 'highpass', 2000, 6000, 0.5);
  }

  guardianRoar() {
    this.tone('sawtooth', 90, 45, 1.4, 0.35);
    this.tone('sawtooth', 93, 47, 1.4, 0.3);
    this.burst(1.2, 0.3, 'lowpass', 600, 60, 2);
  }

  ui() {
    if (!this.gate('ui', 0.04)) return;
    this.tone('sine', 880, 1100, 0.05, 0.1);
  }

  heartbeat() {
    if (!this.gate('beat', 0.5)) return;
    this.tone('sine', 70, 45, 0.12, 0.35);
    this.tone('sine', 65, 40, 0.12, 0.28, undefined, 0.16);
  }

  /** A hum that rises with repair progress while the player works a tower. */
  setRepairHum(active: boolean, progress = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (active && !this.humGain) {
      this.humGain = this.ctx.createGain();
      this.humGain.gain.value = 0.0001;
      this.humGain.connect(this.sfxBus);
      for (const [type, mult] of [
        ['sawtooth', 1],
        ['sine', 2.01],
      ] as const) {
        const o = this.ctx.createOscillator();
        o.type = type;
        o.frequency.value = 110 * mult;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        o.connect(lp).connect(this.humGain);
        o.start();
        this.humOsc.push(o);
      }
    }
    if (this.humGain) {
      this.humGain.gain.setTargetAtTime(active ? 0.06 : 0.0001, t, 0.08);
      this.humOsc.forEach((o, i) => o.frequency.setTargetAtTime((110 + progress * 110) * (i === 0 ? 1 : 2.01), t, 0.1));
      if (!active) {
        const g = this.humGain;
        const oscs = this.humOsc;
        this.humGain = null;
        this.humOsc = [];
        setTimeout(() => {
          oscs.forEach((o) => o.stop());
          g.disconnect();
        }, 400);
      }
    }
  }

  startAmbience() {
    if (!this.ctx || this.ambienceNodes.length) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.value = 0.35;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(lp.frequency);
    src.connect(lp).connect(g).connect(this.ambBus);
    const drone = ctx.createOscillator();
    drone.type = 'sine';
    drone.frequency.value = 55;
    const dg = ctx.createGain();
    dg.gain.value = 0.12;
    drone.connect(dg).connect(this.ambBus);
    src.start();
    lfo.start();
    drone.start();
    this.ambienceNodes = [src, lfo, drone];
  }

  stopAmbience() {
    for (const n of this.ambienceNodes) (n as AudioScheduledSourceNode).stop();
    this.ambienceNodes = [];
  }
}

export const sfx = new Sfx();
