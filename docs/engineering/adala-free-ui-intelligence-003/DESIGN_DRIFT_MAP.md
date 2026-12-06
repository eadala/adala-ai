# DESIGN_DRIFT_MAP

**Generated (UTC):** 2026-12-06T11:03:31Z  
**Source:** 002 drift report reused (adala vs mockup-sandbox) + layout density measures.

## Token / file drift (from 002, measured)

- Shared UI files: 55
- Content drift: 18
- Adala-only: ['image-viewer.tsx', 'mobile-data-card.tsx']
- Token counts: adala 95 / mock 78

## Shell density (measured)

- `layout.tsx`: **1848** lines / **92211** bytes
- Nav `href` entries in layout: **121** (unique **115**)

## Findings

| ID | Sev | Finding | Evidence | Root cause | Remediation | Risk | Acceptance |
|----|-----|---------|----------|------------|-------------|------|------------|
| D-001 | P1 | Application shell is a mega-file | layout.tsx ~1848 lines | Nav+chrome monolith | Extract nav config + Unified Shell (004) | Med | layout.tsx split without behavior change |
| D-002 | P2 | mockup-sandbox drifted from production UI | 18 content diffs | Parallel sandbox | Sync sandbox from canonical adala when authorized | Low | Drift count ↓ |
| D-003 | P2 | Token set richer in production than sandbox | border tokens only-in-adala | Incomplete sandbox tokens | Align tokens; single token source | Low | Token parity check |

JSON: `DESIGN_DRIFT_MAP.json`, `NAV_LAYOUT_RAW.json`
