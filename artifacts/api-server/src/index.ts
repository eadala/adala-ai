/* eslint-disable @typescript-eslint/no-explicit-any -- pre-existing lint debt; schema authority */
import { initTracer } from "./observability/tracer";
await initTracer();

import app from "./app";
import { logger } from "./lib/logger";
import { runMigrations } from "stripe-replit-sync";
import { getStripeSync } from "./stripeClient";
import { getProductionBaseUrl } from "./lib/productionUrl";
import { startEmailCron } from "./cron/emailCron";
import { startMonitoringCron } from "./cron/monitoringCron";
import { startAgentCron } from "./cron/agentCron";
import { startLogRotationCron } from "./cron/logRotationCron";
import { registerAllListeners } from "./core/listeners/index";
import { startReconciliationCron } from "./jobs/stripeReconcile";
import { initVapid } from "./lib/webPush";
import { loadHardeningState } from "./hardening/production.lock";
import { logLaunchReadinessWarnings } from "./lib/launchReadiness";
import { ensureDocumentCenterSchema } from "./modules/documents/documentCenter";
import { ensureJLWMSchema, ensureFuturePathsTable, ensureSimulationsTable, ensureLitigationIntelTable, ensureAccuracyTable, ensureExecutiveTable, ensureCOOTable, ensureReliabilitySchema } from "./modules/jlwm/index";
import { seedNorthSouthDemoData } from "./modules/jlwm/jlwmDemoSeed";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

/**
 * Data backfill only — schema DDL authority is artifacts/api-server/migrations/
 * (cases/office_orders columns live in 004_legal_core_extensions.sql).
 */
async function ensureOfficePageSlugs() {
  try {
    /* Auto-generate slugs for any office_page rows that have none.
       Pattern: lower-cased name with spaces→dashes + short id suffix */
    await db.execute(sql`
      UPDATE office_page
      SET slug = LOWER(REGEXP_REPLACE(REGEXP_REPLACE(name, '[^a-zA-Z\u0600-\u06FF0-9 ]', '', 'g'), '\s+', '-', 'g'))
                 || '-' || SUBSTRING(id::text, 1, 8)
      WHERE (slug IS NULL OR slug = '')
        AND name IS NOT NULL AND name <> ''
    `);
  } catch (e: any) {
    logger.warn({ err: e.message }, "ensureOfficePageSlugs: non-fatal backfill warning");
  }
}

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// ─── Initialize Stripe (migrations → sync → webhook) ───
async function initStripe() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) { logger.warn("DATABASE_URL missing — skipping Stripe init"); return; }
  try {
    await runMigrations({ databaseUrl, schema: "stripe" } as any);
    const stripeSync = await getStripeSync();
    const webhookBase = getProductionBaseUrl({ required: false });
    if (!webhookBase) {
      logger.warn("PRODUCTION_URL/APP_URL missing — skipping Stripe webhook registration");
      return;
    }
    await stripeSync.findOrCreateManagedWebhook(`${webhookBase}/api/stripe/webhook`);
    stripeSync.syncBackfill().catch(e => logger.error({ e }, "Stripe backfill error"));
    logger.info("Stripe initialized");
  } catch (err) {
    logger.error({ err }, "Stripe init failed — continuing without Stripe");
  }
}

ensureOfficePageSlugs().catch(e => logger.error({ e }, "ensureOfficePageSlugs failed"));
/* stripe_* → migration 011; payment_transactions → 012; ERP tables → 013; bankruptcy_* → migration 014 */
ensureDocumentCenterSchema().catch(e => logger.error({ e }, "ensureDocumentCenterSchema failed"));
/* jlwm_* core → migration 034 (ensureJLWMSchema is SELECT-only readiness) */
ensureJLWMSchema().catch(e => logger.error({ e }, "ensureJLWMSchema failed"));
/* jlwm satellites → migration 035 (ensure* helpers are SELECT-only readiness) */
ensureFuturePathsTable().catch(e => logger.error({ e }, "ensureFuturePathsTable failed"));
ensureSimulationsTable().catch(e => logger.error({ e }, "ensureSimulationsTable failed"));
ensureLitigationIntelTable().catch(e => logger.error({ e }, "ensureLitigationIntelTable failed"));
ensureAccuracyTable().catch(e => logger.error({ e }, "ensureAccuracyTable failed"));
ensureExecutiveTable().catch(e => logger.error({ e }, "ensureExecutiveTable failed"));
ensureCOOTable().catch(e => logger.error({ e }, "ensureCOOTable failed"));
/* Reliability: Migration 036 SELECT-only readiness (Runtime CREATE/INDEX removed) */
ensureReliabilitySchema().catch(e => logger.error({ e }, "ensureReliabilitySchema failed"));

/* Auto-seed JLWM demo data for North & South offices (idempotent — skips if already seeded).
 * Production: unconditional prohibition — no env override (MASTER-ENGINEERING-002). */
setTimeout(() => {
  const isProd =
    process.env["NODE_ENV"] === "production" ||
    process.env["COOLIFY_ENVIRONMENT"] === "production" ||
    process.env["ADALA_ENV"] === "production";
  if (isProd) {
    logger.info("[JLWM Seed] Skipped — synthetic demo seeding is prohibited in production.");
    return;
  }
  const forceReseed = process.env["JLWM_DEMO_FORCE_SEED"] === "true";
  seedNorthSouthDemoData(forceReseed)
    .then(r => {
      if (r.skipped) {
        logger.info("[JLWM Seed] Already seeded — skipped.");
      } else {
        logger.info({ north: r.north, south: r.south }, "[JLWM Seed] Demo data seeded ✅");
      }
    })
    .catch(e => logger.error({ err: e.message }, "[JLWM Seed] Auto-seed failed (non-fatal)"));
}, 8000); // 8s delay so all tables are ready first

initStripe();
startEmailCron();
startMonitoringCron();
startAgentCron();
startReconciliationCron();
startLogRotationCron();
registerAllListeners();
initVapid().catch(e => console.error("[WebPush] init error:", e));
loadHardeningState().catch(() => {});
logLaunchReadinessWarnings((msg, meta) => logger.warn(meta ?? {}, msg));

/* ── Global process-level error guards ─────────────────────────────────────
   Without these, any uncaught exception silently crashes the server.
   With them, we log + optionally restart via the process manager.
─────────────────────────────────────────────────────────────────────────── */
/* PostgreSQL error codes that are RECOVERABLE — Neon DB hibernates idle
   connections and sends these. The pool will reconnect on the next query.
   Do NOT exit the process for these — it causes the crash loop. */
const RECOVERABLE_PG_CODES = new Set([
  "57P01", // terminating connection due to administrator command (Neon hibernation)
  "57014", // query_canceled
  "08006", // connection_failure
  "08001", // sqlclient_unable_to_establish_sqlconnection
  "08P01", // protocol_violation (transient)
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
]);

function isRecoverableDbError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as Record<string, unknown>;
  const code = String(e["code"] ?? "");
  const msg = String(e["message"] ?? "").toLowerCase();
  return (
    RECOVERABLE_PG_CODES.has(code) ||
    msg.includes("terminating connection") ||
    msg.includes("connection terminated") ||
    msg.includes("connection reset") ||
    msg.includes("client has already been connected")
  );
}

process.on("uncaughtException", (err: Error) => {
  if (isRecoverableDbError(err)) {
    logger.warn({ code: (err as any)?.code, msg: err.message }, "[DB] Connection terminated by server — pool will reconnect");
    return;
  }
  logger.error({ err, type: "uncaughtException" }, "[FATAL] Uncaught exception — server may be unstable");
  setTimeout(() => process.exit(1), 500);
});

process.on("unhandledRejection", (reason: unknown) => {
  if (isRecoverableDbError(reason)) {
    logger.warn({ code: (reason as any)?.code }, "[DB] Unhandled DB rejection — recoverable, pool will reconnect");
    return;
  }
  logger.error({ reason, type: "unhandledRejection" }, "[FATAL] Unhandled promise rejection");
});

process.on("SIGTERM", () => {
  logger.info("[SIGTERM] Graceful shutdown initiated");
  // Allow in-flight requests ~10s to complete
  setTimeout(() => process.exit(0), 10_000);
});

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
