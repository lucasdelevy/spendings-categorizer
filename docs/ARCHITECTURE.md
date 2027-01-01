# Architecture

## System Diagram

```
┌──────────────────────────────────────────────────────────────────┐
│  Frontend (GitHub Pages)                                         │
│  lucasdelevy.github.io/spendings-categorizer                    │
│                                                                  │
│  React 18 + TypeScript + Vite + Tailwind                        │
│  - Client-side CSV parsing + categorization                      │
│  - Google Sign-In (ID token) + demo email login                 │
│  - JWT stored in localStorage                                   │
│  - Public OpenAPI + API reference (no login)                    │
├──────────────────────────────────────────────────────────────────┤
│  iOS App (Expo React Native) — see ios/                         │
│  - Same API; JWT in expo-secure-store                           │
│  - Sign in with Apple, Google, or demo email; native fetch      │
│  - Signed-in drawer: API access (create, list, revoke PATs)     │
└────────────────────┬─────────────────────────────────────────────┘
                     │ HTTPS (Bearer JWT or PAT)
                     ▼
┌──────────────────────────────────────────────────────────────────┐
│  API Gateway HTTP API                                            │
│  https://9kb7anm4rl.execute-api.us-east-1.amazonaws.com         │
│                                                                  │
│  API Gateway CORS: lucasdelevy.github.io, localhost:5173        │
│  Lambda CORS also allows localhost:8081 (Expo web preview)      │
│  Native iOS sends no Origin                                     │
└───────┬──────────┬──────────┬──────────┬──────────┬─────────────┘
        │          │          │          │          │
        ▼          ▼          ▼          ▼          ▼
   Auth        Statements  Categories  Families   Accounts
   Devices     Reminders   Pierre      Pluggy
        │          │          │          │          │
        └──────────┴──────────┴──────────┴──────────┘
                     │
                     ▼
┌──────────────────────────────────────────────────────────────────┐
│  DynamoDB Table: spendings-categorizer                           │
│  Billing: PAY_PER_REQUEST                                        │
│  TTL: expiresAt (session auto-cleanup; optional PAT expiry)     │
└──────────────────────────────────────────────────────────────────┘
```

Nine Lambdas, all Node.js 20:

| Function | Routes |
| --- | --- |
| `spendings-categorizer-auth` | `/auth/google`, `/auth/apple`, `/auth/email`, `/auth/me`, `/auth/logout`, `/auth/tokens`, `/auth/tokens/{id}` |
| `spendings-categorizer-statements` | `/statements`, `/statements/{id}`, `/statements/{id}/assign-account` |
| `spendings-categorizer-categories` | `/categories`, `/categories/recategorize`, `/rename`, `/ignore`, `/hide`, `/apply` |
| `spendings-categorizer-families` | `/families`, `/families/mine`, `/families/members`, `/families/members/{email}` |
| `spendings-categorizer-accounts` | `/accounts`, `/accounts/{id}` |
| `spendings-categorizer-devices` | `/devices`, `/devices/{token}` |
| `spendings-categorizer-reminders` | `/reminders`, `/reminders/{id}`, `/reminders/{id}/paid`, `/reminders/settings` |
| `spendings-categorizer-pierre` | `POST /pierre/sync` (always 410) + EventBridge every 5 minutes for payment reminders |
| `spendings-categorizer-pluggy` | `/pluggy/connect-token`, `/pluggy/items`, `/pluggy/items/{id}`, `/pluggy/sync`, `/pluggy/webhook`. CDK also defines a 5-minute EventBridge rule with `enabled: false` |

## DynamoDB Single-Table Schema

| Record | PK | SK | Key Attributes |
| --- | --- | --- | --- |
| User | `USER#<userId>` | `PROFILE` | email, name, picture, googleId?, appleId?, familyId?, reminderNotifyTime?, createdAt |
| Session | `USER#<userId>` | `SESS#<sessionId>` | expiresAt (TTL, epoch seconds), createdAt |
| Personal access token | `USER#<userId>` | `PAT#<tokenId>` | tokenId, userId, name, tokenHash, tokenHint, scopes, createdAt, lastUsedAt?, expiresAt? |
| PAT hash lookup | `PATHASH#<sha256>` | `LINK` | userId, tokenId |
| Statement | `FAMILY#<familyId>` or `USER#<userId>` | `STMT#<YYYYMM>#<type>#<timestamp>` | fileName, uploadedAt, status, summary, transactions. `type` is `bank` \| `card` \| `family` |
| Family meta | `FAMILY#<familyId>` | `META` | name, createdBy, createdAt |
| Family member | `FAMILY#<familyId>` | `MEMBER#<userId>` | email, name, picture, role, status, joinedAt |
| Category config | `FAMILY#<familyId>` or `USER#<userId>` | `CATCONFIG` | categories, ignore, rename, limitAlertPercent?, updatedAt |
| Account | `FAMILY#<familyId>` or `USER#<userId>` | `ACCT#<accountId>` | name, type (bank/card), closingDay?, apiKeyEncrypted?, apiKeyHint?, apiKeyStatus?, pluggyAccountId?, pluggyItemId?, createdBy, createdAt, updatedAt |
| Pluggy skip | same PK as accounts | `PLUGGYSKIP#<pluggyAccountId>` | pluggyAccountId, pluggyItemId?, deletedAccountId, createdAt |
| Pluggy connection | `FAMILY#<familyId>` or `USER#<userId>` | `PLUGGY#<itemId>` | itemId, connectorId?, connectorName?, status, executionStatus?, clientUserId?, needsReconnect, createdBy, createdAt, updatedAt |
| Device | `USER#<userId>` | `DEVICE#<token>` | token, platform (`ios`), locale, updatedAt |
| Limit alert | `FAMILY#<familyId>` or `USER#<userId>` | `LIMITALERT#<YYYYMM>#<category>` | percent, threshold, notifiedAt |
| Payment reminder | `FAMILY#<familyId>` or `USER#<userId>` | `REMINDER#<id>` | name, dayOfMonth, startDate?, recurrence? (`once` \| `monthly` \| `yearly`), createdBy, createdAt, updatedAt |
| Reminder paid | same PK | `REMINDEROCC#<YYYY-MM-DD>#<id>` | date, yearMonth, paid, paidAt, paidByUserId, paidByName (legacy SK: `REMINDEROCC#<YYYYMM>#<id>`) |
| Reminder push | same PK | `REMINDERPUSH#<YYYY-MM-DD>#<id>#<userId>` | date, yearMonth, notifiedAt (legacy SK: `REMINDERPUSH#<YYYYMM>#<id>#<userId>`) |
| Demo seed | `USER#review-aletheia` | `DEMOSEED` | seededAt (App Review sample months) |
| Email lookup | `EMAILFAM#<email>` | `LINK` | familyId |
| User lookup | `EMAILUSER#<email>` | `LINK` | userId (links Google and Apple for the same email) |

- `userId` is the first OAuth `sub` we see for that person (Google or Apple). A later sign-in with the other provider and the same email reuses that `userId`.
- `sessionId` = ULID generated at login time.
- `familyId` = ULID generated when creating a family.
- Statement `status`: `"active"` or `"overridden"` (soft-delete).
- Each saved statement stamps `uploadedBy: { userId, name, picture }` on its transactions.
- No GSI required. Session JWT contains `{ userId, sessionId }`. PAT lookup uses `PATHASH#<sha256>`.
- `EMAILFAM#<email>` auto-links pending family invites on login.
- `EMAILUSER#<email>` merges Google and Apple identities that share an email. Apple Hide My Email will not match a Gmail invite.

### Dual-mode statement scoping

The statement service checks `user.familyId`:

- **Has family**: PK = `FAMILY#<familyId>`
- **No family (solo)**: PK = `USER#<userId>`

Both modes write `SK = STMT#<YYYYMM>#<type>#<timestamp>`. Each save appends a new timestamped record. `GET /statements` queries `begins_with(SK, STMT#)` and follows DynamoDB `LastEvaluatedKey` until every page is read, so the list includes every stored month even when the partition is larger than one Query page. `GET /statements/{id}` takes the first `#` segment of `{id}` as `YYYYMM`, queries `begins_with(SK, STMT#<YYYYMM>#)` with the same pagination, and merges every active record for that month. Family reads therefore combine every member's uploads.

`{id}` often looks like `202612#family`. Clients must URL-encode `#` as `%23`.

Web and iOS dashboards open on the current calendar month from today's date. If that month has no stored statements, they still select that calendar month rather than a later billing month. Card charges after a card's closing day stay on the next billing month; the dashboard month is that billing month, and purchase dates are unchanged.

The dashboard transaction list can filter by amount, date, family member, and later installments. The later-installment filter hides rows whose stored `installment` is `N/M` with `N > 1`. Non-installment rows and first parcels (`1/M`) stay visible. The filter starts off. Summary totals, the pie chart, and the daily chart stay on the full bill. Category header totals inside the table follow the filtered rows. First parcels use an indigo tag; later parcels use an amber tag.

## Authentication Flow

1. Web loads Google Identity Services (plus an email/password form). iOS can use Sign in with Apple, Google, or the same email form.
2. The client sends a Google ID token to `POST /auth/google`, an Apple identity token to `POST /auth/apple`, or email/password to `POST /auth/email` (App Review demo account only).
3. Auth Lambda verifies the credential, resolves `userId` (existing profile, `EMAILUSER#<email>`, or new `sub`), upserts the user, and creates a session. Email login seeds sample months on first success.
4. Returns a JWT (HS256, 7-day expiry) containing `{ userId, sessionId }`.
5. Clients store the JWT (localStorage or SecureStore) and send `Authorization: Bearer <jwt>` on subsequent requests.
6. Protected endpoints accept either that session JWT (JWT verify + live session) or a personal access token.
7. Logout: deletes session from DDB, client clears the token. PATs are independent of logout.
8. Delete account: `DELETE /auth/me` removes the user's data, PAT records, and family membership (or dissolves a sole-owner family), then the client clears the token.

API Gateway has no authorizer. Shared middleware in `backend/src/middleware/requestAuth.ts` runs in every Lambda that serves user data.

### Personal access tokens

Signed-in users create named tokens on the web API access screen and on the iOS API access drawer screen (`GET`/`POST /auth/tokens`, `DELETE /auth/tokens/{id}`). Those three routes require a session JWT. A PAT cannot mint or revoke tokens. Default create scope is `read`; both clients can add the optional `categorize` scope. The secret is shown once.

- Secret format: `aletheia_pat_` plus 32 random bytes, shown once.
- At rest: SHA-256 hash, last-four hint, name, `userId`, scopes, `createdAt`, optional `expiresAt`, `lastUsedAt`.
- Default scope: `read`. Optional extra scope: `categorize`.
- PAT auth resolves `userId` → current `familyId` on every request, so family reads stay in the same namespace as the apps.
- `401` = missing, invalid, expired, or revoked credential. `403` = valid PAT on a route outside its scopes, or a family member without manager rights.

**`read` allowlist:** `GET /auth/me`, `GET /statements`, `GET /statements/{id}`, `GET /categories`, `GET /accounts`, `GET /reminders`, `GET /families/mine`, `GET /pluggy/items`.

For PAT callers, `GET /categories` does not seed or migrate `CATCONFIG` and ignores `X-Push-Token` / `X-Push-Unregister`.

**`categorize` allowlist:** `PUT /categories`, `POST /categories/recategorize`, `POST /categories/rename`, `POST /categories/hide`, `POST /categories/apply`. Family manager checks still apply.

PATs cannot call `POST /categories/ignore` (ignore removes matching transactions), statement import/delete/assign-account, account writes, family admin, reminder writes, device register, Pluggy connect/sync/item writes, Pierre sync, logout, or account deletion.

Public API reference (no login):

- `https://lucasdelevy.github.io/spendings-categorizer/openapi.json`
- `https://lucasdelevy.github.io/spendings-categorizer/api/`

## Family roles and writes

`owner` and `admin` are managers. Solo users count as managers. Regular family members can read shared data and import their own statements (`POST /statements`). Manager-only writes include category mutations, account CRUD, statement delete and assign-account, reminder create/update/delete, family rename and member changes, Pluggy connect/sync, and Pierre sync. `DELETE /families` is owner-only. Any member can mark a reminder occurrence paid and set their own notify time.

## API Endpoints

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/auth/google` | none | Exchange Google ID token for JWT |
| POST | `/auth/apple` | none | Exchange Apple identity token for JWT (iOS) |
| POST | `/auth/email` | none | Demo email/password login (App Review) |
| GET | `/auth/me` | JWT or PAT `read` | Current user profile (incl. familyId, familyRole) |
| DELETE | `/auth/me` | JWT | Permanently delete the signed-in account |
| POST | `/auth/logout` | JWT | Invalidate session |
| GET | `/auth/tokens` | JWT | List personal access tokens (no secrets) |
| POST | `/auth/tokens` | JWT | Create a PAT; secret returned once; default scope `read` |
| DELETE | `/auth/tokens/{id}` | JWT | Revoke a PAT |
| GET | `/statements` | JWT or PAT `read` | List every stored statement month (family or solo scoped; paginated Query) |
| POST | `/statements` | JWT (any member) | Save a processed statement |
| GET | `/statements/{id}` | JWT or PAT `read` | Merged month view; encode `#` as `%23` |
| DELETE | `/statements/{id}` | JWT + manager | Soft-delete that statement SK |
| POST | `/statements/{id}/assign-account` | JWT + manager | Retag transactions; may rebucket card billing months |
| GET | `/categories` | JWT or PAT `read` | Category config. Session callers seed defaults if missing. PAT callers do not write |
| PUT | `/categories` | JWT + manager, or PAT `categorize` + manager | Replace full category config |
| POST | `/categories/recategorize` | JWT + manager, or PAT `categorize` + manager | Recategorize a transaction and optionally learn a keyword |
| POST | `/categories/rename` | JWT + manager, or PAT `categorize` + manager | Rename payee and store the rename rule |
| POST | `/categories/ignore` | JWT + manager | Add ignore rule and remove matching transactions |
| POST | `/categories/hide` | JWT + manager, or PAT `categorize` + manager | Toggle hidden and recompute summary |
| POST | `/categories/apply` | JWT + manager, or PAT `categorize` + manager | Re-run keyword matching for a month |
| GET | `/accounts` | JWT or PAT `read` | List accounts (sanitized; includes `fromPluggy`, `pluggyItemId`) |
| POST | `/accounts` | JWT + manager | Create a bank account or card |
| PUT | `/accounts/{id}` | JWT + manager | Update name / closing day; handler still accepts `apiKey` |
| DELETE | `/accounts/{id}` | JWT + manager | Delete account; writes `PLUGGYSKIP#` when a Pluggy account id was stored |
| GET | `/families/mine` | JWT or PAT `read` | Family + members (includes emails) |
| POST | `/families` | JWT | Create a family |
| PUT | `/families` | JWT + manager | Rename family |
| DELETE | `/families` | JWT + owner | Delete family |
| POST | `/families/members` | JWT + manager | Invite member by email |
| PUT | `/families/members/{email}` | JWT + manager | Promote member to admin |
| DELETE | `/families/members/{email}` | JWT + manager | Remove member |
| POST | `/devices` | JWT | Store iOS push token |
| DELETE | `/devices/{token}` | JWT | Delete push token |
| GET | `/reminders` | JWT or PAT `read` | Series + next 12 months of occurrences |
| POST | `/reminders` | JWT + manager | Create reminder |
| PUT | `/reminders/{id}` | JWT + manager | Update reminder |
| DELETE | `/reminders/{id}` | JWT + manager | Delete reminder and history |
| PUT | `/reminders/{id}/paid` | JWT (any member) | Mark occurrence paid or unpaid |
| PUT | `/reminders/settings` | JWT | Set this user's notify time (`HH:mm`) |
| POST | `/pierre/sync` | JWT + manager | Always 410; Pierre fetch is off |
| GET | `/pluggy/items` | JWT or PAT `read` | Connection status (no Pluggy secrets) |
| POST | `/pluggy/connect-token` | JWT + manager | Short-lived Pluggy Connect token |
| POST | `/pluggy/items` | JWT + manager | Register a Pluggy Item |
| POST | `/pluggy/sync` | JWT + manager | Import accounts and transactions |
| DELETE | `/pluggy/items/{id}` | JWT + manager | Delete Item at Pluggy and locally |
| POST | `/pluggy/webhook` | Pluggy signature when secret is set | Import or delete a stored Item |

`GET /categories` for session callers may also register or unregister an iOS device when `X-Push-Token` or `X-Push-Unregister` is present. That fallback exists because iOS retries device registration there if `POST /devices` fails.

## Project Structure

```
spendings-categorizer/
├── web/                    # Frontend (React + Vite)
│   ├── src/
│   │   ├── auth/           # AuthContext, GoogleSignIn, api client
│   │   ├── components/     # UI components
│   │   ├── pages/          # Dashboard overlays, including API access
│   │   └── i18n/
│   └── public/             # Static assets, openapi.json, api/
├── ios/                    # Expo React Native app; drawer includes API access; drawer includes API access
├── packages/shared/        # Shared CSV engine, types, ignore/limit helpers
├── backend/                # Lambda handlers
│   ├── src/
│   │   ├── handlers/       # auth, statements, categories, families, accounts, devices, reminders, pierre, pluggy
│   │   ├── defaults/       # seed data for category config
│   │   ├── middleware/     # JWT, PAT request auth, CORS
│   │   └── services/       # DynamoDB and provider operations
│   ├── esbuild.config.mjs
│   └── package.json
├── infra/                  # AWS CDK
│   ├── bin/app.ts
│   ├── lib/stack.ts
│   └── package.json
├── docs/                   # This documentation
└── .github/workflows/      # GitHub Pages + backend CDK deploy
```

Root `package.json` is an npm workspace for `web`, `ios`, and `packages/*`. CSV parse and categorize still run on the client through `@aletheia/shared`. Open Finance import runs on the Pluggy Lambda.

## Account API Key Encryption

Legacy Pierre Open Finance keys attached to an account are encrypted before being persisted to DynamoDB:

- Algorithm: AES-256-GCM (authenticated encryption).
- Key source: `ACCOUNT_KEY_SECRET` Lambda env var. Treated as raw base64-encoded 32 bytes when possible; otherwise SHA-256-derived from the provided string.
- Storage format: `v1:<base64-iv>:<base64-tag>:<base64-ciphertext>` in the `apiKeyEncrypted` attribute.
- Side-channel hint: `apiKeyHint` stores `••<last4>`.
- The accounts API never returns ciphertext or plaintext. `toPublicAccount` returns `{ hasApiKey, apiKeyHint, apiKeyExpired, fromPluggy, pluggyItemId, ... }`.
- `decryptApiKey` and `setApiKeyStatusForAccounts` still exist. No live worker currently fetches Pierre or sets `apiKeyStatus`.
- Web and iOS Accounts screens no longer collect or display API keys. `PUT /accounts/{id}` still accepts `apiKey` if a client sends it.

## Pluggy Open Finance

Pluggy is the Open Finance importer in source. Pierre transaction fetch is off.

- Credentials: the Pluggy Lambda reads `PLUGGY_CLIENT_ID` and `PLUGGY_CLIENT_SECRET` from env and never returns either value to web or iOS. The same Lambda holds `APNS_*` for category limit-alert pushes after import.
- Connect routes still exist: `POST /pluggy/connect-token`, `POST /pluggy/items`, `DELETE /pluggy/items/{id}`, `POST /pluggy/sync`. After the Accounts rename/delete change, web and iOS Accounts screens no longer mount the Connect / Sync / Disconnect widgets. iOS dashboard pull-to-refresh still posts `/pluggy/sync`.
- `GET /pluggy/items` lists stored connections. Public shape: `{ itemId, connectorId, connectorName, status, executionStatus, needsReconnect, createdAt, updatedAt }`.
- Manual sync and `POST /pluggy/webhook` import accounts and transactions into `STMT#` records named `Pluggy Sync (...)`. Limit alerts run after that import.
- The 5-minute Pluggy EventBridge rule exists in CDK with `enabled: false`. Webhook import is the live push path in source. When `PLUGGY_WEBHOOK_SECRET` is set, the handler requires `X-Pluggy-Signature`. Connect Token sends `options.webhookUrl` only when `PLUGGY_WEBHOOK_URL` is a public HTTPS URL.
- Pierre: `POST /pierre/sync` returns 410. The Pierre 5-minute schedule only evaluates payment reminders and sends APNs using Pierre Lambda `APNS_*` env.

## Card Statement Bucketing (vencimento)

Each credit card account stores a `closingDay` (default 30). When transactions are saved, assigned to an account, or synced from Pluggy:

1. The handler computes a `billingMonth` per transaction. Transactions with `day <= closingDay` belong to the current month; later ones roll into the next month.
2. Writes group transactions by computed `billingMonth` under `STMT#<YYYYMM>#…`.
3. `GET /statements/{id}` additionally pulls the previous and next month for users who have any card account with a closing day, then merges in only the transactions whose recomputed `billingMonth` matches the requested month.

## Deployment

- **Frontend**: Push to `main` that touches `web/**` (and related web files) → GitHub Actions builds and deploys to GitHub Pages, including `openapi.json` and `/api/`.
- **Backend**: Push to `main` that touches `backend/**` or `infra/**` → `.github/workflows/deploy-backend.yml` builds handlers and runs `npx cdk deploy`. Manual path: `cd backend && npm run build` then `cd ../infra && npx cdk deploy`. Code-only Lambda zip updates are documented in `AGENTS.md`.
- CDK stack name: `SpendingsCategorizerStack`.
- PAT routes are new API Gateway routes, so they need a CDK deploy. Handler auth changes must ship on every user-data Lambda.
