/**
 * Trusted PostgreSQL session GUCs for tenant isolation (ADR-001).
 * Ordinary traffic must never rely on empty/missing app.current_tenant
 * as an implicit privilege (Migrations 056/057 historically fail-open).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import { getTenantSafe } from "../core/tenantContext";

const resolvingUser = new AsyncLocalStorage<string>();

/** Bind the authenticated user while office membership is still unresolved. */
export function runWithResolvingUser<T>(userId: string, fn: () => T): T {
  return resolvingUser.run(userId, fn);
}

function resolvingUserId(): string {
  return resolvingUser.getStore() ?? "";
}

/** Non-matching sentinel — denies under both legacy and 059 fail-closed policies. */
export const TENANT_DENY_SENTINEL = "__unscoped__";

/**
 * Tenant GUCs are session state on one pooled connection.
 * requireAuth sets them on whichever connection ran that statement, then
 * Promise.all can check out other connections that never received the tenant.
 * Bind the request tenant on every checkout, and deny when no request tenant exists.
 */
function installPoolTenantBinding(): void {
  const flagged = pool as typeof pool & { __adalaTenantBound?: boolean };
  if (flagged.__adalaTenantBound) return;
  flagged.__adalaTenantBound = true;

  const originalConnect = pool.connect.bind(pool);

  async function bindClient(client: { query: (sql: string, params?: unknown[]) => Promise<unknown> }) {
    const officeId = getTenantSafe()?.officeId;
    const userId = resolvingUserId();
    if (officeId === "platform") {
      await client.query(
        `SELECT set_config('app.bypass_rls', 'on', false),
                set_config('app.current_tenant', $1, false),
                set_config('app.tenant_id', $1, false),
                set_config('app.current_user_id', $2, false)`,
        [TENANT_DENY_SENTINEL, userId],
      );
      return;
    }
    if (officeId) {
      await client.query(
        `SELECT set_config('app.current_tenant', $1, false),
                set_config('app.tenant_id', $1, false),
                set_config('app.bypass_rls', 'off', false),
                set_config('app.current_user_id', $2, false)`,
        [officeId, userId],
      );
      return;
    }
    await client.query(
      `SELECT set_config('app.bypass_rls', 'off', false),
              set_config('app.current_tenant', $1, false),
              set_config('app.tenant_id', $1, false),
              set_config('app.current_user_id', $2, false)`,
      [TENANT_DENY_SENTINEL, userId],
    );
  }

  pool.connect = ((callback?: (err: Error | undefined, client: unknown, done: (release?: unknown) => void) => void) => {
    if (typeof callback === "function") {
      return originalConnect((err, client, done) => {
        if (err || !client) {
          callback(err, client, done);
          return;
        }
        bindClient(client).then(
          () => callback(undefined, client, done),
          (bindErr) => {
            done(bindErr);
            callback(bindErr, undefined, done);
          },
        );
      });
    }
    return originalConnect().then(async (client) => {
      try {
        await bindClient(client);
        return client;
      } catch (bindErr) {
        client.release(bindErr as Error);
        throw bindErr;
      }
    });
  }) as typeof pool.connect;
}

installPoolTenantBinding();

export async function setFailClosedTenantSession(): Promise<void> {
  await db.execute(sql`
    SELECT
      set_config('app.current_tenant', ${TENANT_DENY_SENTINEL}, false),
      set_config('app.tenant_id', ${TENANT_DENY_SENTINEL}, false),
      set_config('app.bypass_rls', 'off', false)
  `);
}

export async function setOfficeTenantSession(officeId: string): Promise<void> {
  await db.execute(sql`
    SELECT
      set_config('app.current_tenant', ${officeId}, false),
      set_config('app.tenant_id', ${officeId}, false),
      set_config('app.bypass_rls', 'off', false)
  `);
}

/** Explicit privileged path — Super Admin / signed webhooks / approved system jobs. */
export async function setBypassRlsSession(): Promise<void> {
  await db.execute(sql`
    SELECT
      set_config('app.bypass_rls', 'on', false),
      set_config('app.current_tenant', ${TENANT_DENY_SENTINEL}, false),
      set_config('app.tenant_id', ${TENANT_DENY_SENTINEL}, false)
  `);
}

export async function clearTenantSessionFailClosed(): Promise<void> {
  await setFailClosedTenantSession();
}
