# PRIORITIZED_UI_REMEDIATION_BACKLOG

| ID | Sev | Track | Item | Depends | Acceptance |
|----|-----|-------|------|---------|------------|
| CI-001 | P0 | A | Land cross-spawn 7.1.2 override (#193) | Review | Gate 5 PASS on #192 stack |
| UI-001 | P1 | B/C | Extract nav config from layout.tsx (12 sections / ~108 leaves) | 004 auth | layout LOC ↓ without behavior change |
| UI-002 | P1 | B | Deduplicate document entry points (`/documents` vs `/document-center`) | 004 | Single doc workspace IA |
| UI-003 | P1 | B | Case detail progressive disclosure | 005 | Density metrics improve |
| UI-004 | P1 | C | Close Architecture Lock gaps: `import-dialog.tsx` + billing fixed-inset modals | Lock | No raw Dialog/Modal in product paths |
| UI-005 | P1 | B | Collapse finance hub overlap + dedupe `/financial-intelligence` nav | 004/005 | Clear primary finance entry |
| UI-010 | P1 | B | Fix create deep-links: `/cases/new`, `/messages?new=1`, `/invoices/new` honor create UX | 004 slice | Quick actions open intended create flows |
| UI-006 | P2 | C | EmptyState adoption; remove local EmptyState shadows | @adala | EmptyState usage ↑; locals removed |
| UI-007 | P2 | B | Sync mockup-sandbox tokens/components | drift map | Drift count ↓ |
| UI-008 | P2 | B | Route registry ↔ App.tsx fitness check; remove shadowed `/` + orphan pages | tooling | CI check optional |
| UI-011 | P2 | B | Role-shaped progressive disclosure (sidebar not role-aware today) | 004 | Menus match RBAC journeys |
| UI-009 | P3 | C | Document unused primitives catalog (34/57 cold) | docs | No duplicate installs |

**P0 = CI/security toolchain; P1 = IA/density; P2 = consistency; P3 = hygiene.**
