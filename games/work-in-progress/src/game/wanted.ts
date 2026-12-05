/**
 * Wanted system: crimes raise heat, witnesses call the cops, police pursue.
 *
 * Modelled on outonparole's cops: a heat score accumulates from crimes,
 * nearby witnesses report it (with a delay), and police spawn and hunt the
 * player. Heat decays while the player stays out of sight; being seen by a
 * cop keeps it high. At wanted level 1-2 police just watch; at 3+ they
 * actively chase and attempt arrest.
 *
 * Crimes:
 *   assault      - punching/kicking someone who isn't fighting back
 *   theft        - taking an item that isn't yours
 *   trespass     - entering a restricted area
 *   reckless     - dangerous driving / hitting pedestrians with a vehicle
 *   vandalism    - breaking something
 *
 * Wanted levels 0-5 (stars shown on HUD). Each level adds more cops and
 * more aggressive tactics.
 */
import * as pc from "playcanvas";
import { makeRng, type Rng } from "../sim/rng.ts";
import type { StoryGame } from "./story-game.ts";
import type { InputState } from "./input.ts";

/** Wanted level 0-5. */
export type WantedLevel = 0 | 1 | 2 | 3 | 4 | 5;

const HEAT_FOR_LEVEL: Record<WantedLevel, number> = { 0: 0, 1: 12, 2: 38, 3: 75, 4: 120, 5: 180 };
const CRIME_POINTS: Record<string, number> = {
  assault: 14, theft: 30, trespass: 5, reckless: 16, vandalism: 6, fight: 35, murder: 70, resist: 40, flee: 12,
};
const CRIME_GAP: Record<string, number> = {
  assault: 1.5, theft: 1.0, trespass: 3.0, reckless: 1.5, vandalism: 4.0, fight: 1.5, murder: 1.0, resist: 1.0, flee: 1.0,
};
const WANT_UNITS: Record<WantedLevel, number> = { 0: 0, 1: 1, 2: 3, 3: 4, 4: 6, 5: 8 };
const SPAWN_GAP: Record<WantedLevel, number> = { 0: 0, 1: 5, 2: 3.5, 3: 3, 4: 2.5, 5: 1.8 };

export interface CrimeReport {
  kind: string;
  points: number;
  pos: [number, number, number];
  time: number;
  reported: boolean;
}

interface Witness {
  x: number;
  z: number;
  t: number;   // time they last reported / saw
  pts: number; // points they know about
}

interface CopAI {
  x: number;
  z: number;
  yaw: number;
  state: "patrol" | "investigate" | "chase" | "arrest" | "search";
  goalX: number;
  goalZ: number;
  seenPlayerS: number; // seconds of continuous sight
  lostLosS: number;
  searchT: number;
  spawnT: number;
  speed: number;
}

export class Wanted {
  /** Current heat (0..~200). */
  heat = 0;
  /** Current wanted level (derived from heat). */
  level: WantedLevel = 0;
  /** Seconds the player has been continuously seen by a cop. */
  seenS = 0;
  /** Last crime id (for gap dedup). */
  private lastCrimeId = 0;
  /** Crimes waiting to be reported by witnesses. */
  private pendingCrimes: CrimeReport[] = [];
  /** Witnesses who saw a crime. */
  private witnesses: Witness[] = [];
  /** Active cops. */
  private cops: CopAI[] = [];
  /** Seconds until next cop can spawn. */
  private spawnCd = 0;
  /** Rng for cop spawn positions and witness placement. */
  private rng: Rng;
  private game: StoryGame | null = null;
  private lastSeen: [number, number] = [0, 0];

  constructor(seed = 12345) {
    this.rng = makeRng(seed);
  }

  setGame(g: StoryGame): void { this.game = g; }

  /** Commit a crime: adds heat and creates a pending report. */
  commit(kind: string, pos: [number, number, number]): void {
    const now = performance.now() / 1000;
    const gap = CRIME_GAP[kind as keyof typeof CRIME_GAP] ?? 1.5;
    const pts = CRIME_POINTS[kind as keyof typeof CRIME_POINTS] ?? 10;
    // Don't stack the same crime too fast.
    if (this.lastCrimeId > 0 && now - this.lastCrimeId < gap) return;
    this.lastCrimeId = now;
    this.heat += pts;
    this.pendingCrimes.push({ kind, points: pts, pos, time: now, reported: false });
    this.updateLevel();
    this.sayCopBarks(kind);
  }

  /** A cop sees the player. Call each frame while line-of-sight holds. */
  playerSeen(x: number, z: number): void {
    this.seenS += 1 / 60;
    this.lastSeen = [x, z];
    // Heat tick while being chased.
    if (this.level >= 3) this.heat += 0.1;
    this.updateLevel();
  }

  /** Player is out of sight. */
  playerLost(): void {
    if (this.seenS > 0) this.seenS = Math.max(0, this.seenS - 1 / 60);
  }

  private updateLevel(): void {
    let lvl: WantedLevel = 0;
    for (let lv = 5; lv >= 1; lv--) {
      if (this.heat >= HEAT_FOR_LEVEL[lv as WantedLevel]) { lvl = lv as WantedLevel; break; }
    }
    this.level = lvl;
  }

  /** Stars to show on the HUD (0-5). */
  get stars(): number { return this.level; }

  /** Heat as 0..1 for a UI bar. */
  get heatPct(): number { return Math.min(1, this.heat / HEAT_FOR_LEVEL[5]); }

  /** Is the player currently wanted? */
  get active(): boolean { return this.level > 0; }

  /** Decay heat over time (called each sim step). */
  decay(dt: number): void {
    // Heat decays faster when not seen, slower when cops are looking.
    const baseDecay = this.seenS > 0 ? 0.5 : 2.0;
    this.heat = Math.max(0, this.heat - baseDecay * dt);
    this.seenS = Math.max(0, this.seenS - dt);
    this.updateLevel();
    // Cop spawn cooldown.
    if (this.spawnCd > 0) this.spawnCd = Math.max(0, this.spawnCd - dt);
  }

  /** Spawn/update cops based on wanted level. Call each sim step when wanted. */
  updateCops(dt: number, playerX: number, playerZ: number): void {
    if (this.level === 0) {
      // Despawn all cops.
      this.cops = [];
      return;
    }
    const want = WANT_UNITS[this.level];
    while (this.cops.length < want && this.spawnCd <= 0) {
      this.spawnCop(playerX, playerZ);
      this.spawnCd = SPAWN_GAP[this.level];
    }
    // Update each cop.
    for (const c of this.cops) {
      this.updateCop(c, dt, playerX, playerZ);
    }
    // Remove dead/distant cops.
    this.cops = this.cops.filter((c) => Math.hypot(c.x - playerX, c.z - playerZ) < 300);
  }

  private spawnCop(px: number, pz: number): void {
    // Spawn cops near roads/entries, not on top of the player.
    const angle = this.rng.next() * Math.PI * 2;
    const dist = 30 + this.rng.next() * 60;
    const x = px + Math.sin(angle) * dist;
    const z = pz + Math.cos(angle) * dist;
    this.cops.push({
      x, z, yaw: angle,
      state: "patrol",
      goalX: x, goalZ: z,
      seenPlayerS: 0,
      lostLosS: 0,
      searchT: 0,
      spawnT: performance.now() / 1000,
      speed: 2.5 + this.rng.next() * 1.0,
    });
  }

  private updateCop(c: CopAI, dt: number, px: number, pz: number): void {
    const d = Math.hypot(c.x - px, c.z - pz);
    const los = d < 40; // simplified line-of-sight
    if (los) {
      c.seenPlayerS += dt;
      c.lostLosS = 0;
      c.state = c.seenPlayerS > 2 ? "chase" : "investigate";
      c.goalX = px;
      c.goalZ = pz;
    } else {
      c.lostLosS += dt;
      c.seenPlayerS = Math.max(0, c.seenPlayerS - dt * 0.5);
      if (c.state === "chase" && c.lostLosS > 6) c.state = "search";
      if (c.state === "search" && c.lostLosS > 12) c.state = "patrol";
      if (c.state === "patrol") {
        c.searchT += dt;
        if (c.searchT > 8) {
          c.searchT = 0;
          c.goalX = c.x + (this.rng.next() - 0.5) * 20;
          c.goalZ = c.z + (this.rng.next() - 0.5) * 20;
        }
      }
    }
    // Move toward goal.
    const gdx = c.goalX - c.x;
    const gdz = c.goalZ - c.z;
    const gl = Math.hypot(gdx, gdz) || 1;
    const move = c.speed * dt;
    if (gl > 0.5) {
      c.x += (gdx / gl) * move;
      c.z += (gdz / gl) * move;
      c.yaw = Math.atan2(gdx, gdz);
    }
  }

  /** Render debug info for cops. */
  drawDebug(app: pc.AppBase): void {
    // Minimal: no debug drawing by default.
  }

  /** Get wanted state for the HUD. */
  getState(): { level: number; heat: number; heatPct: number; cops: number } {
    return { level: this.level, heat: this.heat, heatPct: this.heatPct, cops: this.cops.length };
  }

  private sayCopBarks(kind: string): void {
    // Barks handled by the game's audio system; this is a hook.
  }

  /** Surrender: reduce heat significantly (player gives themselves up). */
  surrender(): void {
    this.heat = Math.max(0, this.heat - 60);
    this.updateLevel();
    this.cops = this.cops.filter((c) => c.state !== "chase");
    for (const c of this.cops) c.state = "patrol";
  }

  /** Debug: set heat directly (for testing wanted levels). */
  setHeat(h: number): void {
    this.heat = Math.max(0, Math.min(200, h));
    this.updateLevel();
  }

  /** Debug: force wanted level. */
  setLevel(lvl: WantedLevel): void {
    this.level = lvl;
    this.heat = HEAT_FOR_LEVEL[lvl];
  }

  /** Edge case: if heat is 0 but cops still exist (shouldn't happen), despawn them. */
  private cleanup(): void {
    if (this.level === 0) this.cops = [];
  }
}
