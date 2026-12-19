/**
 * Reminders must list office rows and link cases.id (TEXT), not INTEGER.
 * Run: pnpm --filter @workspace/api-server run test:reminders-case-link
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..");
const ROOT = join(SRC, "..", "..", "..");
const route = readFileSync(join(SRC, "modules/legal-core/reminders.ts"), "utf8");
const page = readFileSync(
  join(SRC, "..", "..", "adala/src/pages/legal-core/reminders.tsx"),
  "utf8",
);
const pkg = readFileSync(join(SRC, "..", "package.json"), "utf8");
const mig = readFileSync(
  join(ROOT, "artifacts/api-server/migrations/062_reminders_case_id_text.sql"),
  "utf8",
);
const schema = readFileSync(join(ROOT, "lib/db/src/schema/reminders.ts"), "utf8");

console.log("\n═══ reminders case link ═══");

assert.doesNotMatch(route, /case_id\s+INTEGER/);
assert.match(route, /case_id\s+TEXT/);
assert.match(route, /ALTER COLUMN case_id TYPE TEXT/);
assert.match(route, /c\.id = r\.case_id/);
assert.match(route, /c\.office_id = r\.office_id/);
assert.match(route, /AND office_id = \$\{tenantId\}/);
assert.match(route, /deleted_at IS NULL/);
assert.match(route, /القضية غير موجودة/);
assert.doesNotMatch(route, /catch \{ return \[\]; \}/);
assert.doesNotMatch(route, /error: e\.message/);
assert.match(route, /تعذر تحميل التذكيرات الآن/);
assert.match(route, /requireAuthWithTenant/);

assert.match(mig, /case_id\s+TEXT/);
assert.match(mig, /ALTER COLUMN case_id TYPE TEXT/);
assert.match(mig, /case_id::text/);
assert.match(mig, /orphan_or_cross_office_case_id_rows/);
assert.match(mig, /ENABLE ROW LEVEL SECURITY/);
assert.match(mig, /FORCE ROW LEVEL SECURITY/);
assert.match(mig, /zta_tenant_isolation_reminders/);
assert.match(route, /ENABLE ROW LEVEL SECURITY/);
assert.match(route, /FORCE ROW LEVEL SECURITY/);
assert.match(route, /zta_tenant_isolation_reminders/);
assert.doesNotMatch(mig, /DELETE FROM reminders/);
assert.match(schema, /caseId:\s+text\("case_id"\)/);

assert.doesNotMatch(page, /parseInt\(form\.caseId\)/);
assert.match(page, /caseId: form\.caseId \? String\(form\.caseId\) : null/);
assert.match(page, /\/api\/cases\?limit=100/);
assert.match(page, /\/cases\/\$\{encodeURIComponent/);

assert.match(pkg, /test:reminders-case-link/);
assert.match(pkg, /remindersCaseLink\.test\.ts/);

console.log("  ✅ reminders list join, tenant case ownership, and UI case id are TEXT");
console.log("✅ remindersCaseLink: all checks passed\n");
