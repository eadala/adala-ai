import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "agents/caseAutopilot.ts"), "utf8");
const route = readFileSync(join(root, "modules/legal-core/cases.ts"), "utf8");

test("autopilot events query is tenant-scoped", () => {
  assert.match(
    src,
    /FROM events WHERE case_id = \$\{caseId\} AND office_id = \$\{tenantId\}/,
  );
});

test("autopilot fails closed when case office_id mismatches tenant", () => {
  assert.match(src, /office_id[\s\S]{0,80}!== String\(tenantId\)/);
  assert.match(src, /Ownership invariant/);
});

test("autopilot HTTP route requires auth with tenant", () => {
  assert.match(route, /router\.post\("\/cases\/:id\/autopilot", requireAuthWithTenant/);
  assert.match(route, /getTenant\(req\)/);
});
