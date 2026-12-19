/**
 * ASEOD-001 — telegram case status logs must use resolved officeId, not 'default'.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const src = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../modules/integrations/telegram.ts"),
  "utf8",
);

test("notifyTelegramCaseStatus inserts logs with officeId variable", () => {
  assert.match(src, /notifyTelegramCaseStatus/);
  assert.match(
    src,
    /INSERT INTO telegram_logs[\s\S]{0,200}VALUES \(\$\{officeId\}/,
  );
});

test("telegram case_update and test logs must not hardcode office_id 'default'", () => {
  assert.doesNotMatch(
    src,
    /INSERT INTO telegram_logs[\s\S]{0,160}VALUES \('default', \$\{settings\.chat_id\}/,
  );
});

console.log("PASS telegramCaseNotifyTenant");
