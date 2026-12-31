import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from "aws-lambda";
import { OAuth2Client } from "google-auth-library";
import { getCorsHeaders } from "../middleware/cors.js";
import { createJWT } from "../middleware/auth.js";
import { requireRequestAuth, requireSessionAuth } from "../middleware/requestAuth.js";
import {
  upsertUser,
  getUser,
  setFamilyId,
  resolveUserId,
} from "../services/userService.js";
import { createSession, deleteSession } from "../services/sessionService.js";
import {
  createPat,
  listPats,
  normalizePatName,
  parseExpiresInDays,
  revokePat,
  toPublicPat,
} from "../services/patService.js";
import { lookupFamilyByEmail, activateMember } from "../services/familyService.js";
import { getFamilyRole } from "../services/familyAuth.js";
import { verifyAppleIdentityToken } from "../services/appleAuth.js";
import { deleteAccount } from "../services/accountDeletion.js";
import { REVIEW_USER_ID, ensureReviewAccount, isReviewLogin } from "../services/reviewAccount.js";
import type { UserRecord } from "../types.js";

/** Web + iOS OAuth client IDs (comma-separated GOOGLE_CLIENT_ID also supported). */
function googleAudiences(): string[] {
  const raw = [process.env.GOOGLE_CLIENT_ID ?? "", process.env.GOOGLE_IOS_CLIENT_ID ?? ""];
  const ids = raw
    .flatMap((value) => value.split(","))
    .map((id) => id.trim())
    .filter(Boolean);
  return [...new Set(ids)];
}

const GOOGLE_AUDIENCES = googleAudiences();
const googleClient = new OAuth2Client();

function respond(statusCode: number, body: unknown, origin?: string): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: getCorsHeaders(origin),
    body: JSON.stringify(body),
  };
}

async function publicUser(userId: string, user: UserRecord) {
  return {
    email: user.email,
    name: user.name,
    picture: user.picture,
    familyId: user.familyId || null,
    familyRole: await getFamilyRole(userId, user.familyId),
  };
}

async function issueSession(userId: string, user: UserRecord, origin?: string) {
  const session = await createSession(userId);
  const sessionId = session.SK.replace("SESS#", "");
  const jwt = await createJWT({ userId, sessionId });
  return respond(200, { token: jwt, user: await publicUser(userId, user) }, origin);
}

async function linkFamilyIfNeeded(
  userId: string,
  user: UserRecord,
  email: string,
  name: string,
  picture: string,
): Promise<UserRecord> {
  if (user.familyId || !email) return user;
  const familyId = await lookupFamilyByEmail(email);
  if (!familyId) return user;
  await activateMember(familyId, email, { userId, name, picture });
  await setFamilyId(userId, familyId);
  return { ...user, familyId };
}

async function handleGoogleLogin(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;
  const body = JSON.parse(event.body || "{}");
  const { idToken } = body;

  if (!idToken) {
    return respond(400, { error: "idToken is required" }, origin);
  }

  if (GOOGLE_AUDIENCES.length === 0) {
    console.error("Google OAuth not configured: set GOOGLE_CLIENT_ID and/or GOOGLE_IOS_CLIENT_ID");
    return respond(500, { error: "Authentication not configured" }, origin);
  }

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: GOOGLE_AUDIENCES,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub) {
      return respond(401, { error: "Invalid token" }, origin);
    }

    const email = payload.email || "";
    const name = payload.name || "";
    const picture = payload.picture || "";
    const userId = await resolveUserId(payload.sub, email);
    let user = await upsertUser({
      userId,
      email,
      name,
      picture,
      googleId: payload.sub,
    });
    user = await linkFamilyIfNeeded(userId, user, email, name, picture);
    return issueSession(userId, user, origin);
  } catch (err) {
    console.error("Google auth error:", err);
    return respond(401, { error: "Authentication failed" }, origin);
  }
}

async function handleAppleLogin(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;
  const body = JSON.parse(event.body || "{}");
  const identityToken = body.identityToken || body.identity_token;
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";

  if (!identityToken) {
    return respond(400, { error: "identityToken is required" }, origin);
  }

  try {
    const profile = await verifyAppleIdentityToken(identityToken);
    const email = profile.email || "";
    const userId = await resolveUserId(profile.sub, email || undefined);
    const existing = await getUser(userId);
    const name = fullName || existing?.name || (email ? email.split("@")[0] : "") || "Aletheia user";
    const picture = existing?.picture || "";
    let user = await upsertUser({
      userId,
      email: email || existing?.email || "",
      name,
      picture,
      appleId: profile.sub,
    });
    user = await linkFamilyIfNeeded(userId, user, user.email, user.name, user.picture);
    return issueSession(userId, user, origin);
  } catch (err) {
    console.error("Apple auth error:", err);
    return respond(401, { error: "Authentication failed" }, origin);
  }
}

async function handleEmailLogin(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;
  const body = JSON.parse(event.body || "{}");
  const email = typeof body.email === "string" ? body.email : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email.trim() || !password) {
    return respond(400, { error: "email and password are required" }, origin);
  }

  if (!isReviewLogin(email, password)) {
    return respond(401, { error: "Invalid email or password" }, origin);
  }

  try {
    await ensureReviewAccount();
    const user = await getUser(REVIEW_USER_ID);
    if (!user) return respond(500, { error: "Review account missing" }, origin);
    return issueSession(REVIEW_USER_ID, user, origin);
  } catch (err) {
    console.error("Email auth error:", err);
    return respond(500, { error: "Authentication failed" }, origin);
  }
}

async function handleGetMe(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;
  const auth = await requireRequestAuth(event);
  if (!auth.ok) return respond(auth.status, { error: auth.error }, origin);

  const user = await getUser(auth.user.userId);
  if (!user) return respond(404, { error: "User not found" }, origin);

  if (user.email) {
    const canonicalId = await resolveUserId(auth.user.userId, user.email);
    if (canonicalId !== auth.user.userId) {
      return respond(401, { error: "Session expired" }, origin);
    }
  }

  return respond(200, { user: await publicUser(auth.user.userId, user) }, origin);
}

async function handleLogout(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;
  const auth = await requireSessionAuth(event);
  if (!auth.ok) return respond(auth.status, { error: auth.error }, origin);
  if (!auth.user.sessionId) return respond(401, { error: "Unauthorized" }, origin);

  await deleteSession(auth.user.userId, auth.user.sessionId);
  return respond(200, { message: "Logged out" }, origin);
}

async function handleDeleteMe(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;
  const auth = await requireSessionAuth(event);
  if (!auth.ok) return respond(auth.status, { error: auth.error }, origin);

  await deleteAccount(auth.user.userId);
  return {
    statusCode: 204,
    headers: getCorsHeaders(origin),
  };
}

async function handleListTokens(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;
  const auth = await requireSessionAuth(event);
  if (!auth.ok) return respond(auth.status, { error: auth.error }, origin);

  const tokens = await listPats(auth.user.userId);
  return respond(200, { tokens: tokens.map(toPublicPat) }, origin);
}

async function handleCreateToken(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;
  const auth = await requireSessionAuth(event);
  if (!auth.ok) return respond(auth.status, { error: auth.error }, origin);

  const body = JSON.parse(event.body || "{}") as {
    name?: unknown;
    scopes?: unknown;
    expiresInDays?: unknown;
  };
  const name = normalizePatName(body.name);
  if (!name) return respond(400, { error: "name is required" }, origin);

  const expiresInDays = parseExpiresInDays(body.expiresInDays);
  if (expiresInDays === null) {
    return respond(400, { error: "expiresInDays must be an integer from 1 to 365" }, origin);
  }

  try {
    const created = await createPat({
      userId: auth.user.userId,
      name,
      scopes: body.scopes,
      expiresInDays,
    });
    return respond(201, { token: created.secret, accessToken: toPublicPat(created.record) }, origin);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create token";
    if (message === "Token limit reached") {
      return respond(409, { error: message }, origin);
    }
    console.error("Create PAT failed", err);
    return respond(500, { error: "Failed to create token" }, origin);
  }
}

async function handleRevokeToken(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;
  const auth = await requireSessionAuth(event);
  if (!auth.ok) return respond(auth.status, { error: auth.error }, origin);

  const tokenId = event.pathParameters?.id
    ?? event.requestContext.http.path.slice("/auth/tokens/".length);
  if (!tokenId) return respond(400, { error: "Missing token id" }, origin);

  const revoked = await revokePat(auth.user.userId, decodeURIComponent(tokenId));
  if (!revoked) return respond(404, { error: "Token not found" }, origin);
  return respond(200, { message: "Revoked" }, origin);
}

export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;

  if (event.requestContext.http.method === "OPTIONS") {
    return respond(204, "", origin);
  }

  const path = event.requestContext.http.path;
  const method = event.requestContext.http.method;

  if (method === "POST" && path === "/auth/google") return handleGoogleLogin(event);
  if (method === "POST" && path === "/auth/apple") return handleAppleLogin(event);
  if (method === "POST" && path === "/auth/email") return handleEmailLogin(event);
  if (method === "GET" && path === "/auth/me") return handleGetMe(event);
  if (method === "POST" && path === "/auth/logout") return handleLogout(event);
  if (method === "DELETE" && path === "/auth/me") return handleDeleteMe(event);
  if (method === "GET" && path === "/auth/tokens") return handleListTokens(event);
  if (method === "POST" && path === "/auth/tokens") return handleCreateToken(event);
  if (method === "DELETE" && path.startsWith("/auth/tokens/")) return handleRevokeToken(event);

  return respond(404, { error: "Not found" }, origin);
}
