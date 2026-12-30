# Aletheia-0005 — Migrate Open Finance from Pierre to Pluggy

**Status:** Source complete; production deploy waits on Lucas  
**Priority:** High  
**Depends on:** [Aletheia-0001](../Aletheia-0001/Aletheia-0001.md) (accounts, statements, iOS API client)

## Summary

Aletheia currently pulls bank and card transactions from Pierre. Each local account stores an encrypted Pierre API key. The Pierre Lambda (`spendings-categorizer-pierre`) runs on `POST /pierre/sync` and on an EventBridge rule every 5 minutes, maps Pierre rows into the existing statement model, and flags expired keys so the web and iOS apps can ask for a new key.

Pluggy replaces that provider. The application credentials stay on the server (`PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`). The browser and the iOS app only receive a short-lived Connect Token. One Pluggy application can hold several bank connections (Items) on the same credentials. After a connection succeeds, Aletheia stores the Item id, reads accounts and transactions with the server API key, and writes new rows into the statements the dashboard already loads.

Pierre stays enabled in production. After Pluggy import was verified, source stops fetching Pierre transactions. The Pierre schedule still evaluates payment reminders. Production Pierre, Lambda deploys, and `APNS_PRODUCTION` stay as they are until Lucas says to apply them.

## Scope

- Backend Pluggy client: `POST /auth`, Connect Token, Item, accounts, and cursor-paged transactions.
- Persist each connection (Item id, connector, status) under the same owner key used for accounts (`USER#` or `FAMILY#`).
- Map Pluggy accounts onto local bank/card accounts, creating a local account when none matches, and keep the card closing-day billing month.
- Import new transactions into existing statement records with the current category, ignore, rename, and dedup rules. Origin stays `openfinance`. Prefer Pluggy `providerId` as `externalId` when the connector returns one, otherwise the Pluggy transaction id.
- Web and iOS: connect, list, reconnect, disconnect, and manual sync.
- Infra source: Pluggy Lambda, env vars, routes, and a 5-minute schedule that reads data Pluggy has already collected.
- Feature log and architecture notes when the user-facing path lands.
- After import works, disable Pierre fetch in source. Leave the production Pierre Lambda running.
- After Pierre is disabled in source, add a Pluggy webhook so updates do not depend only on the 5-minute poll.

## Out of scope

- Deploying Lambda, changing live AWS resources, or turning production Pierre off.
- Setting `APNS_PRODUCTION`.
- Pluggy payments, investments, identity, loans, and enrichment categories. Aletheia keeps its own category rules.
- Deploying the webhook, or registering its URL in the Pluggy Dashboard. That waits until Lucas deploys.
- Asking the bank for a fresh collection on the 5-minute schedule. Pluggy owns Item updates (Passport refreshes about every 24 hours; proxy Items cannot be updated with `PATCH`). Manual sync re-reads collected transactions. `PATCH /items/{id}` is used only when the Item is a normal updatable connection and the user asked for a sync.
- Android.

## Current Pierre behavior

| Area | Behavior today |
|------|----------------|
| Credentials | Per-account Pierre API key, AES-256-GCM with `ACCOUNT_KEY_SECRET`. UI sees `hasApiKey`, `apiKeyHint`, `apiKeyExpired` only. |
| Fetch | `GET https://pierre.finance/tools/api/get-transactions` for the sync window. Optional `POST .../manual-update`. |
| Schedule | EventBridge every 5 minutes invokes `pierre.handler`. The same invocation also evaluates payment reminders and category limit alerts. |
| Manual sync | `POST /pierre/sync`, family owner/admin (or a solo user). Body may include `yearMonth`, `manualUpdate`, and `accountId`. |
| Mapping | Pierre amounts become Aletheia signed amounts (card charges negative). Refunds forced positive. Date kept as `YYYY-MM-DD`. Installments from `credit_card_data`. |
| Bucketing | Match a local account by the accounts that share the key, then by name. Card `closingDay` sets `billingMonth`. Sync covers previous, current, and next month. |
| Dedup | Skip an `externalId` already stored for `origin: "openfinance"`, then fingerprint-match against existing rows (CSV overlap). |
| Save | Append a new `STMT#<YYYYMM>#bank\|card#<ts>` record named `Pierre Sync (...)`. |
| UI | Web Accounts pastes a key. iOS Accounts pastes a key when it expired. Dashboard and Accounts banners send the user to Pierre. iOS pull-to-refresh calls `POST /pierre/sync`. Manage Months groups `fileName` starting with `Pierre Sync` under Open Finance. |
| Failure | `expired_api_key` / `invalid_api_key` sets `apiKeyStatus: "expired"`. A later successful sync clears it. |

## Pluggy approach

Read from the Pluggy docs before implementation: application auth, Connect Tokens, Items, accounts, transactions, credit-card sign and statement-cycle ids, Item lifecycle, and Pluggy Passport / MeuPluggy.

1. **Server credentials.** Lambda reads `PLUGGY_CLIENT_ID` and `PLUGGY_CLIENT_SECRET`, calls `POST https://api.pluggy.ai/auth`, and reuses the API key until it is near the 2-hour expiry. The secret never goes to web or iOS, logs, or git.
2. **Connect Token.** `POST /pluggy/connect-token` (JWT, family manager) creates a token with `options.clientUserId` set to the Aletheia user id and `options.avoidDuplicates: true`. An update token includes `itemId` at the root after the backend checks the Item belongs to this owner.
3. **Widget.** Web uses `react-pluggy-connect`. iOS uses `react-native-pluggy-connect` and `react-native-webview`. The widget shows the connectors Pluggy enables for this application. On success the client sends `item.id` to `POST /pluggy/items`. The backend loads the Item with the API key and stores it only when `clientUserId` matches, or when the Item was just created for this user.
4. **Catalog observed with the provided credentials.** `GET /connectors` for this application returns the MeuPluggy connector (id 200). Sandbox connectors appear only when requested with `sandbox=true`. Banks are connected in Pluggy Passport and authorized to this application through MeuPluggy. `GET /v2/items` currently returns an empty list, so no bank Item is available to import yet. The code still lists Items when Pluggy allows it, and it also syncs Item ids saved from Connect.
5. **Read path.** For each stored Item, `GET /items/{id}`, `GET /accounts?itemId=`, then `GET /v2/transactions?accountId=` following the `next` cursor. Bank amounts follow Pluggy’s signed amount and `DEBIT`/`CREDIT` type. Credit-card amounts are negated so a charge is an outflow, matching the Pierre mapper (Pluggy documents positive card amounts as charges).
6. **Local accounts.** Match `pluggyAccountId` first, then same type and normalized name. Otherwise create a local account. Card closing day comes from the day of `creditData.balanceCloseDate` when that date exists; otherwise the existing default of 30.
7. **Statements.** Same billing-month, ignore, category, rename, and two-pass dedup path as Pierre. New records are named `Pluggy Sync (...)`. Manage Months treats both prefixes as Open Finance.
8. **Health.** Item `LOGIN_ERROR` (including `USER_AUTHORIZATION_EXPIRED` on MeuPluggy) marks the connection as needing reconnect. The banner opens Connect in update mode, or starts a new MeuPluggy authorization when the proxy Item cannot be updated.
9. **Schedule.** A Pluggy EventBridge rule every 5 minutes imports collected transactions and then runs limit alerts. Payment reminders stay on the Pierre schedule so the two schedules do not double-send.
10. **Retirement.** Source stops Pierre fetches after import works. `POST /pierre/sync` returns 410. The Pierre schedule keeps payment reminders. Production Pierre is not disabled.
11. **Webhook.** After that source cutover, `POST /pluggy/webhook` imports a stored Item when Pluggy reports an update. The 5-minute poll stays as a fallback until the public URL is live.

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

## Suggested implementation order

1. **Client (1):** Server auth and mapping, with unit tests, before any route exists.
2. **Connections (2):** Store Items and expose Connect Token plus register/list/delete. Infra source for the new Lambda and env vars.
3. **Import (3):** Accounts and transactions land in statements through manual `POST /pluggy/sync`.
4. **Schedule (4):** 5-minute read of stored connections, plus limit alerts.
5. **Clients (5–6):** Web, then iOS, Connect and sync. Pierre key UI remains.
6. **Docs (7):** Feature log required by `AGENTS.md`.
7. **Retire (8):** After import works, stop Pierre fetch in source. Do not disable the production Pierre Lambda.
8. **Webhook (9):** Import on Pluggy events so new transactions do not wait only for the 5-minute poll.

## Parity checklist

- [x] Server obtains a Pluggy API key from client id and secret; the secret is not logged or returned
- [x] Signed-in family manager can create a Connect Token
- [x] Successful Connect stores the Item id for that owner
- [x] Manual sync creates or matches local accounts and imports transactions into the month statements
- [x] Card closing day still chooses the billing month
- [x] Re-sync skips transactions already stored
- [x] Scheduled job imports collected data without calling the bank on every tick
- [x] Web and iOS can connect, reconnect, and sync
- [x] Limit alerts still run after a sync
- [x] Payment reminders still run on the Pierre schedule
- [x] Pierre key paste UI is gone in source after the retirement task
- [x] Production Pierre is unchanged until Lucas asks to deploy
- [x] Pluggy webhook imports a stored Item without waiting for the poll
