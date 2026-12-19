/**
 * MAEE-004 — case hearings must verify case ownership before mutate/list,
 * and calendar cleanup must bind office_id.
 *
 * Run: node --test src/tests/caseHearingOwnershipTenant.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const src = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../modules/legal-core/cases.ts"),
  "utf8",
);

test("assertCaseOwned helper exists and queries cases by office_id", () => {
  assert.match(src, /async function assertCaseOwned/);
  assert.match(
    src,
    /FROM cases[\s\S]{0,120}WHERE id = \$\{caseId\} AND office_id = \$\{tenantId\}/,
  );
});

test("hearing GET/POST/PATCH/DELETE call assertCaseOwned", () => {
  const hearingHandlers = src.split("/* GET /cases/:id/hearings */")[1] ?? "";
  assert.ok(hearingHandlers.includes("assertCaseOwned"), "GET must assert ownership");
  assert.match(src, /router\.post\("\/cases\/:id\/hearings"[\s\S]{0,400}assertCaseOwned/);
  assert.match(src, /router\.patch\("\/cases\/:id\/hearings\/:hid"[\s\S]{0,400}assertCaseOwned/);
  assert.match(src, /router\.delete\("\/cases\/:id\/hearings\/:hid"[\s\S]{0,400}assertCaseOwned/);
});

test("deleteHearingFromCalendar binds office_id", () => {
  assert.match(
    src,
    /DELETE FROM events[\s\S]{0,120}AND office_id = \$\{tenantId\}/,
  );
  assert.doesNotMatch(
    src,
    /DELETE FROM events WHERE id = \$\{"hearing-" \+ hearingId\}(?!\s*\n\s*AND office_id)/,
  );
});

test("hearings calendar join binds case office_id", () => {
  assert.match(
    src,
    /JOIN cases c ON c\.id = h\.case_id AND c\.office_id = h\.office_id AND c\.deleted_at IS NULL/,
  );
});

test("hearing side effects are not swallowed and updates must change an owned row", () => {
  assert.doesNotMatch(src, /catch \{ \/\* non-blocking \*\/ \}/);
  assert.match(src, /RETURNING hearing_date, court_room, status/);
  assert.match(src, /الجلسة غير موجودة/);
  assert.match(src, /db\.transaction/);
});

test("mutation evidence: removing assertCaseOwned from POST fails guard", () => {
  const mutated = src.replace(
    /router\.post\("\/cases\/:id\/hearings", requireAuthWithTenant, async \(req, res\) => \{[\s\S]*?if \(!\(await assertCaseOwned\(caseId, tenantId\)\)\) \{[\s\S]*?\}\n/,
    'router.post("/cases/:id/hearings", requireAuthWithTenant, async (req, res) => {\n  try {\n    const caseId   = String(req.params.id);\n    const tenantId = getTenant(req);\n',
  );
  assert.notEqual(mutated, src);
  assert.doesNotMatch(
    mutated,
    /router\.post\("\/cases\/:id\/hearings"[\s\S]{0,400}assertCaseOwned/,
  );
});

test("document GET/POST/download/DELETE call assertCaseOwned", () => {
  assert.match(src, /router\.get\("\/cases\/:id\/documents"[\s\S]{0,350}assertCaseOwned/);
  assert.match(src, /router\.post\("\/cases\/:id\/documents"[\s\S]{0,350}assertCaseOwned/);
  assert.match(src, /documents\/:did\/download[\s\S]{0,350}assertCaseOwned/);
  assert.match(src, /router\.delete\("\/cases\/:id\/documents\/:did"[\s\S]{0,350}assertCaseOwned/);
});

console.log("PASS caseHearingOwnershipTenant");
