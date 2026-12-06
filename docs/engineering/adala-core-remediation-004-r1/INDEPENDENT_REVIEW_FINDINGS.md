# INDEPENDENT_REVIEW_FINDINGS

## Reviewers

| Reviewer | Disposition |
|----------|-------------|
| [Adversarial remediation review](bc-b3c4e1e2-e9eb-5cbd-9e7d-40d4a1201649) | REQUEST_CHANGES → addressed (late completion vs earlier tip) |
| [Adversarial remediation review](bc-0514e9ea-b9f1-5ac2-aa22-4216fd3cf5ca) | APPROVE_WITH_NOTES → P2s fixed |

## Findings disposition

| ID | Source | Finding | Severity | Disposition |
|----|--------|---------|----------|-------------|
| R1 | both | Path/query intent one-way open | P2 | FIXED — `setOpen(active/wants)` sync |
| R2 | bc-0514 | ui-audit co-import bypass | P2 | FIXED — named-import parse |
| R3 | both | Invoice reinvented path intent | P2/P3 | FIXED — `useCreatePathIntent` |
| R4 | both | Billing Esc during verify / dual close / a11y | P2 | FIXED |
| R5 | bc-b3c4 | `/contracts/new` no create intent | P1 | FIXED — `useCreatePathIntent("/contracts")` |
| R6 | bc-b3c4 | `/documents/new` URL not cleared | P2 | FIXED — `useCreatePathIntent("/documents")` |
| R7 | bc-b3c4 | Lock not in CI/ESLint for `components/` | P2 | FIXED — eslint + quality-gate scan (excl. ui/adaptive) |
| R8 | bc-b3c4 | `endsWith` over-match | P3 | FIXED — segment-tail matcher |
| R9 | bc-b3c4 | `/hearings-calendar?new=1` unread | P1 | BACKLOG — page has no create dialog; inventing one is out of scope |
| R10 | bc-b3c4 | platform-showcase custom overlay | P3 | BACKLOG — outside claimed D5/D6 billing/import scope |

## Residual / NOT VERIFIED

- Live E2E persistence for create workflows
- Live Clerk/RLS negative tests
- CI Actions on remediation PR #195
- Hearings quick-create (no target create UI)
