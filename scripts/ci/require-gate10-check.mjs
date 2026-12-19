#!/usr/bin/env node
/**
 * Fail-closed lookup of the current Gate 10 check on a PR head SHA.
 * Env: GH_TOKEN, GITHUB_REPOSITORY, HEAD_SHA
 */
import { spawnSync } from "node:child_process";

const repo = process.env.GITHUB_REPOSITORY;
const sha = process.env.HEAD_SHA;
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!repo || !sha || !token) {
  console.error("missing repository, head SHA, or token");
  process.exit(1);
}

const deadline = Date.now() + Number(process.env.GATE10_WAIT_MS || 180000);
const name = "Gate 10 — Commit Convention";

function listRuns() {
  const r = spawnSync(
    "gh",
    ["api", `repos/${repo}/commits/${sha}/check-runs`, "--jq", ".check_runs"],
    { encoding: "utf8", env: { ...process.env, GH_TOKEN: token } },
  );
  if (r.status !== 0) {
    throw new Error(r.stderr || "check-runs API failed");
  }
  return JSON.parse(r.stdout || "[]");
}

while (Date.now() < deadline) {
  let runs;
  try {
    runs = listRuns();
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(1);
  }
  const matches = runs
    .filter((c) => c.name === name)
    .sort((a, b) => String(b.completed_at || b.started_at).localeCompare(String(a.completed_at || a.started_at)));
  const latest = matches[0];
  if (latest?.status === "completed") {
    if (latest.conclusion === "success") {
      console.log(`Gate 10 success on ${sha}`);
      process.exit(0);
    }
    console.error(`Gate 10 ${latest.conclusion} on ${sha}`);
    process.exit(1);
  }
  spawnSync("sleep", ["5"]);
}

console.error("Gate 10 check missing or still pending");
process.exit(1);
