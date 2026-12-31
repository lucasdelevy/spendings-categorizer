export interface UserRecord {
  PK: string;
  SK: "PROFILE";
  email: string;
  name: string;
  picture: string;
  googleId?: string;
  appleId?: string;
  familyId?: string;
  /** HH:mm in America/Sao_Paulo; when to send payment-reminder pushes. */
  reminderNotifyTime?: string;
  createdAt: string;
}

export interface FamilyRecord {
  PK: string;
  SK: "META";
  name: string;
  createdBy: string;
  createdAt: string;
}

export type FamilyMemberRole = "owner" | "admin" | "member";
export type FamilyMemberStatus = "active" | "pending";

export interface FamilyMemberRecord {
  PK: string;
  SK: string;
  email: string;
  name: string;
  picture: string;
  role: FamilyMemberRole;
  status: FamilyMemberStatus;
  joinedAt: string;
}

export interface EmailFamilyLookup {
  PK: string;
  SK: "LINK";
  familyId: string;
}

export interface EmailUserLookup {
  PK: string;
  SK: "LINK";
  userId: string;
}

export interface UploadedBy {
  userId: string;
  name: string;
  picture: string;
}

export interface SessionRecord {
  PK: string;
  SK: string;
  expiresAt: number;
  createdAt: string;
}

export type StatementStatus = "active" | "overridden";

export interface StatementRecord {
  PK: string;
  SK: string;
  fileName: string;
  uploadedAt: string;
  status: StatementStatus;
  summary: StatementSummary;
  transactions: TransactionItem[];
}

export interface StatementSummary {
  type: "bank" | "card" | "family";
  totalIn: number;
  totalOut: number;
  balance: number;
  categories: CategorySummaryItem[];
}

export interface CategorySummaryItem {
  category: string;
  total: number;
  count: number;
}

export type TransactionOrigin = "csv" | "openfinance";

export interface TransactionItem {
  date: string;
  amount: number;
  category: string;
  payee: string;
  installment: string;
  originalDescription: string;
  source?: "bank" | "card";
  uploadedBy?: UploadedBy;
  hidden?: boolean;
  origin?: TransactionOrigin;
  externalId?: string;
  accountId?: string;
  billingMonth?: string;
}

export type AccountType = "bank" | "card";

export interface AccountRecord {
  PK: string;
  SK: string;
  accountId: string;
  name: string;
  type: AccountType;
  closingDay?: number;
  apiKeyEncrypted?: string;
  apiKeyHint?: string;
  /** Set by Pierre sync when the stored key is expired or invalid. */
  apiKeyStatus?: "expired";
  /** Pluggy account id this local account was matched or created from. */
  pluggyAccountId?: string;
  /** Pluggy Item that owns `pluggyAccountId`. */
  pluggyItemId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type LimitPeriod = "daily" | "weekly" | "monthly";

export interface CategoryLimit {
  amount: number;
  period: LimitPeriod;
}

export interface CategoryEntry {
  keywords: string[];
  color: string;
  limit?: CategoryLimit;
}

export interface CategoryConfigRecord {
  PK: string;
  SK: "CATCONFIG";
  categories: Record<string, CategoryEntry>;
  ignore: string[];
  rename: Record<string, string>;
  /** Notify when spend reaches this percent of a category limit. Default 80. */
  limitAlertPercent?: number;
  updatedAt: string;
}

export interface DeviceRecord {
  PK: string;
  SK: string;
  token: string;
  platform: "ios";
  locale: string;
  updatedAt: string;
}

export interface LimitAlertRecord {
  PK: string;
  SK: string;
  category: string;
  yearMonth: string;
  percent: number;
  threshold: number;
  notifiedAt: string;
}

export type ReminderRecurrence = "once" | "monthly" | "yearly";

export interface ReminderRecord {
  PK: string;
  SK: string;
  reminderId: string;
  name: string;
  dayOfMonth: number;
  startDate?: string;
  recurrence?: ReminderRecurrence;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReminderOccurrenceRecord {
  PK: string;
  SK: string;
  reminderId: string;
  yearMonth: string;
  date?: string;
  paid: boolean;
  paidAt?: string;
  paidByUserId?: string;
  paidByName?: string;
}

export interface ReminderPushRecord {
  PK: string;
  SK: string;
  reminderId: string;
  yearMonth: string;
  date?: string;
  userId: string;
  notifiedAt: string;
}

export interface JWTPayload {
  userId: string;
  sessionId: string;
}

export type PatScope = "read" | "categorize";

export interface PersonalAccessTokenRecord {
  PK: string;
  SK: string;
  tokenId: string;
  userId: string;
  name: string;
  tokenHash: string;
  tokenHint: string;
  scopes: PatScope[];
  createdAt: string;
  lastUsedAt?: string;
  expiresAt?: number;
}

export interface PatHashLookup {
  PK: string;
  SK: "LINK";
  userId: string;
  tokenId: string;
}

export interface AuthUser {
  userId: string;
  kind: "session" | "pat";
  sessionId?: string;
  tokenId?: string;
  scopes: PatScope[];
}

export interface ApiResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}