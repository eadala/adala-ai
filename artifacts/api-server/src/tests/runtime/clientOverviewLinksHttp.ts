/* eslint-disable @typescript-eslint/no-explicit-any -- local HTTP harness */
/**
 * Client overview and portal activity must read cases through client_case_links.
 * Run: pnpm --filter @workspace/api-server run test:client-overview-links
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

const SECRET = "client-overview-links-secret";
process.env.ADALA_TEST_AUTH_SECRET = SECRET;

const OFFICE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const OFFICE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const OWNER_A = "overview-owner-a";
const OWNER_B = "overview-owner-b";
const CLIENT_A = "33333333-3333-4333-8333-333333333333";
const CLIENT_B = "44444444-4444-4444-8444-444444444444";
const CASE_LINKED = "legacy-case-9";
const CASE_OTHER = "legacy-case-other";
const PORTAL_ACCOUNT = "portal-acct-1";
const DB_NAME = `adala_client_overview_${process.pid}`;
const APP_ROLE = `adala_client_overview_app_${process.pid}`;
const APP_PASS = "client_overview_app";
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
INSERT INTO client_accounts (id, email, name) VALUES
  ('${PORTAL_ACCOUNT}', 'client-a@example.com', 'موكل أ');
INSERT INTO clients (id, full_name, office_id, email, client_account_id) VALUES
  ('${CLIENT_A}', 'موكل أ', '${OFFICE_A}', 'client-a@example.com', '${PORTAL_ACCOUNT}'),
  ('${CLIENT_B}', 'موكل ب', '${OFFICE_B}', 'client-b@example.com', NULL);
INSERT INTO cases (id, title, case_type, status, office_id) VALUES
  ('${CASE_LINKED}', 'قضية مرتبطة', 'civil', 'open', '${OFFICE_A}'),
  ('${CASE_OTHER}', 'قضية مكتب آخر', 'civil', 'open', '${OFFICE_B}');
INSERT INTO client_case_links (client_id, case_id, office_id) VALUES
  ('${PORTAL_ACCOUNT}', '${CASE_LINKED}', '${OFFICE_A}');
INSERT INTO office_messages (office_id, subject, body, sender_id, sender_name, case_id) VALUES
  ('${OFFICE_A}', 'مراسلة القضية', 'نص المراسلة', '${OWNER_A}', 'مالك أ', '${CASE_LINKED}'),
  ('${OFFICE_B}', 'مراسلة مكتب آخر', 'لا تظهر', '${OWNER_B}', 'مالك ب', '${CASE_OTHER}');
`);

  process.env.DATABASE_URL = `postgresql://${APP_ROLE}:${APP_PASS}@127.0.0.1:5432/${DB_NAME}`;
  const { default: clientsRouter } = await import("../../modules/legal-core/clients");
  const app = express();
  app.use(express.json());
  app.use("/api", clientsRouter);
  const server = await new Promise<http.Server>((resolveServer) => {
    const started = app.listen(0, "127.0.0.1", () => resolveServer(started));
  });
  const port = (server.address() as { port: number }).port;

  async function get(path: string, user: string, tenant: string) {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      headers: {
        "x-adala-test-auth": SECRET,
        "x-adala-test-user": user,
        "x-tenant-id": tenant,
      },
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* keep text */ }
    return { status: res.status, json, text };
  }

  try {
    const overview = await get(`/api/clients/${CLIENT_A}/overview`, OWNER_A, OFFICE_A);
    assert.equal(overview.status, 200, overview.text);
    assert.equal(overview.json.stats.casesCount, 1);
    assert.equal(overview.json.cases[0]?.id, CASE_LINKED);
    assert.equal(overview.json.messages[0]?.subject, "مراسلة القضية");
    assert.equal(overview.json.messages.length, 1);

    const foreign = await get(`/api/clients/${CLIENT_A}/overview`, OWNER_B, OFFICE_B);
    assert.equal(foreign.status, 404, foreign.text);

    const portal = await get(`/api/clients/${CLIENT_A}/portal-activity`, OWNER_A, OFFICE_A);
    assert.equal(portal.status, 200, portal.text);
    assert.equal(portal.json.caseLinks[0]?.case_id, CASE_LINKED);

    const foreignPortal = await get(`/api/clients/${CLIENT_A}/portal-activity`, OWNER_B, OFFICE_B);
    assert.equal(foreignPortal.status, 404, foreignPortal.text);

    console.log("PASS client overview case links");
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
