# Aletheia-0004 — Migrate Open Finance from Pierre to Pluggy

**Status:** In progress  
**Priority:** High  
**Depends on:** [Aletheia-0001](../Aletheia-0001/Aletheia-0001.md) (accounts, statements, iOS API client)

## Summary

Aletheia currently pulls bank and card transactions from Pierre. Each local account stores an encrypted Pierre API key. The Pierre Lambda (`spendings-categorizer-pierre`) runs on `POST /pierre/sync` and on an EventBridge rule every 5 minutes, maps Pierre rows into the existing statement model, and flags expired keys so the web and iOS apps can ask for a new key.

Pluggy replaces that provider. The application credentials stay on the server (`PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`). The browser and the iOS app only receive a short-lived Connect Token. One Pluggy application can hold several bank connections (Items) on the same credentials. After a connection succeeds, Aletheia stores the Item id, reads accounts and transactions with the server API key, and writes new rows into the statements the dashboard already loads.

Pierre stays in the running system until the last task of this epic. That last task changes source only. Production Pierre, Lambda deploys, and `APNS_PRODUCTION` stay as they are until Lucas says to apply them.

## Scope

- Backend Pluggy client: `POST /auth`, Connect Token, Item, accounts, and cursor-paged transactions.
- Persist each connection (Item id, connector, status) under the same owner key used for accounts (`USER#` or `FAMILY#`).
- Map Pluggy accounts onto local bank/card accounts, creating a local account when none matches, and keep the card closing-day billing month.
- Import new transactions into existing statement records with the current category, ignore, rename, and dedup rules. Origin stays `openfinance`. Prefer Pluggy `providerId` as `externalId` when the connector returns one, otherwise the Pluggy transaction id.
- Web and iOS: connect, list, reconnect, disconnect, and manual sync. The Pierre key form stays until the retirement task.
- Infra source: Pluggy Lambda, env vars, routes, and a 5-minute schedule that reads data Pluggy has already collected.
- Feature log and architecture notes when the user-facing path lands.
- Retire Pierre sync in source as its own final task.

## Out of scope

- Deploying Lambda, changing live AWS resources, or turning production Pierre off.
- Setting `APNS_PRODUCTION`.
- Pluggy payments, investments, identity, loans, and enrichment categories. Aletheia keeps its own category rules.
- A Pluggy webhook receiver. The Connect success callback registers the Item, and the schedule re-reads stored Items. A webhook URL can be added after a public deploy.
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
9. **Schedule.** A Pluggy EventBridge rule every 5 minutes imports collected transactions and then runs limit alerts. Payment reminders stay on the Pierre schedule until the retirement task moves them, so the two schedules do not double-send.
10. **Retirement.** The last task stops Pierre fetches, moves reminders onto the Pluggy schedule, and removes the Pierre key UI. It does not deploy.

## Tasks

| # | Task | File | Status |
|---|------|------|--------|
| 1 | Pluggy client and transaction mapping | [01-pluggy-client-and-transaction-mapping.md](./01-pluggy-client-and-transaction-mapping.md) | Pending |
| 2 | Connection storage and connect routes | [02-connection-storage-and-connect-routes.md](./02-connection-storage-and-connect-routes.md) | Pending |
| 3 | Sync accounts and transactions into statements | [03-sync-accounts-and-transactions.md](./03-sync-accounts-and-transactions.md) | Pending |
| 4 | Scheduled import of collected Pluggy data | [04-scheduled-pluggy-import.md](./04-scheduled-pluggy-import.md) | Pending |
| 5 | Web connect and sync UI | [05-web-connect-and-sync-ui.md](./05-web-connect-and-sync-ui.md) | Pending |
| 6 | iOS connect and sync UI | [06-ios-connect-and-sync-ui.md](./06-ios-connect-and-sync-ui.md) | Pending |
| 7 | Feature log and architecture notes | [07-feature-log-and-architecture.md](./07-feature-log-and-architecture.md) | Pending |
| 8 | Retire Pierre sync in source | [08-retire-pierre-sync.md](./08-retire-pierre-sync.md) | Pending |

## Suggested implementation order

1. **Client (1):** Server auth and mapping, with unit tests, before any route exists.
2. **Connections (2):** Store Items and expose Connect Token plus register/list/delete. Infra source for the new Lambda and env vars.
3. **Import (3):** Accounts and transactions land in statements through manual `POST /pluggy/sync`.
4. **Schedule (4):** 5-minute read of stored connections, plus limit alerts.
5. **Clients (5–6):** Web, then iOS, Connect and sync. Pierre key UI remains.
6. **Docs (7):** Feature log required by `AGENTS.md`.
7. **Retire (8):** Pierre fetch off in source. Production stays untouched until Lucas asks to deploy.

## Parity checklist

- [ ] Server obtains a Pluggy API key from client id and secret; the secret is not logged or returned
- [ ] Signed-in family manager can create a Connect Token
- [ ] Successful Connect stores the Item id for that owner
- [ ] Manual sync creates or matches local accounts and imports transactions into the month statements
- [ ] Card closing day still chooses the billing month
- [ ] Re-sync skips transactions already stored
- [ ] Scheduled job imports collected data without calling the bank on every tick
- [ ] Web and iOS can connect, reconnect, and sync
- [ ] Limit alerts still run after a sync
- [ ] Payment reminders still run after Pierre sync is removed from source
- [ ] Pierre key paste UI is gone only after the retirement task
- [ ] Production Pierre is unchanged until Lucas asks to deploy
