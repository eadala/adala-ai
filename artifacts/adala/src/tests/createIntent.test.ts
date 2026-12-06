/**
 * Create deep-link helpers — regression for /resource/new and ?new=1.
 * Run: pnpm --filter @workspace/adala run test:create-intent
 */
import assert from "node:assert/strict";
import {
  matchesCreatePath,
  matchesCreateQuery,
} from "../hooks/use-create-intent.js";

assert.equal(matchesCreatePath("/cases/new", "/cases"), true);
assert.equal(matchesCreatePath("/cases/new?x=1", "/cases"), true);
assert.equal(matchesCreatePath("/cases", "/cases"), false);
assert.equal(matchesCreatePath("/cases/abc-uuid", "/cases"), false);
assert.equal(matchesCreatePath("/clients/new", "/clients"), true);
assert.equal(matchesCreatePath("/invoices/new", "/invoices"), true);
assert.equal(matchesCreatePath("/contracts/new", "/contracts"), true);
assert.equal(matchesCreatePath("/documents/new", "/documents"), true);
assert.equal(matchesCreatePath("/prefix/cases/new", "/cases"), true);
assert.equal(matchesCreatePath("/cases/newly", "/cases"), false);
assert.equal(matchesCreatePath("/cases/new/extra", "/cases"), false);
assert.equal(matchesCreatePath("/foocases/new", "/cases"), false);

assert.equal(matchesCreateQuery("new=1"), true);
assert.equal(matchesCreateQuery("?new=1"), true);
assert.equal(matchesCreateQuery("folder=inbox&new=1"), true);
assert.equal(matchesCreateQuery("new=0"), false);
assert.equal(matchesCreateQuery(""), false);
assert.equal(matchesCreateQuery("foo=1", "new"), false);
assert.equal(matchesCreateQuery("compose=1", "compose"), true);
assert.equal(matchesCreateQuery("new=1&folder=sent"), true);

// Strip semantics: after deleting new=1, remaining query must stay intact.
{
  const params = new URLSearchParams("folder=inbox&new=1&view=list");
  assert.equal(params.get("new"), "1");
  params.delete("new");
  assert.equal(params.toString(), "folder=inbox&view=list");
}

console.log("createIntent.test.ts: all assertions passed");
