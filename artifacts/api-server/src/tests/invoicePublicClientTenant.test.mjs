/**
 * ASEOD-001 — public invoice client_name enrichment must bind office_id.
 * Run: node --test src/tests/invoicePublicClientTenant.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const src = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../modules/financial/invoices.ts"),
  "utf8",
);

test("public invoice client lookup binds office_id", () => {
  assert.match(
    src,
    /SELECT full_name FROM clients[\s\S]{0,200}office_id = \$\{officeKey\}/,
  );
});

test("public invoice must not resolve clients by id alone", () => {
  assert.doesNotMatch(
    src,
    /SELECT full_name FROM clients WHERE id = \$\{String\(row\.client_id\)\}::uuid LIMIT 1/,
  );
});

console.log("PASS invoicePublicClientTenant");
