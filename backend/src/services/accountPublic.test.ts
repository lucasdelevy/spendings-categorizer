import { describe, expect, it } from "vitest";
import { toPublicAccount } from "./accountService.js";
import type { AccountRecord } from "../types.js";

function record(partial: Partial<AccountRecord> = {}): AccountRecord {
  return {
    PK: "USER#u",
    SK: "ACCT#a1",
    accountId: "a1",
    name: "Nubank",
    type: "bank",
    createdBy: "u",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

describe("toPublicAccount", () => {
  it("marks an unlinked account as not from Pluggy", () => {
    const publicAccount = toPublicAccount(record());
    expect(publicAccount.fromPluggy).toBe(false);
    expect(publicAccount.pluggyItemId).toBeUndefined();
  });

  it("marks a linked account as from Pluggy and keeps the item id", () => {
    const publicAccount = toPublicAccount(
      record({ pluggyAccountId: "pluggy-acc", pluggyItemId: "item-1" }),
    );
    expect(publicAccount.fromPluggy).toBe(true);
    expect(publicAccount.pluggyItemId).toBe("item-1");
  });

  it("does not expose encrypted keys or Pluggy account ids", () => {
    const publicAccount = toPublicAccount(
      record({
        apiKeyEncrypted: "secret-cipher",
        apiKeyHint: "••1234",
        pluggyAccountId: "pluggy-acc",
        pluggyItemId: "item-1",
      }),
    );
    expect(publicAccount).not.toHaveProperty("apiKeyEncrypted");
    expect(publicAccount).not.toHaveProperty("pluggyAccountId");
    expect(publicAccount.apiKeyHint).toBe("••1234");
  });
});
