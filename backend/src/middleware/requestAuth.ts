import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { extractBearerToken, verifyJWT } from "./auth.js";
import { authorizePatRoute } from "./patAllowlist.js";
import { getSession } from "../services/sessionService.js";
import { authenticatePat, isPatSecret } from "../services/patService.js";
import type { AuthUser } from "../types.js";

export type AuthFailure = { ok: false; status: 401 | 403; error: string };
export type AuthSuccess = { ok: true; user: AuthUser };

function bearerFromEvent(event: APIGatewayProxyEventV2): string | null {
  const headers = event.headers ?? {};
  const header = headers.authorization ?? headers.Authorization;
  return extractBearerToken(header);
}

export async function resolveAuthUser(event: APIGatewayProxyEventV2): Promise<AuthUser | null> {
  const token = bearerFromEvent(event);
  if (!token) return null;

  if (isPatSecret(token)) {
    const pat = await authenticatePat(token);
    if (!pat) return null;
    return {
      userId: pat.userId,
      kind: "pat",
      tokenId: pat.tokenId,
      scopes: pat.scopes,
    };
  }

  const payload = await verifyJWT(token);
  if (!payload) return null;
  const session = await getSession(payload.userId, payload.sessionId);
  if (!session) return null;
  return {
    userId: payload.userId,
    kind: "session",
    sessionId: payload.sessionId,
    scopes: ["read", "categorize"],
  };
}

export async function requireRequestAuth(event: APIGatewayProxyEventV2): Promise<AuthSuccess | AuthFailure> {
  const user = await resolveAuthUser(event);
  if (!user) return { ok: false, status: 401, error: "Unauthorized" };

  if (user.kind === "pat") {
    const method = event.requestContext.http.method;
    const path = event.requestContext.http.path;
    const gate = authorizePatRoute(user.scopes, method, path);
    if (!gate.ok) return gate;
  }

  return { ok: true, user };
}

export async function requireSessionAuth(event: APIGatewayProxyEventV2): Promise<AuthSuccess | AuthFailure> {
  const user = await resolveAuthUser(event);
  if (!user) return { ok: false, status: 401, error: "Unauthorized" };
  if (user.kind !== "session") {
    return { ok: false, status: 403, error: "This route requires a signed-in session" };
  }
  return { ok: true, user };
}

export function isPatCaller(user: AuthUser): boolean {
  return user.kind === "pat";
}
