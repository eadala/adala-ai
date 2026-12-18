import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "agents/caseAutopilot.ts"), "utf8");

test("autopilot events query is tenant-scoped", () => {
  assert.match(
    src,
    /FROM events WHERE case_id = \$\{caseId\} AND office_id = \$\{tenantId\}/,
  );
});
