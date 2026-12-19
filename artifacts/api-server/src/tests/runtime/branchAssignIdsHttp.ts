/* eslint-disable @typescript-eslint/no-explicit-any -- local HTTP harness */
/**
 * Branch case transfer and client assignment must use the real identifier types.
 * Run: pnpm --filter @workspace/api-server run test:branch-assign-ids
 */
import express from "express";
import http from "node:http";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

process.env.NODE_ENV = "test";
process.env.ADALA_HTTP_SECURITY_TEST = "1";
process.env.ADALA_SKIP_CRON_SIDE_EFFECTS = "1";
delete process.env.CLERK_SECRET_KEY;

const SECRET = "branch-assign-ids-secret";
process.env.ADALA_TEST_AUTH_SECRET = SECRET;

const OFFICE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const OFFICE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const OWNER_A = "branch-owner-a";
const OWNER_B = "branch-owner-b";
const CASE_LEGACY = "legacy-case-9";
const CLIENT_A = "33333333-3333-4333-8333-333333333333";
const CLIENT_B = "44444444-4444-4444-8444-444444444444";
const BRANCH_A = "55555555-5555-4555-8555-555555555555";
const DB_NAME = `adala_branch_assign_${process.pid}`;
const APP_ROLE = `adala_branch_assign_app_${process.pid}`;
const APP_PASS = "branch_assign_app";
const ROOT = resolve(process.cwd(), "../..");

function psql(args: string[], input?: string) {
  const r = spawnSync("sudo", ["-n", "-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", ...args], {
    encoding: "utf8",
    input,
  });
  if ((r.status ?? 1) !== 0) throw new Error(`${r.stdout || ""}${r.stderr || ""}`);
  return `${r.stdout || ""}`;
}

function cleanup() {
  spawnSync("sudo", ["-n", "-u", "postgres", "psql", "-c", `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${DB_NAME}' AND pid<>pg_backend_pid();`]);
  spawnSync("sudo", ["-n", "-u", "postgres", "psql", "-c", `DROP DATABASE IF EXISTS ${DB_NAME};`]);
  spawnSync("sudo", ["-n", "-u", "postgres", "psql", "-c", `DROP ROLE IF EXISTS ${APP_ROLE};`]);
}

async function main() {
  const ping = spawnSync("sudo", ["-n", "-u", "postgres", "psql", "-c", "SELECT 1"], { encoding: "utf8" });
  if (ping.status !== 0) {
    console.error("BLOCKED: local postgres not reachable");
    process.exit(2);
  }

  cleanup();
  psql(["-c", `CREATE DATABASE ${DB_NAME};`]);
  const listed = spawnSync("bash", ["-lc", `source "${ROOT}/scripts/db/required-migrations.sh" && list_required_migrations "${ROOT}/artifacts/api-server/migrations"`], { encoding: "utf8" });
  if (listed.status !== 0) throw new Error(listed.stderr || "migration list failed");
  for (const base of listed.stdout.split("\n").map((line) => line.trim()).filter(Boolean)) {
    psql(["-d", DB_NAME, "-f", `${ROOT}/artifacts/api-server/migrations/${base}`]);
  }

  psql(["-d", DB_NAME], `
CREATE ROLE ${APP_ROLE} LOGIN PASSWORD '${APP_PASS}' NOSUPERUSER BYPASSRLS;
GRANT USAGE ON SCHEMA public TO ${APP_ROLE};
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_ROLE};
INSERT INTO office_members (office_id, user_id, role, status) VALUES
  ('${OFFICE_A}', '${OWNER_A}', 'owner', 'active'),
  ('${OFFICE_B}', '${OWNER_B}', 'owner', 'active');
INSERT INTO office_branches (id, office_id, name, status) VALUES
  ('${BRANCH_A}', '${OFFICE_A}', 'فرع أ', 'active');
INSERT INTO cases (id, title, office_id) VALUES
  ('${CASE_LEGACY}', 'قضية قديمة', '${OFFICE_A}');
INSERT INTO clients (id, full_name, office_id) VALUES
  ('${CLIENT_A}', 'موكل أ', '${OFFICE_A}'),
  ('${CLIENT_B}', 'موكل ب', '${OFFICE_B}');
`);

  process.env.DATABASE_URL = `postgresql://${APP_ROLE}:${APP_PASS}@127.0.0.1:5432/${DB_NAME}`;
  const { default: branchesRouter } = await import("../../modules/platform/branches");
  const app = express();
  app.use(express.json());
  app.use("/api", branchesRouter);
  const server = await new Promise<http.Server>((resolveServer) => {
    const started = app.listen(0, "127.0.0.1", () => resolveServer(started));
  });
  const port = (server.address() as { port: number }).port;

  async function post(path: string, user: string, tenant: string, body: unknown) {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-adala-test-auth": SECRET,
        "x-adala-test-user": user,
        "x-tenant-id": tenant,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* keep text */ }
    return { status: res.status, json, text };
  }

  try {
    const transferred = await post("/api/branches/transfer-case", OWNER_A, OFFICE_A, {
      case_id: CASE_LEGACY,
      target_branch_id: BRANCH_A,
    });
    assert.equal(transferred.status, 200, transferred.text);
    const caseBranch = psql(["-d", DB_NAME, "-At", "-c", `SELECT branch_id::text FROM cases WHERE id = '${CASE_LEGACY}'`]).trim();
    assert.equal(caseBranch, BRANCH_A);

    const foreignCase = await post("/api/branches/transfer-case", OWNER_B, OFFICE_B, {
      case_id: CASE_LEGACY,
      target_branch_id: BRANCH_A,
    });
    assert.equal(foreignCase.status, 404, foreignCase.text);

    const assigned = await post("/api/branches/assign-client", OWNER_A, OFFICE_A, {
      client_id: CLIENT_A,
      branch_id: BRANCH_A,
    });
    assert.equal(assigned.status, 200, assigned.text);
    const clientBranch = psql(["-d", DB_NAME, "-At", "-c", `SELECT branch_id::text FROM clients WHERE id = '${CLIENT_A}'`]).trim();
    assert.equal(clientBranch, BRANCH_A);

    const foreignClient = await post("/api/branches/assign-client", OWNER_A, OFFICE_A, {
      client_id: CLIENT_B,
      branch_id: BRANCH_A,
    });
    assert.equal(foreignClient.status, 404, foreignClient.text);

    console.log("PASS branch assignment ids");
  } finally {
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    const { pool } = await import("@workspace/db");
    await (pool as any).end?.().catch(() => {});
    cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  cleanup();
  process.exit(1);
});
