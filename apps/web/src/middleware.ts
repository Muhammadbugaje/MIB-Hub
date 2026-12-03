/**
 * Runs before every page and API route. It works out who is visiting and
 * what they may do, and puts it on Astro.locals.viewer for pages to use:
 *
 *   const { viewer } = Astro.locals;
 *   viewer.user         // null when signed out
 *   viewer.permissions  // Set of permission names (see lib/permissions.ts)
 */
import { defineMiddleware } from "astro:middleware";
import { auth } from "./lib/auth.ts";
import { repos } from "./lib/db.ts";
import type { Viewer } from "./lib/guard.ts";
import { clientKey, rateLimited } from "./lib/http.ts";
import { effectivePermissions } from "./lib/permissions.ts";

const GUEST: Viewer = { user: null, role: "guest", permissions: effectivePermissions("guest") };

/**
 * Attempts allowed per client per window on the auth forms.
 *
 * The auth pages call `auth.api.*` directly instead of going through Better
 * Auth's `/api/auth/*` router, so the router's own limiter never sees them —
 * which left unlimited password guessing, account spam and reset-email
 * flooding open. The limit is applied here instead, keyed by IP + path.
 *
 * The buckets live in this isolate's memory, so on Cloudflare each isolate
 * counts on its own: enough to blunt an attack, not a global guarantee.
 */
const AUTH_LIMITS: Record<string, { limit: number; windowMs: number }> = {
  "/auth/sign-in": { limit: 12, windowMs: 10 * 60_000 },
  "/auth/register": { limit: 5, windowMs: 60 * 60_000 },
  "/auth/forgot-password": { limit: 5, windowMs: 15 * 60_000 },
  "/auth/reset-password": { limit: 10, windowMs: 15 * 60_000 },
};

export const onRequest = defineMiddleware(async (context, next) => {
  context.locals.viewer = GUEST;
  context.locals.session = null;

  // Same-site check for form posts (defence in depth; Astro's checkOrigin does
  // this too in production builds). Browsers always send Origin on cross-site POSTs.
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(context.request.method);
  const origin = context.request.headers.get("origin");
  if (unsafe && origin && origin !== context.url.origin) {
    return new Response("Cross-site request blocked.", { status: 403 });
  }

  // Throttle the auth forms before any database work happens.
  const path = context.url.pathname.replace(/\/+$/, "") || "/";
  const limit = unsafe ? AUTH_LIMITS[path] : undefined;
  if (limit) {
    const who = clientKey(context.request, context.clientAddress);
    if (rateLimited(`auth|${path}|${who}`, limit.limit, limit.windowMs)) {
      return new Response("Too many attempts. Please wait a few minutes before trying again.", {
        status: 429,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
          "retry-after": String(Math.ceil(limit.windowMs / 1000)),
        },
      });
    }
  }

  // Static files never need a session lookup.
  if (context.url.pathname.startsWith("/_astro/") || context.isPrerendered) return next();

  const session = await auth.api.getSession({ headers: context.request.headers });
  if (session && !session.user.banned) {
    const role = String(session.user.role ?? "player");
    const overrides = await repos.permissionOverrides.listActive(session.user.id);
    context.locals.session = session;
    context.locals.viewer = {
      user: { id: session.user.id, name: session.user.name, email: session.user.email, role, image: session.user.image },
      role,
      permissions: effectivePermissions(role, overrides),
    };
  }

  const response = await next();
  // Pages that depend on who is signed in must never be cached by a shared cache.
  if (context.locals.viewer.user && !response.headers.has("Cache-Control")) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
});
