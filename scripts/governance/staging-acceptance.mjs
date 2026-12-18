#!/usr/bin/env node
/**
 * ADALA-MASTER-ENGINEERING-001 — Laboratory F/G staging acceptance probe.
 *
 * Fail-closed: without STAGING_BASE_URL (default https://staging.adalahai.com)
 * reachability, exits 2 (BLOCKED) rather than claiming PASS.
 *
 * Optional Basic Auth: STAGING_BASIC_AUTH_USER / STAGING_BASIC_AUTH_PASS
 * Never logs secret values.
 */
import assert from "node:assert/strict";

const BASE = (process.env.STAGING_BASE_URL || "https://staging.adalahai.com").replace(/\/$/, "");
const user = process.env.STAGING_BASIC_AUTH_USER || "";
const pass = process.env.STAGING_BASIC_AUTH_PASS || "";

function authHeaders() {
  if (!user || !pass) return {};
  const token = Buffer.from(`${user}:${pass}`, "utf8").toString("base64");
  return { Authorization: `Basic ${token}` };
}

async function probe(path, { expectOk = true } = {}) {
  const url = `${BASE}${path}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(url, {
      redirect: "manual",
      headers: { ...authHeaders(), Accept: "text/html,application/json" },
      signal: ctrl.signal,
    });
    return { url, status: res.status, ok: res.ok, headers: res.headers };
  } finally {
    clearTimeout(t);
  }
}

const results = [];
function record(name, result, detail) {
  results.push({ name, result, detail });
  const mark = result === "VERIFIED PASS" ? "PASS" : result;
  console.log(`[${mark}] ${name} — ${detail}`);
}

async function main() {
  console.log(`staging-acceptance → ${BASE}`);
  try {
    const root = await probe("/");
    if (root.status === 0) throw new Error("unreachable");
    record("G11.root", "VERIFIED PASS", `HTTP ${root.status}`);
  } catch (e) {
    record(
      "G11.root",
      "BLOCKED",
      `unreachable (${e?.cause?.code || e?.name || e?.message || "error"})`,
    );
    printMatrix();
    process.exit(2);
  }

  try {
    const sandbox = await probe("/sandbox");
    assert.ok(sandbox.status > 0);
    const pass =
      sandbox.status >= 200 && sandbox.status < 400
        ? "VERIFIED PASS"
        : sandbox.status === 401 || sandbox.status === 403
          ? "BLOCKED"
          : "VERIFIED FAIL";
    record("G11.sandbox", pass, `HTTP ${sandbox.status}`);
  } catch (e) {
    record("G11.sandbox", "BLOCKED", String(e.message || e));
  }

  try {
    const health = await probe("/api/healthz");
    const pass =
      health.status === 200
        ? "VERIFIED PASS"
        : health.status === 401 || health.status === 403
          ? "BLOCKED"
          : "VERIFIED FAIL";
    record("G11.healthz", pass, `HTTP ${health.status}`);
  } catch (e) {
    record("G11.healthz", "BLOCKED", String(e.message || e));
  }

  // Unauthorized protected API must fail closed (401/403), not 200.
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15_000);
    const res = await fetch(`${BASE}/api/cases?limit=1`, {
      headers: { Accept: "application/json" },
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const pass =
      res.status === 401 || res.status === 403
        ? "VERIFIED PASS"
        : res.status === 200
          ? "VERIFIED FAIL"
          : "NOT VERIFIED";
    record("G05.unauth_cases", pass, `HTTP ${res.status}`);
  } catch (e) {
    record("G05.unauth_cases", "BLOCKED", String(e.message || e));
  }

  printMatrix();
  const blocked = results.some((r) => r.result === "BLOCKED");
  const failed = results.some((r) => r.result === "VERIFIED FAIL");
  if (failed) process.exit(1);
  if (blocked) process.exit(2);
  process.exit(0);
}

function printMatrix() {
  console.log("\nEvidence matrix:");
  for (const r of results) {
    console.log(`  ${r.name}\t${r.result}\t${r.detail}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
