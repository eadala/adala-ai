# DESIGN_DRIFT_REPORT

**Directive:** ADALA-FREE-UI-INTELLIGENCE-002  
**Generated (UTC):** 2026-12-06T10:52:22Z  
**Machine JSON:** `DESIGN_DRIFT_REPORT.json`

## Summary

- Shared UI files: **55**
- Identical content: **37**
- Content drift: **18**
- Adala-only: image-viewer.tsx, mobile-data-card.tsx
- Mock-only: none

## Token drift

- Adala token count: 95
- Mock token count: 78
- Only in adala: 18 (mostly `*-border` tokens)
- Only in mock: spacing

## Findings (no mass migration this phase)

- 18 shared UI files differ in content between adala and mockup-sandbox (canonical = adala).
- Adala-only UI: image-viewer.tsx, mobile-data-card.tsx
- No mock-only UI files.
- Typography/RTL: runtime uses Cairo/Tajawal + document.dir; external registries often LTR-first — treat as high-risk for imports.
- Remediation (minimal): make @adala + adala/src/components/ui canonical; refresh mockup-sandbox from adala when authorized (not this phase).

## Canonical

`artifacts/adala/src/components/ui + adaptive`

## Remediation (deferred)

Refresh mockup-sandbox from adala when separately authorized. Do not broad-migrate production UI in 002.
