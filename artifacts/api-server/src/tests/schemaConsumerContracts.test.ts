/**
 * Recurrence guard for demonstrated schema-consumer mismatches.
 * Migrations remain the DDL authority; this check only rejects SQL that
 * reads relations or columns the migrated catalog does not provide.
 *
 * Run: pnpm --filter @workspace/api-server run test:schema-consumer-contracts
 */

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = join(fileURLToPath(new URL(".", import.meta.url)), "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      if (name === "tests" || name === "node_modules") continue;
      walk(path, out);
      continue;
    }
    if (name.endsWith(".ts") || name.endsWith(".mjs") || name.endsWith(".js")) out.push(path);
  }
  return out;
}

const files = walk(SRC);
assert.ok(files.length > 20, "expected application sources");

const forbidden: { name: string; pattern: RegExp }[] = [
  { name: "offices relation", pattern: /\b(?:FROM|JOIN|INTO|UPDATE)\s+offices\b/i },
  { name: "case_sessions relation", pattern: /\b(?:FROM|JOIN|INTO|UPDATE)\s+case_sessions\b/i },
  { name: "case_documents relation", pattern: /\b(?:FROM|JOIN)\s+case_documents\b/i },
  { name: "organization_unit_id column", pattern: /\borganization_unit_id\b/ },
  { name: "cases.next_session_date column", pattern: /(?<!AS\s)next_session_date/ },
  { name: "clients.name SQL column", pattern: /(?:COALESCE\(\s*cl\.name|\bcl\.name\s+AS\b|\bc\.name\s+AS\s+client_name\b|\bclients\.name\b)/ },
  { name: "client invoice total_amount column", pattern: /\b(?:ci|i)\.total_amount\b|SUM\(\s*total_amount\s*\)[\s\S]{0,120}FROM\s+client_invoices|FROM\s+client_invoices[\s\S]{0,80}SUM\(\s*total_amount\s*\)|THEN\s+(?:inv\.)?total_amount/i },
  { name: "revenues.total_amount column", pattern: /FROM\s+revenues[\s\S]{0,80}\btotal_amount\b|\btotal_amount\b[\s\S]{0,80}FROM\s+revenues/i },
  { name: "office_page.office_name column", pattern: /\bop\.office_name\b/ },
];

const failures: string[] = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const rel = relative(SRC, file);
  for (const rule of forbidden) {
    if (rule.pattern.test(text)) failures.push(`${rel}: ${rule.name}`);
  }
}

assert.equal(failures.length, 0, `schema consumer mismatches:\n${failures.join("\n")}`);

const financial = readFileSync(join(SRC, "modules/financial/financial-completions.ts"), "utf8");
assert.match(financial, /cl\.full_name/);
assert.doesNotMatch(financial, /cl\.name/);

const twins = readFileSync(join(SRC, "modules/jlwm/digitalTwins.ts"), "utf8");
assert.match(twins, /c\.full_name AS client_name/);

const prediction = readFileSync(join(SRC, "modules/jlwm/predictionEngine.ts"), "utf8");
assert.match(prediction, /SUM\(amount\)[\s\S]{0,40}FROM revenues/);

const orgs = readFileSync(join(SRC, "modules/platform/orgStructure.ts"), "utf8");
assert.match(orgs, /firm_id = \$\{tid\}/);
assert.doesNotMatch(orgs, /organization_units[\s\S]{0,80}office_id/);
assert.doesNotMatch(orgs, /0::int as cases_count/);
assert.match(orgs, /NULL::int as cases_count/);

const portalAuth = readFileSync(join(SRC, "modules/marketplace/client-auth.ts"), "utf8");
assert.match(portalAuth, /SELECT office_id FROM cases/);
assert.doesNotMatch(portalAuth, /SELECT created_by FROM cases/);

const webhook = readFileSync(join(SRC, "webhookHandlers.ts"), "utf8");
assert.match(webhook, /INSERT INTO cases \(id, title, description, case_type, status, client_name, office_id, created_by, source, store_order_id\)/);
assert.doesNotMatch(webhook, /officeId \?\? 'default'/);
assert.match(webhook, /metadataOfficeId/);
assert.match(webhook, /db\.transaction/);
assert.doesNotMatch(webhook, /INSERT INTO client_case_links/);
assert.doesNotMatch(webhook, /LOWER\(email\)/);
assert.doesNotMatch(webhook, /INSERT INTO client_accounts/);
assert.match(webhook, /shared_documents, office_id, created_at/);
assert.doesNotMatch(webhook, /INSERT INTO case_timeline[\s\S]{0,400}\.catch\(\(\) => \{\}\)/);

const marketplace = readFileSync(join(SRC, "modules/marketplace/marketplace.ts"), "utf8");
assert.doesNotMatch(marketplace, /INSERT INTO cases \([^)]*\bnotes\b/);
assert.match(marketplace, /INSERT INTO cases \(id, title, case_type, client_name, status, description, office_id/);
assert.match(marketplace, /db\.transaction/);
assert.match(marketplace, /seller_id = \$\{userId\}/);
assert.match(marketplace, /buyer_id = \$\{userId\}/);
assert.match(marketplace, /buyer_id, buyer_name/);
assert.doesNotMatch(marketplace, /INSERT INTO client_case_links/);
assert.doesNotMatch(marketplace, /LOWER\(email\)/);
assert.doesNotMatch(marketplace, /LIMIT 2/);
assert.doesNotMatch(marketplace, /catch \{ return \[\]; \}/);

const caseTasks = readFileSync(join(SRC, "case/modules/tasks.ts"), "utf8");
assert.match(caseTasks, /office_id = \$\{officeId\}/);
assert.doesNotMatch(caseTasks, /office_id = \$\{officeId\}::uuid/);
assert.doesNotMatch(caseTasks, /\.catch\(\(\) => \(\{ rows: \[\] \}\)\)/);

const officeTasks = readFileSync(join(SRC, "modules/operations/tasks.ts"), "utf8");
assert.match(officeTasks, /office_id = \$\{officeId\}/);
assert.doesNotMatch(officeTasks, /office_id = \$\{officeId\}::uuid/);

const aiAssistant = readFileSync(join(SRC, "modules/ai/ai-assistant.ts"), "utf8");
assert.doesNotMatch(aiAssistant, /office_id = \$\{tenantId\}::uuid/);
assert.match(aiAssistant, /deleted_at IS NULL/);

const aiChat = readFileSync(join(SRC, "modules/ai/aiChat.ts"), "utf8");
assert.doesNotMatch(aiChat, /office_id = \$\{tenantId\}::uuid/);

const casesRouter = readFileSync(join(SRC, "modules/legal-core/cases.ts"), "utf8");
assert.match(casesRouter, /c\.deleted_at IS NULL/);
assert.match(casesRouter, /FROM client_case_links ccl/);
assert.doesNotMatch(casesRouter, /catch\(\(\) => \(\{ rows: \[\{ cnt: 0 \}\] \}\)\)/);
assert.doesNotMatch(casesRouter, /catch\(\(\) => \(\{ rows: \[\{ n: 0 \}\] \}\)\)/);
assert.doesNotMatch(casesRouter, /integrated: true/);
assert.match(casesRouter, /WHERE case_id = \$\{caseId\} AND office_id = \$\{tenantId\}/);

const imports = readFileSync(join(SRC, "modules/platform/importData.ts"), "utf8");
assert.doesNotMatch(imports, /'default'/);
assert.doesNotMatch(imports, /INSERT INTO cases \(title, case_number, type, status, court/);
assert.doesNotMatch(imports, /INSERT INTO clients \(full_name, email, phone, type, city/);
assert.match(imports, /INSERT INTO clients \(full_name, email, phone, type, status, office_id\)/);
assert.match(imports, /INSERT INTO cases \(id, title, case_number, case_type, status, court_name, description, office_id\)/);
assert.match(imports, /\$\{tenantId\}/);

console.log("schemaConsumerContracts: migrated consumer contracts hold");
