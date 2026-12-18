#!/usr/bin/env node
/**
 * ZTD-009 / EXEC-010 — fail-closed production activation gate reader.
 * Exit 0 only if every gate is VERIFIED PASS and decision field is GO.
 * EXTERNALLY BLOCKED / PARTIAL / NOT VERIFIED keep production NO-GO.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();
const path = resolve(root, "release-guardian/production-activation-gates.json");
const doc = JSON.parse(readFileSync(path, "utf8"));

const gates = doc.gates || [];
const by = (s) => gates.filter((g) => g.status === s);
const pass = by("VERIFIED PASS");
const external = by("EXTERNALLY BLOCKED");
const partial = by("PARTIAL");
const notVerified = by("NOT VERIFIED");
const failed = by("VERIFIED FAIL");
const remaining = gates.filter((g) => g.status !== "VERIFIED PASS");

const decision =
  remaining.length === 0 && doc.current_decision === "GO"
    ? "ACTIVATION_ELIGIBLE"
    : "ACTIVATION_BLOCKED";

const out = {
  directive_id: doc.directive_id || "ADALA-EXECUTION-CLOSURE-010",
  decision,
  current_decision_field: doc.current_decision,
  total_gates: gates.length,
  verified_pass: pass.length,
  externally_blocked: external.length,
  partial: partial.length,
  not_verified: notVerified.length,
  verified_fail: failed.length,
  remaining: remaining.map((g) => ({
    id: g.id,
    name: g.name,
    status: g.status,
    blocker: g.blocker || null,
  })),
  note:
    decision === "ACTIVATION_ELIGIBLE"
      ? "Eligible to set production_auto_promote=true under owner policy"
      : "Fail-closed: keep production_auto_promote=false; production NO-GO",
};
console.log(JSON.stringify(out, null, 2));
process.exit(decision === "ACTIVATION_ELIGIBLE" ? 0 : 1);
