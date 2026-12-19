#!/usr/bin/env node
/**
 * Gate 10 title convention. Title is read from env TITLE, never interpolated
 * into a shell command by the caller.
 *
 *   TITLE='fix(ci): example' node scripts/ci/validate-pr-title.mjs
 */
export const TITLE_RE =
  /^(feat|fix|docs|refactor|perf|test|chore|security|hotfix|release|ci)(\(.+\))?: .{3,}$/;

export function validatePrTitle(title) {
  if (typeof title !== "string" || title.length === 0) {
    return { ok: false, reason: "missing_title" };
  }
  if (!TITLE_RE.test(title)) {
    return { ok: false, reason: "invalid_title" };
  }
  return { ok: true, reason: "valid_title" };
}

export function metadataStillCurrent(before, after) {
  if (!before || !after) return { ok: false, reason: "missing_metadata" };
  if (before.number !== after.number) return { ok: false, reason: "pr_mismatch" };
  if (before.headSha !== after.headSha) return { ok: false, reason: "head_changed" };
  if (before.baseRef !== after.baseRef) return { ok: false, reason: "base_changed" };
  if (before.title !== after.title) return { ok: false, reason: "title_changed" };
  return { ok: true, reason: "unchanged" };
}

export function authoritativeTitle({ eventTitle, apiTitle }) {
  if (typeof apiTitle !== "string" || apiTitle.length === 0) {
    return { ok: false, reason: "api_title_unavailable", title: null };
  }
  return {
    ok: true,
    reason: eventTitle && eventTitle !== apiTitle ? "event_title_stale" : "api_title",
    title: apiTitle,
  };
}

const isMain = process.argv[1] && process.argv[1].endsWith("validate-pr-title.mjs");
if (isMain) {
  const result = validatePrTitle(process.env.TITLE ?? "");
  if (!result.ok) {
    console.error(`Gate 10 rejected title (${result.reason})`);
    process.exit(1);
  }
  console.log("Gate 10 accepted title");
}
