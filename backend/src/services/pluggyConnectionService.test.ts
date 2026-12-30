import { describe, expect, it } from "vitest";
import { itemBelongsToUser } from "./pluggyConnectionService.js";
import type { PluggyItem } from "./pluggyService.js";

function item(clientUserId?: string | null): PluggyItem {
  return { id: "item-1", status: "UPDATED", clientUserId };
}

describe("itemBelongsToUser", () => {
  it("accepts a matching clientUserId", () => {
    expect(itemBelongsToUser(item("user-1"), "user-1")).toBe(true);
  });

  it("rejects a different clientUserId", () => {
    expect(itemBelongsToUser(item("user-2"), "user-1")).toBe(false);
  });

  it("accepts an Item that has no clientUserId yet", () => {
    expect(itemBelongsToUser(item(null), "user-1")).toBe(true);
  });
});
