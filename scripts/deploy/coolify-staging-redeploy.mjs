#!/usr/bin/env node
/**
 * ADALA-MASTER-ENGINEERING-001 — authorized Coolify staging redeploy trigger.
 *
 * Requires env (never logged):
 *   COOLIFY_BASE_URL  e.g. https://coolify.example.com
 *   COOLIFY_TOKEN     API token
 *   COOLIFY_APP_UUID  application uuid for adala-ai-staging-isolated
 *
 * Exit 2 = BLOCKED (missing config). Exit 1 = deploy API failure. Exit 0 = accepted.
 */
const base = (process.env.COOLIFY_BASE_URL || "").replace(/\/$/, "");
const token = process.env.COOLIFY_TOKEN || "";
const uuid = process.env.COOLIFY_APP_UUID || "";

if (!base || !token || !uuid) {
  console.error(
    "BLOCKED: Coolify env not present in this shell — use owner manual redeploy of the verified develop SHA (engineering continues without this).",
  );
  process.exit(2);
}

const url = `${base}/api/v1/deploy?uuid=${encodeURIComponent(uuid)}&force=false`;
const res = await fetch(url, {
  method: "GET",
  headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
});

const text = await res.text();
if (!res.ok) {
  console.error(`Coolify deploy failed HTTP ${res.status}`);
  // Do not dump body if it may contain internals — keep short.
  console.error(text.slice(0, 200));
  process.exit(1);
}

console.log(`Coolify deploy accepted HTTP ${res.status} for app ${uuid.slice(0, 8)}…`);
process.exit(0);
