# Task 02 — Connection storage and connect routes

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Pending  
**Depends on:** [01-pluggy-client-and-transaction-mapping.md](./01-pluggy-client-and-transaction-mapping.md)

## Description

Persist Pluggy Items and expose the routes the apps need to start Connect.

Store one record per Item under the account owner key:

- PK `USER#<userId>` or `FAMILY#<familyId>`
- SK `PLUGGY#<itemId>`
- itemId, connector id/name, status, executionStatus, clientUserId, needsReconnect, timestamps

Routes, JWT required, mutations limited to a family manager or a solo user:

- `POST /pluggy/connect-token` — optional `itemId` for an update token owned by this user
- `POST /pluggy/items` — body `{ itemId }`; backend retrieves the Item and saves it when it belongs to this user
- `GET /pluggy/items` — list stored connections (no secrets)
- `DELETE /pluggy/items/{id}` — delete the Item at Pluggy and remove the local record

Infra source adds `spendings-categorizer-pluggy` with `PLUGGY_CLIENT_ID` and `PLUGGY_CLIENT_SECRET`, the routes above, and the deploy workflow passes those env vars into CDK. Do not deploy.

## Acceptance criteria

- [ ] Connect Token request sets `options.clientUserId` and `options.avoidDuplicates`.
- [ ] Update token sends `itemId` only for an Item stored for this owner.
- [ ] Register rejects an Item whose `clientUserId` is set and does not match.
- [ ] List response contains no API key or client secret.
- [ ] CDK defines the Pluggy function, env vars, and routes. Pierre routes remain.
- [ ] Backend build succeeds.

## Reference

- `backend/src/handlers/accounts.ts` auth pattern
- `infra/lib/stack.ts`
- Pluggy Connect Token options
