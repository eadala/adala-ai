/**
 * MAEE-004 — case_timeline has no office_id (mig 038).
 * Isolation must be via cases.office_id EXISTS/JOIN — never phantom office_id.
 * CASE_CLOSED side-effects must use entry_type + tenant-scoped cancels.
 *
 * Run: node --test src/tests/caseTimelineContractTenant.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const timeline = readFileSync(join(root, "case/modules/timeline.ts"), "utf8");
const events = readFileSync(join(root, "case/case.events.ts"), "utf8");
const detail = readFileSync(
  join(root, "../../adala/src/pages/legal-core/case-detail.tsx"),
  "utf8",
);

test("timeline module must not query phantom office_id column", () => {
  assert.doesNotMatch(timeline, /office_id::text\s*=\s*\$\{this\.tenantId\}/);
  assert.doesNotMatch(timeline, /FROM case_timeline[\s\S]{0,200}office_id::text/);
  assert.doesNotMatch(timeline, /WHERE id = \$\{entryId\} AND office_id/);
  assert.match(timeline, /FROM cases c/);
  assert.match(timeline, /c\.office_id = \$\{this\.tenantId\}/);
});

test("timeline get/add/delete bind tenant via owned case", () => {
  assert.match(timeline, /ownedCasePredicate|EXISTS \(/);
  assert.match(timeline, /INSERT INTO case_timeline[\s\S]{0,280}WHERE/);
  assert.match(timeline, /DELETE FROM case_timeline t[\s\S]{0,200}USING cases c/);
});

test("CASE_CLOSED inserts entry_type not type, with id", () => {
  assert.match(
    events,
    /INSERT INTO case_timeline \(id, case_id, entry_type, title, description/,
  );
  assert.doesNotMatch(
    events,
    /INSERT INTO case_timeline \(case_id, type,/,
  );
});

test("CASE_CLOSED cancels hearings and events with office_id", () => {
  assert.match(
    events,
    /UPDATE case_hearings[\s\S]{0,220}AND office_id = \$\{officeId\}/,
  );
  assert.match(
    events,
    /UPDATE events[\s\S]{0,220}AND office_id = \$\{officeId\}/,
  );
  assert.match(events, /CASE_CLOSED aborted — missing office_id/);
});

test("case-detail hearing/doc mutations invalidate getGetCaseQueryKey", () => {
  assert.match(detail, /invalidateQueries\(\{ queryKey: getGetCaseQueryKey\(caseId\) \}\)/);
  assert.match(detail, /invalidateQueries\(\{ queryKey: \["hearings-calendar"\] \}\)/);
  assert.doesNotMatch(detail, /invalidateQueries\(\{ queryKey: \["case", caseId\] \}\)/);
});

test("mutation evidence: phantom office_id filter would be caught", () => {
  const mutated = timeline.replace(
    /c\.office_id = \$\{this\.tenantId\}/g,
    "1=1 /* mutated */",
  );
  assert.notEqual(mutated, timeline);
  assert.doesNotMatch(mutated, /c\.office_id = \$\{this\.tenantId\}/);
});

console.log("PASS caseTimelineContractTenant");
