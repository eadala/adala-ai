/**
 * Case cycle: live office case, text office predicates, honest relationship counts.
 * Run: node --test src/tests/caseCycleContract.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cases = readFileSync(join(root, "modules/legal-core/cases.ts"), "utf8");
const tasks = readFileSync(join(root, "case/modules/tasks.ts"), "utf8");
const comms = readFileSync(join(root, "case/modules/communications.ts"), "utf8");
const report = cases.split('router.get("/cases/:id/integration-report"')[1] ?? "";

test("case task reads compare office_id as text and require a live case", () => {
  assert.match(tasks, /office_id = \$\{officeId\}/);
  assert.doesNotMatch(tasks, /office_id = \$\{officeId\}::uuid/);
  assert.match(tasks, /deleted_at IS NULL/);
  assert.doesNotMatch(tasks, /\.catch\(\(\) => \(\{ rows: \[\] \}\)\)/);
});

test("case messages require a live office-owned case", () => {
  assert.match(comms, /deleted_at IS NULL/);
  assert.match(comms, /office_id = \$\{this\.tenantId\}/);
});

test("integration report scopes children by office and counts clients from links", () => {
  assert.match(report, /assertCaseOwned/);
  assert.match(report, /FROM events\s+WHERE case_id = \$\{caseId\} AND office_id = \$\{tenantId\}/);
  assert.match(report, /FROM audit_logs\s+WHERE resource_id = \$\{caseId\} AND office_id = \$\{tenantId\}/);
  assert.match(report, /FROM client_case_links ccl/);
  assert.doesNotMatch(report, /client_name/);
  assert.doesNotMatch(report, /integrated: true/);
  assert.doesNotMatch(report, /\.catch\(/);
});

test("linked communications assert case ownership before reading", () => {
  const linked = cases.split('router.get("/cases/:id/linked-comms"')[1]?.split("router.get")[0] ?? "";
  assert.match(linked, /assertCaseOwned/);
});

console.log("PASS caseCycleContract");
