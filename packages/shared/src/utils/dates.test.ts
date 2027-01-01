import { describe, expect, it } from "vitest";
import { pickOpenMonth } from "./dates";

describe("pickOpenMonth", () => {
  it("opens the current calendar month when that month exists", () => {
    expect(pickOpenMonth(["202702", "202701", "202612", "202610"], "202701")).toBe("202701");
  });

  it("opens the newest available month when the current month is missing", () => {
    expect(pickOpenMonth(["202612", "202611", "202610"], "202701")).toBe("202612");
  });

  it("returns undefined when there are no stored months", () => {
    expect(pickOpenMonth([], "202701")).toBeUndefined();
  });
});
