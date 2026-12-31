import { PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import { docClient, TABLE_NAME } from "./dynamoClient.js";

export interface PluggySkipRecord {
  PK: string;
  SK: string;
  pluggyAccountId: string;
  pluggyItemId?: string;
  deletedAccountId: string;
  createdAt: string;
}

function ownerPK(userId: string, familyId?: string): string {
  return familyId ? `FAMILY#${familyId}` : `USER#${userId}`;
}

export function pluggySkipSK(pluggyAccountId: string): string {
  return `PLUGGYSKIP#${pluggyAccountId}`;
}

export function shouldSkipPluggyAccount(
  pluggyAccountId: string,
  ignoredIds: Set<string>,
): boolean {
  return ignoredIds.has(pluggyAccountId);
}

export async function ignorePluggyAccount(input: {
  userId: string;
  familyId?: string;
  pluggyAccountId: string;
  pluggyItemId?: string;
  deletedAccountId: string;
}): Promise<void> {
  const record: PluggySkipRecord = {
    PK: ownerPK(input.userId, input.familyId),
    SK: pluggySkipSK(input.pluggyAccountId),
    pluggyAccountId: input.pluggyAccountId,
    deletedAccountId: input.deletedAccountId,
    createdAt: new Date().toISOString(),
  };
  if (input.pluggyItemId) record.pluggyItemId = input.pluggyItemId;

  await docClient.send(new PutCommand({ TableName: TABLE_NAME, Item: record }));
}

export async function listIgnoredPluggyAccountIds(
  userId: string,
  familyId?: string,
): Promise<Set<string>> {
  const result = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
      ExpressionAttributeValues: {
        ":pk": ownerPK(userId, familyId),
        ":prefix": "PLUGGYSKIP#",
      },
    }),
  );

  const ids = new Set<string>();
  for (const item of (result.Items as PluggySkipRecord[] | undefined) ?? []) {
    if (item.pluggyAccountId) ids.add(item.pluggyAccountId);
  }
  return ids;
}
