import { describe, expect, it } from "vitest";
import { mapPluggyTransaction, type PluggyTransaction } from "./pluggyService.js";

function tx(partial: Partial<PluggyTransaction> & Pick<PluggyTransaction, "description" | "amount">): PluggyTransaction {
  return {
    id: "tx-1",
    accountId: "acc-1",
    date: "2026-03-15T00:00:00.000Z",
    type: "DEBIT",
    ...partial,
  };
}

describe("mapPluggyTransaction", () => {
  it("negates a credit-card charge so it is an outflow", () => {
    const mapped = mapPluggyTransaction(
      tx({ description: "PADARIA", amount: 42.5, type: "DEBIT" }),
      "CREDIT",
    );
    expect(mapped.amount).toBe(-42.5);
    expect(mapped.source).toBe("card");
    expect(mapped.date).toBe("2026-03-15");
    expect(mapped.origin).toBe("openfinance");
  });

  it("turns a credit-card payment into an inflow", () => {
    const mapped = mapPluggyTransaction(
      tx({ description: "PAGAMENTO RECEBIDO", amount: -100, type: "CREDIT" }),
      "CREDIT",
    );
    expect(mapped.amount).toBe(100);
  });

  it("stores a positive bank debit as a negative amount", () => {
    const mapped = mapPluggyTransaction(
      tx({ description: "PIX ENVIADO", amount: 30, type: "DEBIT" }),
      "BANK",
    );
    expect(mapped.amount).toBe(-30);
    expect(mapped.source).toBe("bank");
  });

  it("keeps an already signed bank debit", () => {
    const mapped = mapPluggyTransaction(
      tx({ description: "TARIFA", amount: -12.3, type: "DEBIT" }),
      "BANK",
    );
    expect(mapped.amount).toBe(-12.3);
  });

  it("forces refunds to a positive amount", () => {
    const mapped = mapPluggyTransaction(
      tx({ description: "ESTORNO COMPRA", amount: 18, type: "CREDIT" }),
      "CREDIT",
    );
    expect(mapped.amount).toBe(18);
  });

  it("formats installments and prefers providerId", () => {
    const mapped = mapPluggyTransaction(
      tx({
        description: "NETFLIX",
        amount: 55.9,
        providerId: "bank-stable-id",
        creditCardMetadata: { installmentNumber: 2, totalInstallments: 6 },
      }),
      "CREDIT",
    );
    expect(mapped.installment).toBe("2/6");
    expect(mapped.externalId).toBe("bank-stable-id");
  });

  it("falls back to the Pluggy transaction id", () => {
    const mapped = mapPluggyTransaction(
      tx({ description: "UBER", amount: 20, providerId: null }),
      "BANK",
    );
    expect(mapped.externalId).toBe("tx-1");
  });
});
