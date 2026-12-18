#!/usr/bin/env node
/**
 * ZTD-009 — fail-closed production activation gate reader.
 * Exit 0 only if every gate is VERIFIED PASS and decision is GO.
 * Never enables production_auto_promote; only reports eligibility.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();
const path = resolve(root, "release-guardian/production-activation-gates.json");
const doc = JSON.parse(readFileSync(path, "utf8"));

const gates = doc.gates || [];
const failed = gates.filter((g) => g.status !== "VERIFIED PASS");
const decision =
  failed.length === 0 && doc.current_decision === "GO" ? "ACTIVATION_ELIGIBLE" : "ACTIVATION_BLOCKED";

const out = {
  directive_id: doc.directive_id,
  decision,
  current_decision_field: doc.current_decision,
  total_gates: gates.length,
  verified_pass: gates.length - failed.length,
  remaining: failed.map((g) => ({ id: g.id, name: g.name, status: g.status })),
  note:
    decision === "ACTIVATION_ELIGIBLE"
      ? "Eligible to set production_auto_promote=true under owner policy"
      : "Fail-closed: keep production_auto_promote=false; production NO-GO",
};
console.log(JSON.stringify(out, null, 2));
process.exit(decision === "ACTIVATION_ELIGIBLE" ? 0 : 1);
