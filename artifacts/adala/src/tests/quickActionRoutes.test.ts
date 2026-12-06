/**
 * Quick-action href integrity — no advertised create URLs without consumers.
 * Run: pnpm --filter @workspace/adala run test:quick-action-routes
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const layout = readFileSync(resolve(__dirname, "../components/layout.tsx"), "utf8");
const mobile = readFileSync(resolve(__dirname, "../components/mobile-nav.tsx"), "utf8");
const tasks = readFileSync(resolve(__dirname, "../pages/operations/tasks.tsx"), "utf8");
const hearings = readFileSync(resolve(__dirname, "../pages/legal-core/hearings-calendar.tsx"), "utf8");
const showcase = readFileSync(resolve(__dirname, "../components/platform-showcase.tsx"), "utf8");

// Hearings: no fake calendar create deep-link; canonical path is case list.
assert.doesNotMatch(layout, /hearings-calendar\?new=1/, "layout must not advertise /hearings-calendar?new=1");
assert.doesNotMatch(mobile, /hearings-calendar\?new=1/, "mobile-nav must not advertise /hearings-calendar?new=1");
assert.match(layout, /id:\s*"new-session"[\s\S]*?href:\s*"\/cases"/, "new-session quick action → /cases");
assert.match(mobile, /id:\s*"new-session"[\s\S]*?href:\s*"\/cases"/, "mobile new-session → /cases");
assert.match(hearings, /useCreateQueryIntent\("new"\)/, "hearings must strip legacy ?new=1");

// Tasks: ?new=1 must be consumed.
assert.match(tasks, /useCreateQueryIntent\("new"\)/, "tasks must wire ?new=1");

// Supported create path quick actions remain.
for (const href of ["/cases/new", "/clients/new", "/contracts/new", "/documents/new", "/invoices/new"]) {
  assert.match(layout, new RegExp(href.replace(/\//g, "\\/")), `layout retains ${href}`);
}

// Showcase overlay must use AdaptiveDialog (production landing).
assert.match(showcase, /AdaptiveDialog/, "platform-showcase must use AdaptiveDialog");
assert.doesNotMatch(showcase, /fixed inset-0 z-50/, "platform-showcase must not use fixed-inset overlay shell");

console.log("quickActionRoutes.test.ts: all assertions passed");
