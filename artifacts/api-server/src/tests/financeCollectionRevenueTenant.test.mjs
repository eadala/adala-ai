import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "modules/financial/finance-center.ts"), "utf8");

test("collection payment stamps revenues.office_id", () => {
  assert.match(
    src,
    /INSERT INTO revenues \(office_id, title, category, amount, payment_method, date, client_id, notes\)/,
  );
});

test("collection payment fails closed without tenantId", () => {
  assert.match(src, /if \(!tenantId\) return res\.status\(403\)/);
});
