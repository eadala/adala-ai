/**
 * Quick-create SPA routes — must render list pages, not the catch-all NotFound.
 * Run: pnpm --filter @workspace/adala run test:create-routes
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const appTsx = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
const notFoundTsx = readFileSync(resolve(__dirname, "../pages/not-found.tsx"), "utf8");

const routePaths = [...appTsx.matchAll(/path="([^"]+)"/g)].map((m) => m[1]);
const routeSet = new Set(routePaths);

function routeLine(path: string): string {
  const line = appTsx.split("\n").find((l) => l.includes(`path="${path}"`));
  assert.ok(line, `missing Route line for ${path}`);
  return line;
}

function assertRendersPageNotNotFound(path: string, pageTag: string): void {
  assert.ok(routeSet.has(path), `expected registered route ${path}`);
  const line = routeLine(path);
  assert.match(line, /ProtectedRoute/, `${path} should use ProtectedRoute`);
  assert.match(line, new RegExp(`<${pageTag}\\s*/>`), `${path} should render <${pageTag} />`);
  assert.doesNotMatch(line, /NotFound/, `${path} must not render NotFound`);
}

assert.ok(
  notFoundTsx.includes("404 Page Not Found"),
  "NotFound page copy present (catch-all marker)",
);
assert.ok(
  appTsx.includes("<Route><Layout><Suspense fallback={<PageLoader />}><NotFound /></Suspense></Layout></Route>"),
  "catch-all NotFound route remains last-resort only",
);

assertRendersPageNotNotFound("/contracts/new", "Contracts");
assertRendersPageNotNotFound("/invoices/new", "Invoices");
assertRendersPageNotNotFound("/contracts", "Contracts");
assertRendersPageNotNotFound("/invoices", "Invoices");

// Cases/clients create deep-links must not fall through to :id detail routes
assert.ok(routeSet.has("/cases/new"), "expected registered route /cases/new");
assert.ok(routeSet.has("/clients/new"), "expected registered route /clients/new");
assert.match(routeLine("/cases/new"), /<Cases\s*\/>/, "/cases/new should render Cases list (create dialog)");
assert.match(routeLine("/clients/new"), /<Clients\s*\/>/, "/clients/new should render Clients list (create dialog)");
assert.doesNotMatch(routeLine("/cases/new"), /CaseDetail/, "/cases/new must not render CaseDetail");
assert.doesNotMatch(routeLine("/clients/new"), /ClientDetail/, "/clients/new must not render ClientDetail");

// Specific /new routes must be declared before list siblings so they win in Switch
const contractsNewIdx = appTsx.indexOf('path="/contracts/new"');
const contractsIdx = appTsx.indexOf('path="/contracts"');
const invoicesNewIdx = appTsx.indexOf('path="/invoices/new"');
const invoicesIdx = appTsx.indexOf('path="/invoices"');
const casesNewIdx = appTsx.indexOf('path="/cases/new"');
const casesIdIdx = appTsx.indexOf('path="/cases/:id"');
const clientsNewIdx = appTsx.indexOf('path="/clients/new"');
const clientsIdIdx = appTsx.indexOf('path="/clients/:id"');
assert.ok(contractsNewIdx > -1 && contractsNewIdx < contractsIdx, "/contracts/new before /contracts");
assert.ok(invoicesNewIdx > -1 && invoicesNewIdx < invoicesIdx, "/invoices/new before /invoices");
assert.ok(casesNewIdx > -1 && casesNewIdx < casesIdIdx, "/cases/new before /cases/:id");
assert.ok(clientsNewIdx > -1 && clientsNewIdx < clientsIdIdx, "/clients/new before /clients/:id");

// Related create surfaces must consume path intent (Phase J same-root-cause)
const contractsSrc = readFileSync(resolve(__dirname, "../pages/legal-core/contracts.tsx"), "utf8");
const documentsSrc = readFileSync(resolve(__dirname, "../pages/legal-core/documents.tsx"), "utf8");
assert.match(contractsSrc, /useCreatePathIntent\("\/contracts"\)/, "contracts must wire /contracts/new intent");
assert.match(documentsSrc, /useCreatePathIntent\("\/documents"\)/, "documents must wire /documents/new intent");

console.log("createRoutes.test.ts: all assertions passed");
