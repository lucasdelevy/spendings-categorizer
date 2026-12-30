import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { publicWebhookUrl, verifyPluggySignature, webhookAction } from "./pluggyWebhook.js";

const SECRET = "whsec_" + "ab".repeat(32);

function sign(body: string, t: number, secret = SECRET): string {
  const v1 = createHmac("sha256", secret).update(`${t}.`).update(body).digest("hex");
  return `t=${t},v1=${v1}`;
}

describe("verifyPluggySignature", () => {
  const body = Buffer.from('{"event":"item/updated"}', "utf8");
  const now = 1_800_000_000;

  it("accepts a fresh matching signature", () => {
    expect(verifyPluggySignature(body, sign(body.toString("utf8"), now), [SECRET], now)).toBe(true);
  });

  it("rejects a changed body", () => {
    const header = sign(body.toString("utf8"), now);
    expect(verifyPluggySignature(Buffer.from('{"event":"item/error"}'), header, [SECRET], now)).toBe(false);
  });

  it("rejects a signature older than five minutes", () => {
    expect(verifyPluggySignature(body, sign(body.toString("utf8"), now - 301), [SECRET], now)).toBe(false);
  });
});

describe("publicWebhookUrl", () => {
  it("accepts a public https url", () => {
    expect(publicWebhookUrl("https://example.com/pluggy/webhook")).toBe("https://example.com/pluggy/webhook");
  });

  it("rejects localhost and http", () => {
    expect(publicWebhookUrl("https://localhost/pluggy/webhook")).toBeUndefined();
    expect(publicWebhookUrl("http://example.com/pluggy/webhook")).toBeUndefined();
  });
});

describe("webhookAction", () => {
  it("imports transaction updates and deletes removed items", () => {
    expect(webhookAction("transactions/created")).toBe("import");
    expect(webhookAction("item/deleted")).toBe("delete");
    expect(webhookAction("connector/status_updated")).toBe("ignore");
  });
});
