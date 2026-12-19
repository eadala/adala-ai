#!/usr/bin/env node
/**
 * ADALA-ASIE-001 — lightweight integration predictor and simulator.
 *
 * Read-only by default. Never pushes, never merges protected branches,
 * never authorizes deployment.
 *
 *   node scripts/integration/smart-integrate.mjs --base origin/develop --head <sha> [--head <sha>...]
 *   node scripts/integration/smart-integrate.mjs --base origin/develop --head a --head b --write-candidate
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SECURITY_PATH =
  /(^|\/)(cases\.ts|case\.service\.ts|case\.repository\.ts|calendar\.ts|clients\.ts|tenant|rbac|auth)/i;
const SEMANTIC_PATH =
  /(cases\.ts|case\.service\.ts|case\.repository\.ts|case-detail\.tsx|cases\.tsx|timeline\.ts|case\.events\.ts)$/;

export function git(args, opts = {}) {
  const r = spawnSync("git", args, {
    encoding: "utf8",
    cwd: opts.cwd,
    env: { ...process.env, ...(opts.env ?? {}) },
  });
  return {
    status: r.status ?? 1,
    stdout: r.stdout ?? "",
    stderr: r.stderr ?? "",
  };
}

export function revParse(repo, ref) {
  const r = git(["rev-parse", ref], { cwd: repo });
  if (r.status !== 0) throw new Error(`unknown ref ${ref}: ${r.stderr.trim()}`);
  return r.stdout.trim();
}

export function changedFiles(repo, base, head) {
  const r = git(["diff", "--name-only", `${base}...${head}`], { cwd: repo });
  if (r.status !== 0) throw new Error(r.stderr.trim());
  return r.stdout.split("\n").map((s) => s.trim()).filter(Boolean);
}

export function patchId(repo, base, head) {
  const diff = git(["diff", `${base}...${head}`], { cwd: repo });
  if (diff.status !== 0) throw new Error(diff.stderr.trim());
  const id = spawnSync("git", ["patch-id", "--stable"], {
    encoding: "utf8",
    cwd: repo,
    input: diff.stdout,
  });
  return (id.stdout || "").trim().split(/\s+/)[0] || "";
}

function isAncestor(repo, maybeAncestor, ref) {
  return git(["merge-base", "--is-ancestor", maybeAncestor, ref], { cwd: repo }).status === 0;
}

export function mergeTree(repo, a, b) {
  const r = git(["merge-tree", "--write-tree", "--name-only", a, b], { cwd: repo });
  const lines = r.stdout.split("\n");
  const tree = (lines[0] || "").trim();
  const conflicted = [];
  for (const line of lines.slice(1)) {
    if (!line.trim()) break;
    if (!line.startsWith("Auto-merging") && !line.startsWith("CONFLICT")) {
      conflicted.push(line.trim());
    }
  }
  return {
    ok: r.status === 0,
    tree: r.status === 0 ? tree : null,
    conflicted,
    raw: `${r.stdout}${r.stderr}`,
  };
}

function threeWayKey(baseVal, oursVal, theirsVal) {
  const b = JSON.stringify(baseVal);
  const o = JSON.stringify(oursVal);
  const t = JSON.stringify(theirsVal);
  if (o === t) return { ok: true, value: oursVal };
  if (o === b) return { ok: true, value: theirsVal };
  if (t === b) return { ok: true, value: oursVal };
  return { ok: false };
}

export function mergePackageJson(baseText, oursText, theirsText) {
  let base;
  let ours;
  let theirs;
  try {
    base = JSON.parse(baseText || "{}");
    ours = JSON.parse(oursText);
    theirs = JSON.parse(theirsText);
  } catch (e) {
    return { ok: false, reason: `invalid JSON: ${e.message}` };
  }

  const out = { ...ours };
  const keys = new Set([...Object.keys(ours), ...Object.keys(theirs), ...Object.keys(base)]);
  for (const key of keys) {
    if (key === "scripts" || key === "dependencies" || key === "devDependencies") continue;
    const picked = threeWayKey(base[key], ours[key], theirs[key]);
    if (!picked.ok) return { ok: false, reason: `conflicting key ${key}` };
    if (picked.value === undefined) delete out[key];
    else out[key] = picked.value;
  }

  for (const mapName of ["scripts", "dependencies", "devDependencies"]) {
    const baseMap = base[mapName] ?? {};
    const oursMap = ours[mapName] ?? {};
    const theirsMap = theirs[mapName] ?? {};
    if (!ours[mapName] && !theirs[mapName]) continue;
    const merged = { ...oursMap };
    const mapKeys = new Set([...Object.keys(oursMap), ...Object.keys(theirsMap), ...Object.keys(baseMap)]);
    for (const key of mapKeys) {
      const picked = threeWayKey(baseMap[key], oursMap[key], theirsMap[key]);
      if (!picked.ok) {
        return { ok: false, reason: `conflicting ${mapName}.${key}` };
      }
      if (picked.value === undefined) delete merged[key];
      else merged[key] = picked.value;
    }
    out[mapName] = merged;
  }

  return { ok: true, text: `${JSON.stringify(out, null, 2)}\n`, json: out };
}

export function verifyPackageScripts(pkgDir, pkg) {
  const missing = [];
  for (const [name, cmd] of Object.entries(pkg.scripts ?? {})) {
    const matches = String(cmd).matchAll(/(?:^|[\s])((?:src|scripts)\/[^\s]+)/g);
    for (const m of matches) {
      const rel = m[1].replace(/["']/g, "");
      if (!existsSync(join(pkgDir, rel))) missing.push(`${name} -> ${rel}`);
    }
  }
  return missing;
}

export function classifyRelationship(repo, base, left, right) {
  const leftSha = revParse(repo, left);
  const rightSha = revParse(repo, right);
  if (leftSha === rightSha) return { class: "DUPLICATED", files: [] };

  const leftFiles = changedFiles(repo, base, leftSha);
  const rightFiles = changedFiles(repo, base, rightSha);
  const overlap = leftFiles.filter((f) => rightFiles.includes(f));
  const security = [...leftFiles, ...rightFiles].some((f) => SECURITY_PATH.test(f));

  if (patchId(repo, base, leftSha) && patchId(repo, base, leftSha) === patchId(repo, base, rightSha)) {
    return { class: "DUPLICATED", files: overlap, security };
  }
  if (isAncestor(repo, leftSha, rightSha) || isAncestor(repo, rightSha, leftSha)) {
    return { class: "DEPENDENT", files: overlap, security };
  }

  const mt = mergeTree(repo, leftSha, rightSha);
  if (!mt.ok) {
    const semantic = mt.conflicted.some((f) => SEMANTIC_PATH.test(f));
    return {
      class: semantic ? "CONFLICTING" : "OVERLAPPING",
      files: mt.conflicted,
      security,
      semantic,
      structuralOnly: mt.conflicted.every((f) => f.endsWith("package.json")),
    };
  }
  if (overlap.length) {
    return { class: security ? "SECURITY_SENSITIVE" : "OVERLAPPING", files: overlap, security };
  }
  return { class: "INDEPENDENT", files: [], security };
}

export function candidateIdentity({ baseSha, heads, treeSha }) {
  return createHash("sha256")
    .update([baseSha, ...heads, treeSha].join("\n"))
    .digest("hex");
}

export function deploymentAuthorized(evidence = {}) {
  return Boolean(
    evidence.productionAutoPromote === true &&
      evidence.activationGatesExit0 === true &&
      evidence.runtimeShaVerified === true &&
      evidence.healthVerified === true,
  );
}

export function impactTests(files) {
  const tests = new Set();
  const joined = files.join("\n");
  if (/cases\.ts|caseHearing|hearing/i.test(joined)) tests.add("test:case-hearing-ownership");
  if (/timeline|case\.events/i.test(joined)) tests.add("test:case-timeline-contract");
  if (/clientId|case\.service|cases\.tsx/i.test(joined)) tests.add("test:case-client-link");
  if (/assignedTo|case\.repository|case-detail/i.test(joined)) tests.add("test:case-assignee-ui");
  if (/calendar\.ts|clients\.ts/i.test(joined)) tests.add("test:calendar-office-scope");
  if (/case-detail|document/i.test(joined)) tests.add("test:case-doc-download-auth");
  tests.add("test:lab004-case-http");
  return [...tests];
}

function stageText(worktree, stage, file) {
  const r = git(["show", `:${stage}:${file}`], { cwd: worktree });
  return r.status === 0 ? r.stdout : null;
}

function resolvePackageJsonConflict(worktree, file) {
  const baseText = stageText(worktree, 1, file) ?? "{}\n";
  const oursText = stageText(worktree, 2, file);
  const theirsText = stageText(worktree, 3, file);
  if (oursText == null || theirsText == null) {
    return { ok: false, reason: `missing merge stages for ${file}` };
  }
  const merged = mergePackageJson(baseText, oursText, theirsText);
  if (!merged.ok) return merged;
  writeFileSync(join(worktree, file), merged.text);
  const missing = verifyPackageScripts(dirname(join(worktree, file)), merged.json);
  if (missing.length) return { ok: false, reason: `missing script files: ${missing.join(", ")}` };
  return { ok: true };
}

export function simulateCumulative({
  repo,
  base,
  heads,
  writeCandidate = false,
}) {
  const started = Date.now();
  const baseSha = revParse(repo, base);
  const headShas = heads.map((h) => revParse(repo, h));
  const originalHeads = Object.fromEntries(heads.map((h, i) => [h, headShas[i]]));
  const worktrees = [];
  const resolutions = [];
  const semantic = [];

  const cleanup = () => {
    for (const wt of worktrees) {
      git(["worktree", "remove", "--force", wt], { cwd: repo });
      rmSync(wt, { recursive: true, force: true });
    }
  };

  try {
    const wt = mkdtempSync(join(tmpdir(), "adala-integrate-"));
    worktrees.push(wt);
    const add = git(["worktree", "add", "--detach", wt, baseSha], { cwd: repo });
    if (add.status !== 0) throw new Error(add.stderr.trim());

    for (const head of headShas) {
      const merge = git(["merge", "--no-ff", "--no-edit", head], {
        cwd: wt,
        env: { GIT_AUTHOR_NAME: "asie", GIT_AUTHOR_EMAIL: "asie@local", GIT_COMMITTER_NAME: "asie", GIT_COMMITTER_EMAIL: "asie@local" },
      });
      if (merge.status === 0) continue;

      const conflicted = git(["diff", "--name-only", "--diff-filter=U"], { cwd: wt })
        .stdout.split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      const structural = conflicted.length > 0 && conflicted.every((f) => f.endsWith("package.json"));
      if (!structural) {
        git(["merge", "--abort"], { cwd: wt });
        semantic.push({ head, files: conflicted });
        return {
          ok: false,
          status: "SEMANTIC_REVIEW_REQUIRED",
          baseSha,
          heads: headShas,
          semantic,
          resolutions,
          elapsedMs: Date.now() - started,
          originalHeads,
        };
      }

      for (const file of conflicted) {
        const resolved = resolvePackageJsonConflict(wt, file);
        if (!resolved.ok) {
          git(["merge", "--abort"], { cwd: wt });
          return {
            ok: false,
            status: "STRUCTURAL_FAIL_CLOSED",
            reason: resolved.reason,
            file,
            baseSha,
            heads: headShas,
            elapsedMs: Date.now() - started,
            originalHeads,
          };
        }
        git(["add", file], { cwd: wt });
        resolutions.push({ head, file, kind: "package.json-three-way" });
      }
      const cont = git(["commit", "--no-edit"], {
        cwd: wt,
        env: { GIT_AUTHOR_NAME: "asie", GIT_AUTHOR_EMAIL: "asie@local", GIT_COMMITTER_NAME: "asie", GIT_COMMITTER_EMAIL: "asie@local" },
      });
      if (cont.status !== 0) throw new Error(cont.stderr.trim() || "merge commit failed");
    }

    const candidateSha = revParse(wt, "HEAD");
    const treeSha = revParse(wt, "HEAD^{tree}");
    const files = changedFiles(repo, baseSha, candidateSha);
    const result = {
      ok: true,
      status: "CANDIDATE_READY",
      baseSha,
      heads: headShas,
      candidateSha,
      treeSha,
      identity: candidateIdentity({ baseSha, heads: headShas, treeSha }),
      resolutions,
      files,
      impactTests: impactTests(files),
      elapsedMs: Date.now() - started,
      originalHeads,
      deployAuthorized: deploymentAuthorized({}),
    };

    if (writeCandidate) {
      const branch = `asie-candidate-${result.identity.slice(0, 12)}`;
      git(["branch", "-f", branch, candidateSha], { cwd: repo });
      result.candidateBranch = branch;
    }
    return result;
  } finally {
    cleanup();
    for (const [ref, sha] of Object.entries(originalHeads)) {
      const now = revParse(repo, ref);
      if (now !== sha) throw new Error(`original head moved: ${ref}`);
    }
    void baseSha;
  }
}

export function buildGraph(repo, base, heads) {
  const nodes = heads.map((h) => {
    const sha = revParse(repo, h);
    const files = changedFiles(repo, revParse(repo, base), sha);
    return {
      ref: h,
      sha,
      files,
      security: files.some((f) => SECURITY_PATH.test(f)),
    };
  });
  const edges = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      edges.push({
        left: nodes[i].ref,
        right: nodes[j].ref,
        ...classifyRelationship(repo, revParse(repo, base), nodes[i].sha, nodes[j].sha),
      });
    }
  }
  return { base: revParse(repo, base), nodes, edges };
}

function parseArgs(argv) {
  const out = { heads: [], writeCandidate: false, json: false, base: "HEAD" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base") out.base = argv[++i];
    else if (a === "--head") out.heads.push(argv[++i]);
    else if (a === "--write-candidate") out.writeCandidate = true;
    else if (a === "--json") out.json = true;
  }
  return out;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.heads.length) {
    console.error("usage: smart-integrate.mjs --base <ref> --head <ref> [--head <ref>...] [--write-candidate] [--json]");
    process.exit(2);
  }
  const repo = process.cwd();
  const graph = buildGraph(repo, args.base, args.heads);
  const sim = simulateCumulative({
    repo,
    base: args.base,
    heads: args.heads,
    writeCandidate: args.writeCandidate,
  });
  const report = { graph, simulation: sim };
  if (args.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`BASE ${graph.base}`);
    for (const n of graph.nodes) console.log(`NODE ${n.ref} ${n.sha.slice(0, 8)} files=${n.files.length} security=${n.security}`);
    for (const e of graph.edges) console.log(`EDGE ${e.left} × ${e.right} ${e.class} ${(e.files || []).join(",")}`);
    console.log(`SIM ${sim.status} candidate=${sim.candidateSha ?? "-"} tree=${sim.treeSha ?? "-"} id=${sim.identity ?? "-"} ms=${sim.elapsedMs}`);
    if (sim.reason) console.log(`REASON ${sim.reason}`);
    if (sim.resolutions?.length) console.log(`STRUCTURAL ${sim.resolutions.map((r) => r.file).join(",")}`);
    if (sim.semantic?.length) console.log(`SEMANTIC ${JSON.stringify(sim.semantic)}`);
    console.log(`DEPLOY_AUTHORIZED ${sim.deployAuthorized === true}`);
  }
  process.exit(sim.ok ? 0 : 1);
}
