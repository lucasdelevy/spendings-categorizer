import { describe, expect, it } from "vitest";
import {
  authorizePatRoute,
  normalizePatScopes,
  patPermissionForRoute,
} from "./patAllowlist.js";

describe("patPermissionForRoute", () => {
  it("allows the read routes", () => {
    expect(patPermissionForRoute("GET", "/auth/me")).toBe("read");
    expect(patPermissionForRoute("GET", "/statements")).toBe("read");
    expect(patPermissionForRoute("GET", "/statements/202612%23family")).toBe("read");
    expect(patPermissionForRoute("GET", "/categories")).toBe("read");
    expect(patPermissionForRoute("GET", "/accounts")).toBe("read");
    expect(patPermissionForRoute("GET", "/reminders")).toBe("read");
    expect(patPermissionForRoute("GET", "/families/mine")).toBe("read");
    expect(patPermissionForRoute("GET", "/pluggy/items")).toBe("read");
  });

  it("allows category writes except ignore", () => {
    expect(patPermissionForRoute("PUT", "/categories")).toBe("categorize");
    expect(patPermissionForRoute("POST", "/categories/recategorize")).toBe("categorize");
    expect(patPermissionForRoute("POST", "/categories/rename")).toBe("categorize");
    expect(patPermissionForRoute("POST", "/categories/hide")).toBe("categorize");
    expect(patPermissionForRoute("POST", "/categories/apply")).toBe("categorize");
    expect(patPermissionForRoute("POST", "/categories/ignore")).toBeNull();
  });

  it("rejects writes, admin, and token management", () => {
    expect(patPermissionForRoute("POST", "/statements")).toBeNull();
    expect(patPermissionForRoute("DELETE", "/statements/202612%23family")).toBeNull();
    expect(patPermissionForRoute("POST", "/statements/202612%23family/assign-account")).toBeNull();
    expect(patPermissionForRoute("POST", "/accounts")).toBeNull();
    expect(patPermissionForRoute("PUT", "/accounts/a1")).toBeNull();
    expect(patPermissionForRoute("DELETE", "/accounts/a1")).toBeNull();
    expect(patPermissionForRoute("POST", "/families")).toBeNull();
    expect(patPermissionForRoute("POST", "/families/members")).toBeNull();
    expect(patPermissionForRoute("POST", "/pluggy/connect-token")).toBeNull();
    expect(patPermissionForRoute("POST", "/pluggy/sync")).toBeNull();
    expect(patPermissionForRoute("DELETE", "/auth/me")).toBeNull();
    expect(patPermissionForRoute("POST", "/auth/logout")).toBeNull();
    expect(patPermissionForRoute("POST", "/auth/tokens")).toBeNull();
    expect(patPermissionForRoute("GET", "/auth/tokens")).toBeNull();
    expect(patPermissionForRoute("POST", "/devices")).toBeNull();
    expect(patPermissionForRoute("POST", "/pierre/sync")).toBeNull();
  });
});

describe("authorizePatRoute", () => {
  it("lets a read token call GET /statements and blocks category writes", () => {
    expect(authorizePatRoute(["read"], "GET", "/statements")).toEqual({ ok: true });
    expect(authorizePatRoute(["read"], "PUT", "/categories")).toEqual({
      ok: false,
      status: 403,
      error: "Token is not allowed to call this route",
    });
  });

  it("lets a categorize token update categories and still blocks ignore", () => {
    expect(authorizePatRoute(["read", "categorize"], "POST", "/categories/hide")).toEqual({ ok: true });
    expect(authorizePatRoute(["read", "categorize"], "POST", "/categories/ignore")).toEqual({
      ok: false,
      status: 403,
      error: "Token is not allowed to call this route",
    });
  });
});

describe("normalizePatScopes", () => {
  it("defaults to read and only adds categorize when asked", () => {
    expect(normalizePatScopes(undefined)).toEqual(["read"]);
    expect(normalizePatScopes(["write", "admin"])).toEqual(["read"]);
    expect(normalizePatScopes(["categorize"])).toEqual(["read", "categorize"]);
  });
});
