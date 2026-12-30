import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_SECONDS = 5 * 60;

/** Public HTTPS webhook URL from env, or undefined when unset or not acceptable to Pluggy. */
export function publicWebhookUrl(raw = process.env.PLUGGY_WEBHOOK_URL): string | undefined {
  const value = raw?.trim() ?? "";
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return undefined;
    if (url.port && url.port !== "443") return undefined;
    if (url.username || url.password) return undefined;
    if (!url.hostname.includes(".") || url.hostname === "localhost") return undefined;
    if (value.length > 2048) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function verifyPluggySignature(
  rawBody: Buffer,
  header: string | undefined,
  secrets: string[],
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const parts = new Map(
    String(header ?? "")
      .split(",")
      .map((part) => {
        const i = part.indexOf("=");
        return [part.slice(0, i).trim(), part.slice(i + 1).trim()] as const;
      }),
  );

  const t = parts.get("t");
  const received = parts.get("v1");
  if (!t || !received || !/^[0-9]{1,12}$/.test(t) || !/^[0-9a-f]{64}$/.test(received)) return false;
  if (Math.abs(nowSeconds - Number(t)) > TOLERANCE_SECONDS) return false;

  const receivedBytes = Buffer.from(received, "utf8");
  return secrets.some((secret) => {
    const expected = createHmac("sha256", secret).update(`${t}.`).update(rawBody).digest("hex");
    const expectedBytes = Buffer.from(expected, "utf8");
    return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
  });
}

export function webhookSecrets(): string[] {
  return [process.env.PLUGGY_WEBHOOK_SECRET, process.env.PLUGGY_WEBHOOK_SECRET_PREVIOUS].filter(
    (value): value is string => !!value,
  );
}

const IMPORT_EVENTS = new Set([
  "item/created",
  "item/updated",
  "item/error",
  "item/login_succeeded",
  "item/waiting_user_input",
  "item/waiting_user_action",
  "transactions/created",
  "transactions/updated",
]);

export function webhookAction(event: string | undefined): "import" | "delete" | "ignore" {
  if (event === "item/deleted") return "delete";
  if (event && IMPORT_EVENTS.has(event)) return "import";
  return "ignore";
}
