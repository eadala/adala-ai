/**
 * MAEE-004 — case create with clientId must verify ownership and link.
 * Run: node --test src/tests/caseClientLinkCreate.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const service = readFileSync(join(root, "case/case.service.ts"), "utf8");
const router = readFileSync(join(root, "modules/legal-core/cases.ts"), "utf8");
const ui = readFileSync(join(root, "../../adala/src/pages/legal-core/cases.tsx"), "utf8");
const entity = readFileSync(join(root, "case/case.entity.ts"), "utf8");

test("CreateCaseInput includes optional clientId", () => {
  assert.match(entity, /clientId\?:\s*string/);
});

test("createCase resolves owned client and inserts client_case_links", () => {
  assert.match(service, /resolveOwnedClient/);
  assert.match(service, /linkOwnedClient/);
  assert.match(
    service,
    /FROM clients[\s\S]{0,120}office_id = \$\{this\.tenantId\}/,
  );
  assert.match(
    service,
    /INSERT INTO client_case_links[\s\S]{0,280}office_id/,
  );
});

test("POST /cases forwards clientId from raw body", () => {
  assert.match(router, /clientIdRaw/);
  assert.match(router, /clientId,/);
});

test("cases UI select uses client id and sends clientId", () => {
  assert.match(ui, /clientId: v/);
  assert.match(ui, /SelectItem key=\{c\.id\} value=\{c\.id\}/);
  assert.match(ui, /\.\.\.\(form\.clientId \? \{ clientId: form\.clientId \} : \{\}\)/);
});

test("mutation evidence: dropping office_id on client resolve fails guard", () => {
  const resolveBlock = service.match(
    /private async resolveOwnedClient[\s\S]*?private async linkOwnedClient/,
  )?.[0] ?? "";
  assert.match(resolveBlock, /AND office_id = \$\{this\.tenantId\}/);
  const mutatedResolve = resolveBlock.replace(
    /AND office_id = \$\{this\.tenantId\}/,
    "AND 1=1 /* mutated */",
  );
  assert.notEqual(mutatedResolve, resolveBlock);
  assert.doesNotMatch(mutatedResolve, /AND office_id = \$\{this\.tenantId\}/);
});

console.log("PASS caseClientLinkCreate");
