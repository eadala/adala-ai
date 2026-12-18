#!/usr/bin/env node
/**
 * ME-003 — Cases vertical-slice capability fitness (executable, not docs).
 * Classifies the cases capability from source edges. Exit 1 if BROKEN/MISSING critical edges.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(process.cwd());
const read = (rel) => readFileSync(resolve(root, rel), "utf8");
const has = (rel) => existsSync(resolve(root, rel));

const edges = [];
function edge(name, ok, detail, severity = "required") {
  edges.push({ name, ok, detail, severity });
}

const app = has("artifacts/adala/src/App.tsx") ? read("artifacts/adala/src/App.tsx") : "";
const casesPage = has("artifacts/adala/src/pages/legal-core/cases.tsx")
  ? read("artifacts/adala/src/pages/legal-core/cases.tsx")
  : "";
const caseDetail = has("artifacts/adala/src/pages/legal-core/case-detail.tsx")
  ? read("artifacts/adala/src/pages/legal-core/case-detail.tsx")
  : "";
const nav = has("artifacts/adala/src/lib/nav-sections.tsx")
  ? read("artifacts/adala/src/lib/nav-sections.tsx")
  : has("artifacts/adala/src/components/layout.tsx")
    ? read("artifacts/adala/src/components/layout.tsx")
    : "";
const api = has("artifacts/api-server/src/modules/legal-core/cases.ts")
  ? read("artifacts/api-server/src/modules/legal-core/cases.ts")
  : "";
const autopilot = has("artifacts/api-server/src/agents/caseAutopilot.ts")
  ? read("artifacts/api-server/src/agents/caseAutopilot.ts")
  : "";

edge("ui.route./cases", /path=["']\/cases["']/.test(app) || /Route[^\n]*\/cases/.test(app), "App route for /cases");
edge("ui.page.cases", Boolean(casesPage), "cases.tsx page exists");
edge("ui.page.case-detail", Boolean(caseDetail), "case-detail.tsx exists");
edge("nav.href./cases", /href:\s*["']\/cases["']/.test(nav) || /to=["']\/cases["']/.test(nav), "navigation exposes /cases");
edge("api.list", /router\.(get|post)\(["']\/cases/.test(api), "API cases routes registered");
edge("api.auth", /requireAuthWithTenant/.test(api), "cases API uses requireAuthWithTenant");
edge("api.tenant.filter", /office_id\s*=\s*\$\{tenantId\}/.test(api) || /office_id=\$\{tenantId\}/.test(api), "cases queries bind office_id");
edge("api.autopilot", /\/cases\/:id\/autopilot/.test(api), "autopilot endpoint present");
edge("autopilot.ownership", /Ownership invariant/.test(autopilot), "autopilot ownership fail-closed");
edge(
  "ui.api.client",
  /\/api\/cases/.test(casesPage) || /authFetch\([`'"].*cases/.test(casesPage) || /queryKey:.*cases/.test(casesPage),
  "cases UI calls cases API",
);
edge(
  "detail.hash.sections",
  /id=["']case-/.test(caseDetail) || /case-documents|case-hearings/.test(caseDetail),
  "case detail section anchors (AUXA)",
  "optional",
);

const requiredFail = edges.filter((e) => e.severity === "required" && !e.ok);
const optionalFail = edges.filter((e) => e.severity === "optional" && !e.ok);

/** Structural edges only — never claim operational COMPLETE without runtime labs (G02/G03). */
let structural = "COMPLETE";
if (requiredFail.length) {
  structural = requiredFail.length >= 3 ? "MISSING" : "BROKEN";
} else if (optionalFail.length) {
  structural = "PARTIAL";
}

const report = {
  capability: "case_management",
  structural_status: structural,
  operational_status: "NOT VERIFIED",
  directive: "ADALA-MASTER-ENGINEERING-003",
  note: "Structural COMPLETE ≠ business-complete; G02/G03 runtime labs required.",
  edges: edges.map((e) => ({
    ...e,
    classification: e.ok ? "PRESENT" : e.severity === "optional" ? "PARTIAL" : "MISSING",
  })),
};

console.log(JSON.stringify(report, null, 2));
if (structural === "BROKEN" || structural === "MISSING") process.exit(1);
process.exit(0);
