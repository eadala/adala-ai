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
} from "../lib/devSandboxPolicy";
import { isPublicSandboxApiPath } from "../lib/sandboxApiGuard";

const HERE = dirname(fileURLToPath(import.meta.url));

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

console.log("\n═══ live-demo installs API guard ═══");
{
  const live = readFileSync(join(HERE, "../pages/live-demo.tsx"), "utf8");
  assert.match(live, /installSandboxApiGuard/);
  assert.match(live, /markSandboxSessionActive/);
  assert.doesNotMatch(live, /authFetch/);
  console.log("  ✅ live-demo is client-only + installs sandbox API guard");
}

console.log("\n✅ devSandboxPolicy tests passed\n");
