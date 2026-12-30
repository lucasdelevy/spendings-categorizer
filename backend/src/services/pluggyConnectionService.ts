import { DeleteCommand, GetCommand, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "./dynamoClient.js";
import type { PluggyItem } from "./pluggyService.js";
import { itemNeedsReconnect } from "./pluggyService.js";

export interface PluggyConnectionRecord {
  PK: string;
  SK: string;
  itemId: string;
  connectorId?: number;
  connectorName?: string;
  status: string;
  executionStatus?: string;
  clientUserId?: string;
  needsReconnect: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicPluggyConnection {
  itemId: string;
  connectorId?: number;
  connectorName?: string;
  status: string;
  executionStatus?: string;
  needsReconnect: boolean;
  createdAt: string;
  updatedAt: string;
}

function ownerPK(userId: string, familyId?: string): string {
  return familyId ? `FAMILY#${familyId}` : `USER#${userId}`;
}

function connectionSK(itemId: string): string {
  return `PLUGGY#${itemId}`;
}

export function toPublicConnection(record: PluggyConnectionRecord): PublicPluggyConnection {
  return {
    itemId: record.itemId,
    connectorId: record.connectorId,
    connectorName: record.connectorName,
    status: record.status,
    executionStatus: record.executionStatus,
    needsReconnect: record.needsReconnect,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function connectionFromItem(
  item: PluggyItem,
  owner: { userId: string; familyId?: string },
  existing?: PluggyConnectionRecord | null,
): PluggyConnectionRecord {
  const now = new Date().toISOString();
  return {
    PK: ownerPK(owner.userId, owner.familyId),
    SK: connectionSK(item.id),
    itemId: item.id,
    connectorId: item.connector?.id,
    connectorName: item.connector?.name,
    status: item.status,
    executionStatus: item.executionStatus,
    clientUserId: item.clientUserId ?? existing?.clientUserId,
    needsReconnect: itemNeedsReconnect(item),
    createdBy: existing?.createdBy ?? owner.userId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

export async function saveConnection(record: PluggyConnectionRecord): Promise<void> {
  await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: record }));
}

export async function getConnection(
  userId: string,
  familyId: string | undefined,
  itemId: string,
): Promise<PluggyConnectionRecord | null> {
  const result = await docClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK: ownerPK(userId, familyId), SK: connectionSK(itemId) },
    }),
  );
  return (result.Item as PluggyConnectionRecord | undefined) ?? null;
}

export async function listConnections(
  userId: string,
  familyId?: string,
): Promise<PluggyConnectionRecord[]> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
      ExpressionAttributeValues: {
        ":pk": ownerPK(userId, familyId),
        ":prefix": "PLUGGY#",
      },
    }),
  );
  return (result.Items as PluggyConnectionRecord[]) ?? [];
}

export async function deleteConnection(
  userId: string,
  familyId: string | undefined,
  itemId: string,
): Promise<void> {
  await docClient.send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: { PK: ownerPK(userId, familyId), SK: connectionSK(itemId) },
    }),
  );
}

export interface ConnectionOwner {
  userId: string;
  familyId?: string;
}

/** Find the stored connection for a Pluggy Item id, across owners. */
export async function findConnectionByItemId(itemId: string): Promise<PluggyConnectionRecord | null> {
  let exclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const result = await docClient.send(
      new ScanCommand({
        TableName: TABLE_NAME,
        FilterExpression: "SK = :sk",
        ExpressionAttributeValues: { ":sk": connectionSK(itemId) },
        ExclusiveStartKey: exclusiveStartKey,
      }),
    );
    const found = (result.Items as PluggyConnectionRecord[] | undefined)?.[0];
    if (found) return found;
    exclusiveStartKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (exclusiveStartKey);
  return null;
}

/** Owners that have at least one stored Pluggy Item. */
export async function listOwnersWithConnections(): Promise<ConnectionOwner[]> {
  const seen = new Set<string>();
  const owners: ConnectionOwner[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await docClient.send(
      new ScanCommand({
        TableName: TABLE_NAME,
        ProjectionExpression: "PK",
        FilterExpression: "begins_with(SK, :prefix)",
        ExpressionAttributeValues: { ":prefix": "PLUGGY#" },
        ExclusiveStartKey: exclusiveStartKey,
      }),
    );

    for (const item of result.Items ?? []) {
      const pk = typeof item.PK === "string" ? item.PK : "";
      if (!pk || seen.has(pk)) continue;
      seen.add(pk);
      if (pk.startsWith("USER#")) owners.push({ userId: pk.slice("USER#".length) });
      else if (pk.startsWith("FAMILY#")) owners.push({ userId: "", familyId: pk.slice("FAMILY#".length) });
    }

    exclusiveStartKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (exclusiveStartKey);

  return owners;
}

/**
 * An Item may be stored for this user when Pluggy recorded the same clientUserId,
 * or when the Item has no clientUserId yet (Passport items authorized outside Connect).
 */
export function itemBelongsToUser(item: PluggyItem, userId: string): boolean {
  if (!item.clientUserId) return true;
  return item.clientUserId === userId;
}
