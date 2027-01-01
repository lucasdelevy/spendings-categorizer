import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StatementRecord } from "../types.js";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock("./dynamoClient.js", () => ({
  TABLE_NAME: "spendings-categorizer",
  docClient: { send },
}));

import { listStatements } from "./statementService.js";

function statement(yearMonth: string, type: "bank" | "card" | "family" = "card"): StatementRecord {
  return {
    PK: "FAMILY#fam-1",
    SK: `STMT#${yearMonth}#${type}#abc`,
    fileName: `${yearMonth}.csv`,
    uploadedAt: "2026-10-01T00:00:00.000Z",
    status: "active",
    summary: {
      type,
      totalIn: 0,
      totalOut: 0,
      balance: 0,
      categories: [],
    },
    transactions: [],
  };
}

describe("listStatements", () => {
  beforeEach(() => {
    send.mockReset();
  });

  it("follows LastEvaluatedKey so a query larger than one page returns later months", async () => {
    const firstPageLastKey = {
      PK: "FAMILY#fam-1",
      SK: "STMT#202610#card#page1",
    };

    send
      .mockResolvedValueOnce({
        Items: [statement("202602"), statement("202610")],
        LastEvaluatedKey: firstPageLastKey,
      })
      .mockResolvedValueOnce({
        Items: [statement("202611"), statement("202612"), statement("202701"), statement("202702")],
      });

    const records = await listStatements("user-1", "fam-1");
    const months = records.map((record) => record.SK.split("#")[1]);

    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].input.ExclusiveStartKey).toEqual(firstPageLastKey);
    expect(months).toEqual(["202602", "202610", "202611", "202612", "202701", "202702"]);
    expect(months).toContain("202701");
    expect(months).toContain("202702");
  });
});
