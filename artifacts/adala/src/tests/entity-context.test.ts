import assert from "node:assert/strict";
import { detectEntityContext, isEntityLinkActive } from "../lib/entity-context.ts";

const caseCtx = detectEntityContext("/cases/abc-123");
assert.ok(caseCtx);
assert.equal(caseCtx!.type, "case");
assert.ok(caseCtx!.links.every((l) => !/\/cases\/[^/#]+\/(hearings|documents|messages|finance|ai|logs)/.test(l.href)));
assert.ok(caseCtx!.links.some((l) => l.href.includes("#case-hearings")));
assert.ok(caseCtx!.links.some((l) => l.href.includes("#case-documents")));

assert.equal(detectEntityContext("/cases/new"), null);
assert.equal(detectEntityContext("/cases/import"), null);

assert.equal(isEntityLinkActive("/cases/abc-123", "/cases/abc-123", ""), true);
assert.equal(isEntityLinkActive("/cases/abc-123", "/cases/abc-123#case-hearings", "case-hearings"), true);
assert.equal(isEntityLinkActive("/cases/abc-123", "/cases/abc-123#case-hearings", ""), false);

console.log("entity-context.test.ts PASS");
