#!/usr/bin/env node
/**
 * Fail-closed Gate 10 qualification.
 * Requires a successful check from CI — PR Metadata on the expected head SHA,
 * then revalidates the current authoritative PR title.
 *
 * Env: GH_TOKEN, GITHUB_REPOSITORY, HEAD_SHA, PR_NUMBER
 */
import { spawnSync } from "node:child_process";
import { validatePrTitle } from "./validate-pr-title.mjs";

export const GATE10_NAME = "Gate 10 — Commit Convention";
export const GATE10_WORKFLOW = "CI — PR Metadata";

export function selectGate10Check(runs, { headSha, workflowRunIds }) {
  const eligible = (runs ?? []).filter((run) => {
    if (run?.name !== GATE10_NAME) return false;
    if (run?.head_sha !== headSha) return false;
    if (run?.app?.slug !== "github-actions") return false;
    if (run?.status !== "completed") return false;
    if (run?.conclusion === "skipped") return false;
    const runId = workflowRunId(run?.details_url);
    return runId != null && workflowRunIds.has(runId);
  });
  eligible.sort((a, b) =>
    String(b.completed_at || "").localeCompare(String(a.completed_at || "")),
  );
  return eligible[0] ?? null;
}

export function workflowRunId(detailsUrl) {
  const match = String(detailsUrl ?? "").match(/\/actions\/runs\/(\d+)/);
  return match ? match[1] : null;
}

function ghJson(args) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const r = spawnSync("gh", ["api", ...args], {
    encoding: "utf8",
    env: { ...process.env, GH_TOKEN: token },
  });
  if (r.status !== 0) throw new Error(r.stderr || `gh api failed: ${args.join(" ")}`);
  return JSON.parse(r.stdout || "null");
}

function loadWorkflowRunIds(repo, headSha) {
  const data = ghJson([
    `repos/${repo}/actions/runs?head_sha=${headSha}&per_page=50`,
  ]);
  const ids = new Set();
  for (const run of data.workflow_runs ?? []) {
    if (run.name === GATE10_WORKFLOW && run.head_sha === headSha) {
      ids.add(String(run.id));
    }
  }
  return ids;
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const sha = process.env.HEAD_SHA;
  const prNumber = process.env.PR_NUMBER;
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!repo || !sha || !prNumber || !token) {
    console.error("missing repository, head SHA, PR number, or token");
    process.exit(1);
  }

  const deadline = Date.now() + Number(process.env.GATE10_WAIT_MS || 180000);
  while (Date.now() < deadline) {
    const payload = ghJson([`repos/${repo}/commits/${sha}/check-runs?per_page=100`]);
    const workflowRunIds = loadWorkflowRunIds(repo, sha);
    const pending = (payload.check_runs ?? []).some(
      (run) =>
        run.name === GATE10_NAME &&
        run.head_sha === sha &&
        run.status !== "completed" &&
        workflowRunIds.has(workflowRunId(run.details_url) ?? ""),
    );
    const selected = selectGate10Check(payload.check_runs ?? [], {
      headSha: sha,
      workflowRunIds,
    });
    if (selected) {
      if (selected.conclusion !== "success") {
        console.error(`Gate 10 ${selected.conclusion} on ${sha}`);
        process.exit(1);
      }
      const pr = ghJson([`repos/${repo}/pulls/${prNumber}`]);
      if (String(pr.number) !== String(prNumber) || pr.head?.sha !== sha) {
        console.error("PR identity or head SHA mismatch");
        process.exit(1);
      }
      const title = validatePrTitle(pr.title ?? "");
      if (!title.ok) {
        console.error(`current PR title rejected (${title.reason})`);
        process.exit(1);
      }
      console.log(`Gate 10 provenance and current title accepted for PR ${prNumber} @ ${sha}`);
      process.exit(0);
    }
    if (!pending) {
      // keep waiting until deadline; metadata workflow may still be starting
    }
    spawnSync("sleep", ["5"]);
  }
  console.error("Gate 10 metadata check missing, pending, or mismatched");
  process.exit(1);
}

const isMain = process.argv[1]?.endsWith("require-gate10-check.mjs");
if (isMain) {
  main().catch((e) => {
    console.error(String(e?.message || e));
    process.exit(1);
  });
}
