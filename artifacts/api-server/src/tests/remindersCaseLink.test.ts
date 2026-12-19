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
const route = readFileSync(join(SRC, "modules/legal-core/reminders.ts"), "utf8");
const page = readFileSync(
  join(SRC, "..", "..", "adala/src/pages/legal-core/reminders.tsx"),
  "utf8",
);
const pkg = readFileSync(join(SRC, "..", "package.json"), "utf8");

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
assert.match(route, /requireAuthWithTenant/);

assert.doesNotMatch(page, /parseInt\(form\.caseId\)/);
assert.match(page, /caseId: form\.caseId \? String\(form\.caseId\) : null/);
assert.match(page, /\/api\/cases\?limit=100/);
assert.match(page, /reminders-cases/);

assert.match(pkg, /test:reminders-case-link/);
assert.match(pkg, /remindersCaseLink\.test\.ts/);

console.log("  ✅ reminders list join, tenant case ownership, and UI case id are TEXT");
console.log("✅ remindersCaseLink: all checks passed\n");
