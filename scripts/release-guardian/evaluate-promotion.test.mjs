#!/usr/bin/env node
/**
 * RI-011 — Adversarial production promotion evaluator tests (fail-closed).
 */
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();
const dir = mkdtempSync(join(tmpdir(), "adala-promo-"));

function run(risk, gates) {
  const riskPath = join(dir, "risk.json");
  const gatesPath = join(dir, "gates.json");
  writeFileSync(riskPath, JSON.stringify(risk));
  writeFileSync(gatesPath, JSON.stringify(gates));
  return spawnSync(
    "node",
    [join(root, "scripts/release-guardian/evaluate-promotion.mjs"), "--risk", riskPath, "--gates", gatesPath],
    { encoding: "utf8", cwd: root },
  );
}

const cleanRisk = { risk: "LOW", clean_history: true };
const goodGates = {
  owner_activated: true,
  jobs: {
    "Tests — existing suite": "success",
    "DB Migrations — test:db-migrations": "success",
    "Docker — production Dockerfile": "success",
    "Gate 1 — TypeScript": "success",
    "Gate 2 — ESLint": "success",
    "Gate 3 — Build & Bundle Budget": "success",
    "Gate 4 — Security Scan": "success",
    "Gate 5 — Dependency Audit": "success",
    "Gate 8 — Tenant Isolation": "success",
    "✅ All Gates Passed": "success",
  },
  staging_deploy: "success",
  staging_smoke: "success",
  release_artifact_digest: "sha256:deadbeef",
  rollback_target: "sha256:cafebabe",
  backup_verified: true,
  production_baseline_healthy: true,
};

let n = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    n++;
  } catch (e) {
    console.error(`  FAIL  ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

console.log("=== RI-011 evaluate-promotion adversarial ===");

check("auto-promote disabled → BLOCKED even with green gates", () => {
  const r = run(cleanRisk, goodGates);
  assert.notEqual(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.decision, "PROMOTE_BLOCKED");
  assert.ok(out.blockers.includes("production_auto_promote_disabled"));
});

check("cancelled migration job in gates → BLOCKED", () => {
  const gates = structuredClone(goodGates);
  gates.jobs["DB Migrations — test:db-migrations"] = "cancelled";
  const r = run(cleanRisk, gates);
  assert.notEqual(r.status, 0);
  assert.ok(JSON.parse(r.stdout).blockers.some((b) => b.includes("DB Migrations")));
});

check("HIGH risk → BLOCKED", () => {
  const r = run({ risk: "HIGH", clean_history: true }, goodGates);
  assert.notEqual(r.status, 0);
  assert.ok(JSON.parse(r.stdout).blockers.some((b) => b.includes("HIGH")));
});

check("UNKNOWN risk → BLOCKED", () => {
  const r = run({ risk: "UNKNOWN", clean_history: true }, goodGates);
  assert.notEqual(r.status, 0);
});

check("unclean history → BLOCKED", () => {
  const r = run({ risk: "LOW", clean_history: false }, goodGates);
  assert.notEqual(r.status, 0);
  assert.ok(JSON.parse(r.stdout).blockers.includes("contaminated_or_unclean_history"));
});

check("staging deploy missing → BLOCKED", () => {
  const gates = { ...goodGates, staging_deploy: "MISSING" };
  const r = run(cleanRisk, gates);
  assert.notEqual(r.status, 0);
});

rmSync(dir, { recursive: true, force: true });
if (process.exitCode) {
  console.error("\nVERDICT: VERIFIED FAIL");
  process.exit(1);
}
console.log(`\nVERDICT: VERIFIED PASS (${n} assertions)`);
