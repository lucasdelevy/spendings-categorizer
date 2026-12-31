# Task 09 — Pluggy webhook import

**Epic:** [Aletheia-0005](./Aletheia-0005.md)  
**Status:** Done  
**Depends on:** [08-retire-pierre-sync.md](./08-retire-pierre-sync.md)

## Description

Add a Pluggy webhook so a stored Item can be imported when Pluggy reports an update, without waiting for the 5-minute poll.

- `POST /pluggy/webhook` accepts Pluggy deliveries and does not require a user JWT.
- When `PLUGGY_WEBHOOK_SECRET` is set, reject a missing or invalid `X-Pluggy-Signature`.
- Ignore a payload whose `clientId` is not this application.
- On item and transaction events, look up the stored connection by `itemId` and import that owner. `item/deleted` removes the local connection and leaves statements.
- Connect Token includes `webhookUrl` only when `PLUGGY_WEBHOOK_URL` is a public HTTPS URL.
- The 5-minute poll was kept as a fallback. Later CDK set that Pluggy rule to `enabled: false`.

## Current source

`POST /pluggy/webhook` is in the handler and in `infra/lib/stack.ts`. Connect Token sends `webhookUrl` only when `PLUGGY_WEBHOOK_URL` is a public HTTPS URL. Signature check runs only when a webhook secret is set. The Pluggy EventBridge rule is disabled.

## Acceptance criteria

- [x] Webhook route is in source and infra route lists.
- [x] A signed payload is accepted and an invalid signature is rejected when the secret is configured.
- [x] Unknown Items are acknowledged without importing.
- [x] The poll schedule is still present.
- [x] No AWS deploy is performed as part of this task.

## Reference

- https://docs.pluggy.ai/en/docs/developer-tools/webhook-security
- `backend/src/handlers/pluggy.ts`
