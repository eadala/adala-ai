/* eslint-disable @typescript-eslint/no-explicit-any -- local HTTP harness */
/**
 * Case-client reads must use client_case_links, and trial onboarding must
 * persist the office client link. cases.client_id is not a migrated column.
 * Run: pnpm --filter @workspace/api-server run test:case-client-relationship
 */
import express from "express";
import http from "node:http";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

process.env.NODE_ENV = "test";
process.env.ADALA_HTTP_SECURITY_TEST = "1";
process.env.ADALA_SKIP_CRON_SIDE_EFFECTS = "1";
delete process.env.CLERK_SECRET_KEY;

const SECRET = "case-client-relationship-secret";
process.env.ADALA_TEST_AUTH_SECRET = SECRET;

const OFFICE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const OFFICE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const OWNER_A = "relationship-owner-a";
const OWNER_B = "relationship-owner-b";
const CLIENT_A = "33333333-3333-4333-8333-333333333333";
const CLIENT_B = "44444444-4444-4444-8444-444444444444";
const CASE_ONE = "legacy-case-rel-1";
const CASE_TWO = "legacy-case-rel-2";
const CASE_B = "legacy-case-rel-b";
const DB_NAME = `adala_case_rel_${process.pid}`;
const APP_ROLE = `adala_case_rel_app_${process.pid}`;
const APP_PASS = "case_rel_app";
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
  const onboarding = readFileSync(resolve(ROOT, "artifacts/api-server/src/modules/platform/trialOnboarding.ts"), "utf8");
  assert.doesNotMatch(onboarding, /UPDATE cases SET client_id/);
  assert.doesNotMatch(onboarding, /clients \(full_name, office_id, created_by\)/);
  assert.match(onboarding, /INSERT INTO client_case_links/);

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
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${APP_ROLE};
INSERT INTO office_members (office_id, user_id, role, status) VALUES
  ('${OFFICE_A}', '${OWNER_A}', 'firm_owner', 'active'),
  ('${OFFICE_B}', '${OWNER_B}', 'firm_owner', 'active');
INSERT INTO clients (id, full_name, office_id, email) VALUES
  ('${CLIENT_A}', 'موكل أ', '${OFFICE_A}', 'client-a@example.com'),
  ('${CLIENT_B}', 'موكل ب', '${OFFICE_B}', 'client-b@example.com');
INSERT INTO cases (id, title, case_type, status, office_id, next_hearing_date) VALUES
  ('${CASE_ONE}', 'قضية أولى', 'civil', 'open', '${OFFICE_A}', NOW() + INTERVAL '2 days'),
  ('${CASE_TWO}', 'قضية ثانية', 'civil', 'in_progress', '${OFFICE_A}', NULL),
  ('${CASE_B}', 'قضية مكتب آخر', 'civil', 'open', '${OFFICE_B}', NOW() + INTERVAL '2 days');
INSERT INTO client_case_links (client_id, case_id, office_id) VALUES
  ('${CLIENT_A}', '${CASE_ONE}', '${OFFICE_A}'),
  ('${CLIENT_A}', '${CASE_TWO}', '${OFFICE_A}'),
  ('${CLIENT_B}', '${CASE_B}', '${OFFICE_B}');
INSERT INTO client_invoices (id, invoice_number, client_id, office_id, title, total, status, due_date) VALUES
  ('inv-rel-a', 'INV-REL-A', '${CLIENT_A}', '${OFFICE_A}', 'أتعاب', 150000, 'sent', '2020-01-01');
INSERT INTO office_messages (office_id, subject, body, sender_id, sender_name, case_id) VALUES
  ('${OFFICE_A}', 'مذكرة داخلية', 'سر المكتب لا يظهر للموكل', '${OWNER_A}', 'مالك أ', '${CASE_ONE}');
INSERT INTO messages (id, case_id, channel, direction, content, sender_name, office_id) VALUES
  ('portal-msg-a', '${CASE_ONE}', 'portal', 'outbound', 'رسالة ظاهرة للموكل', 'المكتب', '${OFFICE_A}'),
  ('portal-msg-b', '${CASE_B}', 'portal', 'outbound', 'رسالة موكل آخر', 'المكتب', '${OFFICE_B}');
INSERT INTO client_portal_tokens (id, case_id, token, client_name, expires_at, office_id) VALUES
  ('portal-token-a', '${CASE_ONE}', 'portal-token-office-a', 'موكل أ', NOW() + INTERVAL '7 days', '${OFFICE_A}'),
  ('portal-token-b', '${CASE_B}', 'portal-token-office-b', 'موكل ب', NOW() + INTERVAL '7 days', '${OFFICE_B}');
INSERT INTO office_page (id, slug, name) VALUES
  ('${OFFICE_A}', 'relationship-office-a', 'مكتب أ');
INSERT INTO trial_offices (user_id, office_id, office_name) VALUES
  ('${OWNER_A}', '${OFFICE_A}', 'مكتب أ');
`);

  const reminder = psql(["-d", DB_NAME, "-Atc", `
    SELECT cl.full_name
    FROM cases c
    LEFT JOIN LATERAL (
      SELECT cl.email, cl.full_name
      FROM client_case_links ccl
      INNER JOIN clients cl
        ON cl.office_id = c.office_id
       AND (cl.id::text = ccl.client_id OR (cl.client_account_id IS NOT NULL AND cl.client_account_id = ccl.client_id))
      WHERE ccl.case_id = c.id AND ccl.office_id = c.office_id
      ORDER BY cl.full_name, cl.id
      LIMIT 1
    ) cl ON TRUE
    WHERE c.office_id = '${OFFICE_A}' AND c.id = '${CASE_ONE}'
  `]).trim();
  assert.equal(reminder, "موكل أ");

  const overdue = psql(["-d", DB_NAME, "-Atc", `
    SELECT cl.full_name || ':' || ci.total
    FROM client_invoices ci
    LEFT JOIN clients cl ON cl.id = ci.client_id
    WHERE ci.status IN ('sent','overdue','partially_paid')
      AND ci.due_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
      AND ci.due_date::date < CURRENT_DATE
      AND ci.office_id = '${OFFICE_A}'
  `]).trim();
  assert.equal(overdue, "موكل أ:150000");

  process.env.DATABASE_URL = `postgresql://${APP_ROLE}:${APP_PASS}@127.0.0.1:5432/${DB_NAME}`;
  const { default: analyticsRouter } = await import("../../modules/operations/analytics");
  const { default: dashboardRouter } = await import("../../modules/operations/dashboard");
  const { default: onboardingRouter } = await import("../../modules/platform/trialOnboarding");
  const { default: portalRouter } = await import("../../modules/marketplace/client-portal");
  const app = express();
  app.use(express.json());
  app.use("/api", analyticsRouter);
  app.use("/api", dashboardRouter);
  app.use("/api", onboardingRouter);
  app.use("/api", portalRouter);
  const server = await new Promise<http.Server>((resolveServer) => {
    const started = app.listen(0, "127.0.0.1", () => resolveServer(started));
  });
  const port = (server.address() as { port: number }).port;

  async function post(path: string, user: string, body: unknown) {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-adala-test-auth": SECRET,
        "x-adala-test-user": user,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* keep text */ }
    return { status: res.status, json, text };
  }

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
    const performance = await get("/api/analytics/performance?period=1y", OWNER_A, OFFICE_A);
    assert.equal(performance.status, 200, performance.text);
    assert.equal(performance.json.dimensions.clients.total, 1);
    assert.equal(performance.json.dimensions.clients.repeat, 1);

    const foreignPerformance = await get("/api/analytics/performance?period=1y", OWNER_B, OFFICE_B);
    assert.equal(foreignPerformance.status, 200, foreignPerformance.text);
    assert.equal(foreignPerformance.json.dimensions.clients.total, 1);
    assert.equal(foreignPerformance.json.dimensions.clients.repeat, 0);

    const intelligence = await get("/api/dashboard/intelligence", OWNER_A, OFFICE_A);
    assert.equal(intelligence.status, 200, intelligence.text);
    const risk = (intelligence.json.clientRisks ?? []).find((row: any) => row.id === CLIENT_A);
    assert.ok(risk, intelligence.text);
    assert.equal(risk.activeCases, 2);
    assert.equal((intelligence.json.clientRisks ?? []).some((row: any) => row.id === CLIENT_B), false);

    const foreignIntel = await get("/api/dashboard/intelligence", OWNER_B, OFFICE_B);
    assert.equal(foreignIntel.status, 200, foreignIntel.text);
    assert.equal((foreignIntel.json.clientRisks ?? []).some((row: any) => row.id === CLIENT_A), false);
    const foreignRisk = (foreignIntel.json.clientRisks ?? []).find((row: any) => row.id === CLIENT_B);
    assert.equal(foreignRisk?.activeCases, 1);

    const breakdown = await get("/api/dashboard/case-breakdown", OWNER_A, OFFICE_A);
    assert.equal(breakdown.status, 200, breakdown.text);
    const civil = (breakdown.json.byType ?? []).find((row: any) => row.label === "civil");
    assert.equal(civil?.count, 2);

    const portal = await get("/api/portal/portal-token-office-a", OWNER_A, OFFICE_A);
    assert.equal(portal.status, 200, portal.text);
    assert.equal(portal.json.case?.id, CASE_ONE);
    assert.equal((portal.json.messages ?? []).some((row: any) => row.content === "رسالة ظاهرة للموكل"), true);
    assert.equal(JSON.stringify(portal.json).includes("سر المكتب لا يظهر للموكل"), false);
    assert.equal(JSON.stringify(portal.json).includes("رسالة موكل آخر"), false);

    const otherPortal = await get("/api/portal/portal-token-office-b", OWNER_B, OFFICE_B);
    assert.equal(otherPortal.status, 200, otherPortal.text);
    assert.equal(otherPortal.json.case?.id, CASE_B);
    assert.equal(JSON.stringify(otherPortal.json).includes("رسالة ظاهرة للموكل"), false);
    assert.equal(JSON.stringify(otherPortal.json).includes("سر المكتب لا يظهر للموكل"), false);

    const setup = await post("/api/onboarding/setup", OWNER_A, {
      officeName: "مكتب أ",
      firstCase: { title: "قضية التجربة", type: "مدني", clientName: "موكل التجربة" },
    });
    assert.equal(setup.status, 200, setup.text);
    assert.ok(setup.json.createdCaseId, setup.text);
    const linked = psql(["-d", DB_NAME, "-Atc", `
      SELECT c.full_name
      FROM client_case_links l
      JOIN clients c ON c.id::text = l.client_id AND c.office_id = l.office_id
      WHERE l.case_id = '${setup.json.createdCaseId}'
        AND l.office_id = '${OFFICE_A}'
    `]).trim();
    assert.equal(linked, "موكل التجربة");

    const officeALinksBefore = psql(["-d", DB_NAME, "-Atc", `
      SELECT COUNT(*) FROM client_case_links WHERE office_id = '${OFFICE_A}'
    `]).trim();
    const foreignSetup = await post("/api/onboarding/setup", OWNER_B, {
      officeName: "مكتب ب",
      firstCase: { title: "قضية مكتب ب", type: "مدني", clientName: "موكل ب الجديد" },
    });
    const officeALinksAfter = psql(["-d", DB_NAME, "-Atc", `
      SELECT COUNT(*) FROM client_case_links WHERE office_id = '${OFFICE_A}'
    `]).trim();
    assert.equal(officeALinksAfter, officeALinksBefore, foreignSetup.text);
    if (foreignSetup.status === 200 && foreignSetup.json?.createdCaseId) {
      const foreignOffice = psql(["-d", DB_NAME, "-Atc", `
        SELECT office_id FROM cases WHERE id = '${foreignSetup.json.createdCaseId}'
      `]).trim();
      assert.notEqual(foreignOffice, OFFICE_A);
    }

    console.log("PASS case client relationship reads");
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
