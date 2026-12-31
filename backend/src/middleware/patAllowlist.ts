import type { PatScope } from "../types.js";

export const PAT_PREFIX = "aletheia_pat_";

export type PatPermission = "read" | "categorize";

function normalizePath(path: string): string {
  const noQuery = path.split("?")[0] || "/";
  if (noQuery.length > 1 && noQuery.endsWith("/")) return noQuery.slice(0, -1);
  return noQuery;
}

/**
 * PAT callers may only hit the read allowlist, plus category writes when the
 * token also has the `categorize` scope. Ignore, statement writes, account
 * changes, family admin, Pluggy connect/sync, devices, and account deletion
 * stay off every PAT.
 */
export function patPermissionForRoute(method: string, path: string): PatPermission | null {
  const verb = method.toUpperCase();
  const route = normalizePath(path);

  if (verb === "GET" && route === "/auth/me") return "read";
  if (verb === "GET" && route === "/statements") return "read";
  if (verb === "GET" && route.startsWith("/statements/") && !route.endsWith("/assign-account")) {
    return "read";
  }
  if (verb === "GET" && route === "/categories") return "read";
  if (verb === "GET" && route === "/accounts") return "read";
  if (verb === "GET" && route === "/reminders") return "read";
  if (verb === "GET" && route === "/families/mine") return "read";
  if (verb === "GET" && route === "/pluggy/items") return "read";

  if (verb === "PUT" && route === "/categories") return "categorize";
  if (verb === "POST" && route === "/categories/recategorize") return "categorize";
  if (verb === "POST" && route === "/categories/rename") return "categorize";
  if (verb === "POST" && route === "/categories/hide") return "categorize";
  if (verb === "POST" && route === "/categories/apply") return "categorize";

  return null;
}

export function patHasScope(scopes: PatScope[], needed: PatPermission): boolean {
  if (needed === "read") return scopes.includes("read") || scopes.includes("categorize");
  return scopes.includes("categorize");
}

export function authorizePatRoute(
  scopes: PatScope[],
  method: string,
  path: string,
): { ok: true } | { ok: false; status: 403; error: string } {
  const needed = patPermissionForRoute(method, path);
  if (!needed || !patHasScope(scopes, needed)) {
    return { ok: false, status: 403, error: "Token is not allowed to call this route" };
  }
  return { ok: true };
}

export function normalizePatScopes(input: unknown): PatScope[] {
  const requested = Array.isArray(input) ? input : [];
  const scopes = new Set<PatScope>(["read"]);
  for (const value of requested) {
    if (value === "categorize") scopes.add("categorize");
  }
  return Array.from(scopes);
}
