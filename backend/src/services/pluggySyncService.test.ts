import { describe, expect, it } from "vitest";
import {
  closingDayFromCloseDate,
  matchLocalAccount,
  shouldPatchItem,
} from "./pluggySyncService.js";
import type { AccountRecord } from "../types.js";
import type { PluggyAccount, PluggyItem } from "./pluggyService.js";

function local(partial: Partial<AccountRecord> & Pick<AccountRecord, "accountId" | "name" | "type">): AccountRecord {
  return {
    PK: "USER#u",
    SK: `ACCT#${partial.accountId}`,
    createdBy: "u",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

function remote(partial: Partial<PluggyAccount> & Pick<PluggyAccount, "id" | "type" | "name">): PluggyAccount {
  return { itemId: "item-1", ...partial };
}

describe("matchLocalAccount", () => {
  it("matches a previously linked Pluggy account id", () => {
    const accounts = [local({ accountId: "a1", name: "Other", type: "bank", pluggyAccountId: "p1" })];
    const matched = matchLocalAccount(remote({ id: "p1", type: "BANK", name: "Conta" }), accounts);
    expect(matched?.accountId).toBe("a1");
  });

  it("matches an unlinked account of the same type and name", () => {
    const accounts = [local({ accountId: "a1", name: "Nubank", type: "card" })];
    const matched = matchLocalAccount(
      remote({ id: "p2", type: "CREDIT", name: "Gold", marketingName: "Nubank" }),
      accounts,
    );
    expect(matched?.accountId).toBe("a1");
  });

  it("does not reuse an account already linked to a different Pluggy account", () => {
    const accounts = [
      local({ accountId: "a1", name: "Nubank", type: "bank", pluggyAccountId: "other" }),
    ];
    const matched = matchLocalAccount(remote({ id: "p3", type: "BANK", name: "Nubank" }), accounts);
    expect(matched).toBeUndefined();
  });
});

describe("closingDayFromCloseDate", () => {
  it("reads the day from an ISO close date", () => {
    expect(closingDayFromCloseDate("2026-07-08")).toBe(8);
  });

  it("ignores a missing close date", () => {
    expect(closingDayFromCloseDate(null)).toBeUndefined();
  });
});

describe("shouldPatchItem", () => {
  const base: PluggyItem = { id: "i", status: "UPDATED", connector: { id: 201, name: "Nubank" } };

  it("does not patch on the scheduled read", () => {
    expect(shouldPatchItem(base, false)).toBe(false);
  });

  it("does not patch a MeuPluggy proxy item", () => {
    expect(shouldPatchItem({ ...base, connector: { id: 200, name: "MeuPluggy" } }, true)).toBe(false);
  });

  it("patches a normal item when the user asked for a manual update", () => {
    expect(shouldPatchItem(base, true)).toBe(true);
  });
});
