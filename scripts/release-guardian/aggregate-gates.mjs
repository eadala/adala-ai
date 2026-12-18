#!/usr/bin/env node
/**
 * RI-011 — Fail-closed release gate aggregation (pure, executable).
 *
 * Mandatory job outcomes that authorize further release qualification:
 *   SUCCESS only.
 * REJECT: failure | cancelled | timed_out | missing | pending | unknown
 * SKIPPED: reject unless job is in optionalAllowSkip for this event.
 *
 * Usage:
 *   node scripts/release-guardian/aggregate-gates.mjs \
 *     --event push \
 *     --jobs '{"Tests":"success","DB Migrations":"cancelled",...}'
 *
 * Exit 0 = QUALIFIED, 1 = REJECTED, 2 = usage error.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

function arg(name, def = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : def;
}

const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();

/** Normalize GitHub Actions / custom result tokens */
export function normalizeResult(raw) {
  if (raw == null || raw === "") return "missing";
  const r = String(raw).trim().toLowerCase();
  if (r === "success" || r === "pass" || r === "verified_pass") return "success";
  if (r === "failure" || r === "failed" || r === "verified_fail") return "failure";
  if (r === "cancelled" || r === "canceled") return "cancelled";
  if (r === "timed_out" || r === "timedout" || r === "timeout") return "timed_out";
  if (r === "skipped" || r === "skip") return "skipped";
  if (r === "pending" || r === "in_progress" || r === "queued") return "pending";
  if (r === "missing") return "missing";
  return "unknown";
}

/**
 * @param {object} opts
 * @param {Record<string,string>} opts.jobs name → result
 * @param {string[]} opts.required
 * @param {string[]} [opts.optionalAllowSkip]
 * @param {string} [opts.event]
 * @param {boolean} [opts.productionAutoPromote]
 * @param {boolean} [opts.stagingCdActive]
 * @param {string} [opts.sourceSha]
 * @param {string} [opts.expectedSha]
 */
export function aggregateGates(opts) {
  const {
    jobs = {},
    required = [],
    optionalAllowSkip = [],
    event = "push",
    productionAutoPromote = false,
    stagingCdActive = false,
    sourceSha = null,
    expectedSha = null,
  } = opts;

  const blockers = [];
  const details = {};

  if (!required.length) {
    blockers.push("no_required_jobs_configured");
  }

  for (const name of required) {
    const raw = Object.prototype.hasOwnProperty.call(jobs, name) ? jobs[name] : null;
    const norm = raw == null || raw === "" ? "missing" : normalizeResult(raw);
    details[name] = norm;
    if (norm === "success") continue;
    if (norm === "skipped" && optionalAllowSkip.includes(name)) continue;
    if (norm === "pending") {
      blockers.push(`pending:${name}`);
      continue;
    }
    blockers.push(`reject:${name}:${norm}`);
  }

  if (sourceSha && expectedSha && sourceSha !== expectedSha) {
    blockers.push(`sha_mismatch:${sourceSha.slice(0, 8)}!=${expectedSha.slice(0, 8)}`);
  }

  /* Production promotion path must stay fail-closed when disabled */
  if (opts.requireProductionEligible === true) {
    if (!productionAutoPromote) {
      blockers.push("production_auto_promote_disabled");
    }
  }

  const decision = blockers.length === 0 ? "QUALIFIED" : "REJECTED";
  return {
    decision,
    event,
    blockers,
    details,
    staging_cd_may_run: decision === "QUALIFIED" && stagingCdActive === true,
    production_may_promote: decision === "QUALIFIED" && productionAutoPromote === true,
  };
}

function loadDefaultRequired() {
  const policyPath = resolve(root, "release-guardian/policy.json");
  const names = [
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
  if (existsSync(policyPath)) {
    /* policy reserved for future required_ci_jobs mapping */
    void JSON.parse(readFileSync(policyPath, "utf8"));
  }
  return names;
}

function main() {
  const jobsRaw = arg("--jobs");
  if (!jobsRaw) {
    console.error("usage: aggregate-gates.mjs --jobs '{...}' [--event push] [--source-sha S] [--expected-sha E]");
    process.exit(2);
  }
  let jobs;
  try {
    jobs = JSON.parse(jobsRaw);
  } catch {
    console.error("FAIL: --jobs must be JSON object");
    process.exit(2);
  }

  const event = arg("--event", "push");
  const optionalAllowSkip = ["Commit Convention"];

  const result = aggregateGates({
    jobs,
    required: loadDefaultRequired(),
    optionalAllowSkip,
    event,
    productionAutoPromote: arg("--production-auto-promote") === "true",
    stagingCdActive: arg("--staging-cd-active") === "true",
    sourceSha: arg("--source-sha"),
    expectedSha: arg("--expected-sha"),
    requireProductionEligible: arg("--require-production-eligible") === "true",
  });

  console.log(JSON.stringify(result, null, 2));
  process.exit(result.decision === "QUALIFIED" ? 0 : 1);
}

const isMain = process.argv[1] && process.argv[1].endsWith("aggregate-gates.mjs");
if (isMain) main();
