import { describe, expect, it } from "vitest";
import { pickOpenMonth } from "./dates";

describe("pickOpenMonth", () => {
  it("opens the current calendar month when that month exists", () => {
    expect(pickOpenMonth(["202702", "202701", "202612", "202610"], "202701")).toBe("202701");
  });

  it("opens the current calendar month when that month has no statements", () => {
    expect(pickOpenMonth(["202702", "202612", "202611"], "202701")).toBe("202701");
  });

  it("opens the current calendar month when there are no stored months", () => {
    expect(pickOpenMonth([], "202701")).toBe("202701");
  });
});
