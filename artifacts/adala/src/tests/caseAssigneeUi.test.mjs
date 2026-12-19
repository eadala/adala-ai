/**
 * MAEE-004 — case assignee UI wires create + detail to assignedTo.
 * Run: node --test src/tests/caseAssigneeUi.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const casesPage = readFileSync(join(root, "pages/legal-core/cases.tsx"), "utf8");
const detail = readFileSync(join(root, "pages/legal-core/case-detail.tsx"), "utf8");

test("cases create dialog loads office members and sends assignedTo", () => {
  assert.match(casesPage, /\/api\/rbac\/members/);
  assert.match(casesPage, /office-members-for-cases/);
  assert.match(casesPage, /assignedTo: form\.assignedTo/);
  assert.match(casesPage, /المحامي المسؤول/);
});

test("case detail InfoCard can PATCH assignedTo", () => {
  assert.match(detail, /function InfoCard\(\{ c, caseId \}/);
  assert.match(detail, /data: \{ assignedTo \}/);
  assert.match(detail, /\/api\/rbac\/members/);
  assert.doesNotMatch(detail, /assignedTo: assignedTo \|\| null/);
});

test("cases list resolves assignee user ids to member names", () => {
  assert.match(casesPage, /function assigneeLabel/);
  assert.match(casesPage, /assigneeLabel\(c\.assignedTo, officeMembers\)/);
});

console.log("PASS caseAssigneeUi");
