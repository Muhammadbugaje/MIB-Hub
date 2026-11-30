# FSLG Game Design Base — Reference Template

**Purpose:** A rigid, reusable design reference for building good three.js open-world games (starting with FSLG Classic). Not a procedural generation system. This describes what every good game in this family should contain, how each system should feel, and how to reuse code and assets across games.

**Source references studied:** `neon-coast-openworld-main`, `solara-keys-openworld-main`, `threejs-game-skills-main` (gameplay-systems + game-feel), `outonparole-main` (C/raylib reference), `Godot-PhysVehicle_Demo-main` (suspension reference), `kenney-main` (3D assets), `threejs-portfolio-Main` (R3F/Rapier architecture patterns).

**Status:** Template. Use this as the map before writing code for any new game or before refactoring FSLG.

---

## 1. Core Loop & Game Feel (The First Minute)

Every game must answer these before adding content:

| Question | Answer Standard |
|---|---|
| **Player promise** | One sentence: what fantasy does the player live? |
| **Primary verb** | The one action repeated every 5–30 seconds (drive, fight, walk, deliver). |
| **Secondary verbs** | 2–3 supporting actions (honk, block, dodge, enter/exit vehicle). |
| **Pressure** | What creates risk in the first playable minute? (wanted level, timer, enemy, traffic). |
| **Reward** | What changes when the player succeeds? (cash, progress, unlocked area, respect). |
| **Failure & restart** | How does the player lose? How fast can they try again? |
| **Next decision** | How is the next objective communicated? (HUD, minimap, dialogue, marker). |

**Rule from `threejs-gameplay-systems`:** "Explore a cool scene" is not a design. A design needs decisions, pressure, feedback, and consequence.

**Input latency:** The primary verb must produce a visible response within ~100ms. No amount of polish hides laggy controls.

**Game feel layering order** (from `game-feel.md`):
1. Input latency (visible response <100ms)
2. Response curves (acceleration, easing, overshoot on player motion)
3. Contact feedback (impact, pickup, score — flash, squash, hitstop, shake)
4. Camera (shake, kick, FOV punch that amplify contact without hiding the field of play)
5. Audio-visual sync (sound on the same frame as visual, pitch/volume variance so repeats stay alive)

**Hitstop:** 60–90ms at 0.05 time scale on heavy hits only. Never freeze the render loop — scale the gameplay delta, keep drawing.

**Trauma shake:** `trauma²` curve, hard-capped at 1.0. Recommended: pickup 0.15, hit 0.4, explosion 0.7.

**FOV punch:** +4–8° on boost/dash/hit, decays over ~200ms. Must call `updateProjectionMatrix()` after FOV change.

**Squash-stretch:** Volume-preserving. ~1.15 stretch on jump takeoff, ~0.9 squash on landing, both returning over ~180ms.

**Pickup pop:** Item pops, rises, fades over ~280ms rather than blinking out.

---

## 2. Vehicle Physics System

**Reference:** `neon-coast-openworld-main/game/src/systems/vehicle-physics.js`, `Godot-PhysVehicle_Demo-main/Scripts/Vehicle_Main.gd`, `outonparole-main/src/car.c`

A good vehicle system is **data-driven**: one shared physics model, different data per vehicle type.

### 2.1 Shared physics model (one implementation, many vehicles)

- **Momentum model:** velocity vector, thrust along heading, drag, sideways grip that handbrake reduces.
- **Acceleration curve:** hard up to ~half speed, then tapers. `topSpeed * clamp((1 - vf/top) / 0.45, 0, 1)` style.
- **Steering:** eased in/out, slow to bite when crawling, tightens less at speed. Inputs under ~6% ignored (drifting stick can't twitch it).
- **Handbrake:** rear wheel locks, scrubs speed gently, lets tail slide. Foot brake is the real stopper.
- **Weight transfer:** braking loads front tires (nose turns sharper); full power unloads rear tires.
- **Rear grip:** full when rolling, reduced under handbrake, reduced under full power in hard fast corner (for powerful machines). Eases back so slides are caught, not snapped.
- **Slip angle:** `atan2(lateralVelocity, forwardSpeed)` — yaw correction + slip makes drifts holdable on throttle.
- **Suspension:** each wheel compresses independently. Hit a brick on front-left → that corner dips, body rolls. `sus_force`, `sus_stiffness`, `sus_damp`, `sus_height` per vehicle.
- **Pitch/roll:** braking pitches nose down; accelerating squats rear; cornering throws weight to outside tires.
- **Damage/wobble:** hitting wall at speed bends body, shakes camera, reduces top speed by `health/100`.
- **Tyre damage:** gunshots or heavy curb hits deflate grip to 0.5.

### 2.2 Vehicle data (per type — the only thing that changes between games)

| Field | Meaning | Example range |
|---|---|---|
| `name` | Display name | "Saloon car", "Okada", "Keke" |
| `brand` | Manufacturer fiction | "MORROW", "CITRINE" |
| `length` / `width` / `height` | Bounding box for collision | 4.4 / 1.9 / 1.2 m |
| `mass` | Physics mass (kg) | 230 (bike) to 2050 (SUV) |
| `topSpeed` | Max m/s | 7 (skate) to 64 (sports) |
| `acceleration` | m/s² | 3.8 to 13 |
| `grip` | Tire grip factor | 6 to 10.5 |
| `rent` | Hire cost | 0 to 2500 |
| `seats` | Passenger capacity | 0 to 4 |
| `lvl` | Player level to unlock | 1 to 10 |

**Reference data:** `neon-coast-openworld-main/game/src/data/vehicles.js` has sedan, sports, muscle, suv, pickup, bike, police, taxi — a perfect template for FSLG's skate/bike/scooter/okada/keke/car/sport/plane.

### 2.3 How vehicles should feel different

- **Skateboard:** light, low mass, low top speed, high grip, no suspension wobble.
- **Bicycle:** human-powered feel, low mass, moderate speed, rider leans.
- **Okada (motorcycle taxi):** narrow, tips in corners, passenger on back, high acceleration.
- **Keke (tricycle):** wide, stable, slow turn, three-wheel wobble on hard corner.
- **Car:** heavy, understeer at speed, suspension compresses on braking.
- **Sports car:** low center, high grip, high speed, sharp turn-in, oversteer on power.
- **Plane:** nose-up at takeoff speed, wings bank into turn, no ground friction once airborne.

### 2.4 Collision & damage

- **OBB (oriented bounding box) vs OBB** for vehicle-vs-vehicle, vehicle-vs-building.
- **Segment-box swept collision** for fast-moving vehicles (don't tunnel through walls at high speed).
- **Impact impulse:** relative velocity × mass ratio, applied to both vehicles. Health damage scales with impact speed.
- **One hit per contact window:** cooldown (~0.35s) so a car doesn't kill a pedestrian in a single frame of contact.

---

## 3. Character & Animation System

**Reference:** `neon-coast-openworld-main/game/src/entities/humanoid.js`, `pedestrians.js`, `outonparole-main/src/ped.c`, `ped_anim.c`, `samaru-anim.js` (FSLG's existing system)

### 3.1 Character construction

Characters are built from **reusable parts**, not one-off models:
- Skeleton: head, torso, thighs, knees, shins, feet, shoulders, arms, hands.
- Clothing: shirts, pants, shoes applied as color/material overlays on the same skeleton.
- Hair: afro, braids, locs, ponytail, fade, waves, bald — built from primitives or attached meshes.
- Skin tone: palette of 4–6 tones (first names only, no real photos).

**Reuse rule:** One skeleton, many outfits. A pedestrian, enemy, boss, and player share the same rig; only data differs.

### 3.2 Animation states (layered, nothing snaps)

| State | What it means | Feel target |
|---|---|---|
| `idle` | Standing still | Breathing: chest moves, weight shifts between legs, head looks around slowly |
| `walk` | 3.5 m/s | Feet plant based on ground speed, stride phase advances by distance |
| `run` | 6.4 m/s | Arm pump, forward lean, foot contact timing |
| `sprint` | Max speed | Max lean, longest stride, energy cost |
| `sit` | Seated | Smooth transition into chair/ground |
| `ride` | On vehicle | Hands on wheel/handlebars, body leans with vehicle roll |
| `jump/hop` | Air time | Stretch on takeoff (1.15), squash on landing (0.9), 180ms return |
| `punch/kick` | Combat attack | Wind-up (telegraph) → contact → recovery |
| `block` | Guard stance | Arms up, reduced damage, can parry |
| `hit` | Taking damage | Flinch direction based on hit angle, hitstop frames |
| `dodge` | Invincible roll | i-frames, quick recovery, can counter out of it |
| `fall/ko` | Knocked down | Lie still, get up after delay, dust off |

### 3.3 Animation layering

- **Locomotion** driven by ground speed (feet stay planted, no sliding).
- **Upper-body poses** layered over locomotion with eased weight (aiming, holding item, waving).
- **Transitions** authored between major states (sit→stand, enter/exit vehicle, get up from fall).
- **Breathing** is procedural (sine wave on chest scale), not an animation clip.

---

## 4. Combat System

**Reference:** `neon-coast-openworld-main/game/src/systems/combat.js`, `outonparole-main/src/combat.c`, `samaru-brawl.js` (FSLG's existing system)

### 4.1 Combat states per fighter

| State | Behavior | Duration |
|---|---|---|
| `idle` | Can start attack or dodge | — |
| `telegraph` | Winding up (0.25s light / 0.5s heavy), opponent can react | 0.25–0.5s |
| `attacking` | Swing connects, damage if in range | 0.35–0.7s |
| `dodging` | Invincible roll (0.35s), can counter out of it | 0.35s |
| `blocked` | Guarding, can parry (counter) or break guard with heavy | 0.5s |
| `counter` | Riposte after parry, guaranteed hit | Instant |
| `hit` | Flinching from damage | 0.5s |
| `stunned` | Dazed from heavy hit or guard break | 1.2s |
| `ko` | Down, fight ends when one side standing | 1.5s |

### 4.2 Combat rules

- **Blocking** reduces damage. Heavy attacks break guard → stunned.
- **Parry** (block during enemy telegraph) → counter (guaranteed hit).
- **Dodge** has i-frames; rolling into an attack avoids it.
- **Damage registration** must sync with the animation swing contact frame, not on key press.
- **Special characters** (story NPCs) never take real damage in scripted fights.
- **KO fine:** ₦500 deducted when player knocked out; wake at hospital or police station.

### 4.3 Weapons

| Weapon | Damage | Reach | Swing | Knock | Stun chance |
|---|---|---|---|---|---|
| Fists | 1.0× | 2.2m | 0.45s | 0.8 | 0 |
| Bat | 1.6× | 2.6m | 0.75s | 1.8 | 0.25 |
| Stick | 1.2× | 2.4m | 0.55s | 1.2 | 0.1 |
| Shovel | 2.0× | 2.8m | 0.9s | 2.4 | 0.4 |

### 4.4 Combat feedback

- **Hitstop:** 40ms light, 80ms heavy.
- **Camera shake:** directional kick based on hit angle.
- **Impact flash:** emissive pulse on material.
- **Sound:** pitch-varied punch/kick hits, block sfx, whoosh on miss.
- **Rumble:** light (180ms, 0.3) on pickup/hit, heavy (250ms, 0.9) on death/explosion.

---

## 5. AI & Pedestrian System

**Reference:** `neon-coast-openworld-main/game/src/systems/ai.js`, `pedestrians.js`, `police.js`, `outonparole-main/src/ped.c`

### 5.1 Pedestrian states

| State | Trigger | Behavior |
|---|---|---|
| `wander` | Default | Walk sidewalk graph, wait at nodes, react to traffic lights |
| `flee` | Gunshot, explosion, car nearby | Run away from threat, fear timer |
| `chase` | Wanted level, rival faction | Pursue player |
| `fight` | Hit by player | Hit back once or twice, then walk off |
| `yield` | Low health, multiple hits | Surrender, stop fighting |
| `leave` | Fight over | Walk away, warning |
| `watch` | Interesting event | Turn and observe (filming, shouting) |

### 5.2 AI scheduler (performance)

- **Time-sliced AI:** don't update all 111 people every frame. Process a budget of N pedestrians per tick (e.g., 6 per 60ms interval).
- **Distance culling:** pedestrians beyond ~40m from player only tick if in active fight/quest.
- **Instanced rendering:** crowd geometry drawn in two draws with interpolated poses.

### 5.3 Road graph & pathfinding

- **Sidewalk graph:** nodes and edges for pedestrian movement.
- **Road graph:** connected segments for vehicle AI.
- **A* pathfinding** on the graph for NPCs and chasing police.
- **Corner speed:** AI slows for bends based on angle sharpness.
- **Obstacle recovery:** finite reverse window, cooldown, rear-space check before reversing.

### 5.4 Reactions

- **Bumped by player:** shout, run, or fight back based on personality (timid/tough/ordinary).
- **Gunshot/explosion:** frighten radius, flee, 10% chance to witness-call police.
- **Carjack:** eject driver, driver becomes hostile.
- **Traffic:** walkers wait at kerb, jump clear when fast vehicle approaches.

---

## 6. Wanted System (Police / Heat)

**Reference:** `neon-coast-openworld-main/game/src/systems/wanted.js`

### 6.1 Heat levels (1–5 stars)

| Stars | Heat threshold | Police response |
|---|---|---|
| 1 | 8 | Cruisers chase |
| 2 | 24 | Armed officers |
| 3 | 52 | Roadblocks |
| 4 | 88 | SWAT vans |
| 5 | 132 | Air-One helicopter searchlight |

### 6.2 Rules

- **Reporting:** crimes add heat (gunshot 8, carjack 12, witness-call 8, kill civilian 15, kill rival 2, kill police 20, explode 20).
- **Decay:** heat decreases when player breaks line of sight. Search timer starts (9 + stars×3 seconds).
- **Reset:** search timer reaches 0 → wanted cleared.
- **Arrest:** if caught, "Busted" respawn with cash penalty.

---

## 7. World & Streaming

**Reference:** `neon-coast-openworld-main/game/src/world/chunks.js`, `world.js`, `roads.js`, `buildings.js`, `props.js`, `sky.js`, `samaru-3d.js` (FSLG's existing chunk system)

### 7.1 Chunk streaming

- **Chunk size:** 160 m squares (FSLG standard).
- **Streaming range:** ~620 m around player.
- **Visibility:** chunks beyond range are hidden; meshes within 130 m cast shadows, beyond that don't.
- **Horizon:** distant buildings drawn as simple boxes beyond streaming range (cheap LOD).

### 7.2 Object pooling

- **Pools:** cars (50), pedestrians (200), props (100), particles, decals, tracers.
- **Lifecycle:** when entity leaves chunk → deactivate → return to pool. When needed nearby → pull from pool → reconfigure.
- **No create/destroy at runtime:** prevents GC spikes and memory bloat on phones.

### 7.3 World construction

- **Roads:** generated graph with lane data, intersections, traffic lights.
- **Buildings:** procedural boxes with wall colors, roof colors, window patterns. See-through shader when between camera and player.
- **Props:** hazards (potholes, gutters), drops (money, food, items), tokens (kola nuts).
- **Sky:** time-of-day color gradient, sun disc, stars at night, clouds.
- **Water:** swimmable areas with breath bar, dive/surface mechanics.

### 7.4 Memory management

- **Instanced meshes:** crowd, traffic, trees drawn in minimal draw calls.
- **LOD:** shadow distance scales with quality setting (low/med/high/ultra).
- **Quality adaptation:** auto-reduce draw distance, shadows, particle count if FPS drops.

---

## 8. Mission System

**Reference:** `neon-coast-openworld-main/game/src/systems/missions.js`, `mission-state.js`, `data/missions.js`, `fslg-story-y1.js`…`y5.js` (FSLG's existing mission files)

### 8.1 Mission structure

Each mission is **data**, not code:

```js
{
  id: 'm001',
  name: 'Mission Title',
  reward: 900,
  intro: 'Narrative text shown at start',
  description: 'One-line summary for mission board',
  steps: [
    { type: 'enter', text: 'Get in a vehicle', checkpoint: true, dialogue: 'NPC: ...' },
    { type: 'deliver', target: {x, z}, radius: 17, text: 'Deliver to location', limit: 240 },
    { type: 'escape', text: 'Lose the police' },
  ]
}
```

### 8.2 Step types

| Type | Completion condition | Notes |
|---|---|---|
| `goto` | Player within radius of target | |
| `enter` | Player in vehicle | `newEntry` requires entering after mission start |
| `deliver` | Within radius + in vehicle + speed < 6 | |
| `chase` | In vehicle + near target OR target destroyed | Dynamic target |
| `destroy` | Target health ≤ 0 | Dynamic target |
| `escape` | Wanted level = 0 | Break line of sight |
| `interact` | Hold E/Y near target for duration seconds | Progress bar |
| `survive` | Duration seconds without dying | |

### 8.3 Mission flow

- **Checkpoint:** player can retry from last checkpoint, not mission start.
- **Retry:** respawn at checkpoint pose, reset wanted, restore health, reset rival vehicles.
- **Results screen:** success/failure, cash reward, time, mission board access.
- **Softlock prevention:** tests must verify every mission can complete; remove missions that can't be fixed.

---

## 9. UI & HUD

**Reference:** `neon-coast-openworld-main/game/src/ui/hud.js`, `minimap.js`, `map.js`, `menus.js`

### 9.1 Core HUD elements

- **Health bar:** player current/max health.
- **Armour:** if applicable.
- **Cash:** player money (₦).
- **Wanted stars:** 1–5, flashing when active.
- **Minimap:** rotating GPS, clickable to open full map.
- **Weapon/ammo:** current weapon, magazine, reserve.
- **Objective marker:** title, text, target distance.
- **Subtitles:** dialogue lines with speaker name.
- **Notifications:** toasts for money, items, cheats.

### 9.2 Menus

- **Pause:** resume, settings, map, mission board, restart.
- **Settings:** graphics quality, audio volumes, controls, reduce motion.
- **Mission board:** list of available missions, completed status, rewards, start buttons.
- **Phone:** tabs for missions, goals, clues, messages, camera.

### 9.3 Controls

- **Desktop:** WASD move, mouse look, E interact, J/K/L combat, Shift run, Space jump/handbrake, Q/E weapons, Tab phone, N map.
- **Mobile:** left stick move, right side look, on-screen buttons for Jump/Use/Hit, full-screen toggle.
- **Gamepad:** left stick move/steer, right stick look, triggers for accelerate/brake, face buttons for actions.

---

## 10. Audio System

**Reference:** `neon-coast-openworld-main/game/src/systems/audio.js`, `outonparole-main/src/audio.c`

### 10.1 Audio categories

- **Engine sounds:** synthesized per vehicle (RPM-based pitch), idle → rev → gear shifts.
- **Siren/horn:** police and vehicle horns.
- **Impacts:** crash_car, crash_car_light, crash_bus, crash_moto, crash_bicycle, crash_wall, crash_pole, scrape, hit_person.
- **Footsteps:** surface-dependent (road, grass, gravel).
- **Combat:** punch, kick, block, hit, whoosh, gunshot, reload, explosion.
- **UI:** pickup, menu, coin, power.
- **Ambience:** wind, birds, traffic hum, time-of-day variation.
- **Radio:** 3 procedural stations, player-selectable.

### 10.2 Audio feel

- **Pitch variance:** every playback ±6% pitch so repeats don't sound like a machine gun.
- **Ducking:** ambient/music ducks during hitstop so impact reads.
- **Gesture-started:** Web Audio only starts after user gesture (browser requirement).
- **Spatial:** 3D positioned audio for nearby events (gunshots, explosions, sirens).

---

## 11. Save & Progression

**Reference:** `neon-coast-openworld-main/game/src/core/save.js`, FSLG's `samaru-sim.js` save system

### 11.1 Save data

- **Player state:** health, cash, position, wanted level, inventory.
- **Progress:** completed missions, checkpoints, unlocked vehicles, flags.
- **Settings:** graphics quality, audio volumes, control bindings.
- **Cloud sync:** optional, signed-in players sync to server; guests stay local.

### 11.2 Save slots

- Minimum 3 save slots (autosave + 2 manual).
- Save corruption handling: if save fails, fall back gracefully, don't crash.
- Offline-first: localStorage primary, cloud sync when online.

---

## 12. Code Architecture (Reusability Rules)

**Reference:** `threejs-portfolio-Main/CLAUDE.md` (R3F/Rapier patterns), `threejs-gameplay-systems/SKILL.md`

### 12.1 Directory structure (recommended)

```
src/
  core/        # loop, input, math, rng, save, events
  systems/     # vehicle-physics, combat, ai, wanted, missions, collision, death
  entities/    # player, vehicles, pedestrians, police, weapons, particles
  world/       # chunks, roads, buildings, props, terrain, sky, water
  render/      # materials, lighting, postfx, quality, geometry
  camera/      # rig, presets, collision, cinematic, vehicle-cam
  ui/          # hud, minimap, map, menus
  audio/       # sounds, music, radio
  data/        # vehicle types, weapon stats, mission definitions, paint colors
```

### 12.2 Data vs. code

- **Code:** physics rules, AI behavior, rendering pipeline, input handling.
- **Data:** vehicle stats, weapon stats, mission steps, paint colors, character looks, building types.
- **Rule:** adding a new vehicle should mean adding a data row, not writing new code.

### 12.3 Entity system

- Entities are plain objects with components (position, velocity, health, vehicle config, AI state).
- Systems process entities in fixed order: input → AI → physics → collision → render.
- **Fixed timestep:** 60 Hz simulation, interpolated rendering (accumulator pattern).

### 12.4 What to reuse across games

| Reusable | How |
|---|---|
| Vehicle physics | Copy `vehicle-physics.js`, change `VEHICLE_TYPES` data |
| Character rig | Copy animation system, change wardrobe colors |
| AI scheduler | Copy `AIScheduler`, change behavior callbacks |
| Wanted system | Copy `wanted.js`, change thresholds/responses |
| Mission system | Copy `mission-state.js`, write new mission data |
| Chunk streaming | Copy `chunks.js`, adjust range and chunk size |
| UI/HUD | Copy ui/, reskin colors and fonts |

---

## 13. Quality Standards (Before Calling a Game Done)

| Check | Standard |
|---|---|
| Type check | `tsc --noEmit` passes (TypeScript) or JS lint passes |
| Tests | Unit tests for core systems (physics, combat, missions) |
| Browser run | No console errors, no external network requests at runtime |
| Performance | 60 FPS target on midrange laptop, <5s boot |
| Mobile | Touch controls work, safe areas respected |
| Input | Primary verb responds <100ms |
| Missions | Every mission completable, no softlocks |
| Memory | Object pooling used, no create/destroy at runtime |
| Feel | Hitstop, shake, FOV punch, squash-stretch implemented per `game-feel.md` |

---

## 14. How to Use This Template

1. **Start a new game:** Copy this `DESIGN_BASE.md`, rename it, fill in the game-specific promise, primary verb, and vehicle/character data.
2. **Refactor FSLG:** Map FSLG's existing `samaru-*.js` systems onto this template. Keep what works, replace what doesn't (e.g., vehicle physics → neon-coast model, combat → hitstop/telegraph model).
3. **Add a feature:** Find the system section (vehicles, combat, AI, missions), implement per spec, add data rows, test against quality standards.
4. **Review a mission:** Play it. Is it fun? If not, fix it. If still not fun after two attempts, remove it and focus on what is fun.

---

## 15. License Notes on Downloaded References

| Source | License | Can we use code? | Can we use assets? |
|---|---|---|---|
| `neon-coast-openworld-main` | MIT | Yes (rewrite in our style) | Yes (MIT) |
| `solara-keys-openworld-main` | MIT | Yes | Yes |
| `threejs-game-skills-main` | MIT | Yes | Yes |
| `outonparole-main` | No LICENSE visible | Reference only — rewrite algorithms | CC0/CC BY 4.0 assets (per README) |
| `Godot-PhysVehicle_Demo-main` | LICENSE present | Yes | Yes |
| `kenney-main` | LICENSE.txt | N/A (assets only) | Kenney license (check file) |
| `JoltPhysics`, `recastnavigation` | MIT | C++ libraries, not for three.js | N/A |

**Important:** Before incorporating any code or asset into the MIB-Hub repo, verify its LICENSE file. No real people's photos, first names only, `.env` and `data/seed/private/` stay local, cheat codes hashed (per CLAUDE.md privacy rules).
