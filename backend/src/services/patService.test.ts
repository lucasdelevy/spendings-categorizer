import { describe, expect, it } from "vitest";
import {
  generatePatSecret,
  hashPatSecret,
  hashesMatch,
  isPatSecret,
  normalizePatName,
  parseExpiresInDays,
  patHint,
  toPublicPat,
} from "./patService.js";
import type { PersonalAccessTokenRecord } from "../types.js";

describe("PAT secrets", () => {
  it("issues aletheia_pat_ secrets and stores only a hash", () => {
    const secret = generatePatSecret();
    expect(isPatSecret(secret)).toBe(true);
    expect(secret.startsWith("aletheia_pat_")).toBe(true);
    const hash = hashPatSecret(secret);
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain(secret);
    expect(hashesMatch(hash, hashPatSecret(secret))).toBe(true);
    expect(hashesMatch(hash, hashPatSecret(`${secret}x`))).toBe(false);
    expect(patHint(secret)).toBe(secret.slice(-4));
  });

  it("does not treat a session JWT as a PAT", () => {
    expect(isPatSecret("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaa.bbb")).toBe(false);
  });
});

describe("PAT input", () => {
  it("requires a short name", () => {
    expect(normalizePatName("  Muse  ")).toBe("Muse");
    expect(normalizePatName("")).toBeNull();
    expect(normalizePatName("x".repeat(65))).toBeNull();
  });

  it("accepts optional expiry in days", () => {
    expect(parseExpiresInDays(undefined)).toBeUndefined();
    expect(parseExpiresInDays(30)).toBe(30);
    expect(parseExpiresInDays(0)).toBeNull();
    expect(parseExpiresInDays(400)).toBeNull();
  });
});

describe("toPublicPat", () => {
  it("never returns the hash or the secret", () => {
    const record: PersonalAccessTokenRecord = {
      PK: "USER#u1",
      SK: "PAT#t1",
      tokenId: "t1",
      userId: "u1",
      name: "Muse",
      tokenHash: "abc123",
      tokenHint: "wxyz",
      scopes: ["read"],
      createdAt: "2026-12-31T00:00:00.000Z",
    };
    const published = toPublicPat(record);
    expect(published).toEqual({
      id: "t1",
      name: "Muse",
      scopes: ["read"],
      hint: "wxyz",
      createdAt: "2026-12-31T00:00:00.000Z",
      lastUsedAt: null,
      expiresAt: null,
    });
    expect(JSON.stringify(published)).not.toContain("abc123");
  });
});
