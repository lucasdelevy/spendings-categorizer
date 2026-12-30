# Task 03 — Sync accounts and transactions into statements

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Pending  
**Depends on:** [02-connection-storage-and-connect-routes.md](./02-connection-storage-and-connect-routes.md)

## Description

`POST /pluggy/sync` imports collected Pluggy data into the statements the dashboard already reads.

For each stored Item (or Items discovered with `GET /v2/items` when that call succeeds):

1. Refresh Item status. `LOGIN_ERROR` marks the connection for reconnect and skips import.
2. List Pluggy accounts. Match a local account by `pluggyAccountId`, then by type and name. Create a local account when nothing matches. Store `pluggyAccountId` and `pluggyItemId` on the local account. For a card, set `closingDay` from `creditData.balanceCloseDate` when present and the card has no closing day yet.
3. Page transactions for the sync window (requested month, or previous + current + next month).
4. Map, bucket by billing month with the local card closing day, drop ignored descriptions, categorize, rename, and dedup with the same two passes Pierre uses.
5. Save new bank and card rows as `Pluggy Sync (...)` statement records.

When the user asks for a manual update and the Item is not a MeuPluggy proxy, `PATCH /items/{id}` may be attempted. A `409` frequency limit is ignored and the import still reads whatever Pluggy already has. Proxy Items are never patched.

Limit alerts run after a successful manual sync, same as Pierre.

## Acceptance criteria

- [ ] Sync requires auth and a configured Pluggy connection (stored or listed).
- [ ] Unmatched Pluggy bank and card accounts become local accounts.
- [ ] Imported rows carry `accountId`, `billingMonth`, `origin: "openfinance"`, and `externalId`.
- [ ] A second sync of the same window imports zero duplicates.
- [ ] Manage Months treats `Pluggy Sync` file names as Open Finance, and still treats `Pierre Sync` that way.
- [ ] Unit tests cover account matching and the no-patch rule for MeuPluggy.

## Reference

- `backend/src/handlers/pierre.ts` sync, dedup, and save path
- `backend/src/services/accountService.ts` `computeBillingMonth`
