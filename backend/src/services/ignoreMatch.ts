import type { StatementRecord, StatementSummary, TransactionItem } from "../types.js";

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

export function buildIgnoreListUpdate(ignore: string[]): {
  UpdateExpression: string;
  ExpressionAttributeNames: Record<string, string>;
  ExpressionAttributeValues: Record<string, unknown>;
} {
  return {
    // `ignore` is a DynamoDB reserved keyword and must be aliased.
    UpdateExpression: "SET #ignore = :val, updatedAt = :now",
    ExpressionAttributeNames: { "#ignore": "ignore" },
    ExpressionAttributeValues: {
      ":val": ignore,
      ":now": new Date().toISOString(),
    },
  };
}

export function recomputeStatementSummary(record: StatementRecord): StatementSummary {
  let totalIn = 0;
  let totalOut = 0;
  const catMap = new Map<string, { category: string; total: number; count: number }>();
  for (const t of record.transactions) {
    if (!t.hidden) {
      if (t.amount >= 0) totalIn += t.amount;
      else totalOut += t.amount;
    }
    const existing = catMap.get(t.category);
    if (existing) {
      if (!t.hidden) {
        existing.total += t.amount;
        existing.count += 1;
      }
    } else {
      catMap.set(t.category, {
        category: t.category,
        total: t.hidden ? 0 : t.amount,
        count: t.hidden ? 0 : 1,
      });
    }
  }
  return {
    ...record.summary,
    totalIn,
    totalOut,
    balance: totalIn + totalOut,
    categories: Array.from(catMap.values()),
  };
}

export function applyIgnorePatternToStatements(
  records: StatementRecord[],
  pattern: string,
): { records: StatementRecord[]; removed: number } {
  const term = normalizeIgnorePattern(pattern);
  let removed = 0;
  const next: StatementRecord[] = [];

  for (const record of records) {
    const kept: TransactionItem[] = [];
    let dropped = 0;
    for (const tx of record.transactions) {
      if (descriptionMatchesIgnore(tx.originalDescription ?? "", term)) {
        dropped += 1;
      } else {
        kept.push(tx);
      }
    }
    if (dropped === 0) {
      next.push(record);
      continue;
    }
    removed += dropped;
    const updated = { ...record, transactions: kept };
    updated.summary = recomputeStatementSummary(updated);
    next.push(updated);
  }

  return { records: next, removed };
}

export function applyIgnoreListToStatements(
  records: StatementRecord[],
  ignoreList: string[],
): { records: StatementRecord[]; removed: number } {
  let removed = 0;
  const next: StatementRecord[] = [];

  for (const record of records) {
    const kept: TransactionItem[] = [];
    let dropped = 0;
    for (const tx of record.transactions) {
      if (shouldIgnoreDescription(tx.originalDescription ?? "", ignoreList)) {
        dropped += 1;
      } else {
        kept.push(tx);
      }
    }
    if (dropped === 0) {
      next.push(record);
      continue;
    }
    removed += dropped;
    const updated = { ...record, transactions: kept };
    updated.summary = recomputeStatementSummary(updated);
    next.push(updated);
  }

  return { records: next, removed };
}
