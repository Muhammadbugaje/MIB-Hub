/**
 * Story sound effects and music beds.
 *
 * Real audio files are loaded from `assets/sfx/<cue>.ogg` (or `.m4a`).
 * When a real file isn't available, a synthesized placeholder plays instead
 * (plan rule S2: synthesized sound is a placeholder until recorded samples
 * replace it). Every `sfx.play(cue)` and `music.play(cue)` from Missions 1-10
 * has a cue here.
 *
 * Sounds play concurrently (many instances of the same cue can overlap) and
 * are mixed through one dynamics compressor. Dialogue ducks music.
 */
import * as pc from "playcanvas";

export const SFX_CUES = [
  "cock_crow_wrong_time", "goat_bell_fast", "clock_strike_single_far", "rubber_stamp", "power_down_whine", "hostel_groan_wave", "knock_three",
  "radio_static", "three_notes", "wind_gust", "knuckle_crack", "ball_miss_whoosh", "goalpost_clang", "book_shut", "kettle_boil", "coil_hum_low", "coil_crack",
  "locker_creak_grand", "locker_slam", "keys_jingle_stairs", "phone_ring", "phone_text", "bank_alert", "pickup", "mission_pass", "door", "whistle", "punch", "kick", "light_back",
  "car_engine_idle", "car_engine_rev", "car_skid", "car_horn", "car_crash", "bike_engine", "bike_skid", "fight_punch_whoosh", "fight_punch_hit", "fight_kick_hit", "fight_block", "fight_pain_1", "fight_pain_2",
  "footstep_concrete", "footstep_dirt", "footstep_grass", "footstep_paving",
] as const;
export const MUSIC_CUES = ["main_theme_dawn", "queue_theme", "anthem_brass", "mystery_thread", "plug_theme", "dark_quiet"] as const;

export type SfxCue = typeof SFX_CUES[number];
export type MusicCue = typeof MUSIC_CUES[number];

/** Which real audio file each cue maps to (no extension; loader tries .ogg then .m4a). */
const REAL_FILE: Partial<Record<SfxCue, string>> = {
  "door": "door_close_1",
  "phone_ring": "phone_ring",
  "phone_text": "phone_text",
  "bank_alert": "bank_alert",
  "pickup": "coin_1",
  "mission_pass": "confirm_1",
  "footstep_concrete": "step_concrete",
  "footstep_dirt": "step_dirt",
  "footstep_grass": "step_grass",
  "footstep_paving": "step_paving",
  "punch": "punch_1",
};

const SFX_BASE = "./sfx/";

type Note = [number, number, number]; // [semitone from A4, start beat, length beats]

const MUSIC: Record<string, { bpm: number; wave: OscillatorType; notes: Note[]; bars: number; vol: number; pad?: number[] }> = {
  main_theme_dawn: { bpm: 72, wave: "triangle", vol: 0.12, bars: 8, pad: [-12, -5, 0], notes: [[3, 0, 1], [7, 1, 1], [10, 2, 2], [8, 4, 1], [7, 5, 1], [3, 6, 2], [5, 8, 1], [7, 9, 1], [12, 10, 2], [10, 12, 3], [7, 15, 1], [3, 16, 2], [5, 18, 1], [3, 19, 1], [0, 20, 4], [-2, 24, 2], [0, 26, 2], [3, 28, 4]] },
  queue_theme: { bpm: 96, wave: "square", vol: 0.05, bars: 4, notes: [[0, 0, 0.5], [0, 1, 0.5], [3, 2, 0.5], [0, 3, 0.5], [-2, 4, 0.5], [-2, 5, 0.5], [0, 6, 1], [5, 8, 0.5], [3, 9, 0.5], [0, 10, 0.5], [-2, 11, 0.5], [0, 12, 2]] },
  anthem_brass: { bpm: 84, wave: "sawtooth", vol: 0.05, bars: 4, pad: [-12, -8, -5], notes: [[0, 0, 1], [4, 1, 1], [7, 2, 2], [9, 4, 1], [7, 5, 1], [4, 6, 2], [5, 8, 1], [4, 9, 1], [2, 10, 1], [0, 11, 1], [7, 12, 4]] },
  mystery_thread: { bpm: 54, wave: "sine", vol: 0.1, bars: 4, pad: [-24, -17, -12], notes: [[3, 0, 3], [2, 4, 3], [-1, 8, 3], [6, 12, 4]] },
  plug_theme: { bpm: 112, wave: "square", vol: 0.045, bars: 2, notes: [[0, 0, 0.5], [7, 0.75, 0.25], [5, 1, 0.5], [3, 1.5, 0.5], [0, 2, 0.5], [3, 3, 0.5], [5, 3.5, 0.5], [7, 4, 1], [10, 5, 0.5], [7, 6, 1], [3, 7, 1]] },
  dark_quiet: { bpm: 48, wave: "sine", vol: 0.08, bars: 4, pad: [-24, -21], notes: [[-1, 0, 6], [0, 8, 6]] },
};

export class Sfx {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private comp: DynamicsCompressorNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer = 0;
  private musicCue: string | null = null;
  muted = false;
  private vol = 0.8;

  /** Real audio buffer caches, by cue id. */
  private realCache = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<void>>();

  /** The coil hum's synth state (fallback). */
  private coilSynth: { g: GainNode; o1: OscillatorNode; o2: OscillatorNode; level: number } | null = null;
  /** The coil hum's real-audio state. */
  private coilReal: { s: AudioBufferSourceNode; g: GainNode; level: number } | null = null;

  /** Call from a user gesture (Play button) so the browser allows sound. */
  start(): void {
    if (this.ctx) return;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.ratio.value = 4;
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.8;
      this.out.connect(this.comp).connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.8;
      this.musicGain.connect(this.out);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(m ? 0 : this.vol, this.ctx.currentTime, 0.05);
  }

  setVolume(v: number): void {
    this.vol = 0.8 * Math.max(0, Math.min(1, v));
    if (this.out && this.ctx && !this.muted) this.out.gain.setTargetAtTime(this.vol, this.ctx.currentTime, 0.05);
  }

  /** Dialogue ducks the music (−8 dB, 150 ms attack / 600 ms release). */
  duck(on: boolean): void {
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.32 : 0.8, this.ctx.currentTime, on ? 0.05 : 0.2);
  }

  /* ------------------------------------------------------------- loading real audio */

  /** Load one real audio file for a cue (tries .ogg then .m4a). Safe to call
   *  many times; only the first call actually fetches. */
  private async loadReal(cue: string): Promise<void> {
    if (this.realCache.has(cue) || this.loading.has(cue)) return;
    const file = REAL_FILE[cue as SfxCue] ?? cue;
    const p = (async () => {
      for (const ext of ["ogg", "m4a"]) {
        try {
          const res = await fetch(`${SFX_BASE}${file}.${ext}`);
          if (!res.ok) continue;
          const ab = await res.arrayBuffer();
          if (!this.ctx) continue;
          const buf = await this.ctx.decodeAudioData(ab);
          this.realCache.set(cue, buf);
          return;
        } catch {
          /* try next extension */
        }
      }
    })();
    this.loading.set(cue, p);
    await p;
    this.loading.delete(cue);
  }

  /** Preload all cues that have real files. Call after start(). */
  async preloadAll(): Promise<void> {
    if (!this.ctx) return;
    await Promise.all(SFX_CUES.map((c) => this.loadReal(c)));
  }

  /** Play one sound effect. Non-blocking: loads the file first if needed.
   *  Falls back to synthesized audio if no real file exists. */
  async play(cue: string): Promise<void> {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + 0.01;

    // Try real audio first
    const real = this.realCache.get(cue);
    if (real) {
      const s = this.ctx.createBufferSource();
      s.buffer = real;
      const g = this.ctx.createGain();
      g.gain.value = this.vol;
      s.connect(g).connect(this.out!);
      s.start(t);
      s.stop(t + real.duration + 0.1);
      return;
    }

    // Not loaded yet: try to load it (real file), then play
    if (!this.loading.has(cue)) {
      await this.loadReal(cue);
      const loaded = this.realCache.get(cue);
      if (loaded) {
        const s = this.ctx.createBufferSource();
        s.buffer = loaded;
        const g = this.ctx.createGain();
        g.gain.value = this.vol;
        s.connect(g).connect(this.out!);
        s.start(t);
        s.stop(t + loaded.duration + 0.1);
        return;
      }
    }

    // Synthesized fallback
    this.synthPlay(cue, t);
  }

  /** Fire-and-forget play (for gameplay where we don't await). */
  playAndForget(cue: string): void {
    void this.play(cue);
  }

  /* ------------------------------------------------------------- music */

  /** A looping music bed (synthesized). Real music files can replace this
   *  later by checking `this.realCache` for a music cue. */
  music(cue: string | null): void {
    if (!this.ctx || !this.musicGain) return;
    if (cue === this.musicCue) return;
    this.musicCue = cue;
    clearInterval(this.musicTimer);
    if (!cue) return;
    const m = MUSIC[cue];
    if (!m) return;
    const beat = 60 / m.bpm;
    const loopLen = m.bars * 4 * beat;
    const schedule = () => {
      if (this.musicCue !== cue || !this.ctx) return;
      const t0 = this.ctx.currentTime + 0.05;
      for (const [s, b, l] of m.notes) this.tone(440 * 2 ** (s / 12), t0 + b * beat, l * beat * 0.95, m.wave, m.vol, 0, this.musicGain!);
      for (const p of m.pad ?? []) this.tone(440 * 2 ** (p / 12), t0, loopLen, "sine", m.vol * 0.5, 0, this.musicGain!);
    };
    schedule();
    this.musicTimer = window.setInterval(schedule, loopLen * 1000);
  }

  /* ------------------------------------------------------------- synthesis (fallback) */

  private synthPlay(cue: string, t: number): void {
    switch (cue) {
      case "cock_crow_wrong_time":
        this.tone(520, t, 0.25, "sawtooth", 0.08, 1.4);
        this.tone(740, t + 0.25, 0.7, "sawtooth", 0.08, 0.7);
        break;
      case "goat_bell_fast":
        for (let k = 0; k < 8; k++) this.tone(1760 + (k % 2) * 220, t + k * 0.11, 0.25, "triangle", 0.12);
        this.tone(330, t + 0.6, 0.4, "sawtooth", 0.06, 0.8);
        break;
      case "clock_strike_single_far":
        [1, 2.76, 5.4].forEach((m, i) => this.tone(196 * m, t, 4 - i, "sine", 0.18 / (i + 1)));
        break;
      case "rubber_stamp":
        this.noise(t, 0.12, 0.5, 300, 120, 2);
        this.tone(90, t, 0.12, "sine", 0.4);
        break;
      case "power_down_whine":
        this.tone(880, t, 1.4, "sawtooth", 0.08, 0.1);
        break;
      case "light_back":
        this.tone(110, t, 1.0, "sawtooth", 0.06, 6);
        break;
      case "hostel_groan_wave":
        for (let k = 0; k < 5; k++) this.noise(t + k * 0.25, 1.2, 0.08, 300 - k * 30, 200, 3);
        break;
      case "knock_three":
        for (let k = 0; k < 3; k++) {
          this.noise(t + k * 0.32, 0.07, 0.5, 600, 250, 3);
          this.tone(140, t + k * 0.32, 0.08, "sine", 0.4);
        }
        break;
      case "radio_static":
        this.noise(t, 2.4, 0.12, 2400, 1800, 0.3);
        break;
      case "three_notes":
        [0, 7, 3].forEach((s, i) => this.tone(440 * 2 ** (s / 12), t + i * 0.7, 0.9, "sine", 0.18));
        break;
      case "wind_gust":
        this.noise(t, 2.2, 0.25, 300, 900, 0.6);
        break;
      case "knuckle_crack":
        for (let k = 0; k < 4; k++) this.noise(t + k * 0.06, 0.03, 0.6, 3000, 2500, 4);
        break;
      case "ball_miss_whoosh":
        this.noise(t, 0.45, 0.3, 500, 2500, 1.5);
        break;
      case "goalpost_clang":
        [1, 2.4, 3.9, 5.2].forEach((m, i) => this.tone(520 * m, t, 1.4 - i * 0.2, "sine", 0.2 / (i + 1)));
        break;
      case "book_shut":
        this.noise(t, 0.12, 0.6, 500, 150, 1);
        this.tone(70, t, 0.15, "sine", 0.5);
        break;
      case "kettle_boil":
        this.noise(t, 2.5, 0.1, 3500, 4500, 2);
        break;
      case "coil_hum_low":
        this.humOn(55, 6);
        break;
      case "coil_crack":
        this.noise(t, 0.05, 0.9, 4000, 1500, 0.6);
        this.noise(t + 0.03, 0.4, 0.25, 6000, 3000, 3);
        this.tone(90, t, 0.25, "sine", 0.35, 0.4);
        break;
      case "locker_creak_grand":
        this.tone(180, t, 1.1, "sawtooth", 0.05, 1.6);
        this.noise(t, 1.1, 0.05, 900, 1400, 6);
        break;
      case "locker_slam":
        this.noise(t, 0.25, 0.7, 900, 200, 1);
        this.tone(160, t, 0.4, "square", 0.2, 0.6);
        break;
      case "keys_jingle_stairs":
        for (let k = 0; k < 7; k++) this.tone(3000 + Math.random() * 1500, t + k * 0.09 + Math.random() * 0.04, 0.15, "triangle", 0.06);
        break;
      case "phone_ring":
        for (let k = 0; k < 2; k++) {
          this.tone(988, t + k * 0.45, 0.18, "square", 0.06);
          this.tone(784, t + k * 0.45 + 0.2, 0.18, "square", 0.06);
        }
        break;
      case "phone_text":
        this.tone(1318, t, 0.08, "sine", 0.12);
        this.tone(1760, t + 0.1, 0.12, "sine", 0.12);
        break;
      case "bank_alert":
        [0, 4, 7, 12].forEach((s, i) => this.tone(660 * 2 ** (s / 12), t + i * 0.08, 0.2, "triangle", 0.1));
        break;
      case "pickup":
        this.tone(880, t, 0.12, "triangle", 0.12, 1.5);
        break;
      case "mission_pass":
        [0, 4, 7, 12, 16].forEach((s, i) => this.tone(392 * 2 ** (s / 12), t + i * 0.12, 0.5, "triangle", 0.12));
        break;
      case "door":
        this.noise(t, 0.2, 0.3, 400, 150, 1);
        break;
      case "whistle":
        this.tone(2400, t, 0.5, "sine", 0.12, 1.05);
        break;
      case "punch":
        this.noise(t, 0.05, 0.5, 300, 120, 0.8);
        this.tone(120, t, 0.08, "sine", 0.35);
        break;
      case "kick":
        this.noise(t, 0.08, 0.6, 250, 100, 1);
        this.tone(80, t, 0.1, "sine", 0.4);
        break;
      case "punch":
        this.noise(t, 0.05, 0.5, 300, 120, 0.8);
        this.tone(120, t, 0.08, "sine", 0.35);
        break;
      case "block":
        this.tone(600, t, 0.06, "sine", 0.25);
        this.tone(900, t + 0.03, 0.06, "sine", 0.25);
        break;
      case "ko":
        [110, 82, 55].forEach((f, i) => this.tone(f, t + i * 0.15, 0.5, "sawtooth", 0.12));
        break;
      case "car_engine_idle": this.carLoop(t, 90, 0.15, "sawtooth"); break;
      case "car_engine_rev": this.tone(130, t, 0.3, "sawtooth", 0.25); break;
      case "car_skid": this.noise(t, 0.4, 0.25, 80, 40, 1); break;
      case "car_horn": this.tone(220, t, 0.5, "square", 0.2); this.tone(262, t + 0.05, 0.5, "square", 0.15); break;
      case "car_crash": this.noise(t, 0.5, 0.5, 60, 120, 1.5); this.tone(60, t, 0.8, "sawtooth", 0.3); break;
      case "bike_engine": this.carLoop(t, 140, 0.12, "square"); break;
      case "bike_skid": this.noise(t, 0.35, 0.2, 100, 50, 0.8); break;
      case "fight_punch_whoosh": this.tone(400, t, 0.1, "sine", 0.12); this.tone(200, t + 0.05, 0.12, "sine", 0.08); break;
      case "fight_punch_hit": this.noise(t, 0.15, 0.1, 80, 150, 0.5); this.tone(150, t, 0.2, "sine", 0.2); break;
      case "fight_kick_hit": this.noise(t, 0.25, 0.12, 60, 100, 0.7); this.tone(110, t, 0.25, "sawtooth", 0.25); break;
      case "fight_block": this.tone(700, t, 0.08, "square", 0.18); this.tone(1050, t + 0.02, 0.08, "square", 0.12); break;
      case "fight_pain_1": this.tone(280, t, 0.4, "sine", 0.18); break;
      case "fight_pain_2": this.tone(220, t, 0.5, "sawtooth", 0.2); break;
      case "footstep_concrete": this.tone(600, t, 0.03, "square", 0.03); break;
      case "footstep_dirt": this.noise(t, 0.05, 0.1, 200, 100, 2); break;
      case "footstep_grass": this.noise(t, 0.05, 0.08, 400, 150, 2); break;
      case "footstep_paving": this.tone(700, t, 0.03, "square", 0.04); break;
    }
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", vol = 0.3, slide = 0, dest?: AudioNode): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(dest ?? this.out!);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  private noise(start: number, dur: number, vol: number, f0: number, f1: number, q = 1): void {
    const c = this.ctx!;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource();
    s.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, start);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + Math.min(0.05, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    s.connect(f).connect(g).connect(this.out!);
    s.start(start);
  }

  private carLoop(start: number, freq: number, vol: number, type: OscillatorType): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = vol;
    o.connect(g).connect(this.out!);
    o.start(start);
    o.stop(start + 0.35);
    const o2 = c.createOscillator();
    const g2 = c.createGain();
    o2.type = type;
    o2.frequency.value = Math.floor(freq * 1.05);
    g2.gain.value = vol * 0.7;
    o2.connect(g2).connect(this.out!);
    o2.start(start + 0.18);
    o2.stop(start + 0.5);
  }

  private humOn(freq: number, secs: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.22, c.currentTime + 1);
    g.gain.setValueAtTime(0.22, c.currentTime + secs - 1);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + secs);
    o.connect(g).connect(this.out!);
    o.start();
    o.stop(c.currentTime + secs + 0.1);
  }

  /** The Garden coil's standing hum: two detuned low oscillators (or a real
   *  audio file if one was loaded). */
  coilHum(level: number, lit: boolean): void {
    if (!this.ctx || !this.out) return;
    const c = this.ctx;

    // Prefer real audio file
    const real = this.realCache.get("coil_hum_low");
    if (real) {
      if (!this.coilReal) {
        const s = c.createBufferSource();
        s.buffer = real;
        s.loop = true;
        const g = c.createGain();
        g.gain.value = 0;
        s.connect(g).connect(this.out);
        s.start();
        this.coilReal = { s, g, level: 0 };
      }
      const cr = this.coilReal!;
      const target = Math.max(0, Math.min(1, level)) * 0.28;
      if (Math.abs(target - cr.level) > 0.002) {
        cr.level = target;
        cr.g.gain.setTargetAtTime(target, c.currentTime, 0.25);
      }
      return;
    }

    // Fallback: synth hum
    if (!this.coilSynth) {
      const o1 = c.createOscillator(), o2 = c.createOscillator();
      const g = c.createGain();
      g.gain.value = 0;
      o1.type = "sine";
      o2.type = "triangle";
      o1.frequency.value = 55;
      o2.frequency.value = 82.6;
      const bg = c.createGain();
      bg.gain.value = 0.25;
      o1.connect(g);
      o2.connect(bg).connect(g);
      g.connect(this.out);
      o1.start();
      o2.start();
      this.coilSynth = { g, o1, o2, level: 0 };
    }
    const cs = this.coilSynth!;
    const target = Math.max(0, Math.min(1, level)) * 0.28;
    if (Math.abs(target - cs.level) > 0.002) {
      cs.level = target;
      cs.g.gain.setTargetAtTime(target, c.currentTime, 0.25);
    }
    const f = lit ? 61 : 55;
    if (Math.abs(cs.o1.frequency.value - f) > 0.5) {
      cs.o1.frequency.setTargetAtTime(f, c.currentTime, 0.6);
      cs.o2.frequency.setTargetAtTime(f * 1.502, c.currentTime, 0.6);
    }
  }
}
