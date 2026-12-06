# INDEPENDENT_REVIEW_FINDINGS (004-R2)

## Reviewer

| Reviewer | Disposition |
|----------|-------------|
| [Adversarial R2 final review](bc-4ab1a026-e403-5749-9600-bd2260ca5d73) | REQUEST_CHANGES → addressed below |

## Findings disposition

| ID | Finding | Disposition |
|----|---------|-------------|
| F1 | Hearing create-labeled quick action → `/cases` list | FIXED — removed `new-session` from create quick menus; calendar remains in nav |
| F2 | Showcase RTL close overlap + empty dismiss flash | FIXED — `modalOpen`/`modalIdx`; close moved to left; desktop header only; body kept |
| F3 | New tests CI-blind | FIXED — wired into `.github/workflows/ci.yml` + quality-gate fixtures |
| F4 | Duplicated toy Lock matcher | FIXED — shared `architecture-lock.mjs` used by ui-audit + fixtures |
| F5 | command-bar/dashboard create → bare lists | FIXED — retargeted to `/resource/new` |

## Residual

- Live E2E hearing create from case detail
- Full remote CI matrix on post-fix tip
- Reminders create deep-link still list-only (no `/reminders/new` consumer verified)
