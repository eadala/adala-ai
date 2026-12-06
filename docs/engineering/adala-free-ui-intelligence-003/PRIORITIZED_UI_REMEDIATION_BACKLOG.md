# PRIORITIZED_UI_REMEDIATION_BACKLOG

| ID | Sev | Track | Item | Depends | Acceptance |
|----|-----|-------|------|---------|------------|
| CI-001 | P0 | A | Land cross-spawn 7.1.2 override (#193) | Review | Gate 5 PASS on #192 stack |
| UI-001 | P1 | B/C | Extract nav config from layout.tsx | 004 auth | layout LOC ↓ without behavior change |
| UI-002 | P1 | B | Deduplicate document entry points | 004 | Single doc workspace IA |
| UI-003 | P1 | B | Case detail progressive disclosure | 005 | Density metrics improve |
| UI-004 | P1 | C | Finish AdaptiveDialog migration for pages | Lock | No new raw Dialog; hot paths migrated |
| UI-005 | P1 | B | Collapse finance hub overlap | 004/005 | Clear primary finance entry |
| UI-006 | P2 | C | EmptyState adoption on list pages | @adala | EmptyState usage ↑ |
| UI-007 | P2 | B | Sync mockup-sandbox tokens/components | drift map | Drift count ↓ |
| UI-008 | P2 | B | Route registry ↔ App.tsx fitness check | tooling | CI check optional |
| UI-009 | P3 | C | Document unused primitives catalog | docs | No duplicate installs |

**P0 = CI/security toolchain; P1 = IA/density; P2 = consistency; P3 = hygiene.**
