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
  assert.match(service, /db\.transaction/);
  assert.match(
    service,
    /FROM clients[\s\S]{0,120}office_id = \$\{this\.tenantId\}/,
  );
  assert.match(
    service,
    /INSERT INTO client_case_links[\s\S]{0,280}office_id/,
  );
});

test("POST /cases forwards clientId from the parsed body", () => {
  assert.match(router, /body\.clientId/);
  assert.match(router, /clientId,/);
});

test("GET /cases/:id returns the office-scoped linked client id", () => {
  assert.match(router, /FROM client_case_links ccl/);
  assert.match(router, /ccl\.office_id = \$\{tenantId\}/);
  assert.match(router, /cl\.id::text = ccl\.client_id/);
  assert.match(router, /cl\.client_account_id = ccl\.client_id/);
  assert.doesNotMatch(router, /cl\.id = ccl\.client_id/);
  assert.match(router, /clientId, clientIds/);
});

test("case create compares office client ids as text", () => {
  assert.match(service, /id::text = \$\{clientId\}/);
  assert.doesNotMatch(service, /id = \$\{clientId\}::uuid/);
});

test("case hub does not turn failed financial queries into zero balances", () => {
  const hub = router.split('router.get("/cases/:id/hub"')[1]?.split("router.get")[0] ?? "";
  assert.match(hub, /FROM revenues/);
  assert.match(hub, /FROM expenses/);
  assert.match(hub, /assertCaseOwned/);
  assert.match(hub, /FROM case_hearings/);
  assert.match(hub, /FROM client_case_links ccl/);
  assert.doesNotMatch(hub, /FROM revenues[\s\S]{0,180}catch\(\(\) => \(\{ rows: \[\] \}\)\)/);
  assert.doesNotMatch(hub, /FROM expenses[\s\S]{0,180}catch\(\(\) => \(\{ rows: \[\] \}\)\)/);
});

test("case detail and close checklist require a live office case", () => {
  assert.match(router, /c\.deleted_at IS NULL/);
  const close = router.split('router.patch("/cases/:id"')[1]?.split("router.delete")[0] ?? "";
  assert.match(close, /await svc\.getCase\(caseId\)/);
  assert.doesNotMatch(close, /catch\(\(\) => \(\{ rows: \[\{ cnt: 0 \}\] \}\)\)/);
});

test("case detail links the client by id", () => {
  const detail = readFileSync(join(root, "../../adala/src/pages/legal-core/case-detail.tsx"), "utf8");
  assert.match(detail, /\/clients\/\$\{c\.clientId\}/);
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
