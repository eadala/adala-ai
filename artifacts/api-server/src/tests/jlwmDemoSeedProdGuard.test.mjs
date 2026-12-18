import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "index.ts"), "utf8");

test("JLWM demo auto-seed is unconditionally prohibited in production", () => {
  assert.match(src, /prohibited in production/);
  assert.match(src, /NODE_ENV/);
  assert.match(src, /COOLIFY_ENVIRONMENT/);
  assert.match(src, /ADALA_ENV/);
  assert.doesNotMatch(src, /JLWM_DEMO_ALLOW_PROD/);
});

test("JLWM demo seed import remains explicit for non-production", () => {
  assert.match(src, /seedNorthSouthDemoData/);
});
