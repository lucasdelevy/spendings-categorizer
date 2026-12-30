import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2, ScheduledEvent } from "aws-lambda";
import { getCorsHeaders } from "../middleware/cors.js";
import { verifyJWT, extractBearerToken } from "../middleware/auth.js";
import { getSession } from "../services/sessionService.js";
import { getUser } from "../services/userService.js";
import { requireFamilyManager } from "../services/familyAuth.js";
import { listMembers } from "../services/familyService.js";
import { listOwnersWithConnections } from "../services/pluggyConnectionService.js";
import {
  createConnectToken,
  deleteItem,
  getItem,
  PluggyApiError,
} from "../services/pluggyService.js";
import {
  connectionFromItem,
  deleteConnection,
  getConnection,
  itemBelongsToUser,
  listConnections,
  saveConnection,
  toPublicConnection,
} from "../services/pluggyConnectionService.js";
import { getDefaultSyncMonths, syncPluggyOwner } from "../services/pluggySyncService.js";
import type { JWTPayload } from "../types.js";

function respond(statusCode: number, body: unknown, origin?: string): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: getCorsHeaders(origin),
    body: JSON.stringify(body),
  };
}

async function authenticate(event: APIGatewayProxyEventV2): Promise<JWTPayload | null> {
  const token = extractBearerToken(event.headers?.authorization);
  if (!token) return null;
  const payload = await verifyJWT(token);
  if (!payload) return null;
  const session = await getSession(payload.userId, payload.sessionId);
  if (!session) return null;
  return payload;
}

function pluggyFailure(err: unknown, origin?: string): APIGatewayProxyResultV2 {
  if (err instanceof PluggyApiError) {
    return respond(502, { error: "Pluggy request failed", code: err.codeDescription ?? null }, origin);
  }
  const message = err instanceof Error ? err.message : "Pluggy request failed";
  if (message === "Pluggy credentials are not configured") {
    return respond(503, { error: message }, origin);
  }
  console.error("Pluggy handler error:", message);
  return respond(502, { error: "Pluggy request failed" }, origin);
}

async function resolveSyncUserId(owner: { userId: string; familyId?: string }): Promise<string | null> {
  if (owner.userId) return owner.userId;
  if (!owner.familyId) return null;

  const members = await listMembers(owner.familyId);
  const ownerMember =
    members.find((m) => m.role === "owner" && m.status === "active") ??
    members.find((m) => m.status === "active");
  if (!ownerMember) return null;
  return ownerMember.SK.startsWith("MEMBER#") ? ownerMember.SK.slice("MEMBER#".length) : null;
}

async function handleScheduled(): Promise<void> {
  const owners = await listOwnersWithConnections();
  if (owners.length === 0) {
    console.log("No Pluggy connections stored; skipping scheduled import");
    return;
  }

  const months = getDefaultSyncMonths();
  for (const owner of owners) {
    try {
      const syncUserId = await resolveSyncUserId(owner);
      if (!syncUserId) {
        console.warn(`Skipping Pluggy owner ${owner.familyId ?? owner.userId}: no resolvable user`);
        continue;
      }
      const userRecord = await getUser(syncUserId);
      if (!userRecord) {
        console.error(`User ${syncUserId} not found`);
        continue;
      }

      const result = await syncPluggyOwner({
        userId: syncUserId,
        familyId: owner.familyId ?? userRecord.familyId,
        uploadedBy: {
          userId: syncUserId,
          name: userRecord.name,
          picture: userRecord.picture,
        },
        yearMonths: months,
        manualUpdate: false,
        notifyLimits: true,
      });
      console.log(
        `Pluggy import owner=${owner.familyId ? `FAMILY#${owner.familyId}` : `USER#${syncUserId}`} imported=${result.imported} duplicates=${result.duplicates}`,
      );
    } catch (err) {
      console.error(
        `Scheduled Pluggy import failed for ${owner.familyId ?? owner.userId}:`,
        err instanceof Error ? err.message : "error",
      );
    }
  }
}

export async function handler(
  event: APIGatewayProxyEventV2 | ScheduledEvent,
): Promise<APIGatewayProxyResultV2 | void> {
  if ("source" in event && event.source === "aws.events") {
    return handleScheduled();
  }

  const apiEvent = event as APIGatewayProxyEventV2;
  const origin = apiEvent.headers?.origin;

  if (apiEvent.requestContext?.http?.method === "OPTIONS") {
    return respond(204, "", origin);
  }

  const user = await authenticate(apiEvent);
  if (!user) return respond(401, { error: "Unauthorized" }, origin);

  const method = apiEvent.requestContext.http.method;
  const path = apiEvent.requestContext.http.path;

  if (method !== "GET") {
    const gate = await requireFamilyManager(user.userId);
    if (!gate.ok) return respond(gate.status, { error: gate.error }, origin);
  }

  const userRecord = await getUser(user.userId);
  if (!userRecord) return respond(500, { error: "User record not found" }, origin);
  const familyId = userRecord.familyId;

  try {
    if (method === "POST" && path === "/pluggy/connect-token") {
      const body = JSON.parse(apiEvent.body || "{}") as { itemId?: string };
      if (body.itemId) {
        const stored = await getConnection(user.userId, familyId, body.itemId);
        if (!stored) return respond(404, { error: "Connection not found" }, origin);
      }
      const accessToken = await createConnectToken({
        clientUserId: user.userId,
        itemId: body.itemId,
      });
      return respond(200, { accessToken }, origin);
    }

    if (method === "GET" && path === "/pluggy/items") {
      const connections = await listConnections(user.userId, familyId);
      return respond(200, { connections: connections.map(toPublicConnection) }, origin);
    }

    if (method === "POST" && path === "/pluggy/items") {
      const body = JSON.parse(apiEvent.body || "{}") as { itemId?: string };
      const itemId = typeof body.itemId === "string" ? body.itemId.trim() : "";
      if (!itemId) return respond(400, { error: "itemId is required" }, origin);

      const item = await getItem(itemId);
      if (!itemBelongsToUser(item, user.userId)) {
        return respond(403, { error: "Connection belongs to another user" }, origin);
      }

      const existing = await getConnection(user.userId, familyId, item.id);
      const record = connectionFromItem(item, { userId: user.userId, familyId }, existing);
      await saveConnection(record);
      return respond(200, { connection: toPublicConnection(record) }, origin);
    }

    if (method === "POST" && path === "/pluggy/sync") {
      const body = JSON.parse(apiEvent.body || "{}") as {
        yearMonth?: string;
        manualUpdate?: boolean;
      };
      const months =
        typeof body.yearMonth === "string" && /^\d{6}$/.test(body.yearMonth)
          ? [body.yearMonth]
          : getDefaultSyncMonths();
      const result = await syncPluggyOwner({
        userId: user.userId,
        familyId,
        uploadedBy: {
          userId: user.userId,
          name: userRecord.name,
          picture: userRecord.picture,
        },
        yearMonths: months,
        manualUpdate: body.manualUpdate === true,
        notifyLimits: true,
      });
      return respond(200, { months, result }, origin);
    }

    if (method === "DELETE" && path.startsWith("/pluggy/items/")) {
      const itemId = decodeURIComponent(path.slice("/pluggy/items/".length));
      if (!itemId) return respond(400, { error: "Missing item id" }, origin);
      const stored = await getConnection(user.userId, familyId, itemId);
      if (!stored) return respond(404, { error: "Connection not found" }, origin);
      try {
        await deleteItem(itemId);
      } catch (err) {
        if (!(err instanceof PluggyApiError && err.status === 404)) throw err;
      }
      await deleteConnection(user.userId, familyId, itemId);
      return respond(200, { message: "Deleted" }, origin);
    }
  } catch (err) {
    return pluggyFailure(err, origin);
  }

  return respond(404, { error: "Not found" }, origin);
}
