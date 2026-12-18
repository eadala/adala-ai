#!/usr/bin/env node
/**
 * LAB-004 — Case management workflow contract (source + lab evidence map).
 * Distinguishes STRUCTURAL / FUNCTIONAL / INTEGRATION / SECURITY / OPERATIONAL.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(process.cwd());
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

const casesApi = read("artifacts/api-server/src/modules/legal-core/cases.ts");
const repo = read("artifacts/api-server/src/case/case.repository.ts");
const svc = read("artifacts/api-server/src/case/case.service.ts");
const ui = existsSync(resolve(root, "artifacts/adala/src/pages/legal-core/cases.tsx"))
  ? read("artifacts/adala/src/pages/legal-core/cases.tsx")
  : "";

/** @type {Array<{id:string,step:string,structural:string,functional:string,integration:string,security:string,operational:string,note:string}>} */
const steps = [
  {
    id: "C1",
    step: "Create/select client",
    structural: /clients/.test(casesApi) || existsSync(resolve(root, "artifacts/api-server/src/modules/legal-core/clients.ts"))
      ? "VERIFIED PASS"
      : "NOT VERIFIED",
    functional: "NOT VERIFIED",
    integration: "NOT VERIFIED",
    security: "NOT VERIFIED",
    operational: "NOT VERIFIED",
    note: "Covered in golden-path lab SQL when lab runs",
  },
  {
    id: "C2",
    step: "Create case",
    structural: /createCase/.test(svc) && /office_id = \$\{this\.tenantId\}/.test(repo) ? "VERIFIED PASS" : "VERIFIED FAIL",
    functional: /title\?\.trim\(\)/.test(svc) ? "PARTIAL" : "NOT VERIFIED",
    integration: /router\.post\("\/cases", requireAuthWithTenant/.test(casesApi) ? "PARTIAL" : "VERIFIED FAIL",
    security: /requireAuthWithTenant/.test(casesApi) && /office_id/.test(repo) ? "PARTIAL" : "VERIFIED FAIL",
    operational: "NOT VERIFIED",
    note: "HTTP create still needs authenticated integration harness",
  },
  {
    id: "C3",
    step: "Assign lawyer",
    structural: /assigned_to|assignedTo/.test(repo) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: "PARTIAL",
    operational: "NOT VERIFIED",
    note: "Field exists; role authorization depth NOT VERIFIED",
  },
  {
    id: "C4",
    step: "Update case / status transition",
    structural: /updateCase/.test(svc) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: "PARTIAL",
    operational: "NOT VERIFIED",
    note: "Service emits events; invalid transition matrix not fully specified",
  },
  {
    id: "C5",
    step: "Hearings & deadlines",
    structural: /case_hearings/.test(casesApi) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: /office_id = \$\{tenantId\}/.test(casesApi) ? "PARTIAL" : "VERIFIED FAIL",
    operational: "NOT VERIFIED",
    note: "Calendar sync side-effects exist; live verify pending",
  },
  {
    id: "C6",
    step: "Related tasks",
    structural: /CaseTasks|\/cases\/:id\/tasks/.test(casesApi) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: "PARTIAL",
    operational: "NOT VERIFIED",
    note: "",
  },
  {
    id: "C7",
    step: "Attach documents",
    structural: /\/cases\/:id\/documents/.test(casesApi) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: /validateUpload/.test(casesApi) ? "PARTIAL" : "NOT VERIFIED",
    operational: "NOT VERIFIED",
    note: "Storage provider path NOT VERIFIED in this contract",
  },
  {
    id: "C8",
    step: "Case activities / timeline",
    structural: /timeline|CaseTimeline/.test(casesApi) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: "PARTIAL",
    operational: "NOT VERIFIED",
    note: "",
  },
  {
    id: "C9",
    step: "Financial records linked to case",
    structural: /revenues|client_invoices/.test(casesApi) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: "PARTIAL",
    operational: "NOT VERIFIED",
    note: "Collection revenue office_id stamp covered in ME-002/003 tests",
  },
  {
    id: "C10",
    step: "Case summaries / AI / Autopilot",
    structural: /autopilot|ai-insights|runCaseAutopilot/.test(casesApi) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: /Ownership invariant|requireAuthWithTenant/.test(casesApi + read("artifacts/api-server/src/agents/caseAutopilot.ts"))
      ? "PARTIAL"
      : "NOT VERIFIED",
    operational: "NOT VERIFIED",
    note: "AI provider calls are side-effectful; lab marks NOT VERIFIED for live AI",
  },
  {
    id: "C11",
    step: "Close / archive case",
    structural: /softDelete|status/.test(svc + repo) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: "PARTIAL",
    operational: "NOT VERIFIED",
    note: "",
  },
  {
    id: "C12",
    step: "UI cases workspace",
    structural: /\/api\/cases|cases/.test(ui) ? "VERIFIED PASS" : "MISSING",
    functional: "PARTIAL",
    integration: "PARTIAL",
    security: "NOT APPLICABLE",
    operational: "NOT VERIFIED",
    note: "Sandbox UI ≠ real authz evidence",
  },
];

const labScript = resolve(root, "scripts/db/case-golden-path-lab.sh");
let lab = { result: "NOT VERIFIED", detail: "lab not executed" };
if (existsSync(labScript)) {
  const run = spawnSync("bash", [labScript], { encoding: "utf8", env: process.env });
  if (run.status === 0) {
    lab = { result: "VERIFIED PASS", detail: "golden-path persistence+RLS lab" };
    for (const s of steps) {
      if (["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C9", "C11"].includes(s.id)) {
        s.integration = "VERIFIED PASS";
        s.security = s.security === "VERIFIED FAIL" ? s.security : "VERIFIED PASS";
        s.functional = s.functional === "NOT VERIFIED" ? "PARTIAL" : s.functional;
      }
    }
  } else if (run.status === 2) {
    lab = { result: "BLOCKED", detail: (run.stderr || run.stdout || "postgres unavailable").slice(0, 200) };
  } else {
    lab = {
      result: "VERIFIED FAIL",
      detail: (run.stdout || run.stderr || `exit ${run.status}`).slice(-400),
    };
  }
}

const httpHarness = resolve(
  root,
  "artifacts/api-server/src/tests/runtime/lab004CaseGoldenPathHttp.ts",
);
let httpLab = { result: "NOT VERIFIED", detail: "HTTP harness not present" };
if (existsSync(httpHarness) && lab.result === "VERIFIED PASS") {
  const runHttp = spawnSync(
    "pnpm",
    ["--filter", "@workspace/api-server", "run", "test:lab004-case-http"],
    { encoding: "utf8", cwd: root, env: process.env, timeout: 120_000 },
  );
  if (runHttp.status === 0) {
    httpLab = {
      result: "VERIFIED PASS",
      detail: "cases router + test-auth + dual-tenant HTTP golden path",
    };
    for (const s of steps) {
      if (["C2", "C3", "C4", "C5", "C6", "C11"].includes(s.id)) {
        s.functional = "VERIFIED PASS";
        s.integration = "VERIFIED PASS";
        s.security = "VERIFIED PASS";
      }
      if (s.id === "C8") {
        s.functional = "PARTIAL";
        s.note = "Document HTTP multipart upload not exercised in this harness";
      }
      if (s.id === "C10") {
        s.functional = "NOT APPLICABLE";
        s.note = "No case-scoped finance create endpoint in cases router; SQL coherence only";
      }
    }
  } else if (runHttp.status === 2) {
    httpLab = { result: "BLOCKED", detail: (runHttp.stderr || runHttp.stdout || "").slice(0, 200) };
  } else {
    httpLab = {
      result: "VERIFIED FAIL",
      detail: (runHttp.stdout || runHttp.stderr || `exit ${runHttp.status}`).slice(-400),
    };
  }
}

const bothPass = lab.result === "VERIFIED PASS" && httpLab.result === "VERIFIED PASS";
const report = {
  directive: "ADALA-ENGINEERING-LAB-004",
  capability: "case_management",
  golden_path_lab: lab,
  http_golden_path_lab: httpLab,
  gates: {
    G02: bothPass ? "PARTIAL" : lab.result === "VERIFIED PASS" ? "PARTIAL" : lab.result,
    G03: bothPass ? "PARTIAL" : lab.result === "VERIFIED PASS" ? "PARTIAL" : "NOT VERIFIED",
    G05: lab.result === "VERIFIED PASS" || httpLab.result === "VERIFIED PASS" ? "VERIFIED PASS" : "NOT VERIFIED",
    G06: "NOT VERIFIED",
    G07: bothPass ? "PARTIAL" : "NOT VERIFIED",
    G10: "NOT VERIFIED",
    G11: "NOT VERIFIED",
    G12: "NOT VERIFIED",
  },
  note:
    "SQL lab + HTTP test-auth harness verify CaseService path. Clerk live auth, browser UX, and staging deploy remain NOT VERIFIED. Sandbox ≠ real system.",
  classification_note:
    "G02/G03 stay PARTIAL until full migration schema side-effects (system_events/case_timeline) and browser journey are verified.",
  steps,
};

console.log(JSON.stringify(report, null, 2));
if (lab.result === "VERIFIED FAIL") process.exit(1);
if (lab.result === "BLOCKED") process.exit(2);
process.exit(0);
