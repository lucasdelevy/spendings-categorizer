import { getMonthStatements, saveStatement } from "./statementService.js";
import { getConfig } from "./categoryService.js";
import { matchCategory } from "./categoryMatch.js";
import { shouldIgnoreDescription } from "./ignoreMatch.js";
import { findDuplicates } from "./dedupService.js";
import {
  computeBillingMonth,
  createAccount,
  linkPluggyAccount,
  listAccounts,
} from "./accountService.js";
import {
  getItem,
  isMeuPluggyItem,
  listAccounts as listPluggyAccounts,
  listItems,
  listTransactions,
  mapPluggyTransaction,
  updateItem,
  PluggyApiError,
  type PluggyAccount,
  type PluggyItem,
} from "./pluggyService.js";
import {
  connectionFromItem,
  getConnection,
  itemBelongsToUser,
  listConnections,
  saveConnection,
} from "./pluggyConnectionService.js";
import { evaluateAndNotifyLimitAlerts } from "./limitAlertService.js";
import {
  listIgnoredPluggyAccountIds,
  shouldSkipPluggyAccount,
} from "./pluggyIgnoreService.js";
import type {
  AccountRecord,
  CategoryConfigRecord,
  TransactionItem,
} from "../types.js";

export function normalizeAccountName(value: string | undefined | null): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function localTypeForPluggy(account: PluggyAccount): "bank" | "card" | null {
  if (account.type === "BANK") return "bank";
  if (account.type === "CREDIT") return "card";
  return null;
}

export function closingDayFromCloseDate(closeDate: string | null | undefined): number | undefined {
  if (!closeDate) return undefined;
  const day = parseInt(closeDate.slice(8, 10), 10);
  if (!Number.isFinite(day) || day < 1 || day > 31) return undefined;
  return day;
}

export function matchLocalAccount(
  remote: PluggyAccount,
  localAccounts: AccountRecord[],
): AccountRecord | undefined {
  const type = localTypeForPluggy(remote);
  if (!type) return undefined;

  const byId = localAccounts.find((a) => a.pluggyAccountId === remote.id);
  if (byId) return byId;

  const sameType = localAccounts.filter((a) => a.type === type && !a.pluggyAccountId);
  const remoteName = normalizeAccountName(remote.marketingName || remote.name);
  if (remoteName) {
    const exact = sameType.find((a) => normalizeAccountName(a.name) === remoteName);
    if (exact) return exact;
    const partial = sameType.find((a) => {
      const local = normalizeAccountName(a.name);
      return local && (local.includes(remoteName) || remoteName.includes(local));
    });
    if (partial) return partial;
  }

  if (sameType.length === 1) return sameType[0];
  return undefined;
}

export function shouldPatchItem(item: PluggyItem, manualUpdate: boolean): boolean {
  if (!manualUpdate) return false;
  if (isMeuPluggyItem(item)) return false;
  return item.status !== "UPDATING";
}

function getMonthRange(yearMonth: string): { startDate: string; endDate: string } {
  const year = parseInt(yearMonth.slice(0, 4), 10);
  const month = parseInt(yearMonth.slice(4, 6), 10);
  const start = new Date(year, month - 1, 1);
  start.setDate(start.getDate() - 1);
  const end = new Date(year, month, 1);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { startDate: fmt(start), endDate: fmt(end) };
}

export function getDefaultSyncMonths(): string[] {
  const now = new Date();
  const fmt = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
  return [
    fmt(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
    fmt(now),
    fmt(new Date(now.getFullYear(), now.getMonth() + 1, 1)),
  ];
}

function applyRenameRules(tx: TransactionItem, rename: Record<string, string>): TransactionItem {
  const lower = tx.payee.toLowerCase();
  if (rename[lower]) return { ...tx, payee: rename[lower] };
  return tx;
}

function buildSummary(type: "bank" | "card", txs: TransactionItem[]) {
  let totalIn = 0;
  let totalOut = 0;
  const catMap = new Map<string, { category: string; total: number; count: number }>();
  for (const tx of txs) {
    if (tx.amount >= 0) totalIn += tx.amount;
    else totalOut += tx.amount;
    const existing = catMap.get(tx.category);
    if (existing) {
      existing.total += tx.amount;
      existing.count += 1;
    } else {
      catMap.set(tx.category, { category: tx.category, total: tx.amount, count: 1 });
    }
  }
  return {
    type: type as "bank" | "card" | "family",
    totalIn,
    totalOut,
    balance: totalIn + totalOut,
    categories: Array.from(catMap.values()),
  };
}

async function rememberItem(
  item: PluggyItem,
  owner: { userId: string; familyId?: string },
): Promise<void> {
  const existing = await getConnection(owner.userId, owner.familyId, item.id);
  await saveConnection(connectionFromItem(item, owner, existing));
}

async function discoverItems(userId: string): Promise<PluggyItem[]> {
  try {
    const listed = await listItems();
    return listed.filter((item) => itemBelongsToUser(item, userId));
  } catch (err) {
    if (err instanceof PluggyApiError && (err.status === 403 || err.status === 401)) {
      return [];
    }
    throw err;
  }
}

async function ensureLocalAccount(
  remote: PluggyAccount,
  item: PluggyItem,
  owner: { userId: string; familyId?: string },
  localAccounts: AccountRecord[],
): Promise<AccountRecord | undefined> {
  const type = localTypeForPluggy(remote);
  if (!type) return undefined;

  const matched = matchLocalAccount(remote, localAccounts);
  const closeDay = type === "card" ? closingDayFromCloseDate(remote.creditData?.balanceCloseDate) : undefined;

  if (matched) {
    const linked = await linkPluggyAccount(matched, remote.id, item.id, closeDay);
    const idx = localAccounts.findIndex((a) => a.accountId === matched.accountId);
    if (idx >= 0) localAccounts[idx] = linked;
    return linked;
  }

  const created = await createAccount({
    userId: owner.userId,
    familyId: owner.familyId,
    name: (remote.marketingName || remote.name || "Pluggy account").trim(),
    type,
    closingDay: closeDay,
  });
  const linked = await linkPluggyAccount(created, remote.id, item.id, closeDay);
  localAccounts.push(linked);
  return linked;
}

async function importItem(
  item: PluggyItem,
  yearMonths: string[],
  owner: { userId: string; familyId?: string },
  uploadedBy: { userId: string; name: string; picture: string },
  config: CategoryConfigRecord,
  localAccounts: AccountRecord[],
): Promise<{ imported: number; duplicates: number }> {
  const sorted = [...yearMonths].sort();
  const { startDate } = getMonthRange(sorted[0]);
  const { endDate } = getMonthRange(sorted[sorted.length - 1]);

  const remoteAccounts = await listPluggyAccounts(item.id);
  const ignoredIds = await listIgnoredPluggyAccountIds(owner.userId, owner.familyId);
  const buckets = new Map<string, TransactionItem[]>();

  for (const remote of remoteAccounts) {
    if (shouldSkipPluggyAccount(remote.id, ignoredIds)) continue;
    const local = await ensureLocalAccount(remote, item, owner, localAccounts);
    if (!local) continue;

    const remoteTxs = await listTransactions(remote.id, startDate, endDate);
    for (const remoteTx of remoteTxs) {
      const mapped = mapPluggyTransaction(remoteTx, remote.type);
      const txDateMonth = mapped.date.replace(/-/g, "").slice(0, 6);
      const billingMonth =
        computeBillingMonth(mapped.date, local.type, local.type === "card" ? local.closingDay : undefined) ||
        txDateMonth;
      const enriched: TransactionItem = {
        ...mapped,
        billingMonth,
        accountId: local.accountId,
      };
      if (!buckets.has(billingMonth)) buckets.set(billingMonth, []);
      buckets.get(billingMonth)!.push(enriched);
    }
  }

  let imported = 0;
  let duplicates = 0;

  for (const [ym, bucketTxs] of buckets.entries()) {
    const existingRecords = await getMonthStatements(owner.userId, ym, owner.familyId);
    const existingTxs: TransactionItem[] = [];
    for (const record of existingRecords) existingTxs.push(...record.transactions);

    const existingExternalIds = new Set<string>();
    for (const tx of existingTxs) {
      if (tx.origin === "openfinance" && tx.externalId) existingExternalIds.add(tx.externalId);
    }

    const afterPass1 = bucketTxs.filter((tx) => !tx.externalId || !existingExternalIds.has(tx.externalId));
    duplicates += bucketTxs.length - afterPass1.length;

    const { newTransactions, duplicateCount } = findDuplicates(afterPass1, existingTxs);
    duplicates += duplicateCount;
    if (newTransactions.length === 0) continue;

    const categorized = newTransactions
      .filter((tx) => !shouldIgnoreDescription(tx.originalDescription ?? "", config.ignore ?? []))
      .map((tx) => ({ ...tx, category: matchCategory(tx.originalDescription, config) }))
      .map((tx) => applyRenameRules(tx, config.rename));
    if (categorized.length === 0) continue;

    const bankTxs = categorized.filter((tx) => tx.source === "bank");
    const cardTxs = categorized.filter((tx) => tx.source === "card");
    const label = item.connector?.name || "Pluggy";
    const saves: Promise<unknown>[] = [];

    if (bankTxs.length > 0) {
      saves.push(
        saveStatement({
          userId: owner.userId,
          familyId: owner.familyId,
          yearMonth: ym,
          type: "bank",
          fileName: `Pluggy Sync (bank) [${label}]`,
          summary: buildSummary("bank", bankTxs),
          transactions: bankTxs,
          uploadedBy,
        }),
      );
    }
    if (cardTxs.length > 0) {
      saves.push(
        saveStatement({
          userId: owner.userId,
          familyId: owner.familyId,
          yearMonth: ym,
          type: "card",
          fileName: `Pluggy Sync (card) [${label}]`,
          summary: buildSummary("card", cardTxs),
          transactions: cardTxs,
          uploadedBy,
        }),
      );
    }
    await Promise.all(saves);
    imported += categorized.length;
  }

  return { imported, duplicates };
}

export async function syncPluggyOwner(input: {
  userId: string;
  familyId?: string;
  uploadedBy: { userId: string; name: string; picture: string };
  yearMonths: string[];
  manualUpdate?: boolean;
  notifyLimits?: boolean;
}): Promise<{ imported: number; duplicates: number; connections: number }> {
  const owner = { userId: input.userId, familyId: input.familyId };
  const stored = await listConnections(input.userId, input.familyId);
  const discovered = await discoverItems(input.userId);

  const itemIds = new Set<string>([
    ...stored.map((c) => c.itemId),
    ...discovered.map((item) => item.id),
  ]);

  const config = await getConfig(input.userId, input.familyId);
  const localAccounts = await listAccounts(input.userId, input.familyId);

  let imported = 0;
  let duplicates = 0;

  for (const itemId of itemIds) {
    try {
      let item = await getItem(itemId);
      if (!itemBelongsToUser(item, input.userId) && !stored.some((c) => c.itemId === itemId)) {
        continue;
      }

      if (shouldPatchItem(item, !!input.manualUpdate)) {
        try {
          item = await updateItem(itemId);
        } catch (err) {
          if (!(err instanceof PluggyApiError && err.status === 409)) {
            console.error(`Pluggy item update skipped for ${itemId}:`, err instanceof Error ? err.message : "error");
          }
        }
      }

      await rememberItem(item, owner);

      if (item.status === "LOGIN_ERROR" || item.status === "UPDATING") {
        continue;
      }

      const result = await importItem(
        item,
        input.yearMonths,
        owner,
        input.uploadedBy,
        config,
        localAccounts,
      );
      imported += result.imported;
      duplicates += result.duplicates;
    } catch (err) {
      console.error(
        `Pluggy sync failed for item ${itemId}:`,
        err instanceof Error ? err.message : "error",
      );
    }
  }

  if (input.notifyLimits) {
    try {
      await evaluateAndNotifyLimitAlerts({
        userId: input.userId,
        familyId: input.familyId,
        config,
      });
    } catch (err) {
      console.error("Limit alert evaluation failed:", err instanceof Error ? err.message : "error");
    }
  }

  return { imported, duplicates, connections: itemIds.size };
}
