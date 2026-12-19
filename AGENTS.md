# Adala AI — Agent Instructions

Durable directives (read in order):

1. `docs/engineering/ADALA_MASTER_ENGINEERING_001.md`
2. `docs/engineering/ADALA_MASTER_ENGINEERING_002.md`
3. `docs/engineering/ADALA_AUTONOMOUS_OPERATIONS_007.md`
4. `docs/engineering/ADALA_ZERO_TOUCH_DEPLOYMENT_009.md`
5. **ADALA-MAEE-004** (this file §MAEE) — continuous autonomous delivery; supersedes session-only ASEOD/PAEC prompts for day-to-day execution.
6. **ADALA-AUPE-041** (this file §AUPE) — standing unified product engineering. It replaces session-only 039/040 instructions and does not replace the non-negotiables above.

## Non-negotiables

1. **Production auto-promote is DISABLED** until `node scripts/governance/production-activation-gates.mjs` exits 0 **and** `release-guardian/policy.json` → `production_auto_promote` is intentionally set `true`.
2. Current production decision: **NO-GO**. Do not deploy production, change production secrets, or reset production data.
3. Land application work on **`develop`**. Never force-push protected branches.
4. Staging CD: CI job `CD — Staging Coolify` when `vars.ADALA_STAGING_CD_ACTIVE=true` + `secrets.COOLIFY_STAGING_DEPLOY_WEBHOOK_URL`.
5. **No Coolify / Basic Auth credential requests in chat.** Use the one-session pack: `docs/engineering/release-guardian/OWNER_CD_ACTIVATION_008.md`.
6. Webhook HTTP success ≠ runtime success. Verify actual deployed SHA + health.
7. Sandbox UI ≠ authenticated backend / tenant evidence.
8. Risk UNKNOWN / HIGH = fail closed for auto-prod. Never downgrade risk to force ship.
9. Selective capability recovery only — never wholesale recovery merge.

## MAEE-004 — continuous execution (durable)

- Role: principal eng + security + QA + release/SRE within existing auth boundaries.
- Deliverable: integrated, verified software — not new roadmaps/governance docs.
- Loop: discover → prioritize → reproduce → implement → test → review → integrate → qualify → deploy when eligible → verify → preserve → **continue**.
- Priority: P0 tenant/security → P1 core legal workflows → P2 integration/reliability → P3 UX → P4 measured perf → P5 approved expansion.
- Non-blocking: while CI/review/deploy blocked, continue the next independent batch. Do not re-probe unchanged external blockers.
- States stay distinct: IMPLEMENTED ≠ VERIFIED ≠ INTEGRATED ≠ RELEASE-QUALIFIED ≠ DEPLOYED ≠ OPERATIONALLY VERIFIED.
- Reuse existing infra (#209 CD path). Never treat merge/webhook as production success.

## Owner intervention (rare)

Only for: unavailable access, mandatory independent review, Class C / irreversible ops, security incidents needing owner authority, paid infrastructure changes.

## AUPE-041 — durable platform rules

These are verified contracts. Confirm the current schema before changing them. Do not store batch status, open PR lists, or temporary SHAs in this file.

- Identity: `cases.id` is TEXT. `clients.id` is UUID. `client_accounts.id` is TEXT. `client_case_links.client_id` is TEXT and may hold either `clients.id` or `client_accounts.id`.
- Relationship: `cases` has no `client_id`. `office_messages` has no `client_id`. The case-client relationship is `client_case_links`, scoped by `office_id`. Match an office client by `clients.id::text` or `clients.client_account_id`.
- Names and amounts: the client display column is `clients.full_name`. The invoice amount column is `client_invoices.total`. The case hearing column is `cases.next_hearing_date`. `cases.id` has no database default.
- Confidentiality: a case-client link does not authorize the client portal to read `office_messages`. Portal messages are `messages` rows with `channel = 'portal'`.
- Authorization: reuse `requireAuthWithTenant`, active `office_members`, and the existing role permissions. Frontend visibility is not authorization. RLS is defense in depth. Do not create a second permission system or duplicate roles.
- Delivery: land application work on `develop`. Do not merge without the required independent review. Production stays NO-GO until the activation gates pass.

## Release SHAs (historical)

- App release ancestor: `557530777507319a584652e72595c1cf8f74d427`
- Develop tip after CD automation (#205): `1526bac865c4f9e85365e38362bf0801bf67d26d`
