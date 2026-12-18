/**
 * ME-003 — negative security / tenant isolation contracts (static + pure).
 * Complements Gate 8; does not claim live RLS without DATABASE_URL.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAutopilotOfficeId } from "../agents/autopilotTaskCreation.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const indexTs = readFileSync(join(root, "index.ts"), "utf8");
const autopilotTs = readFileSync(join(root, "agents/caseAutopilot.ts"), "utf8");
const financeTs = readFileSync(join(root, "modules/financial/finance-center.ts"), "utf8");
const aiTs = readFileSync(join(root, "modules/ai/ai-engine.ts"), "utf8");
const casesTs = readFileSync(join(root, "modules/legal-core/cases.ts"), "utf8");

test("production synthetic JLWM seed has no allow override", () => {
  assert.doesNotMatch(indexTs, /JLWM_DEMO_ALLOW_PROD/);
  assert.match(indexTs, /prohibited in production/);
});

test("autopilot route refuses missing auth/tenant middleware", () => {
  assert.match(casesTs, /\/cases\/:id\/autopilot", requireAuthWithTenant/);
});

test("autopilot rejects non-UUID tenant ids for task office resolution", () => {
  assert.equal(resolveAutopilotOfficeId(null), null);
  assert.equal(resolveAutopilotOfficeId(""), null);
  assert.equal(resolveAutopilotOfficeId("default"), null);
  assert.equal(resolveAutopilotOfficeId("platform"), null);
  assert.equal(resolveAutopilotOfficeId("trial_abc"), null);
  assert.equal(resolveAutopilotOfficeId("not-a-uuid"), null);
});

test("autopilot accepts only canonical office UUID shape", () => {
  const uuid = "11111111-1111-4111-8111-111111111111";
  assert.equal(resolveAutopilotOfficeId(uuid), uuid);
});

test("cross-office case ownership fail-closed is encoded", () => {
  assert.match(autopilotTs, /Ownership invariant/);
  assert.match(autopilotTs, /office_id[\s\S]{0,120}!== String\(tenantId\)/);
});

test("collection revenue insert cannot omit office_id", () => {
  assert.match(
    financeTs,
    /INSERT INTO revenues \(office_id, title, category, amount, payment_method, date, client_id, notes\)/,
  );
  assert.match(financeTs, /if \(!tenantId\) return res\.status\(403\)/);
});

test("AI case-brief contracts aggregation is tenant scoped", () => {
  assert.match(
    aiTs,
    /FROM contracts WHERE case_id = \$\{id\}::uuid AND office_id = \$\{tenantId\}/,
  );
  assert.match(aiTs, /if \(!tenantId\) return res\.status\(403\)/);
});
