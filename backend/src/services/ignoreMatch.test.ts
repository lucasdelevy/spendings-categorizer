import { describe, expect, it } from "vitest";
import type { StatementRecord, TransactionItem } from "../types.js";
import {
  applyIgnoreListToStatements,
  applyIgnorePatternToStatements,
  buildIgnoreListUpdate,
  descriptionMatchesIgnore,
  normalizeIgnorePattern,
  shouldIgnoreDescription,
} from "./ignoreMatch.js";

function tx(partial: Partial<TransactionItem> & Pick<TransactionItem, "originalDescription">): TransactionItem {
  return {
    date: "2026-11-01",
    amount: -10,
    category: "Outros",
    payee: partial.payee ?? partial.originalDescription,
    installment: "",
    ...partial,
  };
}

function record(transactions: TransactionItem[], sk = "STMT#202611#family#a"): StatementRecord {
  return {
    PK: "FAMILY#fam",
    SK: sk,
    fileName: "nov.csv",
    uploadedAt: "2026-11-01T00:00:00.000Z",
    status: "active",
    summary: { type: "family", totalIn: 0, totalOut: 0, balance: 0, categories: [] },
    transactions,
  };
}

describe("ignore matching", () => {
  it("matches similar descriptions that contain the saved pattern", () => {
    expect(normalizeIgnorePattern("  UBER *TRIP  ")).toBe("uber *trip");
    expect(descriptionMatchesIgnore("UBER *TRIP 8821", "UBER *TRIP")).toBe(true);
    expect(descriptionMatchesIgnore("IFOOD", "UBER *TRIP")).toBe(false);
    expect(shouldIgnoreDescription("Pagamento Recebido", ["pagamento recebido"])).toBe(true);
  });

  it("rejects empty patterns so they cannot match every transaction", () => {
    expect(descriptionMatchesIgnore("UBER *TRIP", "")).toBe(false);
    expect(shouldIgnoreDescription("UBER *TRIP", ["", "   "])).toBe(false);
  });
});

describe("buildIgnoreListUpdate", () => {
  it("aliases the reserved DynamoDB attribute name ignore", () => {
    const update = buildIgnoreListUpdate(["uber *trip"]);
    expect(update.UpdateExpression).toBe("SET #ignore = :val, updatedAt = :now");
    expect(update.ExpressionAttributeNames).toEqual({ "#ignore": "ignore" });
    expect(update.ExpressionAttributeValues[":val"]).toEqual(["uber *trip"]);
    expect(update.UpdateExpression.includes("SET ignore")).toBe(false);
  });
});

describe("applyIgnorePatternToStatements", () => {
  it("removes every matching transaction across statements and recomputes summaries", () => {
    const records = [
      record(
        [
          tx({ originalDescription: "UBER *TRIP", amount: -30, category: "Transporte" }),
          tx({ originalDescription: "UBER *TRIP 99", amount: -12, category: "Transporte" }),
          tx({ originalDescription: "PADARIA", amount: -8, category: "Alimentação" }),
        ],
        "STMT#202611#bank#1",
      ),
      record(
        [tx({ originalDescription: "UBER *TRIP", amount: -40, category: "Transporte" })],
        "STMT#202610#card#2",
      ),
    ];

    const { records: updated, removed } = applyIgnorePatternToStatements(records, "UBER *TRIP");
    expect(removed).toBe(3);
    expect(updated[0].transactions).toHaveLength(1);
    expect(updated[0].transactions[0].originalDescription).toBe("PADARIA");
    expect(updated[0].summary.totalOut).toBe(-8);
    expect(updated[0].summary.balance).toBe(-8);
    expect(updated[0].summary.categories).toEqual([
      { category: "Alimentação", total: -8, count: 1 },
    ]);
    expect(updated[1].transactions).toHaveLength(0);
    expect(updated[1].summary.totalOut).toBe(0);
  });

  it("applies a full ignore list the same way future imports do", () => {
    const records = [
      record([
        tx({ originalDescription: "Pagamento Recebido", amount: 100, category: "Outros" }),
        tx({ originalDescription: "Padaria", amount: -20, category: "Alimentação" }),
      ]),
    ];
    const { removed, records: updated } = applyIgnoreListToStatements(records, [
      "pagamento recebido",
    ]);
    expect(removed).toBe(1);
    expect(updated[0].transactions).toHaveLength(1);
    expect(updated[0].summary.totalIn).toBe(0);
    expect(updated[0].summary.totalOut).toBe(-20);
  });
});
