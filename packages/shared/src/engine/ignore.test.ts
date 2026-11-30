import { describe, expect, it } from "vitest";
import { processBankCSV } from "./bankCategorizer";
import {
  descriptionMatchesIgnore,
  normalizeIgnorePattern,
  removeIgnoredFromResult,
  shouldIgnoreDescription,
} from "./ignore";
import type { StatementResult, Transaction } from "../types";

function tx(partial: Partial<Transaction> & Pick<Transaction, "originalDescription">): Transaction {
  return {
    date: "01/11/2026",
    amount: -10,
    category: "Outros",
    payee: partial.payee ?? partial.originalDescription,
    installment: "",
    ...partial,
  };
}

describe("ignore matching", () => {
  it("normalizes and trims patterns", () => {
    expect(normalizeIgnorePattern("  UBER *TRIP  ")).toBe("uber *trip");
  });

  it("matches case-insensitively when the description contains the pattern", () => {
    expect(descriptionMatchesIgnore("Uber *Trip 123", "UBER *TRIP")).toBe(true);
    expect(descriptionMatchesIgnore("PAGAMENTO RECEBIDO", "pagamento recebido")).toBe(true);
  });

  it("treats similar transactions as those whose description contains the pattern", () => {
    const pattern = "uber *trip";
    expect(descriptionMatchesIgnore("UBER *TRIP", pattern)).toBe(true);
    expect(descriptionMatchesIgnore("UBER *TRIP 8821", pattern)).toBe(true);
    expect(descriptionMatchesIgnore("IFOOD *LANCHES", pattern)).toBe(false);
  });

  it("does not treat an empty pattern as a match for everything", () => {
    expect(normalizeIgnorePattern("   ")).toBe("");
    expect(descriptionMatchesIgnore("UBER *TRIP", "")).toBe(false);
    expect(descriptionMatchesIgnore("UBER *TRIP", "   ")).toBe(false);
    expect(shouldIgnoreDescription("UBER *TRIP", ["", "  "])).toBe(false);
  });

  it("matches a description against any pattern in the ignore list", () => {
    const ignore = ["pagamento recebido", "uber *trip"];
    expect(shouldIgnoreDescription("Pagamento Recebido - Cartao", ignore)).toBe(true);
    expect(shouldIgnoreDescription("Compra no débito - Padaria", ignore)).toBe(false);
  });
});

describe("removeIgnoredFromResult", () => {
  it("drops matching transactions and rebuilds totals immediately", () => {
    const result: StatementResult = {
      type: "family",
      transactions: [
        tx({ originalDescription: "UBER *TRIP", amount: -30, category: "Transporte", _originalIndex: 0 }),
        tx({ originalDescription: "UBER *TRIP 99", amount: -20, category: "Transporte", _originalIndex: 1 }),
        tx({ originalDescription: "IFOOD", amount: -50, category: "Alimentação", _originalIndex: 2 }),
      ],
      categories: [],
      totalIn: 0,
      totalOut: -100,
      balance: -100,
    };
    const next = removeIgnoredFromResult(result, "UBER *TRIP");
    expect(next.transactions).toHaveLength(1);
    expect(next.transactions[0].originalDescription).toBe("IFOOD");
    expect(next.totalOut).toBe(-50);
    expect(next.balance).toBe(-50);
    expect(next.categories.map((c) => c.category)).toEqual(["Alimentação"]);
  });
});

describe("CSV import ignore path", () => {
  it("skips bank rows whose description matches an ignore pattern", () => {
    const csv = processBankCSV(
      ["Data", "Valor", "Descrição"],
      [
        { Data: "01/11/2026", Valor: "-30,00", Descrição: "UBER *TRIP" },
        { Data: "02/11/2026", Valor: "-15,00", Descrição: "Padaria Central" },
      ],
      { categories: { Transporte: ["uber"] }, ignore: ["uber *trip"], rename: {} },
    );
    expect(csv.transactions).toHaveLength(1);
    expect(csv.transactions[0].originalDescription).toBe("Padaria Central");
  });
});
