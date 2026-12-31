# Aletheia-0005 — Migrate Open Finance from Pierre to Pluggy

**Status:** Done  
**Priority:** High  
**Depends on:** [Aletheia-0001](../Aletheia-0001/Aletheia-0001.md) (accounts, statements, iOS API client)

## Summary

Pluggy is the Open Finance importer. The application credentials stay on the server (`PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`). Import runs on `spendings-categorizer-pluggy` through `POST /pluggy/sync` and `POST /pluggy/webhook`. After an import, that Lambda also evaluates category limit alerts.

Pierre no longer fetches transactions. `POST /pierre/sync` returns 410. The Pierre EventBridge rule still runs every 5 minutes and only evaluates payment reminders.

The Pluggy EventBridge rule exists in CDK (`rate(5 minutes)`) with `enabled: false`.

Web and iOS Accounts no longer mount Connect, Sync now, or Disconnect. Accounts lists, renames, and deletes. The reconnect banner lists connection names and does not open the Connect widget. iOS dashboard pull-to-refresh still posts `/pluggy/sync`. Web has no Sync button. Connect Token, register, list, delete, and sync routes remain on the Pluggy Lambda.

Historical `Pierre Sync` statements stay visible under Open Finance.

## Scope (as implemented)

- Backend Pluggy client: `POST /auth`, Connect Token, Item, accounts, and cursor-paged transactions.
- Persist each connection (Item id, connector, status) under the same owner key used for accounts (`USER#` or `FAMILY#`).
- Map Pluggy accounts onto local bank/card accounts, creating a local account when none matches, and keep the card closing-day billing month.
- Import new transactions into existing statement records with the current category, ignore, rename, and dedup rules. Origin stays `openfinance`. Prefer Pluggy `providerId` as `externalId` when the connector returns one, otherwise the Pluggy transaction id.
- Pluggy Lambda, env vars, routes, webhook, and a 5-minute schedule in CDK. That schedule is currently disabled.
- Pierre fetch retired: `POST /pierre/sync` returns 410; the Pierre schedule keeps payment reminders.
- Feature log for the Pluggy path (Phase 23) and the later Accounts rename/delete cleanup (Phase 24).

## Out of scope

- Pluggy payments, investments, identity, loans, and enrichment categories. Aletheia keeps its own category rules.
- Asking the bank for a fresh collection on a schedule tick. Pluggy owns Item updates (Passport refreshes about every 24 hours; proxy Items cannot be updated with `PATCH`). Manual sync re-reads collected transactions. `PATCH /items/{id}` is used only when the Item is a normal updatable connection and the user asked for a sync.
- Android.
- Remounting Connect on Accounts. That UI was removed in Phase 24.

## Current Open Finance behavior

| Area | Behavior today |
|------|----------------|
| Credentials | Pluggy client id and secret on the Pluggy Lambda. Clients never see them. |
| Fetch | Pluggy import via `POST /pluggy/sync` or `POST /pluggy/webhook`. `POST /pierre/sync` returns 410. |
| Schedule | Pierre EventBridge every 5 minutes evaluates payment reminders only. Pluggy EventBridge every 5 minutes exists with `enabled: false`. |
| Manual sync | `POST /pluggy/sync`, family owner/admin (or a solo user). iOS dashboard pull-to-refresh calls this. Web has no Sync button. |
| Mapping | Pluggy amounts become Aletheia signed amounts (card charges negative). Refunds stay positive. Date kept as `YYYY-MM-DD`. |
| Bucketing | Match a local account by `pluggyAccountId`, then type and name. Card `closingDay` sets `billingMonth`. |
| Dedup | Skip an `externalId` already stored for `origin: "openfinance"`, then fingerprint-match against existing rows (CSV overlap). |
| Save | Append a new `STMT#<YYYYMM>#bank\|card#<ts>` record named `Pluggy Sync (...)`. |
| UI | Web and iOS Accounts: list, rename, delete. Connect widgets are unmounted. Reconnect banner lists names and does not open Connect. |
| Skip | Deleting a Pluggy-linked account writes `PLUGGYSKIP#<pluggyAccountId>` so the next sync does not recreate it. |
| Failure | Item `LOGIN_ERROR` marks the connection as needing reconnect. The banner shows the name. |

## Pluggy approach

Read from the Pluggy docs before implementation: application auth, Connect Tokens, Items, accounts, transactions, credit-card sign and statement-cycle ids, Item lifecycle, and Pluggy Passport / MeuPluggy.

1. **Server credentials.** Lambda reads `PLUGGY_CLIENT_ID` and `PLUGGY_CLIENT_SECRET`, calls `POST https://api.pluggy.ai/auth`, and reuses the API key until it is near the 2-hour expiry. The secret never goes to web or iOS, logs, or git.
2. **Connect Token.** `POST /pluggy/connect-token` (JWT, family manager) creates a token with `options.clientUserId` set to the Aletheia user id and `options.avoidDuplicates: true`. An update token includes `itemId` at the root after the backend checks the Item belongs to this owner.
3. **Widget.** The Connect components still exist (`web/src/components/PluggyConnectionsPanel.tsx`, `ios/src/components/PluggyConnectModal.tsx`) and are not mounted on Accounts after Phase 24. Backend register/list/delete routes remain.
4. **Catalog.** Banks are connected in Pluggy Passport and authorized to this application through MeuPluggy.
5. **Read path.** For each stored Item, `GET /items/{id}`, `GET /accounts?itemId=`, then `GET /v2/transactions?accountId=` following the `next` cursor. Bank amounts follow Pluggy’s signed amount and `DEBIT`/`CREDIT` type. Credit-card amounts are negated so a charge is an outflow.
6. **Local accounts.** Match `pluggyAccountId` first, then same type and normalized name. Otherwise create a local account, unless that Pluggy account id is in `PLUGGYSKIP#`. Card closing day comes from the day of `creditData.balanceCloseDate` when that date exists; otherwise the existing default of 30.
7. **Statements.** Same billing-month, ignore, category, rename, and two-pass dedup path. New records are named `Pluggy Sync (...)`. Manage Months treats both `Pluggy Sync` and `Pierre Sync` prefixes as Open Finance.
8. **Health.** Item `LOGIN_ERROR` (including `USER_AUTHORIZATION_EXPIRED` on MeuPluggy) marks the connection as needing reconnect. The banner lists the name and does not open Connect.
9. **Schedule.** A Pluggy EventBridge rule every 5 minutes can import collected transactions and then run limit alerts. CDK currently sets that rule `enabled: false`. Payment reminders stay on the Pierre schedule so the two schedules do not double-send.
10. **Retirement.** `POST /pierre/sync` returns 410. The Pierre schedule keeps payment reminders.
11. **Webhook.** `POST /pluggy/webhook` imports a stored Item when Pluggy reports an update. Connect Token sends `webhookUrl` only when `PLUGGY_WEBHOOK_URL` is public HTTPS. Signature check runs when `PLUGGY_WEBHOOK_SECRET` is set.

## Tasks

| # | Task | File | Status |
|---|------|------|--------|
| 1 | Pluggy client and transaction mapping | [01-pluggy-client-and-transaction-mapping.md](./01-pluggy-client-and-transaction-mapping.md) | Done |
| 2 | Connection storage and connect routes | [02-connection-storage-and-connect-routes.md](./02-connection-storage-and-connect-routes.md) | Done |
| 3 | Sync accounts and transactions into statements | [03-sync-accounts-and-transactions.md](./03-sync-accounts-and-transactions.md) | Done |
| 4 | Scheduled import of collected Pluggy data | [04-scheduled-pluggy-import.md](./04-scheduled-pluggy-import.md) | Done |
| 5 | Web connect and sync UI | [05-web-connect-and-sync-ui.md](./05-web-connect-and-sync-ui.md) | Done |
| 6 | iOS connect and sync UI | [06-ios-connect-and-sync-ui.md](./06-ios-connect-and-sync-ui.md) | Done |
| 7 | Feature log and architecture notes | [07-feature-log-and-architecture.md](./07-feature-log-and-architecture.md) | Done |
| 8 | Retire Pierre sync in source | [08-retire-pierre-sync.md](./08-retire-pierre-sync.md) | Done |
| 9 | Pluggy webhook import | [09-pluggy-webhook-import.md](./09-pluggy-webhook-import.md) | Done |

## Parity checklist

- [x] Server obtains a Pluggy API key from client id and secret; the secret is not logged or returned
- [x] Signed-in family manager can create a Connect Token
- [x] Successful Connect stores the Item id for that owner
- [x] Manual sync creates or matches local accounts and imports transactions into the month statements
- [x] Card closing day still chooses the billing month
- [x] Re-sync skips transactions already stored
- [x] Scheduled job can import collected data without calling the bank on every tick (CDK rule currently `enabled: false`)
- [x] Limit alerts run after a Pluggy import
- [x] Payment reminders still run on the Pierre schedule
- [x] Pierre key paste UI is gone
- [x] `POST /pierre/sync` returns 410
- [x] Pluggy webhook imports a stored Item
- [x] Accounts Connect / Sync now / Disconnect are unmounted after Phase 24
