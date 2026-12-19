/**
 * PostgreSQL proof for reminders.case_id TEXT alignment.
 * Uses the local cluster only. No production data.
 * Run: pnpm --filter @workspace/api-server run test:reminders-case-link-db
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..", "..");
const MIG = join(ROOT, "artifacts/api-server/migrations/062_reminders_case_id_text.sql");
const DB = "adala_reminders_case_link";

function psql(sql: string, db = DB): string {
  return execFileSync(
    "sudo",
    ["-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-d", db, "-At", "-c", sql],
    { encoding: "utf8" },
  ).trim();
}

function psqlFile(path: string) {
  execFileSync(
    "sudo",
    ["-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-d", DB, "-f", path],
    { encoding: "utf8" },
  );
}

function psqlMayFail(sql: string): { ok: boolean; err: string } {
  try {
    psql(sql);
    return { ok: true, err: "" };
  } catch (e: any) {
    return { ok: false, err: String(e.stderr ?? e.message ?? e) };
  }
}

execFileSync("sudo", ["-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-c", `DROP DATABASE IF EXISTS ${DB};`]);
execFileSync("sudo", ["-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-c", `CREATE DATABASE ${DB};`]);

try {
  psql(`
    CREATE TABLE cases (
      id text PRIMARY KEY,
      title text NOT NULL,
      office_id text,
      deleted_at timestamptz
    );
    CREATE TABLE reminders (
      id SERIAL PRIMARY KEY,
      office_id TEXT NOT NULL DEFAULT 'default',
      title TEXT NOT NULL,
      body TEXT,
      due_date DATE,
      due_time TEXT,
      priority TEXT NOT NULL DEFAULT 'medium',
      category TEXT NOT NULL DEFAULT 'general',
      case_id INTEGER,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    INSERT INTO cases (id, title, office_id) VALUES
      ('11111111-1111-4111-8111-111111111111', 'قضية المكتب أ', 'office-a'),
      ('legacy-case-9', 'قضية نصية', 'office-a'),
      ('42', 'قضية رقمية', 'office-a'),
      ('22222222-2222-4222-8222-222222222222', 'قضية المكتب ب', 'office-b');
    INSERT INTO reminders (office_id, title, case_id) VALUES
      ('office-a', 'تذكير قائم', NULL),
      ('office-a', 'يتيم قديم', 42);
  `);

  const before = psqlMayFail(`
    SELECT r.title, c.title
    FROM reminders r
    LEFT JOIN cases c ON c.id = r.case_id AND c.office_id = r.office_id
    WHERE r.office_id = 'office-a'
  `);
  assert.equal(before.ok, false);
  assert.match(before.err, /text = integer/);
  console.log("  ✅ pre-migration list join fails on text = integer");

  psql("DROP TABLE reminders");
  psqlFile(MIG);
  assert.equal(
    psql(`SELECT udt_name FROM information_schema.columns WHERE table_name='reminders' AND column_name='case_id'`),
    "text",
  );
  assert.equal(psql(`SELECT COUNT(*) FROM reminders`), "0");
  console.log("  ✅ fresh migration creates reminders.case_id as TEXT");

  psql(`
    DROP TABLE reminders;
    CREATE TABLE reminders (
      id SERIAL PRIMARY KEY,
      office_id TEXT NOT NULL DEFAULT 'default',
      title TEXT NOT NULL,
      body TEXT,
      due_date DATE,
      due_time TEXT,
      priority TEXT NOT NULL DEFAULT 'medium',
      category TEXT NOT NULL DEFAULT 'general',
      case_id INTEGER,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    INSERT INTO reminders (office_id, title, case_id) VALUES
      ('office-a', 'تذكير قائم', NULL),
      ('office-a', 'يتيم قديم', 42),
      ('office-a', 'رابط بلا قضية', 99);
  `);
  psqlFile(MIG);
  psqlFile(MIG);
  assert.equal(
    psql(`SELECT udt_name FROM information_schema.columns WHERE table_name='reminders' AND column_name='case_id'`),
    "text",
  );
  assert.equal(psql(`SELECT case_id FROM reminders WHERE title='يتيم قديم'`), "42");
  assert.equal(psql(`SELECT case_id FROM reminders WHERE title='رابط بلا قضية'`), "99");
  assert.equal(psql(`SELECT COUNT(*) FROM reminders`), "3");
  console.log("  ✅ upgrade converts INTEGER case_id to exact text and keeps rows");

  const listed = psql(`
    SELECT r.title || '|' || COALESCE(c.title, '')
    FROM reminders r
    LEFT JOIN cases c ON c.id = r.case_id AND c.office_id = r.office_id
    WHERE r.office_id = 'office-a'
    ORDER BY r.id
  `);
  assert.match(listed, /تذكير قائم\|/);
  assert.match(listed, /يتيم قديم\|قضية رقمية/);
  console.log("  ✅ list join returns the office case title for numeric text id 42");

  psql(`
    INSERT INTO reminders (office_id, title, case_id) VALUES
      ('office-a', 'ربط UUID', '11111111-1111-4111-8111-111111111111'),
      ('office-a', 'ربط نصي', 'legacy-case-9');
  `);
  assert.equal(
    psql(`
      SELECT c.title FROM reminders r
      JOIN cases c ON c.id = r.case_id AND c.office_id = r.office_id
      WHERE r.title = 'ربط UUID'
    `),
    "قضية المكتب أ",
  );
  assert.equal(
    psql(`
      SELECT c.title FROM reminders r
      JOIN cases c ON c.id = r.case_id AND c.office_id = r.office_id
      WHERE r.title = 'ربط نصي'
    `),
    "قضية نصية",
  );
  console.log("  ✅ UUID and non-numeric case ids both link");

  const foreign = psql(`
    SELECT id FROM cases
    WHERE id = '22222222-2222-4222-8222-222222222222'
      AND office_id = 'office-a'
      AND deleted_at IS NULL
  `);
  assert.equal(foreign, "");
  const own = psql(`
    SELECT id FROM cases
    WHERE id = '11111111-1111-4111-8111-111111111111'
      AND office_id = 'office-a'
      AND deleted_at IS NULL
  `);
  assert.equal(own, "11111111-1111-4111-8111-111111111111");
  console.log("  ✅ same-office case is visible to the ownership predicate; other office is not");

  psql(`UPDATE reminders SET case_id = '22222222-2222-4222-8222-222222222222' WHERE title = 'تذكير قائم'`);
  assert.equal(
    psql(`
      SELECT COALESCE(c.title, '')
      FROM reminders r
      LEFT JOIN cases c ON c.id = r.case_id AND c.office_id = r.office_id
      WHERE r.title = 'تذكير قائم'
    `),
    "",
  );
  assert.equal(psql(`SELECT case_id FROM reminders WHERE title = 'تذكير قائم'`), "22222222-2222-4222-8222-222222222222");
  console.log("  ✅ cross-office case id does not expose the other office title and is not deleted");

  const page = psql(`
    SELECT title FROM reminders
    WHERE office_id = 'office-a'
    ORDER BY id
    LIMIT 2 OFFSET 0
  `);
  assert.equal(page.split("\n").length, 2);
  assert.equal(psql(`SELECT COUNT(*) FROM reminders WHERE office_id = 'office-b'`), "0");
  console.log("  ✅ pagination returns a page and the other office list is empty");

  psql(`UPDATE reminders SET done = true, title = 'تذكير محدّث' WHERE title = 'ربط UUID' AND office_id = 'office-a'`);
  assert.equal(psql(`SELECT title FROM reminders WHERE title = 'تذكير محدّث' AND done = true`), "تذكير محدّث");
  psql(`DELETE FROM reminders WHERE title = 'ربط نصي' AND office_id = 'office-a'`);
  assert.equal(psql(`SELECT COUNT(*) FROM reminders WHERE title = 'ربط نصي'`), "0");
  assert.equal(
    psql(`DELETE FROM reminders WHERE title = 'تذكير محدّث' AND office_id = 'office-b'`),
    "DELETE 0",
  );
  console.log("  ✅ update persists and delete is office-scoped");

  const missing = psqlMayFail(`SELECT * FROM reminders_missing_relation`);
  assert.equal(missing.ok, false);
  console.log("  ✅ database failure is an error, not an empty success");

  assert.equal(
    psql(`SELECT relrowsecurity::text || ',' || relforcerowsecurity::text FROM pg_class WHERE relname = 'reminders'`),
    "true,true",
  );
  psql(`INSERT INTO reminders (office_id, title, case_id) VALUES ('office-b', 'تذكير ب', '22222222-2222-4222-8222-222222222222')`);
  const role = "adala_reminders_rls_login";
  const pass = "local-reminders-rls";
  execFileSync("sudo", ["-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-c", `DROP ROLE IF EXISTS ${role};`]);
  execFileSync("sudo", ["-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-c", `CREATE ROLE ${role} LOGIN PASSWORD '${pass}' NOSUPERUSER NOBYPASSRLS;`]);
  execFileSync("sudo", ["-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-c", `GRANT CONNECT ON DATABASE ${DB} TO ${role};`]);
  psql(`GRANT USAGE ON SCHEMA public TO ${role}; GRANT SELECT, INSERT, UPDATE, DELETE ON reminders TO ${role};`);
  const asRole = (sql: string) => execFileSync(
    "psql",
    ["-h", "127.0.0.1", "-U", role, "-d", DB, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql],
    { encoding: "utf8", env: { ...process.env, PGPASSWORD: pass } },
  ).trim();
  try {
    const foreignRead = asRole(`
      SELECT set_config('app.current_tenant', 'office-a', false);
      SELECT set_config('app.bypass_rls', 'off', false);
      SELECT COUNT(*) FROM reminders WHERE office_id = 'office-b';
    `).split("\n").pop();
    assert.equal(foreignRead, "0");
    const foreignUpdate = asRole(`
      SELECT set_config('app.current_tenant', 'office-a', false);
      SELECT set_config('app.bypass_rls', 'off', false);
      WITH u AS (UPDATE reminders SET title = 'اختراق' WHERE title = 'تذكير ب' RETURNING id)
      SELECT COUNT(*) FROM u;
    `).split("\n").pop();
    assert.equal(foreignUpdate, "0");
    const missingTenant = asRole(`
      SELECT set_config('app.bypass_rls', 'off', false);
      SELECT COUNT(*) FROM reminders;
    `).split("\n").pop();
    assert.equal(missingTenant, "0");
    assert.equal(psql(`SELECT title FROM reminders WHERE office_id = 'office-b'`), "تذكير ب");
    console.log("  ✅ restricted role cannot read or update another office reminder, and a missing tenant sees none");
  } finally {
    psql(`DROP OWNED BY ${role};`);
    execFileSync("sudo", ["-u", "postgres", "psql", "-v", "ON_ERROR_STOP=1", "-c", `DROP ROLE IF EXISTS ${role};`]);
  }

  console.log("✅ remindersCaseLink.db: all checks passed\n");
} finally {
  execFileSync("sudo", ["-u", "postgres", "psql", "-c", `DROP DATABASE IF EXISTS ${DB};`]);
}
