# FRONTEND_PERFORMANCE_BASELINE

**Generated (UTC):** 2026-12-06T11:03:31Z

## Measured

| Metric | Value | Kind |
|--------|-------|------|
| Largest page modules (source bytes) | bankruptcy 181836, billing 110581, demo 102795 | Measured source size |
| layout.tsx size | 92211 bytes / 1848 lines | Measured |
| Bundle gzip budget (CI Gate 3) | ≤ 4096 KB | Policy; #192 Gate 3 **SUCCESS** |
| React Query defaults | staleTime 5m; refetchOnWindowFocus false; retry 1 | Measured in App.tsx comments/code |

## Not measured in this phase

- LCP/INP/CLS field metrics
- Exact production gzip KB number (CI passed but numeric not captured here)
- Runtime API waterfall traces

## Findings

| ID | Sev | Finding | Evidence | Remediation |
|----|-----|---------|----------|-------------|
| P-001 | P1 | Extreme page module size (bankruptcy ~182KB source) | file size ranking | Code-split section routes; vertical slices |
| P-002 | P1 | Shell mega-bundle risk via layout | layout 1848 lines | Extract nav config; lazy section icons |
| P-003 | P2 | Many large operational screens | messages/dashboard/case-detail | Shared Data Workspace pattern |
