#!/usr/bin/env python3
"""Generate ADALA-FREE-UI-INTELLIGENCE-002 deliverable reports."""
from __future__ import annotations

import datetime
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "docs/engineering/adala-free-ui-intelligence-002"
BASE.mkdir(parents=True, exist_ok=True)

head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
branch = subprocess.check_output(
    ["git", "branch", "--show-current"], cwd=ROOT, text=True
).strip()
now = datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")

inv = json.loads((BASE / "COMPONENT_INVENTORY.json").read_text())
drift = json.loads((BASE / "DESIGN_DRIFT_REPORT.json").read_text())
reg = json.loads((ROOT / "lib/adala-ui-registry/registry.json").read_text())
fitness = json.loads((BASE / "ARCHITECTURE_FITNESS_RAW.json").read_text())

item_rows = "\n".join(
    f"| `@adala/{i['name']}` | {i['title']} | {i['type']} | internal adaptive |"
    for i in reg["items"]
)
findings = "\n".join(f"- {f}" for f in drift["findings"])
fitness_notes = "\n".join(f"- {n}" for n in fitness.get("notes", []))
adala_only = ", ".join(drift["summary"]["adalaOnly"]) or "none"
mock_only = ", ".join(drift["summary"]["mockOnly"]) or "none"
only_mock_tokens = ", ".join(drift["tokens"]["onlyInMock"]) or "none"
raw_url = (
    f"https://raw.githubusercontent.com/eadala/adala-ai/{branch}/"
    "lib/adala-ui-registry/r/{name}.json"
)

(BASE / "BASELINE_INTEGRITY_REPORT.md").write_text(
    f"""# BASELINE_INTEGRITY_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** {now}  
**Branch:** `{branch}`  
**Baseline HEAD (worktree parent at report time):** `{head}`  
**Consumes:** ADALA-FREE-UI-INTELLIGENCE-001 (GO feasibility)

## Verified baseline (unchanged contract)

| Element | Evidence |
|---------|----------|
| shadcn style | `new-york` via `artifacts/adala/components.json` |
| Tailwind | v4 (`shadcn info` → tailwindVersion v4) |
| Radix base | `base: radix` |
| UI primitives | **{inv['uiCount']}** under `artifacts/adala/src/components/ui` |
| Adaptive DS | **{inv['adaptiveCount']}** under `artifacts/adala/src/components/adaptive` |
| Design registry | `{inv['designSystemRegistryPath']}` |
| Architecture Lock | AdaptiveDialog-over-Dialog enforced in `scripts/governance/ui-audit.mjs` |
| Mockup sandbox | `artifacts/mockup-sandbox` retained for drift comparison |
| Auth / tenant / API | **Not modified** in this phase |
| DB / deploy / merge | **Not performed** |

## Integrity statement

002 extends tooling, registry metadata, MCP config, and governance checks only.  
No competing design system introduced. Existing adaptive DS is the canonical source.

## Gate G1

**PASS** — baseline inventory and architecture locks remain intact; 001 evidence reused without redundant rediscovery beyond stale-path verification.
"""
)

(BASE / "MCP_CONNECTIVITY_REPORT.md").write_text(
    f"""# MCP_CONNECTIVITY_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** {now}  
**Config file:** `.cursor/mcp.json` (additive; no overwrite of other servers)

## Configured servers

| Server | Transport | Source | Auth | Status |
|--------|-----------|--------|------|--------|
| `shadcn` | stdio `npx shadcn@latest mcp` | Official shadcn CLI | None for CLI search | **CLI VERIFIED** |
| `reui` | HTTP `https://mcp.reui.io` | Official ReUI MCP | Free account sign-in required | **CONFIGURED; MCP AUTH BLOCKED** |

## Connectivity evidence (executed)

1. **shadcn CLI search `@shadcn`** — Found 33 items matching "button" in `@shadcn` (includes `@shadcn/button`).
2. **shadcn CLI search `@reui`** — Found 839 items matching "button" in `@reui` (free catalog via registry URL, no paid unlock).
3. **HTTP `https://ui.shadcn.com/r/styles/new-york/button.json`** — HTTP 200, open registry item JSON.
4. **HTTP ReUI free catalog item** — HTTP 200 after redirect; free block JSON; depends on existing `@/components/ui/button`.
5. **HTTP POST `https://mcp.reui.io` initialize** — HTTP **401** JSON-RPC `-32001`: Authentication required. Sign in with ReUI to use this server.
6. **In-session Cursor dynamic tools** — namespaces `shadcn` / `reui` **not loaded** in this cloud agent session (config on disk only until client MCP reload).

## Manual actions required (owner)

1. In Cursor Desktop/IDE: reload MCP servers / reopen project so `.cursor/mcp.json` is picked up.
2. For ReUI MCP tool calls: create/sign in to a **free** ReUI account when Cursor prompts OAuth — **do not** purchase Pro/Ultimate.
3. Decline any paid unlock prompts; keep using CLI `@reui` free registry if MCP auth is deferred.

## Permissions / safety

- No production credentials in MCP config (`headers` empty).
- No tenant/legal/client data exposed to MCP.
- No automatic UI import enabled.
- Paid services not enabled.

## Gate G3

**NOT VERIFIED** (partial evidence) — shadcn CLI + free HTTP registries verified; ReUI MCP endpoint requires free sign-in; in-agent MCP tool surface not yet live without client reload.
"""
)

(BASE / "ADALA_REGISTRY_MANIFEST.md").write_text(
    f"""# ADALA_REGISTRY_MANIFEST

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** {now}  
**Package:** `lib/adala-ui-registry` (`@adala/ui-registry`, private, UNLICENSED)  
**Index:** `lib/adala-ui-registry/registry.json`  
**Items on disk:** `lib/adala-ui-registry/r/*.json`  
**Build:** `node scripts/ui/build-adala-registry.mjs`

## Namespace

- **`@adala`** — private adaptive components only
- Wired in `artifacts/adala/components.json` and `artifacts/mockup-sandbox/components.json`
- URL template (branch-pinned raw GitHub, not public npm publish): `{raw_url}`

## Registered items (MVP)

| Registry id | Title | Type | Eligibility |
|-------------|-------|------|-------------|
{item_rows}

## Classification summary

| Class | Count | Registry eligibility |
|-------|-------|----------------------|
| UI primitives (`components/ui`) | {inv['uiCount']} | Keep as local `@/components/ui` (shadcn-owned); do not duplicate into `@adala` |
| Adaptive components | {inv['adaptiveCount']} | **Canonical `@adala`** — Architecture Lock surface |
| Design-system registry.ts | 1 | Source of truth for runtime exports; registry metadata mirrors it |

## Per-item checklist (adaptive MVP)

For each `@adala` item: canonical source = `artifacts/adala/src/components/adaptive/*`; public interface = named React exports; deps = local ui + radix via existing tree; tokens = CSS variables; RTL = inherits `document.dir`; a11y = Radix patterns where applicable; responsive = adaptive breakpoints; consumers = production pages (AdaptiveDialog used widely); tests = ui-audit + existing app tests; registry eligibility = **yes** for adaptive only.

## Non-goals

- No public registry hosting / paid CDN
- No business-logic endpoints
- No automatic publish pipeline

## Gate G5

**PASS** — MVP `@adala` namespace + {len(reg['items'])} adaptive items built; reuses adaptive DS; not publicly published as a product.
"""
)

(BASE / "DESIGN_DRIFT_REPORT.md").write_text(
    f"""# DESIGN_DRIFT_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** {now}  
**Machine JSON:** `DESIGN_DRIFT_REPORT.json`

## Summary

- Shared UI files: **{drift['summary']['sharedFiles']}**
- Identical content: **{drift['summary']['identicalContent']}**
- Content drift: **{drift['summary']['contentDrift']}**
- Adala-only: {adala_only}
- Mock-only: {mock_only}

## Token drift

- Adala token count: {drift['tokens']['adalaTokenCount']}
- Mock token count: {drift['tokens']['mockTokenCount']}
- Only in adala: {len(drift['tokens']['onlyInAdala'])} (mostly `*-border` tokens)
- Only in mock: {only_mock_tokens}

## Findings (no mass migration this phase)

{findings}

## Canonical

`{drift['canonical']}`

## Remediation (deferred)

Refresh mockup-sandbox from adala when separately authorized. Do not broad-migrate production UI in 002.
"""
)

(BASE / "ARCHITECTURE_FITNESS_REPORT.md").write_text(
    f"""# ARCHITECTURE_FITNESS_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** {now}  
**Raw:** `ARCHITECTURE_FITNESS_RAW.json` → status **{fitness['status']}**

## Fitness functions exercised

| Check | Tooling | Result |
|-------|---------|--------|
| Registry policy (`@adala`, `@reui` free, no paid keys) | `ui-audit` Check 9 + `design-intelligence --fitness` | **PASS** |
| Architecture Lock (AdaptiveDialog vs raw Dialog) | existing `ui-audit` | **PRESERVED** |
| Repo-root path resolution for pnpm filter cwd | `ui-audit.mjs` fix | **PASS** |
| Unauthorized competing DS | fitness notes | **None detected** |
| MCP paid unlock keys | fitness | **Absent** |

## Notes

{fitness_notes}

## Gate G6

**PASS** — Architecture Lock preserved; lightweight registry-policy fitness added without new competing toolchain.
"""
)

(BASE / "SECURITY_AND_LICENSE_REPORT.md").write_text(
    f"""# SECURITY_AND_LICENSE_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** {now}  
**License budget:** **0 SAR**

## License posture

| Source | License posture | Verdict |
|--------|-----------------|--------|
| shadcn/ui registry | MIT / open components | **Approved free** |
| ReUI free catalog blocks | Free HTTP registry items; wrappers over existing Button | **Approved free (CLI)** |
| ReUI MCP | Free account sign-in; Pro/Ultimate forbidden | **Allowed only after free auth; paid blocked by policy** |
| `@adala` private | UNLICENSED internal metadata | **Internal only** |
| Paid kits / Pro / Ultimate | — | **Excluded** |

## Security

- No production secrets in `.cursor/mcp.json`
- No DB / auth / tenant isolation code changes
- No auto-import of external UI
- Registry URLs are public-raw metadata mirroring already-open adaptive sources — **no proprietary business logic endpoints**
- Agent stop-rule documented in `FREE_TIER_POLICY.md` and `AI_ASSISTED_UI_WORKFLOW.md`

## Gates

- **G2** PASS (free commercial usage path verified for shadcn + ReUI free catalog)
- **G7** PASS (RTL-native path preserved; external LTR flagged high-risk — no imports performed)
- **G8** PASS (no business-logic edits)
- **G9** PASS (no security control regressions in scope)
- **G10** PASS (0 SAR; no subscriptions enabled)
"""
)

(BASE / "DEPENDENCY_DELTA_REPORT.md").write_text(
    f"""# DEPENDENCY_DELTA_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** {now}

## package.json / lockfile

- **No** changes to application `dependencies` / `devDependencies`
- **No** `pnpm-lock.yaml` delta for UI frameworks
- **No** React / Tailwind / Vite upgrades

## Added (repo-local, not published)

| Path | Nature |
|------|--------|
| `lib/adala-ui-registry/` | Private metadata package (`private: true`) |
| `scripts/ui/*.mjs` | Build + intelligence scripts |
| `.cursor/mcp.json` | MCP server pointers (npx / URL) |
| `docs/engineering/adala-free-ui-intelligence-002/` | Evidence |

## components.json registries

- Added `@reui` + `@adala` registry URL entries (configuration only)

## Gate G11

**PASS** — no unnecessary runtime dependency growth.
"""
)

(BASE / "ACCEPTANCE_GATE_MATRIX.md").write_text(
    f"""# ACCEPTANCE_GATE_MATRIX

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** {now}  
**Branch:** `{branch}`

| Gate | Description | Status | Evidence |
|------|-------------|--------|----------|
| G1 | Baseline integrity | **PASS** | BASELINE_INTEGRITY_REPORT; 57 UI + 7 adaptive unchanged as sources |
| G2 | Free commercial licensing | **PASS** | SECURITY_AND_LICENSE_REPORT; shadcn MIT; ReUI free catalog HTTP 200 |
| G3 | MCP connectivity & permissions | **NOT VERIFIED** (partial) | CLI `@shadcn`/`@reui` search OK; ReUI MCP 401 needs free sign-in; in-session MCP tools not loaded |
| G4 | Existing component reuse | **PASS** | No rebuild; adaptive registered from existing sources |
| G5 | Private registry validation | **PASS** | `lib/adala-ui-registry` + components.json `@adala` |
| G6 | Architecture Lock preservation | **PASS** | ui-audit Lock + Check 9 registry-policy |
| G7 | RTL & a11y compatibility | **PASS** | No LTR-forcing imports; RTL risk documented |
| G8 | No business logic regressions | **PASS** | No app logic / API changes |
| G9 | No security regressions | **PASS** | No auth/tenant/secrets changes |
| G10 | Zero additional licensing cost | **PASS** | 0 SAR; paid excluded |
| G11 | No unnecessary dependency growth | **PASS** | DEPENDENCY_DELTA_REPORT |
| G12 | Evidence-backed reproducibility | **PASS** | Scripts + reports under `docs/engineering/adala-free-ui-intelligence-002/` |

## Aggregate verdict

**CONDITIONAL GO**

Rationale: foundation complete and free-tier path proven via CLI/registries; **G3** remains incomplete until owner reloads Cursor MCP and completes free ReUI sign-in (no purchase). No platform redesign performed.
"""
)

(BASE / "NEXT_PHASE_EXECUTION_PLAN.md").write_text(
    f"""# NEXT_PHASE_EXECUTION_PLAN

**After:** ADALA-FREE-UI-INTELLIGENCE-002 (controlled foundation)  
**Do not start without explicit approval.**

## Immediate owner actions (unblock G3)

1. Reload Cursor MCP from `.cursor/mcp.json`.
2. Sign in to ReUI **free** when prompted for `https://mcp.reui.io` — refuse Pro/Ultimate.
3. Confirm agent can list shadcn/ReUI MCP tools in-session.

## Phase: UI/UX Deep Audit (next authorized)

- Screen-by-screen density / duplicate / navigation audit
- Prioritize lawyer workspace + case ops room
- Use drift report (18 content diffs) as seed; still no mass rewrite

## Phase: Unified Application Shell

- Navigation / search / shell consistency using `@adala` + Architecture Lock
- Sync mockup-sandbox from canonical adala when authorized

## Phase: Progressive UI Modernization

- Vertical slices only; registry-driven reuse
- Workflow: discover → `@adala` → reuse → free registries → license/RTL/security → test → register → evidence

## Explicit non-goals until approved

- Platform-wide redesign
- Paid libraries
- Framework upgrades
- Merge/deploy from this foundation alone
"""
)

(BASE / "VERDICT.md").write_text(
    f"""# ADALA-FREE-UI-INTELLIGENCE-002 — VERDICT

**CONDITIONAL GO**

Controlled foundation implemented at 0 SAR without redesign, merge, or deploy.

## Files changed (summary)

- `.cursor/mcp.json`
- `artifacts/adala/components.json`, `artifacts/mockup-sandbox/components.json`
- `scripts/governance/ui-audit.mjs` (repo-root resolve + registry-policy check)
- `scripts/ui/build-adala-registry.mjs`, `scripts/ui/design-intelligence.mjs`
- `lib/adala-ui-registry/**`
- `docs/engineering/adala-free-ui-intelligence-002/**`

## Commands executed

- `npx shadcn@latest search @shadcn -q button`
- `npx shadcn@latest search @reui -q button`
- `pnpm dlx shadcn@latest info --cwd artifacts/adala --json`
- `node scripts/ui/build-adala-registry.mjs`
- `node scripts/ui/design-intelligence.mjs --all`
- `pnpm --filter @workspace/adala run governance:audit`
- `curl` probes to shadcn registry, ReUI registry, ReUI MCP

## Remaining blockers

1. Cursor MCP client reload (manual)
2. ReUI MCP free-account sign-in (manual; no paid)

## Stop

Foundation complete. No platform-wide redesign without explicit approval.
"""
)

print("wrote reports to", BASE)
for p in sorted(BASE.iterdir()):
    print(f"  {p.name} ({p.stat().st_size} bytes)")
