#!/usr/bin/env node
/**
 * Production CD circuit breaker — fail-closed.
 * Usage:
 *   node scripts/cd/circuit-breaker.mjs status
 *   node scripts/cd/circuit-breaker.mjs assert-closed
 *   node scripts/cd/circuit-breaker.mjs open --reason TEXT [--by WHO]
 *   node scripts/cd/circuit-breaker.mjs close --by WHO
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();
const path = resolve(root, "release-guardian/circuit-breaker.json");

function load() {
  return JSON.parse(readFileSync(path, "utf8"));
}
function save(doc) {
  writeFileSync(path, JSON.stringify(doc, null, 2) + "\n");
}
function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

const cmd = process.argv[2] || "status";
const doc = load();

if (cmd === "status") {
  const open =
    doc.state === "open" ||
    doc.suspend_production_promote === true ||
    doc.suspend_production_deploy === true;
  console.log(
    JSON.stringify(
      {
        state: doc.state,
        open,
        opened_reason: doc.opened_reason,
        opened_at_utc: doc.opened_at_utc,
        suspend_production_promote: !!doc.suspend_production_promote,
        suspend_production_deploy: !!doc.suspend_production_deploy,
      },
      null,
      2,
    ),
  );
  process.exit(open ? 1 : 0);
}

if (cmd === "assert-closed") {
  const open =
    doc.state === "open" ||
    doc.suspend_production_promote === true ||
    doc.suspend_production_deploy === true;
  if (open) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          reason: "circuit_breaker_open",
          opened_reason: doc.opened_reason,
        },
        null,
        2,
      ),
    );
    process.exit(2);
  }
  console.log(JSON.stringify({ ok: true, state: "closed" }, null, 2));
  process.exit(0);
}

if (cmd === "open") {
  const reason = arg("--reason") || "unspecified_failure";
  const by = arg("--by") || "ci";
  doc.state = "open";
  doc.opened_at_utc = new Date().toISOString();
  doc.opened_reason = reason;
  doc.opened_by = by;
  doc.suspend_production_promote = true;
  doc.suspend_production_deploy = true;
  save(doc);
  console.log(JSON.stringify({ ok: true, state: "open", reason }, null, 2));
  process.exit(0);
}

if (cmd === "close") {
  const by = arg("--by") || "ops";
  doc.state = "closed";
  doc.opened_at_utc = null;
  doc.opened_reason = null;
  doc.opened_by = by;
  doc.suspend_production_promote = false;
  doc.suspend_production_deploy = false;
  save(doc);
  console.log(JSON.stringify({ ok: true, state: "closed", closed_by: by }, null, 2));
  process.exit(0);
}

console.error(`Unknown command: ${cmd}`);
process.exit(2);
