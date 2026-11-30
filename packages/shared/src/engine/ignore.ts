import { compareDatesDesc } from "../utils/dates";
import type { CategorySummary, StatementResult, Transaction } from "../types";

export function normalizeIgnorePattern(pattern: string): string {
  return pattern.trim().toLowerCase();
}

export function descriptionMatchesIgnore(description: string, pattern: string): boolean {
  const term = normalizeIgnorePattern(pattern);
  if (!term) return false;
  return description.toLowerCase().includes(term);
}

export function shouldIgnoreDescription(description: string, ignoreList: string[]): boolean {
  if (!description) return false;
  return ignoreList.some((term) => descriptionMatchesIgnore(description, term));
}

export function removeIgnoredFromResult(
  result: StatementResult,
  pattern: string,
): StatementResult {
  const transactions = result.transactions.filter(
    (tx) => !descriptionMatchesIgnore(tx.originalDescription ?? "", pattern),
  );
  return rebuildStatementResult(result.type, transactions);
}

export function rebuildStatementResult(
  type: StatementResult["type"],
  transactions: Transaction[],
): StatementResult {
  const catMap = new Map<string, CategorySummary>();
  let totalIn = 0;
  let totalOut = 0;

  for (const tx of transactions) {
    if (!tx.hidden) {
      if (tx.amount >= 0) totalIn += tx.amount;
      else totalOut += tx.amount;
    }
    const existing = catMap.get(tx.category);
    if (existing) {
      if (!tx.hidden) {
        existing.total += tx.amount;
        existing.count += 1;
      }
      existing.transactions.push(tx);
    } else {
      catMap.set(tx.category, {
        category: tx.category,
        total: tx.hidden ? 0 : tx.amount,
        count: tx.hidden ? 0 : 1,
        transactions: [tx],
      });
    }
  }

  for (const cat of catMap.values()) {
    cat.transactions.sort((a, b) => compareDatesDesc(a.date, b.date));
  }

  return {
    type,
    transactions,
    categories: Array.from(catMap.values()).sort(
      (a, b) => Math.abs(b.total) - Math.abs(a.total),
    ),
    totalIn,
    totalOut,
    balance: totalIn + totalOut,
  };
}
