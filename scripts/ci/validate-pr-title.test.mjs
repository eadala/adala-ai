#!/usr/bin/env node
/**
 * SCDA-009 Gate 10 / metadata isolation regression lab.
 * Run: node scripts/ci/validate-pr-title.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  validatePrTitle,
  metadataStillCurrent,
  authoritativeTitle,
} from "./validate-pr-title.mjs";
import { aggregateGates } from "../release-guardian/aggregate-gates.mjs";
import { selectGate10Check } from "./require-gate10-check.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
const meta = readFileSync(join(root, ".github/workflows/ci-pr-metadata.yml"), "utf8");
const migrations = readFileSync(join(root, "scripts/db/test-migrations.integration.sh"), "utf8");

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
  "Commit Convention",
];

function jobs(extra = {}) {
  return Object.fromEntries(REQUIRED.map((n) => [n, "success"]).concat(Object.entries(extra)));
}

console.log("SCDA-009 metadata CI tests");

check("T01 invalid PR title is rejected", () => {
  assert.equal(validatePrTitle("integrate(cases): tested candidate").ok, false);
  assert.equal(validatePrTitle("").ok, false);
});

check("T02 corrected title is accepted", () => {
  assert.equal(
    validatePrTitle("chore(cases): integrate tested candidate for #210-#212 and #215-#218").ok,
    true,
  );
});

check("T03 current metadata is used where required", () => {
  const picked = authoritativeTitle({
    eventTitle: "integrate(cases): old",
    apiTitle: "chore(cases): integrate tested candidate for #210-#212 and #215-#218",
  });
  assert.equal(picked.ok, true);
  assert.equal(picked.title.startsWith("chore(cases):"), true);
  assert.equal(validatePrTitle(picked.title).ok, true);
});

check("T04 old event metadata cannot override current authoritative metadata", () => {
  const picked = authoritativeTitle({
    eventTitle: "chore(cases): integrate tested candidate for #210-#212 and #215-#218",
    apiTitle: "integrate(cases): reverted to invalid",
  });
  assert.equal(validatePrTitle(picked.title).ok, false);
  const missing = authoritativeTitle({ eventTitle: "chore(ci): ok title", apiTitle: "" });
  assert.equal(missing.ok, false);
});

check("T05 metadata-only edits do not restart source CI workflow", () => {
  assert.match(meta, /types:\s*\[[^\]]*edited/);
  assert.doesNotMatch(ci, /pull_request:[\s\S]*types:\s*\[[^\]]*edited/);
  assert.match(meta, /group:\s*pr-metadata-/);
  assert.match(ci, /group:\s*ci-/);
  assert.doesNotMatch(meta, /db-migrations|test:db-migrations/);
});

check("T06 source changes still trigger quality gates", () => {
  assert.match(ci, /types:\s*\[opened, synchronize, reopened, ready_for_review\]/);
  assert.match(ci, /Gate 1 — TypeScript/);
});

check("T07 database verification remains on source workflow", () => {
  assert.match(ci, /test:db-migrations/);
  assert.match(ci, /DB Migrations — test:db-migrations/);
});

check("T08 missing mandatory evidence blocks qualification", () => {
  const r = aggregateGates({
    jobs: { Tests: "success" },
    required: REQUIRED,
    event: "pull_request",
  });
  assert.equal(r.decision, "REJECTED");
});

check("T09 failed mandatory evidence blocks qualification", () => {
  const r = aggregateGates({
    jobs: jobs({ "Commit Convention": "failure" }),
    required: REQUIRED,
    optionalAllowSkip: ["Commit Convention"],
    event: "pull_request",
  });
  assert.equal(r.decision, "REJECTED");
});

check("T10 cancelled mandatory evidence blocks qualification", () => {
  const r = aggregateGates({
    jobs: jobs({ "DB Migrations": "cancelled" }),
    required: REQUIRED,
    event: "pull_request",
  });
  assert.equal(r.decision, "REJECTED");
});

check("T11 stale or mismatched evidence is rejected", () => {
  const r = aggregateGates({
    jobs: jobs(),
    required: REQUIRED,
    event: "pull_request",
    sourceSha: "aaa",
    expectedSha: "bbb",
  });
  assert.equal(r.decision, "REJECTED");
});

check("T12 rapid metadata changes cannot silently authorize invalid candidate", () => {
  const before = { number: 220, headSha: "abc", baseRef: "develop", title: "chore(cases): valid title here" };
  const after = { ...before, title: "integrate(cases): now invalid" };
  assert.equal(metadataStillCurrent(before, after).ok, false);
});

check("T13 untrusted metadata cannot execute shell commands", () => {
  const evil = 'chore(ci): ok title"; touch /tmp/scda-pwned; echo "';
  const r = spawnSync(process.execPath, ["scripts/ci/validate-pr-title.mjs"], {
    cwd: root,
    env: { ...process.env, TITLE: evil },
    encoding: "utf8",
  });
  assert.equal(r.status, 0);
  assert.equal(spawnSync("test", ["-f", "/tmp/scda-pwned"]).status, 1);
  assert.doesNotMatch(meta, /github\.event\.pull_request\.title/);
  assert.match(meta, /TITLE: \$\{\{ steps\.recheck\.outputs\.title \}\}/);
});

check("T14 metadata validation does not execute untrusted PR code", () => {
  assert.doesNotMatch(meta, /actions\/checkout/);
  assert.doesNotMatch(meta, /pnpm install|pnpm --filter/);
  assert.match(meta, /contents\/scripts\/ci\/validate-pr-title\.mjs\?ref=\$\{BASE_SHA\}/);
  assert.match(meta, /node "\$RUNNER_TEMP\/validate-pr-title\.mjs"/);
  assert.doesNotMatch(meta, /feat\|fix\|docs\|refactor/);
  assert.match(meta, /pull-requests: read/);
});

check("T21 Gate 10 selection rejects name-only or mismatched checks", () => {
  const head = "abc123";
  const good = {
    name: "Gate 10 — Commit Convention",
    head_sha: head,
    status: "completed",
    conclusion: "success",
    app: { slug: "github-actions" },
    details_url: "https://github.com/eadala/adala-ai/actions/runs/11/job/22",
    completed_at: "2026-12-19T06:31:26Z",
  };
  const wrongWorkflow = { ...good, details_url: "https://github.com/eadala/adala-ai/actions/runs/99/job/22" };
  const wrongSha = { ...good, head_sha: "ffff" };
  const skipped = { ...good, conclusion: "skipped", completed_at: "2026-12-19T07:00:00Z" };
  const selected = selectGate10Check([wrongWorkflow, wrongSha, skipped, good], {
    headSha: head,
    workflowRunIds: new Set(["11"]),
  });
  assert.equal(selected?.details_url, good.details_url);
  assert.equal(
    selectGate10Check([wrongWorkflow, wrongSha, skipped], {
      headSha: head,
      workflowRunIds: new Set(["11"]),
    }),
    null,
  );
});

check("T15 production deployment restrictions remain effective", () => {
  const policy = JSON.parse(readFileSync(join(root, "release-guardian/policy.json"), "utf8"));
  assert.equal(policy.production_auto_promote, false);
  assert.match(ci, /Never targets production Coolify/);
});

check("T16 existing release aggregation remains fail-closed", () => {
  const r = aggregateGates({
    jobs: jobs({ Tests: "failure" }),
    required: REQUIRED,
    event: "pull_request",
  });
  assert.equal(r.decision, "REJECTED");
});

check("T17 metadata workflow does not cancel source CI", () => {
  assert.match(meta, /cancel-in-progress:\s*true/);
  assert.match(ci, /cancel-in-progress:\s*\$\{\{\s*github\.ref != 'refs\/heads\/develop'\s*\}\}/);
  assert.notEqual(
    (meta.match(/group:\s*(.+)/) || [])[1],
    (ci.match(/group:\s*(.+)/) || [])[1],
  );
});

check("T18 required Gate 10 check name remains unique", () => {
  const gate10 = "Gate 10 — Commit Convention";
  assert.equal((meta.match(new RegExp(gate10, "g")) || []).length >= 1, true);
  assert.equal((ci.match(new RegExp(gate10, "g")) || []).length, 0);
});

check("T19 migration verification preserves clean-install coverage", () => {
  assert.match(migrations, /CREATE DATABASE|createdb|DROP DATABASE/i);
  assert.match(ci, /Install isolated PostgreSQL/);
  assert.match(migrations, /MIG_APPLY_ALL_REAL=1\n  apply_all_migrations/);
  assert.match(migrations, /CREATE DATABASE \\"\$\{TEST_DB\}\\" TEMPLATE/);
  assert.match(migrations, /scenario_migration_056_rls_runtime/);
  assert.match(migrations, /scenario_migration_057_monitoring_isolation_rls/);
  assert.match(migrations, /scenario_partial_idempotent/);
});

check("T20 workflow configuration contains required event isolation", () => {
  assert.match(meta, /^name: CI — PR Metadata/m);
  assert.match(meta, /workflow_dispatch:/);
  assert.match(ci, /require-gate10-check\.mjs/);
  assert.match(ci, /PR_NUMBER:/);
  assert.match(migrations, /SCENARIO_TIMING/);
});

console.log(`\n${pass} checks passed`);
if (process.exitCode) process.exit(process.exitCode);
