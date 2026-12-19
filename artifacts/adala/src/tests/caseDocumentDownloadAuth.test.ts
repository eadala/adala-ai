/**
 * PAEC-001 — case document download must use authFetch (Clerk Bearer).
 * Naked <a href="/api/cases/.../download"> omits Authorization → 401.
 *
 * Run: pnpm --filter @workspace/adala exec tsx src/tests/caseDocumentDownloadAuth.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "pages/legal-core/case-detail.tsx"), "utf8");

assert.match(src, /authFetch/, "case-detail must import/use authFetch");

const downloadBlock = src.slice(
  src.indexOf("function DocumentRow"),
  src.indexOf("function DocumentsSection"),
);
assert.ok(downloadBlock.length > 200, "DocumentRow block not found");

assert.match(
  downloadBlock,
  /authFetch\s*\(\s*[`]\$\{BASE\}\/api\/cases\/\$\{caseId\}\/documents\/\$\{doc\.id\}\/download[`]/,
  "DocumentRow download must call authFetch on the download endpoint",
);

assert.doesNotMatch(
  downloadBlock,
  /a\.href\s*=\s*[`]\$\{BASE\}\/api\/cases\/\$\{caseId\}\/documents\/\$\{doc\.id\}\/download[`]/,
  "DocumentRow must not set naked a.href to the protected download API",
);

assert.match(
  downloadBlock,
  /createObjectURL/,
  "authenticated download should materialize a blob object URL",
);

console.log("PASS caseDocumentDownloadAuth — DocumentRow uses authFetch + blob download");
