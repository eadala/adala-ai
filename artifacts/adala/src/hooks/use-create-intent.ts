/**
 * Create deep-link helpers — open create UI from `/resource/new` or `?new=1`.
 * Keeps historical entry points working without parallel forms.
 */
import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";

function isCreatePath(location: string, listPath: string): boolean {
  const pathOnly = location.split("?")[0].replace(/\/+$/, "") || "/";
  const pathSegs = pathOnly.split("/").filter(Boolean);
  const listSegs = listPath.split("/").filter(Boolean);
  if (pathSegs.length < listSegs.length + 1) return false;
  const tail = pathSegs.slice(-(listSegs.length + 1));
  return tail[tail.length - 1] === "new" && listSegs.every((seg, i) => tail[i] === seg);
}

/** Open create UI when URL is `/listPath/new`; replace back to listPath on close. */
export function useCreatePathIntent(listPath: string) {
  const [location, navigate] = useLocation();
  const active = isCreatePath(location, listPath);
  const [open, setOpen] = useState(active);

  useEffect(() => {
    // Sync both ways: deep-link opens, browser Back / URL clear closes.
    // Manual open while inactive is preserved (effect only runs when `active` changes).
    setOpen(active);
  }, [active]);

  function setCreateOpen(next: boolean) {
    setOpen(next);
    if (!next && active) {
      navigate(listPath, { replace: true });
    }
  }

  return [open, setCreateOpen, active] as const;
}

/** Open create UI when `?new=1` (default flag) is present; strip query on close. */
export function useCreateQueryIntent(flag = "new") {
  const [location, navigate] = useLocation();
  const search = useSearch();
  const qs = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(qs);
  const wants = params.get(flag) === "1";
  const [open, setOpen] = useState(wants);

  useEffect(() => {
    // Sync both ways so Back/forward that clears ?new=1 closes compose.
    setOpen(wants);
  }, [wants]);

  function setCreateOpen(next: boolean) {
    setOpen(next);
    if (!next && wants) {
      params.delete(flag);
      const rest = params.toString();
      const pathOnly = location.split("?")[0];
      navigate(rest ? `${pathOnly}?${rest}` : pathOnly, { replace: true });
    }
  }

  return [open, setCreateOpen, wants] as const;
}

/** Pure helper for unit tests / route assertions. */
export function matchesCreatePath(location: string, listPath: string): boolean {
  return isCreatePath(location, listPath);
}

export function matchesCreateQuery(search: string, flag = "new"): boolean {
  const qs = search.startsWith("?") ? search.slice(1) : search;
  return new URLSearchParams(qs).get(flag) === "1";
}
