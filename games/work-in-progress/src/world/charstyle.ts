/**
 * Character animation style: every person moves slightly differently.
 *
 * Each style tweaks gait (stride length, cadence, bounce), idle fidgets,
 * turn rate, acceleration and a few expression quirks, so no two characters
 * walk or stand the same way. Applied on top of the shared mib_rig animation
 * system by the Person and MotionSense classes.
 */
import type { Rng } from "../sim/rng.ts";

export interface CharStyle {
  /** Key matching a cast member or crowd tag (used to look up the style). */
  key: string;
  /** Base walk speed multiplier (1.0 = normal). Different per person. */
  walkMul: number;
  /** Base run speed multiplier. */
  runMul: number;
  /** Turn speed multiplier (1.0 = normal). */
  turnMul: number;
  /** Acceleration multiplier (1.0 = normal). */
  accelMul: number;
  /** Extra vertical bounce while walking (0 = none, 0.04 = noticeable). */
  bounce: number;
  /** Extra shoulder sway while walking (degrees). */
  sway: number;
  /** Head bob while walking (degrees). */
  headBob: number;
  /** Idle fidget frequency: how often they shift weight / look around. */
  fidgetRate: number;
  /** Chance per second of a small idle gesture (hands in pockets, scratch, etc.). */
  gestureChance: number;
  /** Expression bias: smile, tired, talk, sad (0..1 each). */
  expression: { smile: number; tired: number; talk: number; sad: number };
  /** Voice pitch offset (-1..1). */
  voicePitch: number;
}

/** Every character gets their own style, seeded from their name so it's stable. */
export const CHAR_STYLES: Record<string, CharStyle> = {
  // Cast members - distinct personalities
  "npc.muhamad": {
    key: "npc.muhamad", walkMul: 0.95, runMul: 1.0, turnMul: 0.9, accelMul: 0.9,
    bounce: 0.02, sway: 6, headBob: 4, fidgetRate: 0.6, gestureChance: 0.08,
    expression: { smile: 0.3, tired: 0.2, talk: 0.4, sad: 0.1 }, voicePitch: -0.1,
  },
  "npc.zainab": {
    key: "npc.zainab", walkMul: 1.0, runMul: 1.05, turnMul: 1.05, accelMul: 1.05,
    bounce: 0.03, sway: 5, headBob: 3, fidgetRate: 0.8, gestureChance: 0.1,
    expression: { smile: 0.4, tired: 0.1, talk: 0.5, sad: 0.1 }, voicePitch: 0.15,
  },
  "npc.maker": {
    key: "npc.maker", walkMul: 0.85, runMul: 0.9, turnMul: 0.8, accelMul: 0.85,
    bounce: 0.015, sway: 4, headBob: 2, fidgetRate: 0.4, gestureChance: 0.05,
    expression: { smile: 0.2, tired: 0.4, talk: 0.3, sad: 0.2 }, voicePitch: -0.2,
  },
  "npc.bature": {
    key: "npc.bature", walkMul: 1.05, runMul: 1.1, turnMul: 1.0, accelMul: 1.05,
    bounce: 0.035, sway: 7, headBob: 5, fidgetRate: 0.9, gestureChance: 0.12,
    expression: { smile: 0.5, tired: 0.1, talk: 0.6, sad: 0.05 }, voicePitch: 0.0,
  },
  "special.jiya": {
    key: "special.jiya", walkMul: 1.0, runMul: 1.0, turnMul: 1.1, accelMul: 1.1,
    bounce: 0.025, sway: 5, headBob: 3, fidgetRate: 0.7, gestureChance: 0.09,
    expression: { smile: 0.45, tired: 0.05, talk: 0.5, sad: 0.1 }, voicePitch: 0.1,
  },
  "special.taty": {
    key: "special.taty", walkMul: 1.05, runMul: 1.05, turnMul: 1.15, accelMul: 1.1,
    bounce: 0.03, sway: 6, headBob: 4, fidgetRate: 0.8, gestureChance: 0.11,
    expression: { smile: 0.5, tired: 0.05, talk: 0.55, sad: 0.05 }, voicePitch: 0.2,
  },
  // Crowd extras - more varied, more random
  "crowd.freshers": {
    key: "crowd.freshers", walkMul: 1.0, runMul: 1.0, turnMul: 1.0, accelMul: 1.0,
    bounce: 0.02, sway: 5, headBob: 4, fidgetRate: 0.7, gestureChance: 0.09,
    expression: { smile: 0.35, tired: 0.2, talk: 0.35, sad: 0.15 }, voicePitch: 0.0,
  },
  "crowd.traders": {
    key: "crowd.traders", walkMul: 0.9, runMul: 0.95, turnMul: 0.95, accelMul: 0.9,
    bounce: 0.015, sway: 4, headBob: 3, fidgetRate: 0.5, gestureChance: 0.07,
    expression: { smile: 0.25, tired: 0.3, talk: 0.4, sad: 0.2 }, voicePitch: -0.05,
  },
  "crowd.students": {
    key: "crowd.students", walkMul: 1.0, runMul: 1.05, turnMul: 1.05, accelMul: 1.0,
    bounce: 0.025, sway: 6, headBob: 4, fidgetRate: 0.75, gestureChance: 0.1,
    expression: { smile: 0.4, tired: 0.15, talk: 0.45, sad: 0.1 }, voicePitch: 0.05,
  },
};

/** Pick a style for a person: cast members get their authored style, everyone
 *  else gets a seeded random style from their crowd tag. */
export function pickStyle(key: string, rng: Rng): CharStyle {
  const authored = CHAR_STYLES[key];
  if (authored) return authored;

  // Crowd extras: deterministic random style seeded by key
  const seed = rng.next();
  const style: CharStyle = {
    key,
    walkMul: 0.85 + seed * 0.35,      // 0.85..1.20
    runMul: 0.9 + seed * 0.25,        // 0.90..1.15
    turnMul: 0.8 + seed * 0.45,       // 0.80..1.25
    accelMul: 0.85 + seed * 0.3,      // 0.85..1.15
    bounce: 0.01 + seed * 0.035,      // 0.01..0.045
    sway: 3 + seed * 8,               // 3..11 deg
    headBob: 2 + seed * 6,            // 2..8 deg
    fidgetRate: 0.4 + seed * 0.8,     // 0.4..1.2
    gestureChance: 0.04 + seed * 0.12, // 0.04..0.16
    expression: {
      smile: rng.chance(0.4) ? rng.next() * 0.6 : 0,
      tired: rng.chance(0.3) ? rng.next() * 0.4 : 0,
      talk: rng.chance(0.5) ? rng.next() * 0.6 : 0,
      sad: rng.chance(0.2) ? rng.next() * 0.3 : 0,
    },
    voicePitch: -0.15 + seed * 0.3,   // -0.15..0.15
  };
  return style;
}

/** Runtime state for a person's style: accumulators for fidgets, gestures,
 *  idle phase, expression blending. */
export class CharStyleState {
  private idleTimer = 0;
  private gestureTimer = 0;
  private breath = Math.random() * Math.PI * 2;
  private smileTarget = 0;
  private smile = 0;
  private talkTarget = 0;
  private talk = 0;
  private tiredTarget = 0;
  private tired = 0;
  private sadTarget = 0;
  private sad = 0;

  constructor(readonly style: CharStyle) {
    // Start with the style's expression bias
    this.smile = style.expression.smile;
    this.smileTarget = style.expression.smile;
    this.talk = style.expression.talk;
    this.talkTarget = style.expression.talk;
    this.tired = style.expression.tired;
    this.tiredTarget = style.expression.tired;
    this.sad = style.expression.sad;
    this.sadTarget = style.expression.sad;
  }

  /** Advance one frame. Returns the current expression weights. */
  update(dt: number, moving: boolean, speaking: boolean): { smile: number; talk: number; tired: number; sad: number } {
    this.idleTimer += dt;
    this.gestureTimer += dt;
    this.breath += dt * 2.5;

    // Gentle breathing pulse on expression
    const breath = Math.sin(this.breath) * 0.05;

    // Idle fidget: occasionally shift expression when standing still
    if (!moving && this.idleTimer > this.style.fidgetRate) {
      this.idleTimer = 0;
      const r = Math.random();
      if (r < 0.3) this.smileTarget = Math.min(1, this.style.expression.smile + 0.25);
      else if (r < 0.5) this.talkTarget = Math.min(1, this.style.expression.talk + 0.2);
      else if (r < 0.7) this.tiredTarget = Math.min(1, this.style.expression.tired + 0.2);
      else this.sadTarget = Math.min(1, this.style.expression.sad + 0.1);
    }

    // Decay targets back toward the style's baseline
    this.smileTarget = this.style.expression.smile + (this.smileTarget - this.style.expression.smile) * Math.exp(-dt * 2);
    this.talkTarget = this.style.expression.talk + (this.talkTarget - this.style.expression.talk) * Math.exp(-dt * 2);
    this.tiredTarget = this.style.expression.tired + (this.tiredTarget - this.style.expression.tired) * Math.exp(-dt * 2);
    this.sadTarget = this.style.expression.sad + (this.sadTarget - this.style.expression.sad) * Math.exp(-dt * 2);

    // Speak raises talk
    if (speaking) this.talkTarget = Math.max(this.talkTarget, this.style.expression.talk + 0.5);

    // Smooth toward targets
    const k = 3 * dt;
    this.smile = this.smile + (this.smileTarget - this.smile) * k;
    this.talk = this.talk + (this.talkTarget - this.talk) * k;
    this.tired = this.tired + (this.tiredTarget - this.tired) * k;
    this.sad = this.sad + (this.sadTarget - this.sad) * k;

    return {
      smile: clamp01(this.smile + breath),
      talk: clamp01(this.talk),
      tired: clamp01(this.tired),
      sad: clamp01(this.sad),
    };
  }

  /** Set expression directly (e.g. from a cutscene line mood). */
  set(mood: "happy" | "sad" | "tired" | "angry" | "neutral"): void {
    if (mood === "happy") { this.smileTarget = 0.7; this.sadTarget = 0; this.tiredTarget = 0; }
    else if (mood === "sad") { this.sadTarget = 0.7; this.smileTarget = 0; this.talkTarget = 0; }
    else if (mood === "tired") { this.tiredTarget = 0.7; this.smileTarget = 0.2; }
    else if (mood === "angry") { this.sadTarget = 0.4; this.talkTarget = 0.4; this.smileTarget = 0; }
    else { this.smileTarget = this.style.expression.smile; this.talkTarget = this.style.expression.talk; this.tiredTarget = this.style.expression.tired; this.sadTarget = this.style.expression.sad; }
  }
}

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v; }
