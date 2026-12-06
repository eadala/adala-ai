# INDEPENDENT_REVIEW_FINDINGS

**Reviewer:** read-only generalPurpose subagent `bc-0514e9ea-b9f1-5ac2-aa22-4216fd3cf5ca`  
**Disposition (initial):** APPROVE_WITH_NOTES  
**Disposition (after P2 remediation):** APPROVE_WITH_NOTES — verified P2s corrected in-tree

## Initial verified findings (P2)

| ID | Finding | Disposition |
|----|---------|-------------|
| R1 | Query/path intent did not close when URL lost create signal (Back) | FIXED — hooks sync `setOpen(active/wants)` |
| R2 | ui-audit Lock regex missed Dialog+companions on one import line | FIXED — parse named imports; flag Dialog/DialogContent shells |
| R3 | Invoice deep-link duplicated outside shared hook | FIXED — `useCreatePathIntent` + `listenDeepLink` gate |
| R4 | Billing a11y / dual close / Esc while verifying | FIXED — sr-only DialogTitle; remove custom X; block dismiss while verifying |
| R5 | Shallow create-intent tests | IMPROVED — edge path/query assertions + strip semantics |

## Residual / NOT VERIFIED

- Live E2E persistence for create workflows
- Live Clerk/RLS negative tests
- CI Actions on remediation PR
- Unrelated layout deep-links (`/tasks?new=1`, hearings) recorded as backlog only

## Security / tenant / financial

No regressions found in remediation diffs. Auth routes and create payloads unchanged.
