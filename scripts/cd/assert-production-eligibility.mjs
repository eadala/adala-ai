#!/usr/bin/env node
/**
 * Fail-closed production eligibility for CD-013.
 * Exit 0 only when promote+deploy is allowed under standing owner authorization.
 * Soft mode (--soft): exit 0 with eligible=false when blocked (CI-safe skip).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const soft = process.argv.includes("--soft");
const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();

function runNode(rel, args = []) {
  return spawnSync(process.execPath, [resolve(root, rel), ...args], {
    encoding: "utf8",
    cwd: root,
  });
}

const blockers = [];

const policy = JSON.parse(readFileSync(resolve(root, "release-guardian/policy.json"), "utf8"));
const cdPolicy = JSON.parse(readFileSync(resolve(root, "release-guardian/cd-policy.json"), "utf8"));

if (policy.production_auto_promote !== true) {
  blockers.push("production_auto_promote_disabled");
}
if (cdPolicy.production_cd_active !== true) {
  blockers.push("production_cd_active_false_in_cd_policy");
}

const kill = (process.env.ADALA_CD_KILL_SWITCH || "").trim().toLowerCase();
if (kill === "1" || kill === "true" || kill === "yes" || kill === "on") {
  blockers.push("kill_switch_active");
}

const cdActive = (process.env.ADALA_CD_ACTIVE || "").trim().toLowerCase();
if (cdActive !== "true" && cdActive !== "1") {
  blockers.push("ADALA_CD_ACTIVE_not_set");
}

const cred = (process.env.ADALA_CREDENTIAL_INCIDENT_CLEARED || "").trim().toLowerCase();
if (cred !== "true" && cred !== "1") {
  blockers.push("credential_incident_not_cleared");
}

const backup = (process.env.ADALA_DB_BACKUP_VERIFIED || "").trim().toLowerCase();
if (backup !== "true" && backup !== "1") {
  blockers.push("db_backup_not_verified");
}

if (!process.env.COOLIFY_DEPLOY_WEBHOOK_URL) {
  blockers.push("missing_COOLIFY_DEPLOY_WEBHOOK_URL");
}

const gates = runNode("scripts/governance/production-activation-gates.mjs");
if (gates.status !== 0) {
  blockers.push("activation_gates_not_all_PASS");
  try {
    const parsed = JSON.parse(gates.stdout || "{}");
    if (parsed.remaining?.length) {
      blockers.push(
        ...parsed.remaining.slice(0, 8).map((g) => `gate:${g.id}:${g.status}`),
      );
    }
  } catch {
    /* ignore parse */
  }
}

const breaker = runNode("scripts/cd/circuit-breaker.mjs", ["assert-closed"]);
if (breaker.status !== 0) {
  blockers.push("circuit_breaker_open");
}

const eligible = blockers.length === 0;
const out = {
  directive_id: "ADALA-PRODUCTION-CD-013",
  eligible,
  blockers,
  production_auto_promote: policy.production_auto_promote === true,
  production_cd_active: cdPolicy.production_cd_active === true,
  note: eligible
    ? "Eligible for protected promote → deploy/production → Coolify webhook"
    : "Fail-closed: production promote/deploy blocked",
};

console.log(JSON.stringify(out, null, 2));
if (eligible) process.exit(0);
process.exit(soft ? 0 : 1);
