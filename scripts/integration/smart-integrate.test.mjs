#!/usr/bin/env node
/**
 * ASIE-001 engine regression tests on disposable Git repositories.
 * Run: node scripts/integration/smart-integrate.test.mjs
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  classifyRelationship,
  mergePackageJson,
  simulateCumulative,
  candidateIdentity,
  deploymentAuthorized,
  git,
  revParse,
} from "./smart-integrate.mjs";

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

function sh(cwd, args, env = {}) {
  const r = spawnSync(args[0], args.slice(1), {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@local",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@local",
      ...env,
    },
  });
  if (r.status !== 0) throw new Error(`${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  return r.stdout;
}

function initRepo() {
  const dir = mkdtempSync(join(tmpdir(), "asie-repo-"));
  sh(dir, ["git", "init", "-b", "develop"]);
  sh(dir, ["git", "config", "user.email", "t@local"]);
  sh(dir, ["git", "config", "user.name", "t"]);
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src", "a.txt"), "base-a\n");
  writeFileSync(join(dir, "src", "b.txt"), "base-b\n");
  writeFileSync(
    join(dir, "package.json"),
    `${JSON.stringify({ name: "demo", scripts: { test: "node src/a.txt" } }, null, 2)}\n`,
  );
  writeFileSync(join(dir, "src", "keep.mjs"), "export {}\n");
  sh(dir, ["git", "add", "."]);
  sh(dir, ["git", "commit", "-m", "base"]);
  return dir;
}

function branchCommit(dir, branch, files, message) {
  sh(dir, ["git", "checkout", "-B", branch, "develop"]);
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), contents);
  }
  sh(dir, ["git", "add", "."]);
  sh(dir, ["git", "commit", "-m", message]);
  const sha = sh(dir, ["git", "rev-parse", "HEAD"]).trim();
  sh(dir, ["git", "checkout", "develop"]);
  return sha;
}

console.log("ASIE-001 smart-integrate tests");

check("1 independent changes merge cleanly", () => {
  const dir = initRepo();
  try {
    const a = branchCommit(dir, "a", { "src/a.txt": "A\n" }, "a");
    const b = branchCommit(dir, "b", { "src/b.txt": "B\n" }, "b");
    const rel = classifyRelationship(dir, "develop", a, b);
    assert.equal(rel.class, "INDEPENDENT");
    const sim = simulateCumulative({ repo: dir, base: "develop", heads: [a, b] });
    assert.equal(sim.ok, true);
    assert.equal(sim.status, "CANDIDATE_READY");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("2 independent package.json additions survive", () => {
  const merged = mergePackageJson(
    JSON.stringify({ scripts: { test: "node a.mjs" } }),
    JSON.stringify({ scripts: { test: "node a.mjs", "test:one": "node src/one.mjs" } }),
    JSON.stringify({ scripts: { test: "node a.mjs", "test:two": "node src/two.mjs" } }),
  );
  assert.equal(merged.ok, true);
  assert.equal(merged.json.scripts["test:one"], "node src/one.mjs");
  assert.equal(merged.json.scripts["test:two"], "node src/two.mjs");
});

check("3 conflicting values for one JSON key fail closed", () => {
  const merged = mergePackageJson(
    JSON.stringify({ scripts: { test: "node a.mjs" } }),
    JSON.stringify({ scripts: { test: "node ours.mjs" } }),
    JSON.stringify({ scripts: { test: "node theirs.mjs" } }),
  );
  assert.equal(merged.ok, false);
  assert.match(merged.reason, /scripts\.test/);
});

check("4 dependent changes integrate in valid order", () => {
  const dir = initRepo();
  try {
    const a = branchCommit(dir, "a", { "src/a.txt": "A\n" }, "a");
    sh(dir, ["git", "checkout", "-B", "b", a]);
    writeFileSync(join(dir, "src", "b.txt"), "B\n");
    sh(dir, ["git", "add", "."]);
    sh(dir, ["git", "commit", "-m", "b"]);
    const b = sh(dir, ["git", "rev-parse", "HEAD"]).trim();
    sh(dir, ["git", "checkout", "develop"]);
    const rel = classifyRelationship(dir, "develop", a, b);
    assert.equal(rel.class, "DEPENDENT");
    const sim = simulateCumulative({ repo: dir, base: "develop", heads: [a, b] });
    assert.equal(sim.ok, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("5 duplicate changes are detected", () => {
  const dir = initRepo();
  try {
    const a = branchCommit(dir, "a", { "src/a.txt": "same\n" }, "a");
    const b = branchCommit(dir, "b", { "src/a.txt": "same\n" }, "b-dup");
    const rel = classifyRelationship(dir, "develop", a, b);
    assert.equal(rel.class, "DUPLICATED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("6 ambiguous semantic conflicts require review", () => {
  const dir = initRepo();
  try {
    mkdirSync(join(dir, "artifacts/api-server/src/modules/legal-core"), { recursive: true });
    writeFileSync(join(dir, "artifacts/api-server/src/modules/legal-core/cases.ts"), "base\n");
    sh(dir, ["git", "add", "."]);
    sh(dir, ["git", "commit", "-m", "cases base"]);
    const a = branchCommit(dir, "a", { "artifacts/api-server/src/modules/legal-core/cases.ts": "ours\n" }, "ours");
    const b = branchCommit(dir, "b", { "artifacts/api-server/src/modules/legal-core/cases.ts": "theirs\n" }, "theirs");
    const rel = classifyRelationship(dir, "develop", a, b);
    assert.equal(rel.class, "CONFLICTING");
    const sim = simulateCumulative({ repo: dir, base: "develop", heads: [a, b] });
    assert.equal(sim.ok, false);
    assert.equal(sim.status, "SEMANTIC_REVIEW_REQUIRED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("7 security-sensitive changes are not silently resolved", () => {
  const dir = initRepo();
  try {
    writeFileSync(join(dir, "src", "case.service.ts"), "base\n");
    sh(dir, ["git", "add", "."]);
    sh(dir, ["git", "commit", "-m", "svc"]);
    const a = branchCommit(dir, "a", { "src/case.service.ts": "tenant A\n" }, "a");
    const b = branchCommit(dir, "b", { "src/case.service.ts": "tenant B\n" }, "b");
    const sim = simulateCumulative({ repo: dir, base: "develop", heads: [a, b] });
    assert.equal(sim.ok, false);
    assert.equal(sim.status, "SEMANTIC_REVIEW_REQUIRED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("8 original branches remain unchanged", () => {
  const dir = initRepo();
  try {
    const a = branchCommit(dir, "keep-a", { "src/a.txt": "A\n" }, "a");
    const b = branchCommit(dir, "keep-b", { "src/b.txt": "B\n" }, "b");
    simulateCumulative({ repo: dir, base: "develop", heads: ["keep-a", "keep-b"] });
    assert.equal(revParse(dir, "keep-a"), a);
    assert.equal(revParse(dir, "keep-b"), b);
    assert.equal(revParse(dir, "develop"), revParse(dir, "develop"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("9 failed simulations leave no unsafe state", () => {
  const dir = initRepo();
  try {
    const before = revParse(dir, "develop");
    const a = branchCommit(dir, "a", { "src/a.txt": "A1\n" }, "a");
    const b = branchCommit(dir, "b", { "src/a.txt": "A2\n" }, "b");
    const sim = simulateCumulative({ repo: dir, base: "develop", heads: [a, b] });
    assert.equal(sim.ok, false);
    assert.equal(revParse(dir, "develop"), before);
    const wt = git(["worktree", "list"], { cwd: dir }).stdout;
    assert.equal(wt.includes("adala-integrate-"), false);
    const status = git(["status", "--porcelain"], { cwd: dir }).stdout.trim();
    assert.equal(status, "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("10 candidate identity changes when inputs change", () => {
  const a = candidateIdentity({ baseSha: "b1", heads: ["h1"], treeSha: "t1" });
  const b = candidateIdentity({ baseSha: "b1", heads: ["h2"], treeSha: "t1" });
  const c = candidateIdentity({ baseSha: "b2", heads: ["h1"], treeSha: "t1" });
  assert.notEqual(a, b);
  assert.notEqual(a, c);
});

check("11 missing mandatory evidence cannot authorize deployment", () => {
  assert.equal(deploymentAuthorized({}), false);
  assert.equal(deploymentAuthorized({ productionAutoPromote: true }), false);
  assert.equal(
    deploymentAuthorized({
      productionAutoPromote: true,
      activationGatesExit0: true,
      runtimeShaVerified: true,
      healthVerified: true,
    }),
    true,
  );
});

check("12 temporary worktrees are safely cleaned up", () => {
  const dir = initRepo();
  try {
    const a = branchCommit(dir, "a", { "src/a.txt": "A\n" }, "a");
    simulateCumulative({ repo: dir, base: "develop", heads: [a] });
    const wt = git(["worktree", "list"], { cwd: dir }).stdout;
    assert.equal((wt.match(/adala-integrate-/g) || []).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

check("package.json conflict in cumulative merge is structurally resolved", () => {
  const dir = initRepo();
  try {
    writeFileSync(join(dir, "src", "one.mjs"), "export {}\n");
    writeFileSync(join(dir, "src", "two.mjs"), "export {}\n");
    sh(dir, ["git", "add", "."]);
    sh(dir, ["git", "commit", "-m", "scripts"]);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const a = branchCommit(
      dir,
      "a",
      {
        "package.json": `${JSON.stringify({ ...pkg, scripts: { ...pkg.scripts, "test:one": "node src/one.mjs" } }, null, 2)}\n`,
      },
      "one",
    );
    const b = branchCommit(
      dir,
      "b",
      {
        "package.json": `${JSON.stringify({ ...pkg, scripts: { ...pkg.scripts, "test:two": "node src/two.mjs" } }, null, 2)}\n`,
      },
      "two",
    );
    const sim = simulateCumulative({ repo: dir, base: "develop", heads: [a, b] });
    assert.equal(sim.ok, true, sim.reason || sim.status);
    assert.ok(sim.resolutions.some((r) => r.file === "package.json"));
    const show = git(["show", `${sim.candidateSha}:package.json`], { cwd: dir }).stdout;
    const merged = JSON.parse(show);
    assert.equal(merged.scripts["test:one"], "node src/one.mjs");
    assert.equal(merged.scripts["test:two"], "node src/two.mjs");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`\n${pass} checks passed`);
if (process.exitCode) process.exit(process.exitCode);
