/**
 * The site name and tagline as they are *right now*: the `brand.name` and
 * `brand.tagline` overrides an admin sets in Admin → Settings, falling back
 * to the defaults in src/site.config.ts.
 *
 * site.config.ts documents these as runtime overrides, but for a long time
 * nothing read them, so the two admin fields did nothing. This is the single
 * place that resolves them — layouts and components ask for `branding()`
 * instead of reading `siteConfig.name` directly.
 *
 * The result is cached briefly. A page that has already loaded site settings
 * should not pay for a second round trip, and a30-second-old name is not a
 * correctness problem. `clearBrandingCache()` is called when the settings
 * screen saves, so an edit shows up immediately.
 */
import { siteConfig } from "../site.config.ts";
import { repos } from "./db.ts";

export interface Branding {
  name: string;
  tagline: string;
}

const TTL_MS = 30_000;
let cached: { at: number; value: Branding } | null = null;

/** Drop the cache (called after an admin saves the branding fields). */
export function clearBrandingCache(): void {
  cached = null;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Resolve branding from a `site_setting` map you already loaded. */
export function brandingFrom(settings: Record<string, unknown>): Branding {
  return {
    name: str(settings["brand.name"]) || siteConfig.name,
    tagline: str(settings["brand.tagline"]) || siteConfig.tagline,
  };
}

export async function branding(): Promise<Branding> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const value = brandingFrom(await repos.siteSettings.all());
  cached = { at: Date.now(), value };
  return value;
}
