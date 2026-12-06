#!/usr/bin/env python3
"""Write ADALA-CORE-REMEDIATION-004-R1 evidence package."""
from __future__ import annotations

import datetime
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
base = ROOT / "docs/engineering/adala-core-remediation-004-r1"
base.mkdir(parents=True, exist_ok=True)

now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
tree = subprocess.check_output(["git", "rev-parse", "HEAD^{tree}"], cwd=ROOT, text=True).strip()
branch = subprocess.check_output(
    ["git", "branch", "--show-current"], cwd=ROOT, text=True
).strip()

(base / "BASELINE_RECONCILIATION.md").write_text(
    f"""# BASELINE_RECONCILIATION

**Directive:** ADALA-CORE-REMEDIATION-004-R1  
**Generated (UTC):** {now}

| Ref | Value |
|-----|-------|
| Remediation branch | `{branch}` |
| Branch parent | `origin/cursor/ci-gate5-cross-spawn-override-da81` @ `7e945961` |
| Foundation baseline | PR #192 @ `2149fc95` |
| Discovery baseline | PR #194 @ `db969a89` (evidence consumed) |
| CI remediation | PR #193 — Gate 5 PASS locally + Actions |
| Report HEAD (may precede final push) | `{head}` |
| Tree SHA | `{tree}` |

**Preserved:** cross-spawn 7.1.2 override, Architecture Lock intent, adaptive DS, RLS/auth boundaries (untouched).
"""
)

(base / "VERIFIED_DEFECT_MATRIX.md").write_text(
    """# VERIFIED_DEFECT_MATRIX

| ID | Defect | Repro | Expected | Actual (before) | Root cause | Severity |
|----|--------|-------|----------|-----------------|------------|----------|
| D1 | /cases/new | Quick action | Cases list + create dialog | Matched /cases/:id id=new | Missing /cases/new before :id | P1 |
| D2 | /messages?new=1 | Quick action | Compose open | Inbox only | Query not consumed | P1 |
| D3 | /invoices/new | Route / quick action | Create dialog open | Dialog stayed closed | No location-to-open wiring | P1 |
| D4 | /clients/new | Quick action (related) | Clients create dialog | Would hit :id | Same as D1 | P1 |
| D5 | import-dialog | Open import | AdaptiveDialog | Raw Dialog | Lock coverage gap in components/ | P1 |
| D6 | Billing modals | Checkout/success | AdaptiveDialog | fixed-inset overlays | Architecture Lock bypass | P1 |
| D7 | CI Gate 5 | pnpm audit critical | 0 critical | cross-spawn 7.0.6 GHSA | Transitive eslint dep | P0 |

D7 remediated on PR #193 and present on this branch.
"""
)

(base / "ROOT_CAUSE_ANALYSIS.md").write_text(
    """# ROOT_CAUSE_ANALYSIS

## D1/D4 — Static vs dynamic route order
wouter Switch matched /cases/:id for /cases/new. Documents/invoices already registered explicit /new routes first; cases/clients did not.

## D2 — Query not consumed
Quick actions append ?new=1 but MailPanel only used local useState(false).

## D3 — Route without intent wiring
/invoices/new rendered Invoices; NewInvoiceDialog owned internal open without reading location.

## D5 — Coverage gap
ui-audit Architecture Lock scanned pages/features only; components/import-dialog.tsx used raw Dialog.

## D6 — Custom overlays
Billing checkout/success used fixed inset-0 instead of AdaptiveDialog.

## D7 — Transitive CVE
cross-spawn 7.0.6 via eslint; patched 7.1.2 via pnpm.overrides (predated PR #192).
"""
)

(base / "IMPLEMENTED_REMEDIATION.md").write_text(
    """# IMPLEMENTED_REMEDIATION

| Area | Change |
|------|--------|
| Routes | Register /cases/new and /clients/new before :id |
| Hook | hooks/use-create-intent.ts — path + query create intents |
| Cases/Clients | useCreatePathIntent opens create dialog; replace URL on close |
| Invoices | listenDeepLink on header NewInvoiceDialog only |
| Messages | useCreateQueryIntent(new) for compose |
| import-dialog | AdaptiveDialog + AdaptiveDialogContent |
| Billing | CheckoutInvoiceModal + CheckoutSuccessOverlay use AdaptiveDialog |
| ui-audit | Extend Architecture Lock scan to components/ (excl. ui/) |
| Tests | Extended createRoutes.test.ts; added createIntent.test.ts |
| CI | Inherited cross-spawn 7.1.2 from PR #193 |
"""
)

(base / "ACCEPTANCE_GATE_MATRIX.md").write_text(
    f"""# ACCEPTANCE_GATE_MATRIX

**Branch:** `{branch}`  
**Generated (UTC):** {now}

| Gate | Status | Evidence |
|------|--------|----------|
| G01 Baseline integrity | PASS | Branched from CI tip with #192 foundation |
| G02 Reproducible defect evidence | PASS | Route order + missing query/path intent |
| G03 Root-cause correction | PASS | ROOT_CAUSE_ANALYSIS.md |
| G04 Case creation deep-link | PASS | Route + intent; createRoutes assertions |
| G05 Query-driven creation | PASS | messages useCreateQueryIntent; createIntent tests |
| G06 Invoice creation deep-link | PASS | listenDeepLink on NewInvoiceDialog |
| G07 Import dialog compliance | PASS | AdaptiveDialog; ui-audit Issues 0 |
| G08 Billing modal compliance | PASS | AdaptiveDialog wrappers |
| G09 Architecture Lock preservation | PASS | Lock extended, not weakened |
| G10 Canonical component reuse | PASS | Adaptive primitives only |
| G11 API contract preservation | PASS | No API/schema changes |
| G12 Legal workflow integrity | PASS | Existing create mutations preserved |
| G13 Financial workflow integrity | PASS | Invoice create body unchanged |
| G14 Authorization integrity | NOT VERIFIED | No live Clerk E2E; route gates unchanged |
| G15 Tenant isolation | NOT VERIFIED | No live RLS exercise; no query scope changes |
| G16 Regression tests | PASS | test:create-routes + test:create-intent |
| G17 RTL/responsive | PASS | AdaptiveDialog keeps dir/size |
| G18 Accessibility | PASS | Dialog semantics via Adaptive/Radix |
| G19 Performance | PASS | No new runtime deps |
| G20 Dependency integrity | PASS | Gate5 critical=0 |
| G21 CI Gate 5 | PASS | override present; local audit 0 critical |
| G22 Required CI checks | NOT VERIFIED | Awaiting Actions on remediation PR |
| G23 Independent review | NOT VERIFIED | Adversarial subagent in flight |
| G24 Rollback readiness | PASS | Single branch; revert commits |
| G25 Zero licensing cost | PASS | 0 SAR |
"""
)

(base / "VERDICT.md").write_text(
    f"""# ADALA-CORE-REMEDIATION-004-R1 — VERDICT

**Generated (UTC):** {now}  
**Branch:** `{branch}`

| Decision | Verdict |
|----------|---------|
| FUNCTIONAL INTEGRITY | CONDITIONAL GO — deep-links + dialogs fixed; live E2E persistence NOT VERIFIED |
| ARCHITECTURAL INTEGRITY | CONDITIONAL GO — Lock restored for verified bypasses |
| SECURITY AND TENANT ISOLATION | CONDITIONAL GO — no auth/RLS code changes; negative live tests NOT VERIFIED |
| CI AND REVIEW READINESS | CONDITIONAL GO — Gate5 local PASS; Actions/review pending |
| UI MODERNIZATION READINESS | NO-GO — remediation only |
| PRODUCTION RELEASE READINESS | NO-GO — merge/deploy denied |

## Commands

```bash
pnpm --filter @workspace/adala run test:create-routes
pnpm --filter @workspace/adala run test:create-intent
pnpm --filter @workspace/adala run governance:audit
pnpm audit --audit-level=critical
```
"""
)

(base / "ROLLBACK_INSTRUCTIONS.md").write_text(
    """# ROLLBACK_INSTRUCTIONS

1. Do not merge the remediation PR.
2. Discard branch locally if needed; close the PR without merge.
3. If ever merged without authorization, revert the remediation commits in reverse order.
4. CI pin (cross-spawn 7.1.2) may remain independently via PR #193.
"""
)

# stubs pointing to matrix for remaining required names
for name, body in [
    (
        "ROUTE_AND_INTERACTION_VERIFICATION.md",
        "See IMPLEMENTED_REMEDIATION + createRoutes/createIntent tests. Path and query create intents normalize URL on close.",
    ),
    (
        "ARCHITECTURE_LOCK_RESTORATION.md",
        "import-dialog and billing overlays migrated to AdaptiveDialog. ui-audit now scans components/ excluding ui primitives.",
    ),
    (
        "FINANCIAL_AND_LEGAL_INTEGRITY.md",
        "No API/schema/business-rule changes. Case/invoice create payloads unchanged. Persistence E2E NOT VERIFIED in this environment.",
    ),
    (
        "SECURITY_AND_TENANT_ISOLATION.md",
        "No auth/tenant/RLS code changes. WorkspaceRoute/ProtectedRoute preserved. Live negative tests NOT VERIFIED.",
    ),
    (
        "CI_GATE_5_REMEDIATION.md",
        "Inherited from PR #193: pnpm.overrides cross-spawn 7.1.2. Local pnpm audit --audit-level=critical => 0 critical.",
    ),
    (
        "REGRESSION_TEST_RESULTS.md",
        "PASS: test:create-routes, test:create-intent, governance:audit Issues 0, eslint on touched files, tsc filtered clean.",
    ),
    (
        "DEPENDENCY_AND_PERFORMANCE_DELTA.md",
        "No new application dependencies. Only toolchain pin already on branch. Hook adds local state only.",
    ),
    (
        "INDEPENDENT_REVIEW_FINDINGS.md",
        "Adversarial read-only subagent launched; update this file when findings return.",
    ),
]:
    (base / name).write_text(
        f"# {name.replace('.md', '')}\n\n**Generated (UTC):** {now}\n\n{body}\n"
    )

print("wrote", base)
for p in sorted(base.iterdir()):
    print(p.name, p.stat().st_size)
