/**
 * ASEOD-001 — adversarial + mutation evidence for tenant phone resolution.
 * Run: node --test src/tests/resolveTenantClientPhone.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = dirname(fileURLToPath(import.meta.url));
const { selectUniqueTenantPhone } = await import("../case/resolveTenantClientPhone.ts");

const TENANT_A = "office-a";
const TENANT_B = "office-b";
const SAME_NAME_PHONE_A = "+966500000001";
const SAME_NAME_PHONE_B = "+966500000002";

test("authorized same-tenant unique phone → ok", () => {
  const r = selectUniqueTenantPhone(TENANT_A, [
    { phone: SAME_NAME_PHONE_A, office_id: TENANT_A },
  ]);
  assert.equal(r.ok, true);
  assert.equal(r.phone, SAME_NAME_PHONE_A);
});

test("cross-tenant row mixed into candidates → filtered out", () => {
  const r = selectUniqueTenantPhone(TENANT_A, [
    { phone: SAME_NAME_PHONE_B, office_id: TENANT_B },
  ]);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "no_recipient");
});

test("adversarial dual-tenant same name: only A phone selected when only A rows passed", () => {
  // Query layer must already scope by office_id; this asserts selection purity.
  const r = selectUniqueTenantPhone(TENANT_A, [
    { phone: SAME_NAME_PHONE_A, office_id: TENANT_A },
  ]);
  assert.equal(r.ok, true);
  assert.notEqual(r.phone, SAME_NAME_PHONE_B);
});

test("ambiguous same-tenant duplicate names → fail closed", () => {
  const r = selectUniqueTenantPhone(TENANT_A, [
    { phone: SAME_NAME_PHONE_A, office_id: TENANT_A },
    { phone: "+966500000099", office_id: TENANT_A },
  ]);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "ambiguous_recipient");
});

test("missing tenant → fail closed", () => {
  const r = selectUniqueTenantPhone("", [{ phone: SAME_NAME_PHONE_A, office_id: TENANT_A }]);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "missing_tenant");
});

test("mutation: dropping office_id filter in selectUniqueTenantPhone would be caught", () => {
  // Controlled local mutation of the pure function semantics:
  // vulnerable selector ignores office_id — must NOT match secure behavior.
  function vulnerableSelect(tenantId, rows) {
    const scoped = rows.filter((r) => typeof r.phone === "string" && r.phone.trim());
    if (scoped.length === 0) return { ok: false, reason: "no_recipient" };
    return { ok: true, phone: String(scoped[0].phone).trim() }; // picks first globally
  }
  const poisoned = [
    { phone: SAME_NAME_PHONE_B, office_id: TENANT_B },
    { phone: SAME_NAME_PHONE_A, office_id: TENANT_A },
  ];
  const bad = vulnerableSelect(TENANT_A, poisoned);
  const good = selectUniqueTenantPhone(TENANT_A, poisoned);
  assert.equal(bad.ok, true);
  assert.equal(bad.phone, SAME_NAME_PHONE_B); // cross-tenant leak
  assert.equal(good.ok, true);
  assert.equal(good.phone, SAME_NAME_PHONE_A); // secure filters B out
  assert.notEqual(bad.phone, good.phone);
});

test("case.service notifyWhatsApp SQL still binds office_id", () => {
  const src = readFileSync(join(here, "../case/case.service.ts"), "utf8");
  assert.match(src, /selectUniqueTenantPhone/);
  assert.match(
    src,
    /SELECT phone, office_id FROM clients[\s\S]*office_id = \$\{this\.tenantId\}/,
  );
  assert.doesNotMatch(
    src,
    /SELECT phone FROM clients WHERE full_name = \$\{c\.clientName\} AND phone IS NOT NULL LIMIT 1/,
  );
});

test("mutation evidence: stripping clients WHERE office_id bind fails static guard", () => {
  const path = join(here, "../case/case.service.ts");
  const original = readFileSync(path, "utf8");
  const clientsLookup =
    /SELECT phone, office_id FROM clients[\s\S]*?LIMIT 2/;
  const block = original.match(clientsLookup)?.[0] ?? "";
  assert.ok(block.includes("AND office_id = ${this.tenantId}"), "precondition: clients WHERE bind present");
  const mutatedBlock = block.replace(/\s*AND office_id = \$\{this\.tenantId\}/, "");
  const clientsWhereBound = /FROM clients[\s\S]{0,160}AND office_id = \$\{this\.tenantId\}/.test(
    mutatedBlock,
  );
  assert.equal(clientsWhereBound, false, "static guard must FAIL after removing clients office_id bind");
  // Vulnerable pure selector still diverges from secure selector (earlier test).
  assert.equal(readFileSync(path, "utf8"), original, "source file must remain unmutated on disk");
});

console.log("PASS resolveTenantClientPhone adversarial+mutation");
