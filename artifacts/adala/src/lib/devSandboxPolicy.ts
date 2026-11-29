/**
 * Dev sandbox policy — environment-scoped, production fail-closed.
 *
 * Marketing demos (`/demo`, `/demo-login`, `/live-demo`) are Clerk-independent.
 * `/sandbox` is the seamless entry into the synthetic workspace.
 *
 * Persistence uses localStorage (non-sensitive simulation prefs only).
 * Sandbox state is NEVER real authentication or authorization.
 */

export const PRODUCTION_APEX_HOSTS = new Set([
  "adalahai.com",
  "www.adalahai.com",
]);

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

export type SandboxOfficeId = "north" | "south";

/** Non-sensitive client-only simulation prefs (never tokens/secrets). */
export type SandboxPersistedState = {
  active: true;
  office: SandboxOfficeId;
  userIdx: number;
  /** In-app page id inside live-demo (client-side nav). */
  page?: string;
};

export const SANDBOX_STATE_KEY = "adala-dev-sandbox-v1";
/** @deprecated legacy session flag — cleared on exit / migrate. */
export const SANDBOX_SESSION_KEY = "adala-dev-sandbox-active";

export function normalizeHostname(hostname: string): string {
  return String(hostname || "")
    .toLowerCase()
    .replace(/:\d+$/, "")
    .trim();
}

export function isProductionApexHost(hostname: string): boolean {
  return PRODUCTION_APEX_HOSTS.has(normalizeHostname(hostname));
}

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

function ls(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function ss(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isOfficeId(v: unknown): v is SandboxOfficeId {
  return v === "north" || v === "south";
}

export function readSandboxState(): SandboxPersistedState | null {
  try {
    const raw = ls()?.getItem(SANDBOX_STATE_KEY);
    if (!raw) {
      // Migrate legacy session flag → active with defaults.
      if (ss()?.getItem(SANDBOX_SESSION_KEY) === "1") {
        const migrated: SandboxPersistedState = {
          active: true,
          office: "north",
          userIdx: 0,
        };
        writeSandboxState(migrated);
        ss()?.removeItem(SANDBOX_SESSION_KEY);
        return migrated;
      }
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<SandboxPersistedState>;
    if (parsed?.active !== true || !isOfficeId(parsed.office)) return null;
    const userIdx =
      typeof parsed.userIdx === "number" && parsed.userIdx >= 0
        ? Math.floor(parsed.userIdx)
        : 0;
    return {
      active: true,
      office: parsed.office,
      userIdx,
      page: typeof parsed.page === "string" ? parsed.page : undefined,
    };
  } catch {
    return null;
  }
}

export function writeSandboxState(state: SandboxPersistedState): void {
  try {
    ls()?.setItem(SANDBOX_STATE_KEY, JSON.stringify(state));
    ss()?.removeItem(SANDBOX_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/** Activate / update sandbox prefs (non-sensitive). */
export function markSandboxSessionActive(partial?: {
  office?: SandboxOfficeId;
  userIdx?: number;
  page?: string;
}): SandboxPersistedState {
  const prev = readSandboxState();
  const next: SandboxPersistedState = {
    active: true,
    office: partial?.office ?? prev?.office ?? "north",
    userIdx: partial?.userIdx ?? prev?.userIdx ?? 0,
    page: partial?.page ?? prev?.page ?? "dashboard",
  };
  writeSandboxState(next);
  return next;
}

export function clearSandboxSession(): void {
  try {
    ls()?.removeItem(SANDBOX_STATE_KEY);
    ss()?.removeItem(SANDBOX_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function isSandboxSessionActive(): boolean {
  return readSandboxState()?.active === true;
}

/** Path to the synthetic workspace dashboard (no welcome screen). */
export function sandboxWorkspacePath(
  basePath: string,
  state?: SandboxPersistedState | null,
): string {
  const s = state ?? readSandboxState() ?? markSandboxSessionActive();
  const base = basePath.replace(/\/$/, "");
  return `${base}/live-demo?office=${encodeURIComponent(s.office)}&user=${s.userIdx}`;
}
