/**
 * Clerk publishable key resolution — staging blank SignIn regression.
 * Run: pnpm --filter @workspace/adala run test:clerk-key
 *
 * Evidence block documents the @clerk/shared host-invention behavior that
 * caused blank SignIn when VITE_CLERK_PUBLISHABLE_KEY was missing at Vite build.
 * We do not call publishableKeyFromHost in product code; this test locks that.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  clerkKeyFailureMessage,
  resolveClerkPublishableKey,
} from "../lib/clerkPublishableKey";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const require = createRequire(join(HERE, "../../package.json"));

const pkTest =
  "pk_test_" + Buffer.from("clerk.adalahai.com$").toString("base64url");
const pkLive =
  "pk_live_" + Buffer.from("clerk.adalahai.com$").toString("base64url");

console.log("\n═══ evidence: Clerk host derivation invents staging FAPI ═══");
{
  // Resolve nested dependency used by @clerk/react (not a direct package dep).
  const clerkReactPkg = dirname(require.resolve("@clerk/react/package.json"));
  const sharedRequire = createRequire(join(clerkReactPkg, "package.json"));
  const { publishableKeyFromHost, parsePublishableKey } = sharedRequire(
    "@clerk/shared/keys",
  ) as {
    publishableKeyFromHost: (host: string, key?: string) => string;
    parsePublishableKey: (key: string) => { frontendApi?: string; instanceType?: string } | null;
  };

  const invented = publishableKeyFromHost(
    "staging.adalahai.com",
    undefined as unknown as string,
  );
  const parsed = parsePublishableKey(invented);
  assert.equal(parsed?.frontendApi, "clerk.staging.adalahai.com");
  assert.equal(parsed?.instanceType, "production");

  const remapped = publishableKeyFromHost("staging.adalahai.com", pkLive);
  assert.equal(parsePublishableKey(remapped)?.frontendApi, "clerk.staging.adalahai.com");

  console.log("  ✅ missing/live env key → clerk.staging.adalahai.com (blank SignIn class)");
}

console.log("\n═══ resolveClerkPublishableKey fail-closed ═══");
{
  const missing = resolveClerkPublishableKey("staging.adalahai.com", undefined);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.reason, "missing_vite_clerk_publishable_key");

  const empty = resolveClerkPublishableKey("staging.adalahai.com", "  ");
  assert.equal(empty.ok, false);

  const junk = resolveClerkPublishableKey("staging.adalahai.com", "not-a-key");
  assert.equal(junk.ok, false);
  if (!junk.ok) assert.equal(junk.reason, "invalid_vite_clerk_publishable_key");

  const liveOnStaging = resolveClerkPublishableKey("staging.adalahai.com", pkLive);
  assert.equal(liveOnStaging.ok, false);
  if (!liveOnStaging.ok) assert.equal(liveOnStaging.reason, "staging_requires_development_key");

  const ok = resolveClerkPublishableKey("staging.adalahai.com", pkTest);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.key, pkTest);
    assert.equal(ok.source, "env");
  }

  const prod = resolveClerkPublishableKey("adalahai.com", pkLive);
  assert.equal(prod.ok, true);
  if (prod.ok) assert.equal(prod.key, pkLive);
  console.log("  ✅ staging requires pk_test; missing/invalid fail closed; prod live OK");
}

console.log("\n═══ Dockerfile must declare VITE_CLERK build args ═══");
{
  const df = readFileSync(join(ROOT, "Dockerfile"), "utf8");
  assert.match(df, /ARG VITE_CLERK_PUBLISHABLE_KEY/);
  assert.match(df, /ENV VITE_CLERK_PUBLISHABLE_KEY=/);
  assert.match(df, /test -n "\$VITE_CLERK_PUBLISHABLE_KEY"/);
  const argIdx = df.indexOf("ARG VITE_CLERK_PUBLISHABLE_KEY");
  const buildIdx = df.indexOf("pnpm --filter @workspace/adala build");
  assert.ok(argIdx > 0 && buildIdx > argIdx, "ARG must precede frontend build");
  console.log("  ✅ root Dockerfile injects + requires publishable key before Vite build");
}

console.log("\n═══ App wiring: fail-closed auth UI (no host invention) ═══");
{
  const app = readFileSync(join(HERE, "../App.tsx"), "utf8");
  const lib = readFileSync(join(HERE, "../lib/clerkPublishableKey.ts"), "utf8");
  assert.match(app, /resolveClerkPublishableKey/);
  assert.match(app, /clerk-auth-config-error/);
  assert.match(app, /ClerkSignInMount/);
  assert.match(app, /ClerkSignUpMount/);
  assert.doesNotMatch(app, /publishableKeyFromHost/);
  assert.doesNotMatch(lib, /from ["']@clerk\//);
  // Executable path must not call host invention (comments may document the RCA).
  const libWithoutBlockComments = lib.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(libWithoutBlockComments, /publishableKeyFromHost\s*\(/);
  assert.match(clerkKeyFailureMessage("missing_vite_clerk_publishable_key"), /VITE_CLERK/);
  console.log("  ✅ App uses fail-closed resolver; no publishableKeyFromHost in product path");
}

console.log("\n✅ clerkPublishableKey tests passed\n");
