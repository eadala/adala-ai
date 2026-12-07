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
const commandBar = readFileSync(resolve(__dirname, "../components/command-bar.tsx"), "utf8");
const createActions = readFileSync(resolve(__dirname, "../lib/create-actions.ts"), "utf8");
const dashboard = readFileSync(resolve(__dirname, "../pages/dashboard.tsx"), "utf8");
const tasks = readFileSync(resolve(__dirname, "../pages/operations/tasks.tsx"), "utf8");
const hearings = readFileSync(resolve(__dirname, "../pages/legal-core/hearings-calendar.tsx"), "utf8");
const showcase = readFileSync(resolve(__dirname, "../components/platform-showcase.tsx"), "utf8");

// Hearings: no fake create deep-link; no create-labeled quick action without a create surface.
assert.doesNotMatch(layout, /hearings-calendar\?new=1/, "layout must not advertise /hearings-calendar?new=1");
assert.doesNotMatch(mobile, /hearings-calendar\?new=1/, "mobile-nav must not advertise /hearings-calendar?new=1");
assert.doesNotMatch(layout, /id:\s*"new-session"/, "layout must not keep new-session create quick action");
assert.doesNotMatch(mobile, /id:\s*"new-session"/, "mobile-nav must not keep new-session create quick action");
assert.match(hearings, /useCreateQueryIntent\("new"\)/, "hearings must strip legacy ?new=1");

// Tasks: ?new=1 must be consumed.
assert.match(tasks, /useCreateQueryIntent\("new"\)/, "tasks must wire ?new=1");

// Supported create path quick actions remain (canonical shared create-actions + layout consumer).
for (const href of ["/cases/new", "/clients/new", "/contracts/new", "/documents/new", "/invoices/new"]) {
  assert.match(createActions, new RegExp(href.replace(/\//g, "\\/")), `create-actions retains ${href}`);
}
assert.match(layout, /CREATE_ACTIONS/, "layout consumes CREATE_ACTIONS");

// Shared create-actions + command-bar/mobile consumers.
assert.match(createActions, /href:\s*"\/cases\/new"/, "create-actions case create → /cases/new");
assert.match(createActions, /href:\s*"\/clients\/new"/, "create-actions client create → /clients/new");
assert.match(createActions, /href:\s*"\/invoices\/new"/, "create-actions invoice create → /invoices/new");
assert.match(commandBar, /COMMAND_CREATE_ACTIONS/, "command-bar uses shared COMMAND_CREATE_ACTIONS");
assert.match(mobile, /CREATE_ACTIONS/, "mobile-nav uses shared CREATE_ACTIONS");
assert.match(dashboard, /href:\s*"\/cases\/new"/, "dashboard case create → /cases/new");
assert.match(dashboard, /href:\s*"\/clients\/new"/, "dashboard client create → /clients/new");
assert.match(dashboard, /href:\s*"\/invoices\/new"/, "dashboard invoice create → /invoices/new");
assert.match(dashboard, /href:\s*"\/contracts\/new"/, "dashboard contract create → /contracts/new");

// Showcase overlay must use AdaptiveDialog (production landing).
assert.match(showcase, /AdaptiveDialog/, "platform-showcase must use AdaptiveDialog");
assert.doesNotMatch(showcase, /fixed inset-0 z-50/, "platform-showcase must not use fixed-inset overlay shell");
assert.match(showcase, /modalOpen/, "showcase keeps content via open/index state");

console.log("quickActionRoutes.test.ts: all assertions passed");
