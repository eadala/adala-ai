#!/usr/bin/env node
/**
 * ADALA design intelligence — inventory, drift, fitness (read-only analysis).
 * Usage:
 *   node scripts/ui/design-intelligence.mjs --all
 *   node scripts/ui/design-intelligence.mjs --inventory|--drift|--fitness
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const ADALA_UI = join(ROOT, "artifacts/adala/src/components/ui");
const MOCK_UI = join(ROOT, "artifacts/mockup-sandbox/src/components/ui");
const ADAPTIVE = join(ROOT, "artifacts/adala/src/components/adaptive");
const DS = join(ROOT, "artifacts/adala/src/components/design-system/registry.ts");
const OUT = join(ROOT, "docs/engineering/adala-free-ui-intelligence-002");
const ART = join("/opt/cursor/artifacts/adala-free-ui-intelligence-002");

const args = new Set(process.argv.slice(2));
const doAll = args.has("--all") || args.size === 0;
const wantInv = doAll || args.has("--inventory");
const wantDrift = doAll || args.has("--drift");
const wantFit = doAll || args.has("--fitness");

function listTsx(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"))
    .sort();
}

function sha256(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

function walk(dir, exts = [".ts", ".tsx"], acc = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, exts, acc);
    else if (exts.some((e) => entry.endsWith(e))) acc.push(full);
  }
  return acc;
}

function countImport(pathNeedle) {
  const files = [
    ...walk(join(ROOT, "artifacts/adala/src/pages")),
    ...walk(join(ROOT, "artifacts/adala/src/features")),
    ...walk(join(ROOT, "artifacts/adala/src/components")),
  ];
  let n = 0;
  const consumers = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    if (src.includes(pathNeedle)) {
      n++;
      consumers.push(relative(ROOT, f));
    }
  }
  return { count: n, consumers: consumers.slice(0, 25) };
}

function extractExports(file) {
  const src = readFileSync(file, "utf8");
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s+(?:const|class)\s+([A-Za-z0-9_]+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim();
      if (name) names.add(name);
    }
  }
  return [...names];
}

mkdirSync(OUT, { recursive: true });
mkdirSync(ART, { recursive: true });

const result = {
  generatedAt: new Date().toISOString(),
  directive: "ADALA-FREE-UI-INTELLIGENCE-002",
};

if (wantInv) {
  const uiFiles = listTsx(ADALA_UI).filter((f) => f.endsWith(".tsx"));
  const adaptiveFiles = listTsx(ADAPTIVE);
  const inventory = {
    uiPrimitives: uiFiles.map((f) => {
      const abs = join(ADALA_UI, f);
      const src = readFileSync(abs, "utf8");
      const deps = [...src.matchAll(/from ["'](@radix-ui\/[^"']+|lucide-react|class-variance-authority|@\/lib\/utils|cmdk|vaul|sonner|recharts|embla[^"']*|react-day-picker|input-otp)["']/g)].map(
        (m) => m[1],
      );
      return {
        name: f.replace(/\.tsx$/, ""),
        path: relative(ROOT, abs),
        bytes: Buffer.byteLength(src),
        hash: sha256(src),
        exports: extractExports(abs),
        dependencies: [...new Set(deps)],
        registryEligibility: f === "image-viewer.tsx" || f === "mobile-data-card.tsx" ? "adala-specific" : "shadcn-primitive",
        canonicalSource: "artifacts/adala/src/components/ui",
        rtl: "inherits-document-dir",
        accessibility: "radix-or-manual-review",
        testCoverage: "NOT VERIFIED (no per-component unit suite mapped)",
      };
    }),
    adaptiveComponents: adaptiveFiles
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => {
        const abs = join(ADAPTIVE, f);
        const src = readFileSync(abs, "utf8");
        const stem = f.replace(/\.tsx$/, "");
        const consumers = countImport(`@/components/adaptive`);
        return {
          name: stem,
          path: relative(ROOT, abs),
          bytes: Buffer.byteLength(src),
          hash: sha256(src),
          exports: extractExports(abs),
          canonicalImport: "@/components/adaptive",
          designSystemRegistry: existsSync(DS),
          architectureLock: stem.includes("adaptive-dialog"),
          consumersSample: consumers,
          registryEligibility: "eligible-@adala",
          rtl: "inherits-document-dir",
          responsive: true,
          testCoverage: "NOT VERIFIED",
        };
      }),
    designSystemRegistryPath: relative(ROOT, DS),
  };
  result.inventory = {
    uiCount: inventory.uiPrimitives.length,
    adaptiveCount: inventory.adaptiveComponents.length,
    ...inventory,
  };
  writeFileSync(join(OUT, "COMPONENT_INVENTORY.json"), JSON.stringify(result.inventory, null, 2) + "\n");
  writeFileSync(join(ART, "COMPONENT_INVENTORY.json"), JSON.stringify(result.inventory, null, 2) + "\n");
  console.log(`inventory: ${inventory.uiPrimitives.length} ui + ${inventory.adaptiveComponents.length} adaptive`);
}

if (wantDrift) {
  const a = new Set(listTsx(ADALA_UI).filter((f) => f.endsWith(".tsx")));
  const m = new Set(listTsx(MOCK_UI).filter((f) => f.endsWith(".tsx")));
  const both = [...a].filter((f) => m.has(f)).sort();
  const onlyA = [...a].filter((f) => !m.has(f)).sort();
  const onlyM = [...m].filter((f) => !a.has(f)).sort();
  const contentDrift = [];
  for (const f of both) {
    const sa = readFileSync(join(ADALA_UI, f), "utf8");
    const sm = readFileSync(join(MOCK_UI, f), "utf8");
    const ha = sha256(sa);
    const hm = sha256(sm);
    if (ha !== hm) {
      contentDrift.push({
        file: f,
        adalaHash: ha,
        mockHash: hm,
        adalaBytes: Buffer.byteLength(sa),
        mockBytes: Buffer.byteLength(sm),
        deltaBytes: Buffer.byteLength(sa) - Buffer.byteLength(sm),
      });
    }
  }

  // Token / typography signals (lightweight)
  const adalaCss = readFileSync(join(ROOT, "artifacts/adala/src/index.css"), "utf8");
  const mockCssPath = join(ROOT, "artifacts/mockup-sandbox/src/index.css");
  const mockCss = existsSync(mockCssPath) ? readFileSync(mockCssPath, "utf8") : "";
  const tokenKeys = (css) =>
    [...css.matchAll(/--([a-z0-9-]+)\s*:/gi)].map((x) => x[1]).filter((k) => !k.startsWith("tw"));
  const aTok = new Set(tokenKeys(adalaCss));
  const mTok = new Set(tokenKeys(mockCss));
  const tokenOnlyA = [...aTok].filter((t) => !mTok.has(t)).sort();
  const tokenOnlyM = [...mTok].filter((t) => !aTok.has(t)).sort();

  const drift = {
    summary: {
      sharedFiles: both.length,
      identicalContent: both.length - contentDrift.length,
      contentDrift: contentDrift.length,
      adalaOnly: onlyA,
      mockOnly: onlyM,
    },
    contentDrift: contentDrift.sort((x, y) => Math.abs(y.deltaBytes) - Math.abs(x.deltaBytes)),
    tokens: {
      adalaTokenCount: aTok.size,
      mockTokenCount: mTok.size,
      onlyInAdala: tokenOnlyA.slice(0, 40),
      onlyInMock: tokenOnlyM.slice(0, 40),
    },
    findings: [
      contentDrift.length
        ? `${contentDrift.length} shared UI files differ in content between adala and mockup-sandbox (canonical = adala).`
        : "Shared UI files appear content-identical.",
      onlyA.length ? `Adala-only UI: ${onlyA.join(", ")}` : "No adala-only UI files.",
      onlyM.length ? `Mock-only UI: ${onlyM.join(", ")}` : "No mock-only UI files.",
      "Typography/RTL: runtime uses Cairo/Tajawal + document.dir; external registries often LTR-first — treat as high-risk for imports.",
      "Remediation (minimal): make @adala + adala/src/components/ui canonical; refresh mockup-sandbox from adala when authorized (not this phase).",
    ],
    canonical: "artifacts/adala/src/components/ui + adaptive",
  };
  result.drift = drift;
  writeFileSync(join(OUT, "DESIGN_DRIFT_REPORT.json"), JSON.stringify(drift, null, 2) + "\n");
  writeFileSync(join(ART, "DESIGN_DRIFT_REPORT.json"), JSON.stringify(drift, null, 2) + "\n");
  console.log(`drift: ${contentDrift.length} content diffs / ${both.length} shared`);
}

if (wantFit) {
  const issues = [];
  const notes = [];

  // components.json registries
  for (const rel of ["artifacts/adala/components.json", "artifacts/mockup-sandbox/components.json"]) {
    const cfg = JSON.parse(readFileSync(join(ROOT, rel), "utf8"));
    if (!cfg.registries?.["@adala"]) issues.push(`${rel}: missing @adala registry`);
    if (!cfg.registries?.["@reui"]) issues.push(`${rel}: missing @reui registry`);
    else notes.push(`${rel}: @reui configured`);
    if (cfg.registries?.["@adala"]) notes.push(`${rel}: @adala configured`);
  }

  // MCP config
  const mcpPath = join(ROOT, ".cursor/mcp.json");
  if (!existsSync(mcpPath)) issues.push(".cursor/mcp.json missing");
  else {
    const mcp = JSON.parse(readFileSync(mcpPath, "utf8"));
    if (!mcp.mcpServers?.shadcn) issues.push("shadcn MCP missing");
    else notes.push("shadcn MCP configured (npx shadcn@latest mcp)");
    if (!mcp.mcpServers?.reui) issues.push("reui MCP missing");
    else notes.push("reui MCP configured (https://mcp.reui.io)");
  }

  // Registry build present
  const rDir = join(ROOT, "lib/adala-ui-registry/r");
  const built = existsSync(rDir) ? listTsx(rDir).concat(readdirSync(rDir).filter((f) => f.endsWith(".json"))) : [];
  if (!built.length) issues.push("@adala registry build output empty — run build-adala-registry.mjs");
  else notes.push(`@adala registry items on disk: ${built.filter((f) => f.endsWith(".json")).length}`);

  // Architecture lock still present in ui-audit
  const audit = readFileSync(join(ROOT, "scripts/governance/ui-audit.mjs"), "utf8");
  if (!/AdaptiveDialog/.test(audit)) issues.push("ui-audit missing AdaptiveDialog lock");
  else notes.push("Architecture Lock check present in ui-audit");

  // Forbidden paid markers in repo config
  const mcpRaw = existsSync(mcpPath) ? readFileSync(mcpPath, "utf8") : "";
  if (/ultimate|reui-pro|licenseKey|REUI_LICENSE/i.test(mcpRaw)) {
    issues.push("Paid ReUI license markers found in MCP config");
  } else notes.push("No paid ReUI license keys in MCP config");

  const fitness = {
    status: issues.length ? "FAIL" : "PASS",
    issues,
    notes,
  };
  result.fitness = fitness;
  writeFileSync(join(OUT, "ARCHITECTURE_FITNESS_RAW.json"), JSON.stringify(fitness, null, 2) + "\n");
  writeFileSync(join(ART, "ARCHITECTURE_FITNESS_RAW.json"), JSON.stringify(fitness, null, 2) + "\n");
  console.log(`fitness: ${fitness.status} (${issues.length} issues)`);
  if (issues.length) process.exitCode = 2;
}

writeFileSync(join(ART, "design-intelligence-run.json"), JSON.stringify(result, null, 2) + "\n");
