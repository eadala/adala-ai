/**
 * Client-side guard: while a sandbox session is active, block calls to
 * protected `/api/*` endpoints. Sandbox UIs use in-memory fixtures only.
 *
 * This is defense-in-depth — it does NOT create auth bypass, and real APIs
 * still require Clerk JWTs server-side. Public marketing endpoints remain allowed.
 */

import { isSandboxSessionActive } from "./devSandboxPolicy";

const PUBLIC_API_ALLOWLIST: RegExp[] = [
  /^\/api\/platform\/modules(?:\?|$)/,
  /^\/api\/demo\/(?:credentials|stats)(?:\?|$)/,
  /^\/api\/health(?:\?|$)/,
  /^\/api\/monitoring\/client-error(?:\?|$)/,
];

let installed = false;
let originalFetch: typeof fetch | null = null;

export function isPublicSandboxApiPath(pathname: string): boolean {
  const path = pathname.startsWith("http")
    ? new URL(pathname, "http://localhost").pathname
    : pathname.split("?")[0] || pathname;
  return PUBLIC_API_ALLOWLIST.some((re) => re.test(path));
}

function resolveRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function isApiUrl(url: string): boolean {
  try {
    if (url.startsWith("/api/") || url.startsWith("/api?")) return true;
    const u = new URL(url, typeof window !== "undefined" ? window.location.origin : "http://localhost");
    return u.pathname === "/api" || u.pathname.startsWith("/api/");
  } catch {
    return url.includes("/api/");
  }
}

/**
 * Install once. When sandbox session is active, protected API fetches fail
 * closed with a synthetic 403 (never forwarded to the network).
 */
export function installSandboxApiGuard(): void {
  if (installed || typeof window === "undefined") return;
  originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = resolveRequestUrl(input);
    if (isSandboxSessionActive() && isApiUrl(url)) {
      let pathname = url;
      try {
        pathname = new URL(url, window.location.origin).pathname;
      } catch {
        /* keep raw */
      }
      if (!isPublicSandboxApiPath(pathname)) {
        return new Response(
          JSON.stringify({
            error: "SANDBOX_API_BLOCKED",
            message:
              "Sandbox sessions cannot call protected application APIs. Use in-memory fixtures only.",
          }),
          {
            status: 403,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
    }
    return originalFetch!(input, init);
  };
  installed = true;
}

/** Test-only reset. */
export function __resetSandboxApiGuardForTests(): void {
  if (installed && originalFetch && typeof window !== "undefined") {
    window.fetch = originalFetch;
  }
  installed = false;
  originalFetch = null;
}
