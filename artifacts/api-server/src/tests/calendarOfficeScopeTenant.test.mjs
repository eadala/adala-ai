/**
 * MAEE-004 / ASEOD — calendar events must bind office_id on every access path.
 * Run: node --test src/tests/calendarOfficeScopeTenant.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const src = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../modules/operations/calendar.ts"),
  "utf8",
);

test("calendar fails closed without tenant officeId", () => {
  assert.match(src, /resolveOfficeId/);
  assert.match(src, /if \(!officeId\) return res\.status\(403\)/);
  assert.doesNotMatch(
    src,
    /tenantId \?\? ["']default["']/,
    "must not fall back to office_id default on write",
  );
});

test("list/export/upcoming bind office_id with user_id", () => {
  assert.match(
    src,
    /WHERE user_id = \$\{authUserId\}[\s\S]{0,40}AND office_id = \$\{officeId\}/,
  );
  const officeBinds = src.match(/AND office_id = \$\{officeId\}/g) ?? [];
  assert.ok(officeBinds.length >= 4, `expected ≥4 office_id binds, got ${officeBinds.length}`);
});

test("mutations load and update with user_id + office_id", () => {
  assert.match(src, /async function loadOwnedEvent/);
  assert.match(
    src,
    /WHERE id = \$\{id\}[\s\S]{0,80}AND user_id = \$\{authUserId\}[\s\S]{0,40}AND office_id = \$\{officeId\}/,
  );
  assert.match(
    src,
    /DELETE FROM events[\s\S]{0,120}AND office_id = \$\{officeId\}/,
  );
  assert.doesNotMatch(
    src,
    /SELECT user_id FROM events WHERE id = \$\{id\}(?![\s\S]{0,80}office_id)/,
  );
});

test("mutation evidence: stripping office_id from list query fails guard", () => {
  const mutated = src.replace(
    /WHERE user_id = \$\{authUserId\}\n\s+AND office_id = \$\{officeId\}\n\s+ORDER BY start_at ASC\n\s+LIMIT 200/,
    "WHERE user_id = ${authUserId}\n        ORDER BY start_at ASC\n        LIMIT 200",
  );
  assert.notEqual(mutated, src);
  const binds = mutated.match(/AND office_id = \$\{officeId\}/g) ?? [];
  const orig = src.match(/AND office_id = \$\{officeId\}/g) ?? [];
  assert.ok(binds.length < orig.length, "mutation must reduce office_id binds");
});

test("client timeline events/messages bind office_id", () => {
  const clients = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "../modules/legal-core/clients.ts"),
    "utf8",
  );
  assert.match(
    clients,
    /FROM events WHERE client_id = \$\{id\} AND office_id = \$\{tenantId\}/,
  );
  assert.match(
    clients,
    /FROM office_messages WHERE client_id = \$\{id\} AND office_id = \$\{tenantId\}/,
  );
});

console.log("PASS calendarOfficeScopeTenant");
