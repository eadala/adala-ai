#!/usr/bin/env node
/**
 * Architecture Lock fixtures — positive + negative import lines.
 * Uses the same matcher as ui-audit.mjs (architecture-lock.mjs).
 * Exit 0 on PASS, 1 on FAIL.
 */
import assert from "node:assert/strict";
import { flagsRawDialogShell } from "./architecture-lock.mjs";

const fixtures = [
  {
    id: "neg-dialog-only",
    line: `import { Dialog } from "@/components/ui/dialog";`,
    expectFlag: true,
  },
  {
    id: "neg-dialog-content",
    line: `import { DialogContent } from "@/components/ui/dialog";`,
    expectFlag: true,
  },
  {
    id: "neg-dialog-with-companions",
    line: `import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";`,
    expectFlag: true,
  },
  {
    id: "pos-companions-only",
    line: `import { DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";`,
    expectFlag: false,
  },
  {
    id: "pos-title-only",
    line: `import { DialogTitle } from "@/components/ui/dialog";`,
    expectFlag: false,
  },
  {
    id: "pos-adaptive-import",
    line: `import { AdaptiveDialog, AdaptiveDialogContent } from "@/components/adaptive";`,
    expectFlag: false,
  },
  {
    id: "pos-unrelated",
    line: `import { Button } from "@/components/ui/button";`,
    expectFlag: false,
  },
];

let failed = 0;
for (const f of fixtures) {
  const actual = flagsRawDialogShell(f.line);
  try {
    assert.equal(actual, f.expectFlag, `${f.id}: expected flag=${f.expectFlag}, got ${actual}`);
    console.log(`PASS  ${f.id}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${err.message}`);
  }
}

if (failed) {
  console.error(`\narchitecture-lock-fixtures: ${failed} failure(s)`);
  process.exit(1);
}
console.log("\narchitecture-lock-fixtures: all assertions passed");
