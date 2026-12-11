/**
 * Sound for Toplo-Hladno, synthesised with the Web Audio API (no audio files).
 *
 * Every sound answers something the player just did; nothing plays on load or on its own.
 * The palette is the atlas on the desk: wooden mallet notes for guesses (higher and brighter
 * as it gets warmer), a dull double knock for a name the game doesn't know, a rubber stamp
 * for the win, a short music-box run after it, a hand bell for a new honour and a page turn
 * when the passport opens.
 */

export type HeatCue = "hladno" | "mlako" | "toplo" | "vruće";
export type Cue = HeatCue | "miss" | "stamp" | "chime" | "bell" | "page";

/** All cues, in the order the audition page lists them. */
export const CUES: Cue[] = ["hladno", "mlako", "toplo", "vruće", "miss", "stamp", "chime", "bell", "page"];

/** When the win cue lands relative to the guess: the seal's press animation hits paper at ~420 ms. */
export const STAMP_AT = 0.4;

type Ctx = BaseAudioContext;

const noiseCache = new WeakMap<Ctx, AudioBuffer>();

function noise(ctx: Ctx): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
    const d = b.getChannelData(0);
    // Fixed seed: the same paper every time.
    let s = 0x2545f491;
    for (let i = 0; i < d.length; i++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      d[i] = ((s >>> 0) / 0xffffffff) * 2 - 1;
    }
    noiseCache.set(ctx, b);
  }
  return b;
}

/** Percussive envelope: near-instant attack, exponential fall to silence. */
function env(ctx: Ctx, out: AudioNode, t: number, peak: number, decay: number, attack = 0.003): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

function tone(ctx: Ctx, out: AudioNode, t: number, freq: number, peak: number, decay: number, type: OscillatorType = "sine"): void {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.connect(env(ctx, out, t, peak, decay));
  o.start(t);
  o.stop(t + decay + 0.05);
}

function burst(ctx: Ctx, out: AudioNode, t: number, peak: number, decay: number, filter: BiquadFilterType, freq: number, q = 0.8, attack = 0.002): void {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  src.connect(f).connect(env(ctx, out, t, peak, decay, attack));
  src.start(t, Math.random() * 0.3);
  src.stop(t + attack + decay + 0.05);
}

/** A wooden bar struck with a soft mallet (marimba-like: the second mode sits near 4x). */
function mallet(ctx: Ctx, out: AudioNode, t: number, freq: number, opts: { peak: number; decay: number; tone: number }): void {
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = opts.tone;
  lp.Q.value = 0.5;
  lp.connect(out);
  tone(ctx, lp, t, freq, opts.peak, opts.decay);
  tone(ctx, lp, t, freq * 3.93, opts.peak * 0.22, opts.decay * 0.22);
  tone(ctx, lp, t, freq * 9.1, opts.peak * 0.05, 0.045);
  burst(ctx, lp, t, opts.peak * 0.35, 0.012, "bandpass", 2600, 1.1);
}

// Pitches rise with heat: D4, F#4, A4, D5 (a D major chord, so any order sounds fine).
const HEAT: Record<HeatCue, { f: number; peak: number; decay: number; tone: number }> = {
  hladno: { f: 293.66, peak: 0.3, decay: 0.32, tone: 900 },
  mlako: { f: 369.99, peak: 0.3, decay: 0.42, tone: 1700 },
  toplo: { f: 440, peak: 0.3, decay: 0.52, tone: 3000 },
  vruće: { f: 587.33, peak: 0.3, decay: 0.7, tone: 6000 },
};

/** Schedule one cue on `out` at time `t` (seconds, the context's clock). */
export function renderCue(ctx: Ctx, out: AudioNode, cue: Cue, t: number): void {
  switch (cue) {
    case "hladno":
    case "mlako":
    case "toplo": {
      const h = HEAT[cue];
      mallet(ctx, out, t, h.f, h);
      break;
    }
    case "vruće": {
      // A quick grace note from below: the hottest band sparkles a little.
      const h = HEAT[cue];
      mallet(ctx, out, t, 440, { ...h, peak: 0.16, decay: 0.2 });
      mallet(ctx, out, t + 0.065, h.f, h);
      break;
    }
    case "miss": {
      // Two dull knocks on the desk, the second lower: "not that one".
      mallet(ctx, out, t, 196, { peak: 0.26, decay: 0.1, tone: 700 });
      mallet(ctx, out, t + 0.11, 164.81, { peak: 0.22, decay: 0.12, tone: 600 });
      break;
    }
    case "stamp": {
      // Rubber stamp on paper over a wooden desk: low body thump, paper slap, a crisp edge.
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(52, t + 0.1);
      o.connect(env(ctx, out, t, 0.55, 0.17));
      o.start(t);
      o.stop(t + 0.25);
      burst(ctx, out, t, 0.32, 0.065, "lowpass", 1800, 0.7);
      burst(ctx, out, t, 0.07, 0.1, "bandpass", 3600, 0.9);
      // Lifting the stamp off the pad.
      burst(ctx, out, t + 0.17, 0.035, 0.035, "bandpass", 2200, 1.2, 0.008);
      break;
    }
    case "chime": {
      // Music-box run up the same D major chord.
      [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
        const at = t + i * 0.11;
        tone(ctx, out, at, f, 0.13, 1.1);
        tone(ctx, out, at, f * 2, 0.05, 0.35);
        tone(ctx, out, at, f * 3, 0.025, 0.12);
      });
      break;
    }
    case "bell": {
      // Small hand bell: inharmonic partials, two slightly detuned strikes for a gentle beat.
      const f = 783.99;
      const partials: [number, number, number][] = [
        [1, 0.16, 1.9],
        [2, 0.05, 1.1],
        [2.76, 0.07, 0.9],
        [5.4, 0.03, 0.35],
        [8.93, 0.012, 0.15],
      ];
      for (const [ratio, peak, decay] of partials) {
        tone(ctx, out, t, f * ratio, peak, decay);
        tone(ctx, out, t, f * ratio * 1.0035, peak * 0.5, decay);
      }
      break;
    }
    case "page": {
      // A page turned: a breathy sweep with paper flutter, then the page settling.
      const src = ctx.createBufferSource();
      src.buffer = noise(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 0.7;
      bp.frequency.setValueAtTime(900, t);
      bp.frequency.exponentialRampToValueAtTime(3200, t + 0.16);
      bp.frequency.exponentialRampToValueAtTime(1400, t + 0.34);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.09);
      g.gain.setValueAtTime(0.22, t + 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      const flutter = ctx.createGain();
      flutter.gain.value = 0.7;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 23;
      const depth = ctx.createGain();
      depth.gain.value = 0.3;
      lfo.connect(depth).connect(flutter.gain);
      src.connect(bp).connect(flutter).connect(g).connect(out);
      src.start(t, 0.05);
      src.stop(t + 0.4);
      lfo.start(t);
      lfo.stop(t + 0.4);
      burst(ctx, out, t + 0.33, 0.12, 0.05, "lowpass", 700, 0.7);
      break;
    }
  }
}

/** A short, dark room so the synthesised notes sit on a desk instead of in a vacuum. */
function room(ctx: Ctx): ConvolverNode {
  const len = Math.floor(ctx.sampleRate * 0.7);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // Low-passed noise with a fast exponential fall.
      last = last * 0.6 + (Math.random() * 2 - 1) * 0.4;
      d[i] = last * Math.pow(1 - i / len, 4);
    }
  }
  const conv = ctx.createConvolver();
  conv.buffer = ir;
  return conv;
}

/** The output chain: cues → dry + a little room → gentle limiter → volume. */
export function buildChain(ctx: Ctx, volume = 0.8): AudioNode {
  const input = ctx.createGain();
  const wet = ctx.createGain();
  wet.gain.value = 0.16;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 6;
  comp.attack.value = 0.002;
  comp.release.value = 0.15;
  const master = ctx.createGain();
  master.gain.value = volume;
  input.connect(comp);
  input.connect(room(ctx)).connect(wet).connect(comp);
  comp.connect(master).connect(ctx.destination);
  return input;
}

export class Sound {
  private ctx?: AudioContext;
  private out?: AudioNode;

  constructor(public enabled: boolean) {}

  /** Play a cue now, or `delay` seconds from now. Silent when sound is off or unsupported. */
  play(cue: Cue, delay = 0): void {
    if (!this.enabled) return;
    const ctx = this.context();
    if (!ctx || !this.out) return;
    renderCue(ctx, this.out, cue, ctx.currentTime + 0.01 + delay);
  }

  /** The winning guess: the stamp lands with the seal, then the music box, then a bell for a new honour. */
  win(newHonour: boolean): void {
    this.play("stamp", STAMP_AT);
    this.play("chime", STAMP_AT + 0.32);
    if (newHonour) this.play("bell", STAMP_AT + 1.0);
  }

  private context(): AudioContext | undefined {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return undefined;
      // Mix with the player's music or podcast instead of stopping it, and obey the iPhone mute switch.
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "ambient";
      this.ctx = new AC({ latencyHint: "interactive" });
      this.out = buildChain(this.ctx);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }
}
