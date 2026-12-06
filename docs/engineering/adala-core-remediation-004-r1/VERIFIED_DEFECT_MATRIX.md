# VERIFIED_DEFECT_MATRIX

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
