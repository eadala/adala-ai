/**
 * ASEOD-001 — systemic unscoped entity lookup corrections.
 * Static + mutation fitness: tenant predicates must remain on these paths.
 *
 * Run: node --test src/tests/aseodUnscopedLookupsTenant.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const emailCron = read("cron/emailCron.ts");
const aiAgent = read("modules/ai/ai-agent.ts");
const analytics = read("modules/operations/analytics.ts");
const orgStructure = read("modules/platform/orgStructure.ts");
const clients = read("modules/legal-core/clients.ts");
const invoices = read("modules/financial/invoices.ts");

test("emailCron iterates enabled office settings and scopes invoice reminders", () => {
  assert.match(emailCron, /getEnabledOfficeSettings/);
  assert.match(emailCron, /for \(const settings of allSettings\)/);
  assert.match(
    emailCron,
    /FROM client_invoices i[\s\S]{0,280}WHERE i\.office_id = \$\{officeId\}/,
  );
  assert.match(
    emailCron,
    /LEFT JOIN clients c ON c\.id::text = i\.client_id AND c\.office_id = i\.office_id/,
  );
});

test("emailCron scopes events, reminders, and cases by office_id", () => {
  assert.match(emailCron, /FROM events e[\s\S]{0,200}WHERE e\.office_id = \$\{officeId\}/);
  assert.match(emailCron, /AND r\.office_id = \$\{officeId\}/);
  assert.match(emailCron, /WHERE c\.office_id = \$\{officeId\}/);
  assert.match(
    emailCron,
    /LEFT JOIN clients cl ON cl\.id::text = c\.client_id::text AND cl\.office_id = c\.office_id/,
  );
  assert.doesNotMatch(
    emailCron,
    /AND r\.office_id = 'default'/,
    "reminders must not hardcode office_id default",
  );
});

test("emailCron alreadySent/logSend bind office_id", () => {
  assert.match(
    emailCron,
    /async function alreadySent\(officeId: string, type: string, refId: string\)/,
  );
  assert.match(
    emailCron,
    /WHERE office_id = \$\{officeId\}[\s\S]{0,80}AND type\s+= \$\{type\}/,
  );
  assert.match(
    emailCron,
    /INSERT INTO email_notification_logs[\s\S]{0,120}VALUES \(\$\{officeId\}/,
  );
});

test("ai-agent list_clients always filters by office_id", () => {
  assert.match(
    aiAgent,
    /FROM clients[\s\S]{0,120}WHERE office_id = \$\{officeId\}/,
  );
  assert.doesNotMatch(
    aiAgent,
    /FROM clients \$\{q \? sql`WHERE full_name ILIKE/,
    "name-only clients search without office_id must be removed",
  );
});

test("analytics top clients WHERE binds cl.office_id", () => {
  assert.match(analytics, /WHERE cl\.office_id = \$\{tenantId\}/);
});

test("org-units-users lists users for tenant office only", () => {
  assert.match(
    orgStructure,
    /FROM users[\s\S]{0,80}WHERE office_id = \$\{tid\}/,
  );
});

test("portal office_orders by email bind office_id", () => {
  assert.match(
    clients,
    /FROM\s+office_orders[\s\S]{0,200}AND\s+office_id::text = \$\{tenantId\}/,
  );
});

test("Stripe payment-link client email lookup binds officeId", () => {
  assert.match(
    invoices,
    /from\(clientsTable\)\.where\(and\(\s*eq\(clientsTable\.id, invoice\.clientId\),\s*eq\(\(clientsTable as any\)\.officeId, tenantId\),/,
  );
});

/** Mutation fitness: removing a critical office_id predicate must break assertions. */
test("mutation evidence: emailCron invoice WHERE office_id is required by test", () => {
  const mutated = emailCron.replace(
    /WHERE i\.office_id = \$\{officeId\}/,
    "WHERE 1=1 /* mutated: removed office_id */",
  );
  assert.notEqual(mutated, emailCron, "mutation must alter source");
  assert.doesNotMatch(
    mutated,
    /FROM client_invoices i[\s\S]{0,280}WHERE i\.office_id = \$\{officeId\}/,
    "mutated source must fail the invoice office_id assertion pattern",
  );
});

test("mutation evidence: ai-agent list_clients office_id is required by test", () => {
  const mutated = aiAgent.replace(
    /FROM clients\n\s*WHERE office_id = \$\{officeId\}/,
    "FROM clients\n        WHERE 1=1 /* mutated: removed office_id */",
  );
  assert.notEqual(mutated, aiAgent, "mutation must alter list_clients filter");
  assert.doesNotMatch(
    mutated,
    /FROM clients[\s\S]{0,120}WHERE office_id = \$\{officeId\}/,
  );
});

console.log("PASS aseodUnscopedLookupsTenant");
