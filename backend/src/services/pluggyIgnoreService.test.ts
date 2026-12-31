import { describe, expect, it } from "vitest";
import { pluggySkipSK, shouldSkipPluggyAccount } from "./pluggyIgnoreService.js";

describe("pluggySkipSK", () => {
  it("keys a skipped Pluggy account under the owner partition", () => {
    expect(pluggySkipSK("acc-1")).toBe("PLUGGYSKIP#acc-1");
  });
});

describe("shouldSkipPluggyAccount", () => {
  it("skips a Pluggy account the user deleted", () => {
    expect(shouldSkipPluggyAccount("acc-1", new Set(["acc-1"]))).toBe(true);
  });

  it("keeps a Pluggy account that was not deleted", () => {
    expect(shouldSkipPluggyAccount("acc-2", new Set(["acc-1"]))).toBe(false);
  });
});
