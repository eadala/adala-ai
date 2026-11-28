/**
 * Resolve Clerk publishable key for the SPA — fail closed, never invent host keys.
 *
 * Evidence (staging blank SignIn) — reproduced with @clerk/shared publishableKeyFromHost:
 *   publishableKeyFromHost("staging.adalahai.com", undefined)
 *     → Frontend API `clerk.staging.adalahai.com` (production-type invented key)
 *   publishableKeyFromHost("staging.adalahai.com", pk_live_…)
 *     → same invented FAPI (live keys remapped to clerk.<hostname>)
 *   Development pk_test_ is the only form that keeps the real Clerk FAPI.
 *
 * Combined with root Dockerfile previously omitting VITE_CLERK_* build ARGs, staging
 * builds often ship with a missing env key → invented FAPI → layout renders, form blank.
 *
 * Contract: use the Vite-embedded publishable key as-is. Never call
 * publishableKeyFromHost. Staging hosts must use pk_test_.
 */

export const STAGING_CLERK_HOSTS = new Set(["staging.adalahai.com"]);

export type ClerkKeyFailureReason =
  | "missing_vite_clerk_publishable_key"
  | "invalid_vite_clerk_publishable_key"
  | "staging_requires_development_key";

export type ClerkKeyResolution =
  | { ok: true; key: string; source: "env" }
  | { ok: false; reason: ClerkKeyFailureReason };

const PUBLISHABLE_KEY_RE = /^pk_(test|live)_[A-Za-z0-9_-]+$/;

export function isPublishableKeyShape(value: string): boolean {
  return PUBLISHABLE_KEY_RE.test(value);
}

export function isDevelopmentPublishableKey(value: string): boolean {
  return value.startsWith("pk_test_");
}

export function resolveClerkPublishableKey(
  hostname: string,
  envKey: string | undefined | null,
): ClerkKeyResolution {
  const host = String(hostname || "")
    .toLowerCase()
    .replace(/:\d+$/, "");
  const raw = typeof envKey === "string" ? envKey.trim() : "";

  if (!raw) {
    return { ok: false, reason: "missing_vite_clerk_publishable_key" };
  }
  if (!isPublishableKeyShape(raw)) {
    return { ok: false, reason: "invalid_vite_clerk_publishable_key" };
  }

  if (STAGING_CLERK_HOSTS.has(host) && !isDevelopmentPublishableKey(raw)) {
    return { ok: false, reason: "staging_requires_development_key" };
  }

  return { ok: true, key: raw, source: "env" };
}

/** Sanitized operator-facing message (never includes key material). */
export function clerkKeyFailureMessage(reason: ClerkKeyFailureReason): string {
  switch (reason) {
    case "missing_vite_clerk_publishable_key":
      return "مفتاح Clerk غير مضمّن في بناء الواجهة. أعد بناء صورة Docker مع Build Arg: VITE_CLERK_PUBLISHABLE_KEY (pk_test_ لـ staging).";
    case "invalid_vite_clerk_publishable_key":
      return "مفتاح Clerk العام غير صالح في البناء. تحقق من قيمة Build Arg دون لصق الأسرار في الدردشة.";
    case "staging_requires_development_key":
      return "بيئة Staging تتطلب مفتاح Clerk للتطوير (pk_test_). لا تستخدم pk_live_ على staging.adalahai.com.";
    default:
      return "تعذّر تهيئة المصادقة.";
  }
}
