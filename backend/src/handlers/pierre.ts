import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2, ScheduledEvent } from "aws-lambda";
import { getCorsHeaders } from "../middleware/cors.js";
import { requireRequestAuth } from "../middleware/requestAuth.js";
import { requireFamilyManager } from "../services/familyAuth.js";
import { evaluateAndNotifyPaymentReminders } from "../services/reminderAlertService.js";

function respond(statusCode: number, body: unknown, origin?: string): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: getCorsHeaders(origin),
    body: JSON.stringify(body),
  };
}

/** Pierre transaction fetch is off. The 5-minute rule still evaluates payment reminders. */
async function handleScheduled(): Promise<void> {
  try {
    const reminders = await evaluateAndNotifyPaymentReminders();
    if (reminders.sent > 0 || reminders.due > 0) {
      console.log(`Payment reminders due=${reminders.due} sent=${reminders.sent}`);
    }
  } catch (err) {
    console.error("Payment reminder evaluation failed:", err);
  }
}

async function handleDisabledSync(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
  const origin = event.headers?.origin;

  const auth = await requireRequestAuth(event);
  if (!auth.ok) return respond(auth.status, { error: auth.error }, origin);
  const user = auth.user;

  const gate = await requireFamilyManager(user.userId);
  if (!gate.ok) return respond(gate.status, { error: gate.error }, origin);

  return respond(
    410,
    { error: "Pierre sync is disabled. Connect a bank through Pluggy." },
    origin,
  );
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

  return handleDisabledSync(apiEvent);
}
