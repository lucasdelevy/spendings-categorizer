# Agents Guide — Spendings Categorizer (Aletheia)

## Project Structure

```
├── web/                  # React frontend (Vite + Tailwind)
│   └── src/              # Pages, components, auth, i18n
├── ios/                  # Expo React Native app (iOS) — see ios/README.md
├── packages/shared/      # Shared types and categorization engine (@aletheia/shared)
├── backend/              # AWS Lambda handlers (TypeScript + esbuild)
│   ├── src/handlers/     # auth, statements, categories, families, accounts, devices, reminders, pierre, pluggy
│   └── src/services/     # Business logic (categoryService, statementService, pluggySyncService, etc.)
├── infra/                # AWS CDK infrastructure (API Gateway, Lambda, DynamoDB, EventBridge)
└── mock-data/            # Sample CSV files for local testing
```

This repo is an npm workspace. Run `npm install` from the root.

## Deploying Backend Changes

The backend runs on AWS Lambda (Node.js 20.x) in the CDK stack region. There are nine Lambda functions:

| Function Name                        | Handler File         | Routes |
|--------------------------------------|----------------------|--------|
| `spendings-categorizer-auth`         | `auth.handler`       | `/auth/google`, `/auth/apple`, `/auth/email`, `/auth/me`, `/auth/logout` |
| `spendings-categorizer-statements`   | `statements.handler` | `/statements`, `/statements/{id}`, `/statements/{id}/assign-account` |
| `spendings-categorizer-categories`   | `categories.handler` | `/categories`, `/categories/recategorize`, `/categories/rename`, `/categories/ignore`, `/categories/hide`, `/categories/apply` |
| `spendings-categorizer-families`     | `families.handler`   | `/families`, `/families/mine`, `/families/members`, `/families/members/{email}` |
| `spendings-categorizer-accounts`     | `accounts.handler`   | `/accounts`, `/accounts/{id}` |
| `spendings-categorizer-devices`      | `devices.handler`    | `/devices`, `/devices/{token}` |
| `spendings-categorizer-reminders`    | `reminders.handler`  | `/reminders`, `/reminders/{id}`, `/reminders/{id}/paid`, `/reminders/settings` |
| `spendings-categorizer-pierre`       | `pierre.handler`     | `/pierre/sync` returns 410; EventBridge every 5 minutes evaluates payment reminders only |
| `spendings-categorizer-pluggy`       | `pluggy.handler`     | `/pluggy/connect-token`, `/pluggy/items`, `/pluggy/items/{id}`, `/pluggy/sync`, `/pluggy/webhook`; EventBridge every 5 minutes exists with `enabled: false` |

Open Finance import runs on the Pluggy Lambda. After a Pluggy import, that Lambda also evaluates category limit alerts. The Pierre schedule does not fetch transactions.

### Code-only deploy (no infra changes)

When changing only backend TypeScript code (handlers, services, types), deploy directly to Lambda without CDK:

```bash
# 1. Build
cd backend && npm run build

# 2. Package — include the handler .mjs and .mjs.map files the function needs
cd dist/handlers
zip -j /tmp/<function-name>.zip <relevant-files>

# 3. Deploy
aws lambda update-function-code \
  --function-name <function-name> \
  --zip-file fileb:///tmp/<function-name>.zip
```

The AWS CLI uses its configured default region, the same region as the CDK stack.

Each Lambda bundles only the handler files it needs (see `exclude` patterns in `infra/lib/stack.ts`):

- **auth**: `auth.mjs`, `auth.mjs.map`
- **statements**: `statements.mjs`, `statements.mjs.map`
- **categories**: `categories.mjs`, `categories.mjs.map`, `statements.mjs`, `statements.mjs.map`
- **families**: `families.mjs`, `families.mjs.map`
- **accounts**: `accounts.mjs`, `accounts.mjs.map`
- **devices**: `devices.mjs`, `devices.mjs.map`
- **reminders**: `reminders.mjs`, `reminders.mjs.map`
- **pierre**: `pierre.mjs`, `pierre.mjs.map`, `statements.mjs`, `statements.mjs.map`
- **pluggy**: `pluggy.mjs`, `pluggy.mjs.map`, `statements.mjs`, `statements.mjs.map`, `accounts.mjs`, `accounts.mjs.map`

### Infrastructure deploy (new routes, env vars, resources)

When changing infrastructure (new Lambda functions, API routes, DynamoDB config, env vars):

```bash
cd backend && npm run build
cd ../infra && npm run deploy
```

`infra/package.json` maps `deploy` to `cdk deploy`. Pushes to `main` that touch `backend/**` or `infra/**` also run `.github/workflows/deploy-backend.yml`.

CDK stack name: `SpendingsCategorizerStack`.

## Deploying Frontend Changes

The frontend is a Vite React app hosted on GitHub Pages.

- **Local dev**: `npm install` at the repo root, then `cd web && npm run dev` (port 5173 at `/spendings-categorizer/`)
- **Production deploy**: push to `main` when Pages workflow path filters match (`web/src/**` and related web files). GitHub Actions builds and deploys.

## Key Backend Concepts

- **DynamoDB single-table design**: all data in `spendings-categorizer` table, keyed by `PK` (e.g., `USER#<userId>` or `FAMILY#<id>`) and `SK`. `userId` is the first OAuth `sub` (Google or Apple).
- **Category config** (`SK: "CATCONFIG"`): holds keyword-to-category mappings, ignore patterns, and rename rules
- **Statements** (`SK: "STMT#<yearMonth>#<type>#<timestamp>"`): hold parsed transactions with their current category assignment. `type` is `bank`, `card`, or `family`. Solo and family use the same SK shape; family vs solo only changes the PK. `GET /statements/{id}` merges every active record for that month.
- **Pluggy connections** (`SK: "PLUGGY#<itemId>"`): stored Open Finance Items. Deleting a Pluggy-linked account writes `PLUGGYSKIP#<pluggyAccountId>` so the next sync does not recreate it.
- **`applyCategoryConfig`**: re-runs keyword matching on all transactions for a month; uses longest-keyword-wins strategy

## Feature Log Convention

Every major feature must be documented in these files:

1. **`docs/HISTORY.md`** — Append a new `## Phase N: Title` section describing the feature, key decisions, and technical changes.
2. **`web/src/pages/AboutPage.tsx`** — Add a corresponding entry to the `featureLog` array (with `phase`, `title`, and `description` i18n keys following the `about.features.phaseNTitle` / `about.features.phaseNDesc` pattern).
3. **`web/src/i18n/en.ts`** — Add the English title and description under `about.features.phaseNTitle` / `about.features.phaseNDesc`.
4. **`web/src/i18n/pt-BR.ts`** — Add the Portuguese title and description under the same keys.
5. **`ios/src/screens/AboutScreen.tsx`** — Add the phase id to the `PHASES` list.
6. **`ios/src/i18n/en.ts`** and **`ios/src/i18n/pt-BR.ts`** — Add the same title and description keys.
