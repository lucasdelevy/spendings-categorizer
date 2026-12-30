# Task 01 — Pluggy client and transaction mapping

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Pending  
**Depends on:** none

## Description

Add a server-side Pluggy client and a pure mapper from a Pluggy transaction plus its account type into the existing `TransactionItem` shape. No HTTP routes yet.

The client authenticates with `PLUGGY_CLIENT_ID` and `PLUGGY_CLIENT_SECRET` via `POST /auth`, caches the API key in memory, and sends `X-API-KEY` on later calls. It must be able to create a Connect Token, retrieve an Item, list accounts for an Item, and page `GET /v2/transactions` until `next` is null. Errors must not include the client secret or the API key.

Mapping follows the Pierre rules already used for statement math:

- Credit-card (`CREDIT`) amounts are negated so a charge is negative.
- Bank amounts use Pluggy’s signed value; a positive `DEBIT` is stored as negative.
- Refunds (`estorno`) stay positive.
- Date is the `YYYY-MM-DD` prefix, same as the Pierre mapper.
- Installment text comes from `creditCardMetadata`.
- `origin` is `openfinance`.
- `externalId` is `providerId` when present, otherwise the Pluggy transaction id.

## Acceptance criteria

- [ ] `pluggyService` reads credentials from the environment and never logs them.
- [ ] Transaction list follows the cursor `next` query string.
- [ ] Unit tests cover card sign, bank debit sign, refunds, installments, and `providerId` preference.
- [ ] Backend typecheck and unit tests pass.

## Reference

- Pluggy: Authentication, Accounts, Transactions, credit-card statement cycle
- `backend/src/services/pierreService.ts` (`mapPierreTransaction`)
