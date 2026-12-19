/* eslint-disable @typescript-eslint/no-explicit-any -- local HTTP harness */
/**
 * Case brief and AI case lookup must read text case ids.
 * Run: pnpm --filter @workspace/api-server run test:case-brief-text-id
 */
import express from "express";
import http from "node:http";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

process.env.NODE_ENV = "test";
process.env.ADALA_HTTP_SECURITY_TEST = "1";
process.env.ADALA_SKIP_CRON_SIDE_EFFECTS = "1";
process.env.ADALA_AI_MOCK = "1";
delete process.env.CLERK_SECRET_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.OPENAI_API_KEY;

const SECRET = "case-brief-text-id-secret";
process.env.ADALA_TEST_AUTH_SECRET = SECRET;

const OFFICE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const OFFICE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const OWNER_A = "brief-owner-a";
const OWNER_B = "brief-owner-b";
const CASE_UUID = "11111111-1111-4111-8111-111111111111";
const CASE_LEGACY = "legacy-case-9";
const DB_NAME = `adala_case_brief_${process.pid}`;
const APP_ROLE = `adala_case_brief_app_${process.pid}`;
const APP_PASS = "case_brief_app";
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
INSERT INTO cases (id, title, case_type, status, client_name, office_id) VALUES
  ('${CASE_UUID}', 'قضية عقد', 'civil', 'open', 'موكل أ', '${OFFICE_A}'),
  ('${CASE_LEGACY}', 'قضية قديمة', 'civil', 'open', 'موكل أ', '${OFFICE_A}');
INSERT INTO contracts (title, case_id, office_id) VALUES
  ('عقد القضية', '${CASE_UUID}', '${OFFICE_A}'),
  ('عقد قديم', '${CASE_LEGACY}', '${OFFICE_A}'),
  ('عقد مكتب آخر', '${CASE_UUID}', '${OFFICE_B}');
`);

  process.env.DATABASE_URL = `postgresql://${APP_ROLE}:${APP_PASS}@127.0.0.1:5432/${DB_NAME}`;

  const { default: aiEngine } = await import("../../modules/ai/ai-engine");
  const { CaseGateway } = await import("../../security/ai-data-gateway");
  const app = express();
  app.use(express.json());
  app.use("/api", aiEngine);
  const server = await new Promise<http.Server>((resolveServer) => {
    const started = app.listen(0, "127.0.0.1", () => resolveServer(started));
  });
  const port = (server.address() as { port: number }).port;

  async function brief(caseId: string, user: string, tenant: string) {
    const res = await fetch(`http://127.0.0.1:${port}/api/ai/case-brief/${caseId}`, {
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
    const uuidBrief = await brief(CASE_UUID, OWNER_A, OFFICE_A);
    assert.equal(uuidBrief.status, 200, uuidBrief.text);
    assert.equal(uuidBrief.json.caseData.contractsCount, 1);

    const legacyBrief = await brief(CASE_LEGACY, OWNER_A, OFFICE_A);
    assert.equal(legacyBrief.status, 200, legacyBrief.text);
    assert.equal(legacyBrief.json.caseData.contractsCount, 1);

    const foreign = await brief(CASE_UUID, OWNER_B, OFFICE_B);
    assert.equal(foreign.status, 404, foreign.text);

    const owned = await CaseGateway.getById(CASE_LEGACY, OFFICE_A);
    assert.equal(owned?.id, CASE_LEGACY);
    const hidden = await CaseGateway.getById(CASE_LEGACY, OFFICE_B);
    assert.equal(hidden, null);

    const source = readFileSync(resolve(process.cwd(), "src/modules/ai/ai-engine.ts"), "utf8");
    assert.doesNotMatch(source, /contracts WHERE case_id = \$\{id\}::uuid/);
    console.log("PASS case brief text case id");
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
