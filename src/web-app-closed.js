// Aurin lives in the iPhone app (ios-native/), which sends X-Aurin-Api with
// every request. A browser cannot sign in, and a session cookie it still holds
// cannot read or change anything; the old web address /app leads to the
// overview page.
// Still open: the public pages, the browser sheets the iPhone app opens to sign
// in with Google (/auth/google?app=…, back at /auth/app/return) and to connect Google Health or
// Intervals.icu (/auth/app/connect, /oauth/…), GitHub
// Actions and the cron jobs.
import { appApiLevel } from "./app-version.js";
import { verifyDashboardSession, sessionSecret } from "./dashboard-auth.js";
import { APP_CHALLENGE } from "./google-login.js";
import { APP_RETURN_PATH, APP_CONNECTED_PATH } from "./app-origin.js";
import { siteLang } from "./site-pages.js";
import { ownerAccess } from "./owner-overview.js";

const OPEN_PATHS = new Set([
  "/",
  "/privacy",
  "/cs/privacy",
  "/terms",
  "/cs/terms",
  "/health-data",
  "/support",
  "/logo.svg",
  "/app/logout",
  "/auth/google/callback",
  APP_RETURN_PATH,
  APP_CONNECTED_PATH,
  "/auth/app/connect"
]);
const OWNER_PATHS = new Set(["/app/owner", "/app/owner/data", "/auth/passkey/options", "/auth/passkey/verify"]);
// /t/<id>: a workout shared with a link (workout-templates.js); /h/<token>: household invite (household.js).
const OPEN_PREFIXES = ["/oauth/", "/.well-known/", "/t/", "/h/", "/support/report/"];

export function webAppClosed(app) {
  return {
    scheduled: (controller, env, ctx) => app.scheduled(controller, env, ctx),
    async fetch(request, env, ctx) {
      return await closedToBrowser(request, env) || app.fetch(request, env, ctx);
    }
  };
}

// The answer for a browser request that is refused; null lets it through.
export async function closedToBrowser(request, env) {
  const url = new URL(request.url), path = url.pathname;
  if (path === "/app" || path === "/app/") return new Response(null, { status: 301, headers: { Location: "/", "Cache-Control": "public, max-age=3600" } });
  if (appApiLevel(request) !== null) return null;
  if (path === "/auth/google") return APP_CHALLENGE.test(url.searchParams.get("app") || "") ? null : closed(request);
  if (OPEN_PATHS.has(path) || OPEN_PREFIXES.some(prefix => path.startsWith(prefix))) return null;
  // The owner's overview (owner-overview.js) and its passkey sign-in, only with Cloudflare
  // Access's valid token for the owner; without it they stay closed like the rest.
  if (OWNER_PATHS.has(path) && await ownerAccess(request, env)) return null;
  // Passkeys, e-mail codes and Sign in with Apple in the browser.
  if (path.startsWith("/auth/")) return closed(request);
  // Anything else with the browser's session; the API key and anonymous requests carry on.
  if (await verifyDashboardSession(request, sessionSecret(env))) return closed(request);
  return null;
}

function closed(request) {
  if (request.method === "GET" || request.method === "HEAD") return new Response(null, { status: 302, headers: { Location: "/", "Cache-Control": "no-store" } });
  const message = siteLang(request) === "en"
    ? "Aurin runs only in the iPhone app."
    : "Aurin běží jen v aplikaci pro iPhone.";
  return Response.json({ status: "web_app_closed", message }, { status: 410, headers: { "Cache-Control": "no-store" } });
}
