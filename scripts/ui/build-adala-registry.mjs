#!/usr/bin/env node
/**
 * Build private @adala registry items from existing adaptive DS sources.
 * Does NOT invent a competing design system — packages what already exists.
 * Output: lib/adala-ui-registry/r/*.json + registry.json
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const ADAPTIVE = join(ROOT, "artifacts/adala/src/components/adaptive");
const DS_REGISTRY = join(ROOT, "artifacts/adala/src/components/design-system/registry.ts");
const OUT_DIR = join(ROOT, "lib/adala-ui-registry/r");
const OUT_ROOT = join(ROOT, "lib/adala-ui-registry/registry.json");

const ITEMS = [
  {
    name: "adaptive-dialog",
    title: "AdaptiveDialog",
    description:
      "Dialog on desktop, BottomSheet on mobile. Architecture Lock: prefer over raw @/components/ui/dialog.",
    files: ["adaptive-dialog.tsx", "bottom-sheet.tsx", "index.ts"],
    category: "adaptive",
    architectureLock: true,
  },
  {
    name: "empty-state",
    title: "EmptyState",
    description: "Canonical empty-list / empty-search feedback pattern.",
    files: ["empty-state.tsx"],
    category: "feedback",
  },
  {
    name: "skeleton-card",
    title: "SkeletonCard",
    description: "Canonical loading skeletons (card / list / stats).",
    files: ["skeleton-card.tsx"],
    category: "feedback",
  },
  {
    name: "filter-sheet",
    title: "FilterSheet",
    description: "Mobile filter sheet pattern for list pages.",
    files: ["filter-sheet.tsx"],
    category: "adaptive",
  },
  {
    name: "mobile-data-table",
    title: "MobileDataTable",
    description: "Desktop table + mobile card list adaptive data pattern.",
    files: ["mobile-data-table.tsx"],
    category: "data",
  },
  {
    name: "responsive-form-grid",
    title: "ResponsiveFormGrid",
    description: "Responsive form grid (1 col mobile / N cols desktop).",
    files: ["responsive-form-grid.tsx"],
    category: "form",
  },
];

mkdirSync(OUT_DIR, { recursive: true });

const registryItems = [];

for (const item of ITEMS) {
  const files = [];
  for (const file of item.files) {
    const abs = join(ADAPTIVE, file);
    if (!existsSync(abs)) {
      console.error(`MISSING source file: ${abs}`);
      process.exit(1);
    }
    const content = readFileSync(abs, "utf8");
    // Strip business secrets heuristics — fail closed if obvious tokens appear
    if (/sk_live|pk_live|Bearer\s+[A-Za-z0-9\-_]{20,}|postgres:\/\//i.test(content)) {
      console.error(`REFUSING to publish ${file}: secret-like pattern detected`);
      process.exit(1);
    }
    files.push({
      path: `adaptive/${file}`,
      content,
      type: "registry:component",
      target: `components/adaptive/${file}`,
    });
  }

  const registryItem = {
    $schema: "https://ui.shadcn.com/schema/registry-item.json",
    name: item.name,
    type: "registry:component",
    title: item.title,
    description: item.description,
    dependencies: [],
    registryDependencies: [],
    files,
    meta: {
      namespace: "@adala",
      canonicalImport: "@/components/adaptive",
      category: item.category,
      architectureLock: Boolean(item.architectureLock),
      rtl: "inherits-document-dir",
      accessibility: "consumer-must-preserve-aria",
      license: "UNLICENSED-internal",
      designSystemSource: relative(ROOT, DS_REGISTRY),
      freeTierOnly: true,
    },
  };

  writeFileSync(join(OUT_DIR, `${item.name}.json`), JSON.stringify(registryItem, null, 2) + "\n");
  registryItems.push({
    name: item.name,
    type: "registry:component",
    title: item.title,
    description: item.description,
    files: item.files.map((f) => ({
      path: `src/components/adaptive/${f}`,
      type: "registry:component",
    })),
  });
  console.log(`built @adala/${item.name}`);
}

const rootRegistry = {
  $schema: "https://ui.shadcn.com/schema/registry.json",
  name: "adala",
  homepage: "https://adalahai.com",
  items: registryItems,
};

writeFileSync(OUT_ROOT, JSON.stringify(rootRegistry, null, 2) + "\n");
// shadcn CLI search resolves `{name}=registry` against the item URL template → r/registry.json
writeFileSync(join(OUT_DIR, "registry.json"), JSON.stringify(rootRegistry, null, 2) + "\n");

// Index for agents
const index = {
  namespace: "@adala",
  generatedAt: new Date().toISOString(),
  itemCount: registryItems.length,
  items: registryItems.map((i) => i.name),
  adaptiveSourceFiles: readdirSync(ADAPTIVE).filter((f) => f.endsWith(".tsx") || f === "index.ts"),
  note: "Private registry. Prefer runtime imports from @/components/adaptive inside Adala app.",
};
writeFileSync(join(OUT_DIR, "index.json"), JSON.stringify(index, null, 2) + "\n");
console.log(`\nOK registry.json + ${registryItems.length} items → ${OUT_DIR}`);
