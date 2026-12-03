/** FSLG Game Settings – cheat codes, rules, hero system, and game toggles.
 *
 *  Docs: docs/MASTER_GAME_GUIDE.md §5.3, docs/port/MANAGEMENT.md
 *
 *  Data structure stored in repos.gameSettings.effective("samaru-days").data:
 *
 *  {
 *    // Cheat system
 *    cheatsEnabled: true,
 *    cheatsOnBoards: true,
 *    heroEnabled: true,
 *
 *    // Hero code system
 *    heroReveal: { name: string; combo: string; swipe: string; powers: string },
 *
 *    // 17 samaru-days rules (from cheat_defaults/samaru-days.json)
 *    rules: {
 *      warnings: { type: "int", default: 5, min: 3, max: 6 },
 *      window: { type: "int", default: 20, min: 5, max: 120 },
 *      warnExpire: { type: "int", default: 40, min: 10, max: 600 },
 *      guards: { type: "int", default: 2, min: 1, max: 4 },
 *      guardSpeed: { type: "float", default: 0.86, min: 0.3, max: 0.97 },
 *      sight: { type: "int", default: 45, min: 8, max: 200 },
 *      search: { type: "int", default: 12, min: 2, max: 120 },
 *      decay: { type: "float", default: 1.2, min: 0.05, max: 20 },
 *      fine: { type: "int", default: 200, min: 0, max: 100000 },
 *      fareBase: { type: "int", default: 100, min: 0, max: 5000 },
 *      farePerKm: { type: "int", default: 40, min: 0, max: 5000 },
 *      fareMax: { type: "int", default: 200, min: 0, max: 20000 },
 *      kekeFactor: { type: "float", default: 1.5, min: 1, max: 5 },
 *      wildWarn: { type: "int", default: 400, min: 50, max: 5000 },
 *      wildLimit: { type: "int", default: 1500, min: 300, max: 20000 },
 *      wildPatience: { type: "int", default: 22, min: 5, max: 300 },
 *      wildFine: { type: "int", default: 150, min: 0, max: 100000 }
 *    },
 *
 *  API:
 *    GET  /arcade/api/fslg/settings      – read current settings (super admin)
 *    PATCH /arcade/api/fslg/settings      – update settings (super admin)
 *    POST /arcade/api/fslg/settings/reset  – reset to defaults (super admin)
 */

import { ok, err } from "./arcade-api.ts";
import type { PlayCtx, Reply } from "./arcade-api.ts";
import type { Repos } from "@mib/db";

const DEFAULT_RULES = {
  warnings: { type: "int", default: 5, min: 3, max: 6 },
  window: { type: "int", default: 20, min: 5, max: 120 },
  warnExpire: { type: "int", default: 40, min: 10, max: 600 },
  guards: { type: "int", default: 2, min: 1, max: 4 },
  guardSpeed: { type: "float", default: 0.86, min: 0.3, max: 0.97 },
  sight: { type: "int", default: 45, min: 8, max: 200 },
  search: { type: "int", default: 12, min: 2, max: 120 },
  decay: { type: "float", default: 1.2, min: 0.05, max: 20 },
  fine: { type: "int", default: 200, min: 0, max: 100000 },
  fareBase: { type: "int", default: 100, min: 0, max: 5000 },
  farePerKm: { type: "int", default: 40, min: 0, max: 5000 },
  fareMax: { type: "int", default: 200, min: 0, max: 20000 },
  kekeFactor: { type: "float", default: 1.5, min: 1, max: 5 },
  wildWarn: { type: "int", default: 400, min: 50, max: 5000 },
  wildLimit: { type: "int", default: 1500, min: 300, max: 20000 },
  wildPatience: { type: "int", default: 22, min: 5, max: 300 },
  wildFine: { type: "int", default: 150, min: 0, max: 100000 },
};

/** Read the current game settings. */
export async function getFslgSettings(ctx: PlayCtx): Promise<Reply> {
  try {
    const repos = ctx.repos as Repos;
    const viewer = ctx.viewer;

    if (!viewer.permissions.has("admin.access")) {
      return err("Admin access required.", 403);
    }

    // `effective()` returns the stored JSON spread at the top level.
    const settings = await repos.gameSettings.effective("samaru-days");
    const data: Record<string, unknown> = settings;

    // Ensure all rule fields exist with defaults. Rules are stored flat
    // (key -> number), not as the DEFAULT_RULES descriptors.
    const storedRules: Record<string, unknown> =
      data.rules && typeof data.rules === "object" && !Array.isArray(data.rules)
        ? (data.rules as Record<string, unknown>)
        : {};
    const rules: Record<string, unknown> = {};
    for (const [key, def] of Object.entries(DEFAULT_RULES)) {
      rules[key] = storedRules[key] ?? def.default;
    }

    const result = {
      cheatsEnabled: data?.cheatsEnabled !== false,
      heroEnabled: data?.heroEnabled !== false,
      cheatsOnBoards: data?.cheatsOnBoards !== false,
      heroReveal: data?.heroReveal || { name: "M.I. BUGAJE", combo: "", swipe: "", powers: "" },
      rules,
    };

    return ok(result);
  } catch (e) {
    return err(`Failed to read FSLG settings: ${(e as Error).message}`, 500);
  }
}

/** Update the FSLG game settings. */
export async function patchFslgSettings(ctx: PlayCtx, body: Record<string, unknown>): Promise<Reply> {
  try {
    const repos = ctx.repos as Repos;
    const viewer = ctx.viewer;

    if (!viewer.permissions.has("admin.access")) {
      return err("Admin access required.", 403);
    }

    const updates: Record<string, unknown> = {};

    // Cheat system
    if (body.cheatsEnabled !== undefined) updates.cheatsEnabled = body.cheatsEnabled === true;
    if (body.heroEnabled !== undefined) updates.heroEnabled = body.heroEnabled === true;
    if (body.cheatsOnBoards !== undefined) updates.cheatsOnBoards = body.cheatsOnBoards === true;

    // Hero reveal. `typeof x === "object"` also matches arrays, and narrows
    // only to `object`, so it is cast before the fields are read.
    const hr = body.heroReveal;
    if (hr && typeof hr === "object" && !Array.isArray(hr)) {
      const reveal = hr as Record<string, unknown>;
      // Coerce, but never let a missing field become the string "undefined".
      const txt = (v: unknown, max: number): string => (v === undefined || v === null ? "" : String(v).slice(0, max));
      updates.heroReveal = {
        name: txt(reveal.name, 80),
        combo: txt(reveal.combo, 80),
        swipe: txt(reveal.swipe, 80),
        powers: txt(reveal.powers, 200),
      };
    }

    // Rules
    const bodyRules = body.rules;
    if (bodyRules && typeof bodyRules === "object" && !Array.isArray(bodyRules)) {
      const incoming = bodyRules as Record<string, unknown>;
      const rules: Record<string, unknown> = {};
      for (const [key, def] of Object.entries(DEFAULT_RULES)) {
        const val = incoming[key];
        if (val !== undefined) {
          if (def.type === "int") {
            const n = Number(val);
            if (!isNaN(n) && n >= def.min && n <= def.max) rules[key] = n;
          } else if (def.type === "float") {
            const n = Number(val);
            if (!isNaN(n) && n >= def.min && n <= def.max) rules[key] = Math.max(def.min, Math.min(def.max, n));
          }
        }
      }
      updates.rules = rules;
    }

    // Update the game settings. Merging keeps the colours, NPCs and credits
    // that are already stored on the same row.
    await repos.gameSettings.update("samaru-days", updates);

    return ok({ success: true, updates });
  } catch (e) {
    return err(`Failed to update FSLG settings: ${(e as Error).message}`, 500);
  }
}

/** Reset the FSLG game settings to defaults. */
export async function postFslgSettingsReset(ctx: PlayCtx): Promise<Reply> {
  try {
    const repos = ctx.repos as Repos;
    const viewer = ctx.viewer;

    if (!viewer.permissions.has("admin.access")) {
      return err("Admin access required.", 403);
    }

    // Reset to defaults. Rules are stored flat (key -> number), so take the
    // `default` out of each descriptor. Merging keeps colours, NPCs and credits.
    const rules: Record<string, number> = {};
    for (const [key, def] of Object.entries(DEFAULT_RULES)) rules[key] = def.default;

    await repos.gameSettings.update("samaru-days", {
      cheatsEnabled: true,
      heroEnabled: true,
      cheatsOnBoards: true,
      heroReveal: { name: "M.I. BUGAJE", combo: "", swipe: "", powers: "" },
      rules,
    });

    return ok({ success: true, resetToDefaults: true });
  } catch (e) {
    return err(`Failed to reset FSLG settings: ${(e as Error).message}`, 500);
  }
}