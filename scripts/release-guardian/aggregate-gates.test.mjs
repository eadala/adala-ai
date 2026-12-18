#!/usr/bin/env node
/**
 * RI-011 — Adversarial tests for fail-closed release aggregation.
 * Run: node scripts/release-guardian/aggregate-gates.test.mjs
 */
import assert from "node:assert/strict";
import { aggregateGates, normalizeResult } from "./aggregate-gates.mjs";

const REQUIRED = [
  "Tests",
  "DB Migrations",
  "TypeScript",
  "ESLint",
  "Build+Bundle",
  "Security",
  "Dependency Audit",
  "Accessibility",
  "Architecture",
  "Tenant Isolation",
  "License",
  "Docker production",
];

function allSuccess(extra = {}) {
  const jobs = Object.fromEntries(REQUIRED.map((n) => [n, "success"]));
  return { ...jobs, ...extra };
}

let pass = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    pass++;
  } catch (e) {
    console.error(`  FAIL  ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

console.log("=== RI-011 aggregate-gates adversarial ===");

check("normalize tokens", () => {
  assert.equal(normalizeResult("SUCCESS"), "success");
  assert.equal(normalizeResult("cancelled"), "cancelled");
  assert.equal(normalizeResult("canceled"), "cancelled");
  assert.equal(normalizeResult("timed_out"), "timed_out");
  assert.equal(normalizeResult(""), "missing");
  assert.equal(normalizeResult("weird"), "unknown");
});

check("all mandatory success → QUALIFIED", () => {
  const r = aggregateGates({ jobs: allSuccess(), required: REQUIRED });
  assert.equal(r.decision, "QUALIFIED");
  assert.equal(r.blockers.length, 0);
});

check("one mandatory failure → REJECTED", () => {
  const r = aggregateGates({
    jobs: allSuccess({ Security: "failure" }),
    required: REQUIRED,
  });
  assert.equal(r.decision, "REJECTED");
  assert.ok(r.blockers.some((b) => b.includes("Security") && b.includes("failure")));
});

check("migration cancelled → REJECTED (P0)", () => {
  const r = aggregateGates({
    jobs: allSuccess({ "DB Migrations": "cancelled" }),
    required: REQUIRED,
  });
  assert.equal(r.decision, "REJECTED");
  assert.ok(r.blockers.some((b) => b.includes("DB Migrations") && b.includes("cancelled")));
});

check("migration skipped → REJECTED", () => {
  const r = aggregateGates({
    jobs: allSuccess({ "DB Migrations": "skipped" }),
    required: REQUIRED,
  });
  assert.equal(r.decision, "REJECTED");
});

check("missing mandatory job → REJECTED", () => {
  const jobs = allSuccess();
  delete jobs["DB Migrations"];
  const r = aggregateGates({ jobs, required: REQUIRED });
  assert.equal(r.decision, "REJECTED");
  assert.ok(r.blockers.some((b) => b.includes("DB Migrations") && b.includes("missing")));
});

check("timed_out mandatory → REJECTED", () => {
  const r = aggregateGates({
    jobs: allSuccess({ Tests: "timed_out" }),
    required: REQUIRED,
  });
  assert.equal(r.decision, "REJECTED");
});

check("pending mandatory → REJECTED (wait/not eligible)", () => {
  const r = aggregateGates({
    jobs: allSuccess({ "DB Migrations": "pending" }),
    required: REQUIRED,
  });
  assert.equal(r.decision, "REJECTED");
  assert.ok(r.blockers.some((b) => b.startsWith("pending:")));
});

check("unknown result → REJECTED", () => {
  const r = aggregateGates({
    jobs: allSuccess({ License: "banana" }),
    required: REQUIRED,
  });
  assert.equal(r.decision, "REJECTED");
  assert.ok(r.blockers.some((b) => b.includes("unknown")));
});

check("optional Commit Convention skipped on push → QUALIFIED", () => {
  const r = aggregateGates({
    jobs: { ...allSuccess(), "Commit Convention": "skipped" },
    required: [...REQUIRED, "Commit Convention"],
    optionalAllowSkip: ["Commit Convention"],
    event: "push",
  });
  assert.equal(r.decision, "QUALIFIED");
});

check("SHA mismatch → REJECTED", () => {
  const r = aggregateGates({
    jobs: allSuccess(),
    required: REQUIRED,
    sourceSha: "aaaaaaaa",
    expectedSha: "bbbbbbbb",
  });
  assert.equal(r.decision, "REJECTED");
  assert.ok(r.blockers.some((b) => b.startsWith("sha_mismatch:")));
});

check("staging_cd_may_run only when qualified + active", () => {
  const ok = aggregateGates({
    jobs: allSuccess(),
    required: REQUIRED,
    stagingCdActive: true,
  });
  assert.equal(ok.staging_cd_may_run, true);
  const bad = aggregateGates({
    jobs: allSuccess({ "DB Migrations": "cancelled" }),
    required: REQUIRED,
    stagingCdActive: true,
  });
  assert.equal(bad.staging_cd_may_run, false);
});

check("production_may_promote false when auto-promote disabled", () => {
  const r = aggregateGates({
    jobs: allSuccess(),
    required: REQUIRED,
    productionAutoPromote: false,
    requireProductionEligible: true,
  });
  assert.equal(r.decision, "REJECTED");
  assert.ok(r.blockers.includes("production_auto_promote_disabled"));
  assert.equal(r.production_may_promote, false);
});

check("production_may_promote true only when qualified + enabled", () => {
  const r = aggregateGates({
    jobs: allSuccess(),
    required: REQUIRED,
    productionAutoPromote: true,
  });
  assert.equal(r.decision, "QUALIFIED");
  assert.equal(r.production_may_promote, true);
});

check("empty required list → REJECTED", () => {
  const r = aggregateGates({ jobs: allSuccess(), required: [] });
  assert.equal(r.decision, "REJECTED");
});

if (process.exitCode) {
  console.error("\nVERDICT: VERIFIED FAIL");
  process.exit(1);
}
console.log(`\nVERDICT: VERIFIED PASS (${pass} assertions)`);
