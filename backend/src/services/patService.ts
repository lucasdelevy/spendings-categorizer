import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ulid } from "ulid";
import { docClient, TABLE_NAME } from "./dynamoClient.js";
import { PAT_PREFIX, normalizePatScopes } from "../middleware/patAllowlist.js";
import type { PatHashLookup, PatScope, PersonalAccessTokenRecord } from "../types.js";

const MAX_TOKENS_PER_USER = 20;
const MAX_NAME_LENGTH = 64;

export function isPatSecret(token: string): boolean {
  return token.startsWith(PAT_PREFIX) && token.length > PAT_PREFIX.length;
}

export function generatePatSecret(): string {
  return `${PAT_PREFIX}${randomBytes(32).toString("base64url")}`;
}

export function hashPatSecret(secret: string): string {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

export function patHint(secret: string): string {
  return secret.slice(-4);
}

export function hashesMatch(actualHex: string, expectedHex: string): boolean {
  const actual = Buffer.from(actualHex, "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function userPk(userId: string): string {
  return `USER#${userId}`;
}

function patSk(tokenId: string): string {
  return `PAT#${tokenId}`;
}

function hashPk(tokenHash: string): string {
  return `PATHASH#${tokenHash}`;
}

export interface PublicPat {
  id: string;
  name: string;
  scopes: PatScope[];
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

export function toPublicPat(record: PersonalAccessTokenRecord): PublicPat {
  return {
    id: record.tokenId,
    name: record.name,
    scopes: record.scopes,
    hint: record.tokenHint,
    createdAt: record.createdAt,
    lastUsedAt: record.lastUsedAt ?? null,
    expiresAt: record.expiresAt ? new Date(record.expiresAt * 1000).toISOString() : null,
  };
}

export function normalizePatName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > MAX_NAME_LENGTH) return null;
  return trimmed;
}

export function parseExpiresInDays(value: unknown): number | undefined | null {
  if (value === undefined || value === null || value === "") return undefined;
  const days = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(days) || days < 1 || days > 365) return null;
  return days;
}

export async function listPats(userId: string): Promise<PersonalAccessTokenRecord[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)",
      ExpressionAttributeValues: { ":pk": userPk(userId), ":sk": "PAT#" },
    }),
  );
  return ((result.Items as PersonalAccessTokenRecord[]) ?? []).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export async function createPat(input: {
  userId: string;
  name: string;
  scopes?: unknown;
  expiresInDays?: number;
}): Promise<{ record: PersonalAccessTokenRecord; secret: string }> {
  const existing = await listPats(input.userId);
  if (existing.length >= MAX_TOKENS_PER_USER) {
    throw new Error("Token limit reached");
  }

  const tokenId = ulid();
  const secret = generatePatSecret();
  const tokenHash = hashPatSecret(secret);
  const now = new Date();
  const record: PersonalAccessTokenRecord = {
    PK: userPk(input.userId),
    SK: patSk(tokenId),
    tokenId,
    userId: input.userId,
    name: input.name,
    tokenHash,
    tokenHint: patHint(secret),
    scopes: normalizePatScopes(input.scopes),
    createdAt: now.toISOString(),
  };
  if (input.expiresInDays) {
    record.expiresAt = Math.floor(now.getTime() / 1000) + input.expiresInDays * 24 * 60 * 60;
  }

  const lookup: PatHashLookup = {
    PK: hashPk(tokenHash),
    SK: "LINK",
    userId: input.userId,
    tokenId,
  };

  await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: record }));
  await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: lookup }));
  return { record, secret };
}

export async function revokePat(userId: string, tokenId: string): Promise<boolean> {
  const result = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK: userPk(userId), SK: patSk(tokenId) },
    }),
  );
  const record = result.Item as PersonalAccessTokenRecord | undefined;
  if (!record) return false;

  await docClient.send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: { PK: userPk(userId), SK: patSk(tokenId) },
    }),
  );
  await docClient.send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: { PK: hashPk(record.tokenHash), SK: "LINK" },
    }),
  );
  return true;
}

export async function authenticatePat(
  secret: string,
): Promise<{ userId: string; tokenId: string; scopes: PatScope[] } | null> {
  if (!isPatSecret(secret)) return null;
  const tokenHash = hashPatSecret(secret);
  const lookupResult = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK: hashPk(tokenHash), SK: "LINK" },
    }),
  );
  const lookup = lookupResult.Item as PatHashLookup | undefined;
  if (!lookup) return null;

  const tokenResult = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK: userPk(lookup.userId), SK: patSk(lookup.tokenId) },
    }),
  );
  const record = tokenResult.Item as PersonalAccessTokenRecord | undefined;
  if (!record) return null;
  if (!hashesMatch(record.tokenHash, tokenHash)) return null;
  if (record.expiresAt && record.expiresAt < Math.floor(Date.now() / 1000)) return null;

  try {
    await docClient.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { PK: record.PK, SK: record.SK },
        UpdateExpression: "SET lastUsedAt = :now",
        ExpressionAttributeValues: { ":now": new Date().toISOString() },
      }),
    );
  } catch (err) {
    console.error("Failed to update PAT lastUsedAt", err);
  }

  return { userId: record.userId, tokenId: record.tokenId, scopes: record.scopes };
}

export async function deletePatsForUser(userId: string): Promise<void> {
  const tokens = await listPats(userId);
  for (const token of tokens) {
    await revokePat(userId, token.tokenId);
  }
}
