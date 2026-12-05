/**
 * Facial animation: blinking, eye direction, and expression morph blending.
 *
 * The base bodies ship with six face morph targets (blink, smile, talk,
 * tired, laugh, sad). This module drives their weights per character, plus
 * a desired eye-yaw/pitch that callers apply to head rotation or eye bones
 * if the base GLB has them.
 *
 * Every character blinks on their own timer, eyes drift to look at nearby
 * people or the player, and expressions blend from the character's style
 * (some smile more, some look tired more) with line-driven mood overrides.
 */
import * as pc from "playcanvas";
import { axisAngle, clamp, type Q, type V3 } from "./math.ts";

/** One character's facial state. */
export interface FaceAnim {
  /** Current morph weights 0..1. */
  w: { blink: number; smile: number; talk: number; tired: number; laugh: number; sad: number };
  /** Desired eye yaw/pitch in radians (character frame, clamped). */
  eyeYaw: number;
  eyePitch: number;
  /** Blink: 0 = open, positive = closing, negative = reopening. */
  blink: number;
  /** Seconds since last blink started. */
  blinkTimer: number;
  /** The next blink interval (s). */
  nextBlink: number;
}

/** Reset a face to neutral. */
export function neutralFace(): FaceAnim {
  return {
    w: { blink: 0, smile: 0, talk: 0, tired: 0, laugh: 0, sad: 0 },
    eyeYaw: 0,
    eyePitch: 0,
    blink: 0,
    blinkTimer: 0,
    nextBlink: 1.5 + Math.random() * 2,
  };
}

/** Advance one frame. Returns the morph weights to apply to the mesh. */
export function tickFace(f: FaceAnim, dt: number, style: { smile: number; tired: number; talk: number; sad: number }, lookingAt: V3 | null, faceWorldPos: V3): FaceAnim {
  // --- blink ---
  f.blinkTimer += dt;
  if (f.blinkTimer >= f.nextBlink && f.blink === 0) {
    f.blink = 1; // start closing
    f.blinkTimer = 0;
    f.nextBlink = 3.0 + Math.random() * 5;
  }
  if (f.blink > 0) {
    f.blink = Math.max(0, f.blink - dt * 12); // close in ~0.08s
  } else if (f.blink < 0) {
    f.blink = Math.min(0, f.blink + dt * 8); // reopen in ~0.12s
  }
  if (f.blink === 0 && Math.random() < dt * 0.015) f.blink = -1; // occasional micro-squint

  // --- eyes drift to look at target ---
  if (lookingAt) {
    const dx = lookingAt[0] - faceWorldPos[0];
    const dz = lookingAt[2] - faceWorldPos[2];
    const wantYaw = Math.atan2(dx, dz);
    const dy = lookingAt[1] - faceWorldPos[1];
    const dist = Math.hypot(dx, dz);
    const wantPitch = Math.atan2(-dy, Math.max(0.1, dist));
    // Eyes move faster than the head: snap to target with a little lag.
    f.eyeYaw += clamp(wrapPi(wantYaw - f.eyeYaw), -0.5, 0.5) * dt * 3;
    f.eyePitch += clamp(wrapPi(wantPitch - f.eyePitch), -0.3, 0.3) * dt * 2.5;
  } else {
    // Drift back to centre when nothing to look at.
    f.eyeYaw += (0 - f.eyeYaw) * dt * 2;
    f.eyePitch += (0 - f.eyePitch) * dt * 2;
  }
  f.eyeYaw = clamp(f.eyeYaw, -0.5, 0.5);
  f.eyePitch = clamp(f.eyePitch, -0.3, 0.3);

  // --- expressions: blend toward style baseline ---
  const k = dt * 2.5;
  f.w.smile = blendToward(f.w.smile, style.smile, k);
  f.w.talk = blendToward(f.w.talk, style.talk, k);
  f.w.tired = blendToward(f.w.tired, style.tired, k);
  f.w.sad = blendToward(f.w.sad, style.sad, k);
  f.w.laugh = blendToward(f.w.laugh, 0, k); // laugh decays unless set directly

  // Blink morph overrides everything while closed.
  f.w.blink = f.blink < 0 ? -f.blink * 0.5 : Math.max(0, f.blink);

  return f;
}

/** Blend value a toward target b by fraction k (0..1 per second approx). */
function blendToward(a: number, b: number, k: number): number {
  return a + (b - a) * Math.min(1, k);
}

export function wrapPi(a: number): number {
  let d = a % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/** Build a quaternion that rotates the head to look at a world point from a world position. */
export function lookAtQuat(from: V3, at: V3, currentYaw: number, currentPitch: number, maxTurn: number, dt: number): { yaw: number; pitch: number; q: Q } {
  const dx = at[0] - from[0];
  const dz = at[2] - from[2];
  const wantYaw = Math.atan2(dx, dz);
  const dy = at[1] - from[1];
  const dist = Math.hypot(dx, dz);
  const wantPitch = Math.atan2(-dy, Math.max(0.1, dist));
  const yaw = currentYaw + clamp(wrapPi(wantYaw - currentYaw), -maxTurn * dt, maxTurn * dt);
  const pitch = currentPitch + clamp(wrapPi(wantPitch - currentPitch), -maxTurn * dt * 0.6, maxTurn * dt * 0.6);
  const q = mulQ(axisAngle([0, 1, 0], yaw), axisAngle([1, 0, 0], -pitch));
  return { yaw, pitch, q };
}

/** Multiply two quaternions [x,y,z,w]. */
export function mulQ(a: Q, b: Q): Q {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[1] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] - a[0] * b[2] + a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

/** Apply morph weights to a mesh instance (if it has morph targets). */
export function applyFaceMorphs(mi: pc.MeshInstance, f: FaceAnim): void {
  const morph = (mi as unknown as { morph?: { targets: { name: string }[] } }).morph;
  if (!morph) return;
  const inst = (mi as unknown as { morphInstance?: { setWeight: (i: number, v: number) => void } }).morphInstance;
  if (!inst) return;
  const names = ["blink", "smile", "talk", "tired", "laugh", "sad"];
  const vals = [f.w.blink, f.w.smile, f.w.talk, f.w.tired, f.w.laugh, f.w.sad];
  for (let i = 0; i < names.length; i++) {
    const idx = morph.targets.findIndex((t) => t.name === names[i]!);
    if (idx >= 0) inst.setWeight(idx, vals[i]!);
  }
}
