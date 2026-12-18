#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const root = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();
const breakerPath = resolve(root, "release-guardian/circuit-breaker.json");
const backup = readFileSync(breakerPath, "utf8");

function run(args) {
  return spawnSync(process.execPath, [resolve(root, "scripts/cd/circuit-breaker.mjs"), ...args], {
    encoding: "utf8",
    cwd: root,
  });
}

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`  ✅ ${name}`);
    pass++;
  } catch (e) {
    console.log(`  ❌ ${name}: ${e.message}`);
    fail++;
  }
}

try {
  writeFileSync(
    breakerPath,
    JSON.stringify(
      {
        version: 1,
        state: "closed",
        opened_at_utc: null,
        opened_reason: null,
        opened_by: null,
        suspend_production_promote: false,
        suspend_production_deploy: false,
      },
      null,
      2,
    ) + "\n",
  );

  check("assert-closed passes when closed", () => {
    const r = run(["assert-closed"]);
    assert.equal(r.status, 0);
  });

  check("open sets suspend flags", () => {
    const r = run(["open", "--reason", "test_fail", "--by", "test"]);
    assert.equal(r.status, 0);
    const doc = JSON.parse(readFileSync(breakerPath, "utf8"));
    assert.equal(doc.state, "open");
    assert.equal(doc.suspend_production_deploy, true);
  });

  check("assert-closed fails when open", () => {
    const r = run(["assert-closed"]);
    assert.equal(r.status, 2);
  });

  check("close restores closed state", () => {
    const r = run(["close", "--by", "test"]);
    assert.equal(r.status, 0);
    const doc = JSON.parse(readFileSync(breakerPath, "utf8"));
    assert.equal(doc.state, "closed");
    assert.equal(doc.suspend_production_promote, false);
  });

  check("eligibility soft-skip when auto-promote false", () => {
    const r = spawnSync(
      process.execPath,
      [resolve(root, "scripts/cd/assert-production-eligibility.mjs"), "--soft"],
      { encoding: "utf8", cwd: root, env: { ...process.env } },
    );
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.eligible, false);
    assert.ok(out.blockers.includes("production_auto_promote_disabled"));
  });
} finally {
  writeFileSync(breakerPath, backup);
}

console.log(`RESULT_PASS=${pass} RESULT_FAIL=${fail}`);
process.exit(fail === 0 ? 0 : 1);
