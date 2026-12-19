/* eslint-disable @typescript-eslint/no-explicit-any -- lab harness */
/**
 * LAB-004 — Case management HTTP golden path (LOCAL ONLY).
 *
 * Uses ADALA_HTTP_SECURITY_TEST=1 + x-adala-test-auth (never production bypass).
 * Disposable PostgreSQL + dual synthetic tenants.
 * Exercises real cases router → CaseService → Postgres persistence.
 *
 * Run: pnpm --filter @workspace/api-server run test:lab004-case-http
 * Exit 0 = required assertions passed; Exit 2 = BLOCKED (postgres unavailable).
 */
import express from "express";
import http from "node:http";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";

/* pg is a dependency of @workspace/db, not api-server directly */
const require = createRequire(resolve(process.cwd(), "../../lib/db/package.json"));
const { Pool } = require("pg") as {
  Pool: new (cfg: { connectionString: string; max?: number }) => {
    connect: () => Promise<{
      query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
      release: () => void;
    }>;
    end: () => Promise<void>;
  };
};

process.env.NODE_ENV = "test";
process.env.ADALA_HTTP_SECURITY_TEST = "1";
process.env.ADALA_SKIP_CRON_SIDE_EFFECTS = "1";
process.env.ADALA_AI_MOCK = "1";
delete process.env.CLERK_SECRET_KEY;
delete process.env.STRIPE_SECRET_KEY;

const SECRET = process.env.ADALA_TEST_AUTH_SECRET || "lab004-case-http-secret";
process.env.ADALA_TEST_AUTH_SECRET = SECRET;

const OFFICE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const OFFICE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const CLIENT_A = "11111111-1111-4111-8111-111111111111";
const CLIENT_B = "22222222-2222-4222-8222-222222222222";
const OWNER_A = "lab4-owner-a";
const OWNER_B = "lab4-owner-b";
const LAWYER_A = "lab4-lawyer-a";
const DB_NAME = `adala_lab004_case_${process.pid}`;
const APP_ROLE = `adala_lab004_app_${process.pid}`;
const APP_PASS = "lab004_case_app";

const results: { name: string; ok: boolean; detail: string }[] = [];

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, ok: true, detail: "PASS" });
    console.log(`  PASS  ${name}`);
  } catch (e: any) {
    results.push({ name, ok: false, detail: e?.message || String(e) });
    console.log(`  FAIL  ${name}: ${e?.message || e}`);
  }
}

function psqlAsPostgres(args: string[], input?: string): { status: number; out: string } {
  const r = spawnSync("sudo", ["-n", "-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", ...args], {
    encoding: "utf8",
    input,
  });
  return { status: r.status ?? 1, out: `${r.stdout || ""}${r.stderr || ""}` };
}

function ensurePostgres(): void {
  const r = spawnSync("sudo", ["-n", "-u", "postgres", "psql", "-c", "SELECT 1"], { encoding: "utf8" });
  if (r.status !== 0) {
    console.error("BLOCKED: local postgres not reachable as role postgres");
    process.exit(2);
  }
}

function bootstrapDb(): string {
  psqlAsPostgres(["-c", `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${DB_NAME}' AND pid<>pg_backend_pid();`]);
  psqlAsPostgres(["-c", `DROP DATABASE IF EXISTS ${DB_NAME};`]);
  psqlAsPostgres(["-c", `DROP ROLE IF EXISTS ${APP_ROLE};`]);
  const created = psqlAsPostgres(["-c", `CREATE DATABASE ${DB_NAME};`]);
  if (created.status !== 0) throw new Error(`CREATE DATABASE failed: ${created.out}`);
  const ddl = psqlAsPostgres(["-d", DB_NAME], `
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE ROLE ${APP_ROLE} LOGIN PASSWORD '${APP_PASS}' NOSUPERUSER NOBYPASSRLS;
GRANT USAGE, CREATE ON SCHEMA public TO ${APP_ROLE};

CREATE TABLE office_members (
  office_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (office_id, user_id)
);

CREATE TABLE clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  client_account_id TEXT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE client_accounts (
  id TEXT PRIMARY KEY,
  email TEXT,
  name TEXT
);

CREATE TABLE client_case_links (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  client_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  portal_token_id TEXT,
  portal_token TEXT,
  office_id TEXT,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (client_id, case_id)
);

CREATE TABLE cases (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL,
  description TEXT,
  case_type TEXT NOT NULL DEFAULT 'civil',
  status TEXT NOT NULL DEFAULT 'open',
  client_name TEXT,
  assigned_to TEXT,
  office_id TEXT,
  source TEXT DEFAULT 'manual',
  store_order_id TEXT,
  created_by TEXT,
  case_number TEXT,
  court_name TEXT,
  court_code TEXT,
  court_city TEXT,
  court_district_number INT,
  court_district_type TEXT,
  next_hearing_date TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  version INT DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE case_hearings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id TEXT NOT NULL REFERENCES cases(id),
  office_id TEXT NOT NULL,
  hearing_date TIMESTAMPTZ NOT NULL,
  court_room TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled',
  notes TEXT,
  outcome TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id UUID NOT NULL,
  case_id TEXT,
  case_title TEXT,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'medium',
  assignee_name TEXT,
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_type TEXT,
  file_size INT NOT NULL DEFAULT 0,
  storage_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE office_orders (
  id TEXT PRIMARY KEY,
  service_id TEXT,
  amount NUMERIC,
  client_email TEXT,
  client_phone TEXT,
  stripe_session_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE office_services (
  id TEXT PRIMARY KEY,
  name TEXT,
  description TEXT
);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  title TEXT,
  event_type TEXT,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  all_day BOOLEAN DEFAULT false,
  case_id TEXT,
  office_id TEXT,
  location TEXT,
  status TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id TEXT NOT NULL,
  title TEXT,
  body TEXT,
  due_date DATE,
  due_time TEXT,
  priority TEXT,
  category TEXT,
  case_id TEXT,
  done BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE client_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id TEXT NOT NULL,
  case_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  total NUMERIC DEFAULT 0
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT,
  action TEXT,
  resource TEXT,
  resource_id TEXT,
  details TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Membership lookup must work before tenant GUC is set.
ALTER TABLE office_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE office_members FORCE ROW LEVEL SECURITY;
CREATE POLICY rls_office_members ON office_members FOR ALL TO PUBLIC USING (true) WITH CHECK (true);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients','cases','case_hearings','tasks','documents','client_case_links'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY rls_%I ON %I FOR ALL TO PUBLIC USING (
         office_id::text = nullif(current_setting(''app.current_tenant'', true), '''')
         OR current_setting(''app.bypass_rls'', true) = ''on''
       ) WITH CHECK (
         office_id::text = nullif(current_setting(''app.current_tenant'', true), '''')
         OR current_setting(''app.bypass_rls'', true) = ''on''
       )', t, t);
  END LOOP;
END$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_ROLE};
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${APP_ROLE};

INSERT INTO office_members (office_id, user_id, role, status) VALUES
  ('${OFFICE_A}', '${OWNER_A}', 'owner', 'active'),
  ('${OFFICE_A}', '${LAWYER_A}', 'lawyer', 'active'),
  ('${OFFICE_B}', '${OWNER_B}', 'owner', 'active');

INSERT INTO clients (id, office_id, full_name, phone) VALUES
  ('${CLIENT_A}', '${OFFICE_A}', 'عميل أ', '0500000001'),
  ('${CLIENT_B}', '${OFFICE_B}', 'عميل ب', '0500000002');
`);
  if (ddl.status !== 0) throw new Error(`bootstrap DDL failed: ${ddl.out.slice(0, 800)}`);
  return `postgresql://${APP_ROLE}:${APP_PASS}@127.0.0.1:5432/${DB_NAME}`;
}

function cleanupDb() {
  psqlAsPostgres(["-c", `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${DB_NAME}' AND pid<>pg_backend_pid();`]);
  psqlAsPostgres(["-c", `DROP DATABASE IF EXISTS ${DB_NAME};`]);
  psqlAsPostgres(["-c", `DROP ROLE IF EXISTS ${APP_ROLE};`]);
}

async function main() {
  console.log("\n=== LAB-004 case HTTP golden path ===\n");
  ensurePostgres();
  const dbUrl = bootstrapDb();
  process.env.DATABASE_URL = dbUrl;

  let server: http.Server | null = null;
  try {
    const { default: casesRouter } = await import("../../modules/legal-core/cases");
    const { pool } = await import("@workspace/db");

    const app = express();
    app.use(express.json({ limit: "1mb" }));
    app.use("/api", casesRouter);

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    async function hit(path: string, opts: {
      method?: string;
      user?: string;
      tenant?: string;
      body?: unknown;
      auth?: boolean;
    } = {}) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (opts.auth !== false && opts.user) {
        headers["x-adala-test-auth"] = SECRET;
        headers["x-adala-test-user"] = opts.user;
      }
      if (opts.tenant) headers["x-tenant-id"] = opts.tenant;
      const t0 = Date.now();
      const res = await fetch(`${base}${path}`, {
        method: opts.method || "GET",
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
      const ms = Date.now() - t0;
      const text = await res.text();
      let json: any = null;
      try { json = JSON.parse(text); } catch { /* */ }
      return { status: res.status, json, text: text.slice(0, 500), ms };
    }

    let caseId = "";
    let hearingId = "";
    const latencies: number[] = [];

    await check("unauthenticated → 401", async () => {
      const r = await hit("/api/cases", { auth: false });
      assert.equal(r.status, 401);
    });

    await check("missing tenant membership → 403", async () => {
      const r = await hit("/api/cases", { user: "nobody-lab4", tenant: OFFICE_A });
      assert.equal(r.status, 403);
    });

    await check("create case (tenant A owner)", async () => {
      const r = await hit("/api/cases", {
        method: "POST",
        user: OWNER_A,
        tenant: OFFICE_A,
        body: {
          title: "قضية مسار ذهبي LAB-004",
          description: "اختبار تكامل",
          caseType: "civil",
          status: "open",
          clientName: "عميل أ",
          assignedTo: LAWYER_A,
        },
      });
      latencies.push(r.ms);
      assert.equal(r.status, 201, r.text);
      assert.ok(r.json?.id);
      caseId = r.json.id;
      assert.equal(r.json.assignedTo, LAWYER_A);
    });

    await check("reject assignee from another office", async () => {
      const r = await hit("/api/cases", {
        method: "POST",
        user: OWNER_A,
        tenant: OFFICE_A,
        body: {
          title: "تعيين عبر المستأجرين",
          caseType: "civil",
          assignedTo: OWNER_B,
        },
      });
      assert.equal(r.status, 400, r.text);
    });

    await check("persistence: case row under office A", async () => {
      const c = await pool.connect();
      try {
        await c.query(`SELECT set_config('app.bypass_rls','on',false)`);
        const r = await c.query(`SELECT office_id, title, assigned_to, deleted_at FROM cases WHERE id=$1`, [caseId]);
        assert.equal(r.rows.length, 1);
        assert.equal(r.rows[0].office_id, OFFICE_A);
        assert.equal(r.rows[0].assigned_to, LAWYER_A);
        assert.equal(r.rows[0].deleted_at, null);
      } finally {
        await c.query(`SELECT set_config('app.bypass_rls','off',false)`).catch(() => {});
        c.release();
      }
    });

    await check("get case by id", async () => {
      const r = await hit(`/api/cases/${caseId}`, { user: OWNER_A, tenant: OFFICE_A });
      latencies.push(r.ms);
      assert.equal(r.status, 200, r.text);
      assert.equal(r.json.id, caseId);
      assert.equal(r.json.title, "قضية مسار ذهبي LAB-004");
      assert.equal(r.json.clientId, null);
      assert.deepEqual(r.json.clientIds, []);
    });

    await check("create case linked to office client", async () => {
      const r = await hit("/api/cases", {
        method: "POST",
        user: OWNER_A,
        tenant: OFFICE_A,
        body: {
          title: "قضية مرتبطة بموكل",
          caseType: "civil",
          clientId: CLIENT_A,
        },
      });
      assert.equal(r.status, 201, r.text);
      const linkedCaseId = r.json.id as string;
      const got = await hit(`/api/cases/${linkedCaseId}`, { user: OWNER_A, tenant: OFFICE_A });
      assert.equal(got.status, 200, got.text);
      assert.equal(got.json.clientId, CLIENT_A);
      assert.deepEqual(got.json.clientIds, [CLIENT_A]);
      assert.equal(got.json.clientName, "عميل أ");

      const c = await pool.connect();
      try {
        await c.query(`SELECT set_config('app.bypass_rls','on',false)`);
        const link = await c.query(
          `SELECT client_id, office_id FROM client_case_links WHERE case_id=$1`,
          [linkedCaseId],
        );
        assert.equal(link.rows.length, 1);
        assert.equal(link.rows[0].client_id, CLIENT_A);
        assert.equal(link.rows[0].office_id, OFFICE_A);
      } finally {
        await c.query(`SELECT set_config('app.bypass_rls','off',false)`).catch(() => {});
        c.release();
      }

      const foreign = await hit(`/api/cases/${linkedCaseId}`, { user: OWNER_B, tenant: OFFICE_B });
      assert.ok(foreign.status === 404 || foreign.status === 403, `expected 404/403 got ${foreign.status}`);
    });

    await check("reject client from another office", async () => {
      const r = await hit("/api/cases", {
        method: "POST",
        user: OWNER_A,
        tenant: OFFICE_A,
        body: {
          title: "موكل مكتب آخر",
          caseType: "civil",
          clientId: CLIENT_B,
        },
      });
      assert.equal(r.status, 404, r.text);
    });

    await check("portal account link resolves to the office client id", async () => {
      const created = await hit("/api/cases", {
        method: "POST",
        user: OWNER_A,
        tenant: OFFICE_A,
        body: { title: "قضية رابط بوابة", caseType: "civil", clientName: "عميل أ" },
      });
      assert.equal(created.status, 201, created.text);
      const portalCaseId = created.json.id as string;
      const c = await pool.connect();
      try {
        await c.query(`SELECT set_config('app.bypass_rls','on',false)`);
        await c.query(`INSERT INTO client_accounts (id, email, name) VALUES ('portal-a', 'a@example.test', 'عميل أ')`);
        await c.query(`UPDATE clients SET client_account_id='portal-a' WHERE id=$1`, [CLIENT_A]);
        await c.query(
          `INSERT INTO client_case_links (client_id, case_id, office_id) VALUES ('portal-a', $1, $2)`,
          [portalCaseId, OFFICE_A],
        );
      } finally {
        await c.query(`SELECT set_config('app.bypass_rls','off',false)`).catch(() => {});
        c.release();
      }
      const got = await hit(`/api/cases/${portalCaseId}`, { user: OWNER_A, tenant: OFFICE_A });
      assert.equal(got.status, 200, got.text);
      assert.equal(got.json.clientId, CLIENT_A);
    });

    await check("update case status → in_progress", async () => {
      const r = await hit(`/api/cases/${caseId}`, {
        method: "PATCH",
        user: OWNER_A,
        tenant: OFFICE_A,
        body: { status: "in_progress", version: 1 },
      });
      latencies.push(r.ms);
      assert.equal(r.status, 200, r.text);
      assert.equal(r.json.status, "in_progress");
    });

    await check("create hearing linked to case", async () => {
      const hearingDate = new Date(Date.now() + 7 * 86400000).toISOString();
      const r = await hit(`/api/cases/${caseId}/hearings`, {
        method: "POST",
        user: OWNER_A,
        tenant: OFFICE_A,
        body: { hearingDate, courtRoom: "قاعة 1", status: "scheduled", notes: "جلسة أولى" },
      });
      latencies.push(r.ms);
      assert.equal(r.status, 201, r.text);
      assert.ok(r.json?.id);
      hearingId = String(r.json.id);
    });

    await check("create task linked to case", async () => {
      const r = await hit(`/api/cases/${caseId}/tasks`, {
        method: "POST",
        user: OWNER_A,
        tenant: OFFICE_A,
        body: { title: "إعداد مذكرة", priority: "high" },
      });
      latencies.push(r.ms);
      assert.equal(r.status, 201, r.text);
      assert.ok(r.json?.id || r.json?.title);
    });

    await check("list cases tenant A sees own case", async () => {
      const r = await hit("/api/cases?page=1&limit=50", { user: OWNER_A, tenant: OFFICE_A });
      assert.equal(r.status, 200, r.text);
      const data = Array.isArray(r.json) ? r.json : r.json?.data;
      assert.ok(Array.isArray(data));
      assert.ok(data.some((c: any) => c.id === caseId));
    });

    await check("cross-tenant GET denied (owner B)", async () => {
      const r = await hit(`/api/cases/${caseId}`, { user: OWNER_B, tenant: OFFICE_B });
      assert.ok(r.status === 404 || r.status === 403, `expected 404/403 got ${r.status}`);
    });

    await check("cross-tenant PATCH denied", async () => {
      const r = await hit(`/api/cases/${caseId}`, {
        method: "PATCH",
        user: OWNER_B,
        tenant: OFFICE_B,
        body: { status: "closed", force: true },
      });
      assert.ok(r.status === 404 || r.status === 403 || r.status === 400, `got ${r.status}`);
    });

    await check("forged tenant header cannot switch office context", async () => {
      /* Header OFFICE_B is ignored without membership; resolver falls back to A.
         Creating must never land under B. */
      const r = await hit("/api/cases", {
        method: "POST",
        user: OWNER_A,
        tenant: OFFICE_B,
        body: {
          title: "محاولة تزوير مستأجر",
          caseType: "civil",
          clientName: "x",
        },
      });
      if (r.status === 403) return; /* strict deny also acceptable */
      assert.equal(r.status, 201, r.text);
      const forgedId = r.json.id as string;
      const c = await pool.connect();
      try {
        await c.query(`SELECT set_config('app.bypass_rls','on',false)`);
        const row = await c.query(`SELECT office_id FROM cases WHERE id=$1`, [forgedId]);
        assert.equal(row.rows[0]?.office_id, OFFICE_A);
        assert.notEqual(row.rows[0]?.office_id, OFFICE_B);
      } finally {
        await c.query(`SELECT set_config('app.bypass_rls','off',false)`).catch(() => {});
        c.release();
      }
    });

    await check("invalid case id → 400/404", async () => {
      const r = await hit(`/api/cases/${"x".repeat(250)}`, { user: OWNER_A, tenant: OFFICE_A });
      assert.ok(r.status === 400 || r.status === 404);
    });

    await check("close case with force", async () => {
      const r = await hit(`/api/cases/${caseId}`, {
        method: "PATCH",
        user: OWNER_A,
        tenant: OFFICE_A,
        body: { status: "closed", force: true },
      });
      latencies.push(r.ms);
      /* may return confirmation or closed */
      if (r.json?.requiresConfirmation) {
        const r2 = await hit(`/api/cases/${caseId}`, {
          method: "PATCH",
          user: OWNER_A,
          tenant: OFFICE_A,
          body: { status: "closed", force: true },
        });
        assert.equal(r2.status, 200, r2.text);
        assert.equal(r2.json.status, "closed");
      } else {
        assert.equal(r.status, 200, r.text);
        assert.equal(r.json.status, "closed");
      }
    });

    await check("lawyer role list is assignment-scoped", async () => {
      const r = await hit("/api/cases?page=1&limit=50", { user: LAWYER_A, tenant: OFFICE_A });
      assert.equal(r.status, 200, r.text);
      const data = Array.isArray(r.json) ? r.json : r.json?.data;
      assert.ok(Array.isArray(data));
      /* assigned lawyer should still see the case */
      assert.ok(data.some((c: any) => c.id === caseId));
    });

    await check("hearing id was persisted", async () => {
      assert.ok(hearingId.length > 0);
      const r = await hit(`/api/cases/${caseId}/hearings`, { user: OWNER_A, tenant: OFFICE_A });
      assert.equal(r.status, 200, r.text);
      assert.ok(Array.isArray(r.json));
      assert.ok(r.json.some((h: any) => String(h.id) === hearingId));
    });

    const avg = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
    const p95 = latencies.length
      ? [...latencies].sort((a, b) => a - b)[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))]
      : 0;
    console.log(`\nLatency sample (ms): n=${latencies.length} avg=${avg} p95=${p95} raw=${latencies.join(",")}`);

    await (pool as any).end?.().catch(() => {});
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    cleanupDb();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== LAB-004 HTTP summary: ${results.length - failed.length}/${results.length} PASS ===`);
  if (failed.length) {
    for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  cleanupDb();
  process.exit(1);
});
