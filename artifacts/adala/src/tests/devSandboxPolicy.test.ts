/**
 * Dev sandbox policy + API guard — auth-independent development continuity.
 * Run: pnpm --filter @workspace/adala run test:dev-sandbox
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  resolveDevSandboxAccess,
  isProductionApexHost,
  sandboxDenialMessage,
  markSandboxSessionActive,
  readSandboxState,
  clearSandboxSession,
  isSandboxSessionActive,
  sandboxWorkspacePath,
  SANDBOX_STATE_KEY,
  SANDBOX_SESSION_KEY,
} from "../lib/devSandboxPolicy";
import { isPublicSandboxApiPath } from "../lib/sandboxApiGuard";

const HERE = dirname(fileURLToPath(import.meta.url));

function installMemoryStorage() {
  const ls = new Map<string, string>();
  const ss = new Map<string, string>();
  const make = (m: Map<string, string>) => ({
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
  });
  (globalThis as any).window = {
    localStorage: make(ls),
    sessionStorage: make(ss),
  };
  return { ls, ss };
}

console.log("\n═══ production apex fail-closed ═══");
{
  assert.equal(isProductionApexHost("adalahai.com"), true);
  assert.equal(isProductionApexHost("www.adalahai.com"), true);
  assert.equal(isProductionApexHost("staging.adalahai.com"), false);
  assert.equal(isProductionApexHost("localhost"), false);

  const denied = resolveDevSandboxAccess({
    hostname: "adalahai.com",
    viteDev: false,
    enableFlag: "true",
  });
  assert.equal(denied.allowed, false);
  if (!denied.allowed) assert.equal(denied.reason, "production_host_fail_closed");
  assert.match(sandboxDenialMessage("production_host_fail_closed"), /الإنتاج/);

  const prodOff = resolveDevSandboxAccess({
    hostname: "www.adalahai.com",
    viteDev: true,
    enableFlag: false,
  });
  // Even viteDev on production host should not open sandbox entry.
  // Policy: production apex always denied (flag_disabled when flag off).
  assert.equal(prodOff.allowed, false);
  console.log("  ✅ production apex refuses sandbox even if flag/dev set incorrectly");
}

console.log("\n═══ staging / local allow ═══");
{
  const local = resolveDevSandboxAccess({
    hostname: "localhost",
    viteDev: true,
    enableFlag: false,
  });
  assert.equal(local.allowed, true);
  if (local.allowed) assert.equal(local.source, "vite_dev");

  const staging = resolveDevSandboxAccess({
    hostname: "staging.adalahai.com",
    viteDev: false,
    enableFlag: "true",
  });
  assert.equal(staging.allowed, true);

  const stagingHostOnly = resolveDevSandboxAccess({
    hostname: "staging.adalahai.com",
    viteDev: false,
    enableFlag: undefined,
  });
  assert.equal(stagingHostOnly.allowed, true);
  if (stagingHostOnly.allowed) assert.equal(stagingHostOnly.source, "staging_host");
  console.log("  ✅ local DEV and staging.adalahai.com allowed without Clerk flag");
}

console.log("\n═══ public API allowlist (sandbox guard) ═══");
{
  assert.equal(isPublicSandboxApiPath("/api/platform/modules"), true);
  assert.equal(isPublicSandboxApiPath("/api/demo/credentials"), true);
  assert.equal(isPublicSandboxApiPath("/api/health"), true);
  assert.equal(isPublicSandboxApiPath("/api/cases"), false);
  assert.equal(isPublicSandboxApiPath("/api/jlwm/simulate/case/1"), false);
  assert.equal(isPublicSandboxApiPath("/api/offices/my"), false);
  console.log("  ✅ protected APIs not on sandbox public allowlist");
}

console.log("\n═══ App wiring: demos reachable without Clerk ═══");
{
  const app = readFileSync(join(HERE, "../App.tsx"), "utf8");
  // Outer Switch (before AppRoutes catch-all) must register sandbox/demo routes.
  assert.match(app, /path="\/sandbox"/);
  assert.match(app, /path="\/demo-login"/);
  assert.match(app, /path="\/live-demo"/);
  // Fail-closed Clerk branch must still expose demos.
  const failClosedIdx = app.indexOf("if (!clerkKeyResolution.ok || !clerkPubKey)");
  assert.ok(failClosedIdx > 0);
  const failClosedSlice = app.slice(failClosedIdx, failClosedIdx + 1800);
  assert.match(failClosedSlice, /\/demo-login/);
  assert.match(failClosedSlice, /\/live-demo/);
  assert.match(failClosedSlice, /\/sandbox/);
  assert.match(failClosedSlice, /AuthConfigError/);
  console.log("  ✅ App lifts demo/sandbox outside Clerk fail-closed dead-end");
}

console.log("\n═══ live-demo installs API guard + exit ═══");
{
  const live = readFileSync(join(HERE, "../pages/live-demo.tsx"), "utf8");
  assert.match(live, /installSandboxApiGuard/);
  assert.match(live, /markSandboxSessionActive/);
  assert.match(live, /clearSandboxSession/);
  assert.match(live, /live-demo-sandbox-exit/);
  assert.match(live, /live-demo-sandbox-badge/);
  assert.doesNotMatch(live, /authFetch/);
  assert.doesNotMatch(live, /مدخل Sandbox/);
  console.log("  ✅ live-demo is client-only + compact indicator + exit clears state");
}

console.log("\n═══ /sandbox seamless entry (no welcome loop) ═══");
{
  const sandboxPage = readFileSync(join(HERE, "../pages/dev-sandbox.tsx"), "utf8");
  assert.match(sandboxPage, /sandboxWorkspacePath/);
  assert.match(sandboxPage, /replace:\s*true/);
  assert.match(sandboxPage, /dev-sandbox-redirecting/);
  assert.doesNotMatch(sandboxPage, /demo-login\?sandbox=1/);
  assert.doesNotMatch(sandboxPage, /اشترك الآن|ابدأ الآن|دخول البيئة/);
  console.log("  ✅ /sandbox redirects straight to live-demo workspace");
}

console.log("\n═══ localStorage persistence (non-auth) ═══");
{
  const { ls, ss } = installMemoryStorage();
  clearSandboxSession();
  assert.equal(isSandboxSessionActive(), false);

  const state = markSandboxSessionActive({
    office: "south",
    userIdx: 1,
    page: "cases",
  });
  assert.equal(state.office, "south");
  assert.equal(state.userIdx, 1);
  assert.equal(state.page, "cases");
  assert.equal(isSandboxSessionActive(), true);
  assert.ok(ls.has(SANDBOX_STATE_KEY));
  assert.equal(ss.has(SANDBOX_SESSION_KEY), false);

  const again = readSandboxState();
  assert.deepEqual(again, state);

  const path = sandboxWorkspacePath("", again);
  assert.equal(path, "/live-demo?office=south&user=1");

  clearSandboxSession();
  assert.equal(isSandboxSessionActive(), false);
  assert.equal(ls.has(SANDBOX_STATE_KEY), false);

  // Legacy sessionStorage migrates once.
  ss.set(SANDBOX_SESSION_KEY, "1");
  const migrated = readSandboxState();
  assert.equal(migrated?.active, true);
  assert.equal(migrated?.office, "north");
  assert.equal(ss.has(SANDBOX_SESSION_KEY), false);
  assert.ok(ls.has(SANDBOX_STATE_KEY));

  clearSandboxSession();
  delete (globalThis as any).window;
  console.log("  ✅ sandbox prefs persist in localStorage and clear on exit");
}

console.log("\n✅ devSandboxPolicy tests passed\n");
