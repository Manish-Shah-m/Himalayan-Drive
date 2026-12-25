/** Fully synthesised audio (no files): engine, wind, tyres, nitro, effects, ambience and music. */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private engineGain!: GainNode;
  private oscA!: OscillatorNode;
  private oscB!: OscillatorNode;
  private engineFilter!: BiquadFilterNode;
  private wind!: GainNode;
  private skid!: GainNode;
  private brakeG!: GainNode;
  private nitro!: GainNode;
  private ambience!: GainNode;
  private noiseBuf!: AudioBuffer;
  private timer: number | null = null;
  private beat = 0;
  private nextBeat = 0;
  private vol = { music: 0.5, sfx: 0.7, muted: false };

  /** Must be called from a user gesture to satisfy autoplay rules. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended" && !document.hidden) void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.music = ctx.createGain();
    this.sfx.connect(this.master);
    this.music.connect(this.master);

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 600;
    this.oscA = ctx.createOscillator();
    this.oscA.type = "sawtooth";
    this.oscB = ctx.createOscillator();
    this.oscB.type = "square";
    const bGain = ctx.createGain();
    bGain.gain.value = 0.5;
    this.oscA.connect(this.engineFilter);
    this.oscB.connect(bGain).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.sfx);
    this.oscA.start();
    this.oscB.start();

    this.wind = this.loop("lowpass", 500, 0.6);
    this.skid = this.loop("bandpass", 950, 7);
    this.brakeG = this.loop("bandpass", 2600, 14);
    this.nitro = this.loop("highpass", 2200, 0.8);
    this.ambience = this.loop("bandpass", 180, 0.7);
    this.setVolumes(this.vol.music, this.vol.sfx, this.vol.muted);
    this.nextBeat = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 60);
  }

  private loop(type: BiquadFilterType, freq: number, q: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.sfx);
    src.start();
    return g;
  }

  setVolumes(music: number, sfx: number, muted: boolean) {
    this.vol = { music, sfx, muted };
    if (!this.ctx) return;
    this.master.gain.value = muted ? 0 : 1;
    this.music.gain.value = music * 0.5;
    this.sfx.gain.value = sfx;
  }

  suspend() { void this.ctx?.suspend(); }
  resume() { void this.ctx?.resume(); }

  /** Continuous vehicle sounds, called every frame while driving. */
  drive(s: { kmh: number; vmaxKmh: number; throttle: boolean; braking: boolean; drifting: boolean; boosting: boolean; scraping: boolean; active: boolean }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (p: AudioParam, v: number, k = 0.06) => p.setTargetAtTime(v, t, k);
    if (!s.active) {
      for (const g of [this.engineGain, this.wind, this.skid, this.brakeG, this.nitro, this.ambience]) set(g.gain, 0, 0.1);
      return;
    }
    // five virtual gears so the pitch climbs and drops like a real gearbox
    const gearSpan = s.vmaxKmh / 4.6;
    const gear = Math.min(4, Math.floor(s.kmh / gearSpan));
    const frac = (s.kmh - gear * gearSpan) / gearSpan;
    const rpm = gear === 0 ? frac : 0.35 + frac * 0.65;
    const f = 48 + rpm * 115 + gear * 7 + (s.boosting ? 15 : 0);
    set(this.oscA.frequency, f);
    set(this.oscB.frequency, f * 0.502);
    set(this.engineFilter.frequency, 350 + rpm * 1100 + (s.throttle ? 500 : 0));
    set(this.engineGain.gain, s.throttle ? 0.13 : 0.075);
    set(this.wind.gain, Math.min(0.28, (s.kmh / 260) ** 2 * 0.5), 0.2);
    set(this.skid.gain, s.drifting ? 0.3 : s.scraping ? 0.22 : 0);
    set(this.brakeG.gain, s.braking && s.kmh > 35 ? 0.06 : 0);
    set(this.nitro.gain, s.boosting ? 0.17 : 0);
    set(this.ambience.gain, 0.09, 0.5);
  }

  private tone(freq: number, dur: number, type: OscillatorType = "sine", gain = 0.2, when = 0, bus?: GainNode, slide = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus ?? this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(freq: number, dur: number, gain: number, sweep = 0, when = 0, bus?: GainNode) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(bus ?? this.sfx);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  click() { this.tone(520, 0.07, "triangle", 0.12); }
  whoosh() { this.burst(400, 0.35, 0.35, 2600); }
  nearMiss() { this.whoosh(); this.tone(880, 0.18, "triangle", 0.14, 0.02); this.tone(1320, 0.2, "triangle", 0.1, 0.09); }
  overtake() { this.burst(300, 0.25, 0.18, 1200); }
  crash(force: number) {
    const k = Math.min(1, 0.35 + force / 30);
    this.burst(2400, 0.6, 0.9 * k, 90);
    this.tone(110, 0.35, "sine", 0.5 * k, 0, undefined, -80);
  }
  horn() { this.tone(392, 0.35, "square", 0.06); this.tone(494, 0.35, "square", 0.05); }
  checkpoint() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.22, "triangle", 0.18, i * 0.08)); }
  gate(ok: boolean) { ok ? this.tone(740, 0.14, "triangle", 0.18) : this.tone(180, 0.25, "sawtooth", 0.12); }
  finish(success: boolean) {
    (success ? [392, 523, 659, 784, 1047] : [392, 330, 262, 196]).forEach((f, i) => this.tone(f, 0.45, "triangle", 0.18, i * 0.13));
  }

  /** Original loop: madal-style hand drum, drone and a pentatonic flute line. */
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const spb = 60 / 104 / 2; // eighth notes
    if (this.nextBeat < ctx.currentTime) this.nextBeat = ctx.currentTime + 0.05;
    while (this.nextBeat < ctx.currentTime + 0.2) {
      const when = this.nextBeat - ctx.currentTime;
      const i = this.beat % 16;
      const bar = Math.floor(this.beat / 16) % 8;
      if ([0, 3, 6, 8, 11, 14].includes(i)) this.tone(i % 8 === 0 ? 92 : 130, 0.16, "sine", i % 8 === 0 ? 0.55 : 0.28, when, this.music, -35);
      if ([2, 5, 10, 13, 15].includes(i)) this.burst(3200, 0.05, 0.16, 1200, when, this.music);
      if (i === 0) {
        const root = [146.8, 146.8, 110, 130.8, 146.8, 164.8, 110, 146.8][bar];
        this.tone(root, spb * 15, "triangle", 0.16, when, this.music);
        this.tone(root * 1.5, spb * 15, "sine", 0.07, when, this.music);
      }
      const scale = [293.7, 329.6, 370, 440, 493.9, 587.3, 659.3, 740];
      const melody = [
        [0, -1, 2, 3, -1, 2, 1, -1, 0, -1, 1, 2, -1, -1, -1, -1],
        [3, -1, 4, 5, -1, 4, 3, 2, 3, -1, -1, -1, 2, 1, 0, -1],
        [5, -1, -1, 6, 5, -1, 4, -1, 3, 4, 3, 2, -1, -1, -1, -1],
        [2, 3, -1, 2, 1, -1, 0, -1, 0, -1, -1, -1, -1, -1, -1, -1],
      ][Math.floor(bar / 2)];
      if (bar % 2 === 0 || bar > 5) {
        const n = melody[i];
        if (n >= 0) this.tone(scale[n], spb * 1.7, "sine", 0.13, when, this.music, i % 6 === 0 ? 6 : 0);
      }
      this.beat++;
      this.nextBeat += spb;
    }
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}

export const audio = new AudioManager();
