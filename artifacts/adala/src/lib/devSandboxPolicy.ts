/**
 * Dev sandbox policy — environment-scoped, production fail-closed.
 *
 * Marketing client-only demos (`/demo`, `/demo-login`, `/live-demo`) are always
 * routable without Clerk (they never call protected APIs).
 *
 * Explicit `/sandbox` activates when:
 *   - Vite DEV server, OR
 *   - hostname is isolated staging / loopback, OR
 *   - VITE_ENABLE_DEV_SANDBOX=true on a non-production host
 *
 * Production apex hosts always refuse (even if the flag is baked in by mistake).
 */

export const PRODUCTION_APEX_HOSTS = new Set([
  "adalahai.com",
  "www.adalahai.com",
]);

/** Isolated staging / loopback — sandbox may activate without Clerk. */
export const STAGING_SANDBOX_HOSTS = new Set([
  "staging.adalahai.com",
  "localhost",
  "127.0.0.1",
]);

export type DevSandboxDenialReason =
  | "flag_disabled"
  | "production_host_fail_closed";

export type DevSandboxDecision =
  | { allowed: true; source: "vite_dev" | "env_flag" | "staging_host" }
  | { allowed: false; reason: DevSandboxDenialReason };

export function normalizeHostname(hostname: string): string {
  return String(hostname || "")
    .toLowerCase()
    .replace(/:\d+$/, "")
    .trim();
}

export function isProductionApexHost(hostname: string): boolean {
  return PRODUCTION_APEX_HOSTS.has(normalizeHostname(hostname));
}

/**
 * Decide whether the explicit `/sandbox` development entry may activate.
 * Does not grant API privileges — sandbox remains client-only fixtures.
 */
export function resolveDevSandboxAccess(options: {
  hostname: string;
  viteDev: boolean;
  enableFlag: string | boolean | undefined | null;
}): DevSandboxDecision {
  const host = normalizeHostname(options.hostname);
  const flagOn =
    options.enableFlag === true ||
    String(options.enableFlag ?? "")
      .trim()
      .toLowerCase() === "true";

  // Accidental production enablement → refuse (fail closed).
  if (isProductionApexHost(host)) {
    return {
      allowed: false,
      reason: flagOn ? "production_host_fail_closed" : "flag_disabled",
    };
  }

  if (options.viteDev) {
    return { allowed: true, source: "vite_dev" };
  }
  if (STAGING_SANDBOX_HOSTS.has(host)) {
    return { allowed: true, source: "staging_host" };
  }
  if (flagOn) {
    return { allowed: true, source: "env_flag" };
  }
  return { allowed: false, reason: "flag_disabled" };
}

/** Runtime helper for the SPA. */
export function getDevSandboxDecision(): DevSandboxDecision {
  const hostname =
    typeof window !== "undefined" ? window.location.hostname : "";
  return resolveDevSandboxAccess({
    hostname,
    viteDev: Boolean(import.meta.env.DEV),
    enableFlag: import.meta.env.VITE_ENABLE_DEV_SANDBOX,
  });
}

export function sandboxDenialMessage(reason: DevSandboxDenialReason): string {
  switch (reason) {
    case "production_host_fail_closed":
      return "بيئة التطوير التجريبية معطّلة على نطاق الإنتاج. أزل VITE_ENABLE_DEV_SANDBOX من بناء الإنتاج.";
    case "flag_disabled":
    default:
      return "بيئة التطوير التجريبية غير مفعّلة على هذا المضيف. استخدم staging.adalahai.com أو Vite محلياً أو VITE_ENABLE_DEV_SANDBOX=true.";
  }
}

/** sessionStorage key — marks active client-only sandbox session (no privileges). */
export const SANDBOX_SESSION_KEY = "adala-dev-sandbox-active";

function sandboxStorage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function markSandboxSessionActive(): void {
  try {
    sandboxStorage()?.setItem(SANDBOX_SESSION_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function clearSandboxSession(): void {
  try {
    sandboxStorage()?.removeItem(SANDBOX_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function isSandboxSessionActive(): boolean {
  try {
    return sandboxStorage()?.getItem(SANDBOX_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}
