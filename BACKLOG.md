# MIB-Hub — parked work

Everything below is deliberately **not** done yet. Pick up from here.

Session state at the time of writing:

- `main` at `2d74e40`, pushed, deployed, working tree clean.
- Gates green: typecheck **0**, lint **6** (all in `games/work-in-progress/`, out of scope),
  tests **471/471**, build ✓.
- Live: https://mib-hub.muhammad-iliyasu2348.workers.dev — home/games/play/news/auth `200`,
  `/admin` `303`.

Commits this session: `368d5fa` (P0 FSLG/typecheck), `f13ba86` (P1 security + dead settings),
`e5e2136` (branding overrides), `2d74e40` (gameplay fixes below + this file).

**Gameplay fixes also landed this session** (FSLG "refuses to start" + WIP mobile):

- `packages/db/seed/games.catalogue.json` — `samaru-days` `meta.dependencies` had 6 phantom
  deps (files only exist in `legacy/` as no-op stubs) → 404s → boot screen forever; `wanted`
  was missing entirely and must load **after** `samaru-core` (34 files capture
  `window.SamaruGame` at load; only `samaru-core.js` creates it). DB rows aligned to the
  catalogue in **production D1** and `apps/web/.data/dev.sqlite` (52 deps, 0 missing files).
- `apps/web/src/pages/api/games/arcade/[...path].ts` — GET/POST passed only `parts[0]` to
  `arcadeCall`, which re-splits and needs `parts[1]` for `sounds/<slug>/`; now passes the full
  `c.params.path`. Removed a dead GET-body-read block.
- `apps/web/src/components/games/play.css` — portrait override for `.play-stage` lost the
  cascade to `app.css`'s `.play-stage { aspect-ratio: 16/9 }` (bundled later, equal
  specificity) → stage was 732 px wide in a 390 px viewport, Play button off-screen. Raised to
  `.mp .play-stage`.
- `apps/web/public/play/_shared/js/games/samaru-core.js` — `engineSound()` read `v.type` with
  `v = me.veh` null (on foot) → threw every frame, aborting `Z.update` (sim frozen); also used
  `dt` without receiving it. Guarded + `engineSound(dt)`.
- `apps/web/public/play/_shared/js/games/samaru-veh.js` — two MIB-only additions that legacy
  never had: `okadaProto` side-rails used undeclared `W` (→ `W is not defined` every frame),
  fixed to `P.wid / 2`; `skateProto` was missing its `var b = new Bag(), P = {...}`
  declaration entirely (legacy line 238), restored.

Verified: FSLG boots on desktop + mobile (iPhone 13), opening film plays all 6 phases and
ends, Skip → roommate choice → lands at home, ArrowUp moves the player, 0 page errors; WIP
cover Play reachable on 390 px, `?pseudo=1` (the iPhone path) goes edge-to-edge fullscreen and
the game boots. The legacy harness
(`legacy/fslg-classic/tests/samaru_intro_harness.js`) run against the MIB games dir produces
output **byte-identical to the legacy baseline**.

---

## 1. Data Help Centre (the big one — next up)

The admin panel is 25 screens, but it is a list of links rather than a place to actually
review data and grant permissions. Concretely:

| Gap | Where |
|---|---|
| Pagination missing on **23 of 25** admin lists | anything past the first page is unreachable |
| Search missing on **19 of 25** | you cannot find a record |
| No bulk actions | role/permission changes are one at a time |
| No DB export/import UI | export/import exists only as scripts/CLI |
| No DB health panel | table sizes, row counts, orphan checks |
| No seed/reset controls in the UI | `npm run db:seed` only |
| No audit export | the audit log is view-only, in-page |
| No custom roles | 5 fixed roles, 20 permission keys |

Worth reading first: `docs/DATABASE.md` (§3 already documents the Supabase/Postgres plan),
`apps/web/src/lib/permissions.ts` (roles/keys), `apps/web/src/lib/admin-kit.ts` (the shared
list/form helpers every admin screen uses — pagination and search belong there, once).

**Suggested order:** pagination + search into `admin-kit` (one change covers all 25 screens),
then bulk actions, then the Data Help Centre as a real screen over users/permissions, then
export/import + health + seed controls.

---

## 2. Site-wide maintenance mode

`switch.maintenance` currently only blocks the **game API** (`playGate()` returns 503 for
non-staff on `/play/<slug>`). Admin → Settings promises *"Show a maintenance notice to
everyone except staff"* — that is not what happens: every other page renders normally.

Making it site-wide is a **behaviour change**, so it was left for approval rather than
half-done. Natural home: `apps/web/src/middleware.ts` (it already runs before every page
and API route). Watch out for:

- Staff must still get in (`viewer.permissions.has("admin.access")`).
- `/api/*` routes should keep working for signed-in staff.
- The custom message is `site.maintenance_message` and is **already** wired through the
  play page — reuse it rather than adding a second key.
- `siteSwitches()` is **not cached** (it reads `site_setting` each call), so middleware
  would add a query per request. Either cache it like `branding()` (30s, clear on save) or
  accept the cost.

---

## 3. Security gaps

- **No email verification.** Accounts are usable the moment they are created; anyone can
  register with someone else's address.
- **PBKDF2 at 20k iterations** vs OWASP's recommended 600k (`src/lib/passwords.ts`). Old
  hashes are already upgraded on sign-in, so raising it is safe — but every existing account
  re-hashes on its next sign-in, so expect a one-off cost.
- **Auth rate-limit buckets are per-isolate.** On Cloudflare each isolate counts on its own,
  so the limit is "blunt an attack", not a global guarantee. A durable fix needs a shared
  store (Durable Object / KV / D1).
- **`RESEND_API_KEY` is not set** and `MAIL_DRIVER=console` in `wrangler.jsonc`, so
  password-reset emails print to the Worker log and are never delivered. The code now warns
  about this loudly in production. To finish it:
  1. create a Resend account and verify a sending domain,
  2. `npx wrangler secret put RESEND_API_KEY`,
  3. set `"MAIL_DRIVER": "resend"` in `apps/web/wrangler.jsonc`,
  4. set `MAIL_FROM` to the verified sender.
- **No CI.** `.github/` does not exist — which is how typecheck stayed at 125 errors for as
  long as it did. A workflow running `typecheck && lint && test && build` on push would have
  caught all of it.

---

## 4. Lint (6 errors, all in `games/work-in-progress/`)

```
src/game/combat.ts        30:13   'pc' is defined but never used
src/game/menu.ts          831:9   'drawTabCurrent' is never reassigned → const
src/game/story-game.ts   1073:13  'targetPlace' is assigned but never used
src/game/story-game.ts   1391:11  'ent' is assigned but never used
src/game/vehicle-hijack.ts 93:11  'kindTop' is assigned but never used
src/world/door-plan.ts     20:46  'GATE_Z' is defined but never used
```

All are unused-variable/`prefer-const` nits — safe to fix, but the file is the separate Vite
project `games/work-in-progress/`, which was out of scope for this session.

---

## 5. Supabase / Postgres path

Deferred on purpose: *"if supabase is not necessary then just leave it for later."* D1 is
already a real hosted database and the site runs on it today.

- `docs/DATABASE.md` §3 holds the plan.
- The Supabase MCP bound to this session is attached to the **NBTE** project
  (`project_ref=gsjvyxkkglhuiofdupmi`) — it must not be used for MIB-Hub's data.
- MIB-Hub needs its **own, fresh** database; it must never reuse NBTE's.

---

## 6. FSLG admin UI (separate from the API fix)

The API behind `/api/games/arcade/fslg/*` was repaired this session (see `FSLG_fix.md`), but
the admin screens it exists for are **not built** — the checklist in `FSLG_fix.md` is still
unchecked. Missing pages: config editor, per-NPC character editor, credits editor, settings
editor. Until they exist the endpoints are correct but unreachable from the UI.

Related gap found while playing: `samaru-overrides.js`'s `F.url()` fetches
`GET <data-gm-api>fslg/` expecting `{schema, v, config, credits, characters, can_edit}` — that
route does not exist, so it 404s on every FSLG load (console noise, feature not yet wired).
Build it alongside the admin UI above; it is the read side of the same data.

---

## 7. Smaller things noticed in passing

- `apps/web/public/play-files-dev/` sits alongside `play-files/` — worth confirming which
  one the play page should use and deleting the other.
- `site.config.ts` prose still names "MIB-Hub" inline in several page bodies (about,
  community, home "in numbers"). Left alone deliberately: that reads as copy, not branding.
- `brand.announcement` (written by the seed) and `site.announcement` (written by the admin
  panel) both exist; the home page reads the latter with the former as fallback. Worth
  collapsing onto one key eventually.
- **WIP has no offline manifest.** `GET /offline/games/work-in-progress.json` 404s because
  `scripts/offline-manifest.ts` only covers legacy games with a catalogue entry and the
  `CONTRACT_OFFLINE` map (WIP is in neither). `mib-offline.js` treats 404 as "not available
  offline yet", so the button degrades politely — but WIP ships its own `sw.js` and *is*
  offline-capable, so the two disagree. Either add WIP to `CONTRACT_OFFLINE` or hide the
  button on that page.
- **The legacy FSLG test harnesses don't run against the MIB games dir out of the box.**
  They were run against `apps/web/public/play/_shared/js/games/` this session with three
  portability fixes (all done in `/tmp` copies, nothing committed):
  1. root `package.json` is `"type": "module"` → the harness must be `.cjs`;
  2. `samaru_harness.js` hardcodes a load list with files MIB dropped
     (`samaru-prosper/cook/workshop/maker/weather/worldlife`) → filter with `fs.existsSync`;
  3. the list lacks `wanted` (MIB-only, defines `Z.AIScheduler`) → add it after `samaru-core`.
  Worth making that a committed, runnable script — it is the cheapest regression test for the
  whole opening film (it validated all 6 phases + both skip paths byte-identically to legacy).
- **MIB's game JS has drifted from `legacy/` in ways only runtime exposes.** Three such bugs
  were found and fixed this session (`engineSound` null-guard, `okadaProto` undeclared `W`,
  `skateProto` missing `var`). A systematic `diff` of `apps/web/public/play/_shared/js/games/`
  against `legacy/*/static/js/games/` (or a soak test that walks/drives every vehicle type)
  would catch the rest before players do.
