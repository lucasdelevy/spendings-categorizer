import type { TransactionItem } from "../types.js";
import { FALLBACK_CATEGORY } from "../defaults/categories.js";
import { cleanPayeeName } from "./payeeUtils.js";
import { isRefund } from "./refunds.js";

const PLUGGY_BASE_URL = "https://api.pluggy.ai";
/** Refresh a little before Pluggy's 2-hour API key expiry. */
const API_KEY_TTL_MS = 100 * 60 * 1000;

export class PluggyApiError extends Error {
  readonly status: number;
  readonly codeDescription?: string;

  constructor(status: number, action: string, codeDescription?: string) {
    super(
      codeDescription
        ? `Pluggy ${action} failed (${status}): ${codeDescription}`
        : `Pluggy ${action} failed (${status})`,
    );
    this.name = "PluggyApiError";
    this.status = status;
    this.codeDescription = codeDescription;
  }
}

export interface PluggyItem {
  id: string;
  status: string;
  executionStatus?: string;
  clientUserId?: string | null;
  connector?: {
    id?: number;
    name?: string;
  };
  error?: { code?: string; message?: string } | null;
}

export interface PluggyAccount {
  id: string;
  type: "BANK" | "CREDIT" | string;
  subtype?: string;
  name: string;
  marketingName?: string | null;
  number?: string;
  itemId: string;
  creditData?: {
    balanceCloseDate?: string | null;
  } | null;
}

export interface PluggyTransaction {
  id: string;
  accountId: string;
  description: string;
  amount: number;
  date: string;
  type: "DEBIT" | "CREDIT" | string;
  status?: string;
  providerId?: string | null;
  creditCardMetadata?: {
    installmentNumber?: number;
    totalInstallments?: number;
  } | null;
}

interface CachedKey {
  apiKey: string;
  expiresAt: number;
}

let cachedKey: CachedKey | null = null;

function credentials(): { clientId: string; clientSecret: string } {
  const clientId = process.env.PLUGGY_CLIENT_ID || "";
  const clientSecret = process.env.PLUGGY_CLIENT_SECRET || "";
  if (!clientId || !clientSecret) {
    throw new Error("Pluggy credentials are not configured");
  }
  return { clientId, clientSecret };
}

async function readError(res: Response, action: string): Promise<never> {
  let codeDescription: string | undefined;
  try {
    const parsed = (await res.json()) as { codeDescription?: string };
    if (typeof parsed.codeDescription === "string") codeDescription = parsed.codeDescription;
  } catch {
    /* body is not JSON */
  }
  throw new PluggyApiError(res.status, action, codeDescription);
}

export async function getApiKey(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedKey && cachedKey.expiresAt > Date.now()) {
    return cachedKey.apiKey;
  }

  const { clientId, clientSecret } = credentials();
  const res = await fetch(`${PLUGGY_BASE_URL}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!res.ok) await readError(res, "auth");

  const json = (await res.json()) as { apiKey?: string };
  if (!json.apiKey) throw new Error("Pluggy auth returned no API key");

  cachedKey = { apiKey: json.apiKey, expiresAt: Date.now() + API_KEY_TTL_MS };
  return cachedKey.apiKey;
}

async function pluggyFetch(path: string, init: RequestInit, action: string): Promise<Response> {
  const send = async (apiKey: string) =>
    fetch(`${PLUGGY_BASE_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-API-KEY": apiKey,
        ...(init.headers ?? {}),
      },
    });

  let res = await send(await getApiKey());
  if (res.status === 401) {
    res = await send(await getApiKey(true));
  }
  if (!res.ok) await readError(res, action);
  return res;
}

export async function createConnectToken(options: {
  clientUserId: string;
  itemId?: string;
  webhookUrl?: string;
}): Promise<string> {
  const tokenOptions: Record<string, unknown> = {
    clientUserId: options.clientUserId,
    avoidDuplicates: true,
  };
  if (options.webhookUrl) tokenOptions.webhookUrl = options.webhookUrl;
  const body: Record<string, unknown> = {
    options: tokenOptions,
  };
  if (options.itemId) body.itemId = options.itemId;

  const res = await pluggyFetch(
    "/connect_token",
    { method: "POST", body: JSON.stringify(body) },
    "connect-token",
  );
  const json = (await res.json()) as { accessToken?: string };
  if (!json.accessToken) throw new Error("Pluggy connect token response was empty");
  return json.accessToken;
}

export async function getItem(itemId: string): Promise<PluggyItem> {
  const res = await pluggyFetch(`/items/${encodeURIComponent(itemId)}`, { method: "GET" }, "get-item");
  return (await res.json()) as PluggyItem;
}

export async function deleteItem(itemId: string): Promise<void> {
  await pluggyFetch(`/items/${encodeURIComponent(itemId)}`, { method: "DELETE" }, "delete-item");
}

export async function updateItem(itemId: string): Promise<PluggyItem> {
  const res = await pluggyFetch(
    `/items/${encodeURIComponent(itemId)}`,
    { method: "PATCH", body: JSON.stringify({}) },
    "update-item",
  );
  return (await res.json()) as PluggyItem;
}

export async function listItems(): Promise<PluggyItem[]> {
  const items: PluggyItem[] = [];
  let path = "/v2/items";
  for (let page = 0; page < 20; page++) {
    const res = await pluggyFetch(path, { method: "GET" }, "list-items");
    const json = (await res.json()) as { results?: PluggyItem[]; next?: string | null };
    if (Array.isArray(json.results)) items.push(...json.results);
    if (!json.next) break;
    path = json.next.startsWith("/") ? json.next : `/v2/items${json.next.startsWith("?") ? json.next : `?${json.next}`}`;
  }
  return items;
}

export async function listAccounts(itemId: string): Promise<PluggyAccount[]> {
  const accounts: PluggyAccount[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const params = new URLSearchParams({
      itemId,
      page: String(page),
      pageSize: "500",
    });
    const res = await pluggyFetch(`/accounts?${params}`, { method: "GET" }, "list-accounts");
    const json = (await res.json()) as { results?: PluggyAccount[]; totalPages?: number };
    if (Array.isArray(json.results)) accounts.push(...json.results);
    totalPages = json.totalPages ?? 1;
    page += 1;
  } while (page <= totalPages);
  return accounts;
}

export async function listTransactions(
  accountId: string,
  dateFrom: string,
  dateTo: string,
): Promise<PluggyTransaction[]> {
  const txs: PluggyTransaction[] = [];
  const params = new URLSearchParams({ accountId, dateFrom, dateTo });
  let path = `/v2/transactions?${params}`;

  for (let page = 0; page < 50; page++) {
    const res = await pluggyFetch(path, { method: "GET" }, "list-transactions");
    const json = (await res.json()) as { results?: PluggyTransaction[]; next?: string | null };
    if (Array.isArray(json.results)) txs.push(...json.results);
    if (!json.next) break;
    path = json.next.startsWith("/v2/transactions")
      ? json.next
      : `/v2/transactions${json.next.startsWith("?") ? json.next : `?${json.next}`}`;
  }
  return txs;
}

export function isMeuPluggyItem(item: PluggyItem): boolean {
  const name = item.connector?.name ?? "";
  return item.connector?.id === 200 || /meupluggy|meu pluggy/i.test(name);
}

export function itemNeedsReconnect(item: PluggyItem): boolean {
  return item.status === "LOGIN_ERROR";
}

function isoDate(raw: string): string {
  return raw.includes("T") ? raw.split("T")[0] : raw;
}

export function mapPluggyTransaction(
  tx: PluggyTransaction,
  accountType: "BANK" | "CREDIT" | string,
): TransactionItem {
  const rawAmount = Number(tx.amount);
  let amount: number;

  if (accountType === "CREDIT") {
    // Pluggy credit cards: positive = charge, negative = payment/refund.
    // Negate so charges are outflows, matching the rest of Aletheia.
    amount = -rawAmount;
  } else {
    amount = tx.type === "DEBIT" && rawAmount > 0 ? -rawAmount : rawAmount;
  }

  if (isRefund(tx.description)) {
    amount = Math.abs(amount);
  }

  let installment = "";
  if (tx.creditCardMetadata?.installmentNumber && tx.creditCardMetadata?.totalInstallments) {
    installment = `${tx.creditCardMetadata.installmentNumber}/${tx.creditCardMetadata.totalInstallments}`;
  }

  const source: "bank" | "card" = accountType === "BANK" ? "bank" : "card";
  const externalId = tx.providerId && tx.providerId.trim() ? tx.providerId : tx.id;

  return {
    date: isoDate(tx.date),
    amount: Math.round(amount * 100) / 100,
    category: FALLBACK_CATEGORY,
    payee: cleanPayeeName(tx.description),
    installment,
    originalDescription: tx.description,
    source,
    origin: "openfinance",
    externalId,
  };
}

/** Test helper: drop the cached API key between cases. */
export function resetPluggyAuthCache(): void {
  cachedKey = null;
}
