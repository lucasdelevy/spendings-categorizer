# App History — Spendings Categorizer (Aletheia)

## Current system

The phases below are a log of what landed at the time. Live behavior today:

- Nine Lambdas: auth, statements, categories, families, accounts, devices, reminders, pierre, pluggy.
- Open Finance import runs on the Pluggy Lambda (`POST /pluggy/sync` and `POST /pluggy/webhook`). Limit alerts run after a Pluggy import.
- `POST /pierre/sync` returns 410. Pierre no longer fetches transactions.
- The Pluggy EventBridge rule exists in CDK with `enabled: false`.
- The Pierre EventBridge rule still runs every 5 minutes and only evaluates payment reminders.
- Web and iOS Accounts list, rename, and delete accounts. Connect, Sync now, and Disconnect are not mounted. The reconnect banner lists connection names and does not open the Connect widget.
- iOS dashboard pull-to-refresh still posts `/pluggy/sync`. Web has no Sync button.
- Signed-in web and iOS both create, list, and revoke personal access tokens. Default scope is `read`; `categorize` is optional.
- `GET /statements` follows DynamoDB pagination and returns every stored month. Web and iOS open on the current calendar month from today's date, even when that month has no stored statements. Card billing months and purchase dates are unchanged.

## Phase 1: Python Scripts (stateless, CLI)

The project started as two standalone Python scripts for personal use:

- `categorizar.py` — processed Nubank bank statement CSVs (Portuguese headers, Brazilian decimal separators), categorized transactions by keyword matching, and produced a categorized CSV with subtotals.
- `categorizar_cartao.py` — same concept but for Nubank credit card statements (English headers, installment parsing).

Key decisions:
- Rule-based categorization using keyword matching in transaction descriptions.
- Brazilian Portuguese category names (user-facing).
- Ignored internal transfers (RDB applications/redemptions) to avoid skewing totals.
- Added a rename map to normalize merchant names (e.g., "HAYASHI COMERCIO..." → "Frutaria Vargem Bonita").

## Phase 2: React Static App on GitHub Pages (stateless, client-side)

Migrated to a React + TypeScript + Vite web app for easier access (no Python install required). All processing happens client-side in the browser.

Stack: React 18, TypeScript, Vite, Tailwind CSS, Recharts, Papa Parse.

Structure:
- `src/engine/` — categorization logic ported from Python (bankCategorizer, cardCategorizer, familyCategorizer, csvParser, categories)
- `src/components/` — UI components (TabBar, CSVUploader, FamilyUploader, SpendingPieChart, TransactionTable, SummaryBar)
- Three tabs: "Gasto Familiar" (primary, multi-file), "Extrato Banco", "Cartão Crédito"

Key decisions:
- All code identifiers in English; user-facing strings in Portuguese.
- "Gasto Familiar" tab merges bank + card statements, deduplicates credit card bill payments from bank outflows, and tracks transaction source.
- Categories split: "Transporte" was divided into "Carro" and "Gasolina" for better granularity.
- Deployed to GitHub Pages via GitHub Actions (build on push to main).
- GitHub repo: `lucasdelevy/spendings-categorizer`

## Phase 3: Stateful App with Auth + DynamoDB

Added a backend to persist categorized statements across sessions and support multi-user access.

Stack additions: AWS CDK, Lambda (Node.js 20), API Gateway HTTP API, DynamoDB, Google Sign-In, jose (JWT).

Architecture:
- Frontend remains on GitHub Pages (no change to deploy flow).
- Backend: two Lambda functions (auth, statements) behind an HTTP API Gateway.
- DynamoDB single-table design with composite PK/SK (see ARCHITECTURE.md).
- Google Sign-In for authentication; JWT sessions (7-day TTL).

Key decisions:
- Used googleId directly as userId (no mapping table) for simplicity. Later Apple and Google identities that share an email became one user; `userId` is the first OAuth `sub`.
- Statement natural key was `YYYYMM#type` at this phase. Live keys are `STMT#<YYYYMM>#<type>#<timestamp>`; month reads merge every active record.
- No GSI needed; JWT carries both userId and sessionId for direct lookups.
- CDK for infrastructure-as-code, deployed to AWS account 905418115093 (us-east-1).
- CORS restricted to GitHub Pages origin + localhost for dev.

## Phase 3.1: Soft-Delete + Month Management

Added soft-delete semantics: statements are marked `status: "overridden"` instead of being physically removed from DDB. This preserves history and supports re-upload workflows.

Also added:
- "Gerenciar Meses" management page (list, view, soft-delete per month).
- Month auto-detection from uploaded CSV dates.
- `SaveConfirmBar` component for month confirmation before saving.

## Phase 4: Family Sharing

Introduced a Family abstraction so multiple users can share and view combined spendings.

Key changes:
- New DDB record types: `FAMILY#<familyId>/META`, `FAMILY#<familyId>/MEMBER#<userId>`, `EMAILFAM#<email>/LINK`.
- Family lifecycle: create → add members by email → auto-link on Google login.
- Statements scope: users in a family store uploads under `FAMILY#<familyId>` instead of `USER#<userId>`. At this phase each user's upload was separate (`STMT#<YYYYMM>#<userId>`), merged at read time. Live keys are `STMT#<YYYYMM>#<type>#<timestamp>` in both modes.
- Solo mode preserved: users without a family continue to work as before (backward compatible).
- Each transaction carries `uploadedBy: { userId, name, picture }` for avatar attribution in the UI.
- New "Família" management page for creating families and adding/removing members.
- New Lambda function (`families`) with dedicated API Gateway routes.

## Phase 5: Category Management

Moved category rules from hardcoded frontend constants to DynamoDB, enabling per-family (or per-user) customization.

Key changes:
- New DDB record `CATCONFIG` (PK = `FAMILY#<familyId>` or `USER#<userId>`, SK = `CATCONFIG`) stores all category rules: bank/card categories with keywords and colors, ignore lists, and rename maps.
- On first access, config is seeded from the hardcoded defaults so existing behavior is preserved.
- New "Categorias" management page with Bank/Card tabs, allowing users to create/edit/delete categories, manage keywords (as chips), set colors, manage ignore patterns, and manage payee rename mappings.
- Categorization engine refactored: `processBankCSV` and `processCardCSV` accept an optional config parameter. When the user's config is loaded from the API, it overrides the hardcoded defaults.
- Transaction re-categorization: each transaction row in the table has a tag icon button that opens a category picker. Selecting a new category updates the stored statement in DDB and adds the original description as a keyword to the chosen category for future imports.
- New Lambda function (`categories`) with `GET /categories`, `PUT /categories`, and `POST /categories/recategorize` routes.
- Added GitHub Actions CD workflow for backend: `deploy-backend.yml` triggers on `backend/**` or `infra/**` changes, uses OIDC to assume an IAM role, and runs `cdk deploy`.
- Frontend deploy workflow updated with path filters so it only triggers on frontend changes.

## Phase 6: Transaction Filters

Added a collapsible filter bar to the transaction table for more granular analysis.

Key changes:
- New `TransactionFilters` component with amount range (min/max), date range, and owner multi-select.
- Filters are combinable and recompute category totals/counts in real time.
- Filter panel toggles via a button in the table header, collapses to save space when not in use.

## Phase 7: Dark Mode & i18n

Added dark mode support and internationalization across the entire app.

Dark mode:
- Tailwind CSS class-based dark mode (`darkMode: "class"`) with a `ThemeContext` provider.
- Persists preference in `localStorage`, defaults to system preference via `prefers-color-scheme`.
- Sun/moon toggle; all pages and components styled with `dark:` utility classes.

i18n:
- `react-i18next` with full EN and PT-BR translation files covering all pages and components.
- Language switcher with flag emojis (Brazilian flag for PT-BR, US flag for EN-US).
- Browser language auto-detection via `i18next-browser-languagedetector`.

## Phase 8: Sidebar Navigation & Rebrand to Aletheia

Redesigned navigation and established the app's visual identity.

Navigation:
- Replaced the crowded header button row with a hamburger-triggered side menu that slides in from the left.
- Side menu sections: preferences (language switcher + dark mode toggle with label), page navigation (Categories, Family, Manage Months with icons), and user profile (avatar, name, email, logout) pinned to the bottom.
- Sidebar and header are consistent across all pages (dashboard, categories, family, manage months). Sub-pages removed their standalone wrappers and render inside the shared layout.

Rebrand:
- App renamed from "Spendings Categorizer" to **Aletheia** (ἀλήθεια — Greek for "unconcealment").
- Tagline: "Reveal what was concealed" (EN) / "Revele o que estava oculto" (PT-BR), displayed in italic with faded color.
- Mirrored Greek script "Ἀλήθεια" rendered as a ghosted reflection next to the title at 10% opacity.
- Custom favicon: indigo rounded square with a white serif Α (Greek capital alpha).
- Subtle dot-grid background pattern using indigo at ~4.5% opacity (light) / ~7% (dark), fixed position.
- Repository and package name remain `spendings-categorizer`; docs reference "Spendings Categorizer (Aletheia)".

## Phase 9: Hide/Unhide Transactions

Added a per-transaction hide toggle that grays out individual transactions and excludes them from all financial calculations.

Key changes:
- New `hidden?: boolean` field on `TransactionItem` (backend) and `Transaction` (frontend) types.
- Eye-slash button on each transaction row toggles visibility. Hidden rows render at 40% opacity with strikethrough on payee and amount.
- Hidden transactions are excluded from category subtotals, summary bar totals (income, expenses, balance), pie chart, and daily spending chart.
- New `POST /categories/hide` backend endpoint toggles the `hidden` flag and recalculates the stored summary.
- Backend `GET /statements/{id}` skips hidden transactions when computing totals but still returns them in the response for rendering.
- Category accordion headers show a hidden-count badge (eye-slash icon + number) when any transactions in that category are hidden.
- Summary bar gains a conditional "Hidden" card showing the total hidden count, which appears only when at least one transaction is hidden.
- CDK stack updated with new API Gateway route; also fixed `routeSettings` casing (`ThrottlingBurstLimit`/`ThrottlingRateLimit`) to satisfy updated CloudFormation validation.

## Phase 10: Month Navigator Redesign

Replaced the native `<select>` dropdown for month selection with a centered, gesture-driven month navigator.

Key changes:
- Large centered month title (full name, e.g. "April 2026") with left/right chevron arrows for sequential navigation.
- Dot timeline indicator below the title: one dot per available month, active month shown as an elongated indigo pill, other months as small gray circles that are directly clickable.
- Touch swipe support for mobile: horizontal swipe on the month area navigates to adjacent months (50px threshold).
- macOS trackpad integration: two-finger horizontal swipe fires month navigation via accumulated `wheel` `deltaX`, with 80px threshold and 400ms cooldown to prevent multi-fire.
- Keyboard arrow keys: `←`/`→` navigate months from anywhere on the dashboard (skipped when focus is inside form inputs).
- In-memory month cache (`Map<string, StatementResult>` in a `useRef`): previously loaded months are served instantly from cache on navigation, avoiding redundant API calls. Cache is invalidated per-month on mutations (save, recategorize, rename, ignore, hide, delete) and cleared entirely when category config changes.
- `formatYearMonth` updated from `month: "short"` to `month: "long"` for full month names across all locales.

## Phase 11: Pierre Open Finance Integration

Integrated Pierre Finance API for automatic transaction syncing via Open Finance, running alongside existing CSV uploads.

Key changes:
- New Lambda function (`spendings-categorizer-pierre`) with two trigger modes: EventBridge scheduled rule (every 5 minutes) for automatic sync, and `POST /pierre/sync` API Gateway route for manual sync.
- New `pierreService` handles Pierre API communication: fetches transactions, triggers manual bank sync, and maps Pierre's data model to `TransactionItem`.
- New `dedupService` provides shared cross-source deduplication used by both Pierre sync and CSV upload. Uses (date, amount) grouping with word-level Jaccard description similarity (threshold 0.3) to match transactions regardless of origin.
- Pierre sync runs two-pass dedup: Pass 1 uses `externalId` for Pierre-vs-Pierre exact matching, Pass 2 uses fingerprint matching for Pierre-vs-CSV overlap detection.
- CSV upload (`POST /statements`) now also deduplicates incoming transactions against existing data before saving, preventing double-counting when Pierre has already synced the same transactions.
- New `origin` field (`"csv" | "openfinance"`) on `TransactionItem` and `Transaction` types distinguishes transaction sources. New `externalId` field stores Pierre's transaction UUID for reliable re-sync dedup.
- Subtle origin indicator ("API" / "CSV") added to each transaction row in the UI, positioned near the hide button with low-opacity styling.
- Owner guard on the manual sync endpoint: only the user whose Google `sub` matches `PIERRE_USER_ID` env var can trigger manual syncs. EventBridge path is internal-only.
- Each sync covers current month + previous month to catch late-posting transactions near month boundaries, with a 1-day startDate buffer to work around Pierre's date filtering behavior.

Later: Pluggy replaced Pierre as the Open Finance importer. `POST /pierre/sync` returns 410. The Pierre schedule still evaluates payment reminders.

## Phase 12: Category Spending Limits

Added per-category spending limits with visual progress tracking and breach notifications on the dashboard.

Key changes:
- New `CategoryLimit` type (`{ amount: number; period: "daily" | "weekly" | "monthly" }`) added as an optional `limit` field on `CategoryEntry` in both backend and frontend types. Stored in the existing `CATCONFIG` DynamoDB record — no schema migration or new API routes needed.
- Categories page gains a "Spending Limit" section inside each expanded category accordion: a dashed "Set limit" button that, once clicked, shows an amount input and period dropdown (daily/weekly/monthly), with a "Remove limit" action.
- Daily and weekly limits are projected to a monthly equivalent for comparison against the month's totals (`daily × daysInMonth`, `weekly × daysInMonth / 7`).
- Transaction table category headers display a slim color-coded progress bar (green < 75%, amber 75–99%, red ≥ 100%) with a label showing spent vs budget and percentage.
- Summary bar gains a "Limits Exceeded" card (red) that appears when one or more categories have breached their limit.
- Dashboard shows a red alert banner listing all breached category names when any limits are exceeded.
- Full i18n support (EN + PT-BR) for all new strings.

## Phase 14: Bank Accounts & Cards Management

Introduced first-class bank account and credit card entities so transactions can be tied to a specific account, card statements are bucketed by their closing day (vencimento), and the Pierre Open Finance integration can sync multiple cards/accounts in parallel using per-account API keys.

Key changes:
- New DDB record `ACCT#<accountId>` (PK = `FAMILY#<familyId>` or `USER#<userId>`) with fields `accountId`, `name`, `type` (`bank` | `card`), optional `closingDay` (default 30 for cards) and `dueDay`, plus an optional encrypted `apiKeyEncrypted` blob and a non-sensitive `apiKeyHint` (last-4 mask).
- API keys are encrypted at rest with AES-256-GCM keyed off the new `ACCOUNT_KEY_SECRET` Lambda env var, persisted in the format `v1:<iv>:<tag>:<ct>` (all base64). The plaintext key is **never** returned to the frontend; the accounts API only exposes a `hasApiKey: boolean` and `apiKeyHint`. Decryption happens exclusively inside the Pierre sync Lambda.
- New `accounts` Lambda (`spendings-categorizer-accounts`) with `GET/POST /accounts` and `PUT/DELETE /accounts/{id}` routes. CDK stack updates wire the Lambda, route group, IAM grants, and `ACCOUNT_KEY_SECRET` env var (provided through GitHub Secrets / local `.env`).
- `TransactionItem` (backend) and `Transaction` (frontend) gain optional `accountId` and `billingMonth` fields. On `POST /statements`, if an `accountId` is provided, the handler computes each transaction's `billingMonth` from the card's `closingDay` and groups the save into the appropriate `STMT#<YYYYMM>#…` records — so post-closing-day transactions automatically land in the next month's bill.
- `GET /statements/{id}` now consults neighbouring months for cards with closing days and merges only the transactions whose computed `billingMonth` matches the requested month, so legacy data without a stored `billingMonth` still displays under the correct bill window.
- Pierre sync rewritten around per-account API keys: scheduled and manual syncs iterate every account that has a stored encrypted key, decrypt it on the fly, and tag synced transactions with that `accountId`. The legacy `PIERRE_API_KEY` env var still works as a fallback when set. Manual sync no longer requires `PIERRE_USER_ID` — any user with at least one account-level API key (or the env-var operator) can trigger a sync.
- New "Contas e Cartões" sidebar entry and `AccountsPage` in the frontend (`useAccounts` hook) with full CRUD: name, type toggle, closing day input, masked API key field with "Remove key" action and a "leave empty to keep current" placeholder when editing.
- `SaveConfirmBar` lets the user assign each uploaded CSV to one of their accounts before saving (auto-selects when only one matching account exists, shows "No bank/card account configured" when none match). The saved transactions then carry the `accountId` so card billing-month bucketing works on subsequent reads.
- `TransactionTable` shows a small uppercase chip with the account name next to each transaction's payee.
- `POST /statements/{id}/assign-account` endpoint and a new "Account" column on the Manage Months page let users retroactively (re)assign a saved statement to an account. The handler re-tags every transaction with the new `accountId`, recomputes per-tx `billingMonth` against the new card's closing day, and splits the record across statement months when needed (any transactions whose computed `billingMonth` differs from the record's month are migrated into a new statement record under the right month and removed from the original; the original is soft-deleted if it ends up empty).
- The list endpoint (`GET /statements`) now exposes `accountId` (single value when all txs share one) and `mixedAccounts` so the Manage Months UI can show the current assignment and warn before overwriting heterogeneous data.
- Full EN + PT-BR translations for the new page, sidebar entry, save bar copy, and error strings.

Later: Accounts no longer asks for a Pierre key. Pluggy import matches or creates local accounts. Accounts offers rename and delete.

## Phase 13: Flat Transactions View & Date-Sort Fix

Added a new top-level view of all transactions for the month, sorted by date, alongside the existing per-category accordion. Also fixed transaction ordering in the per-category view, where older transactions were appearing above newer ones.

Key changes:
- New `mode` prop on `TransactionTable` (`"all" | "byCategory"`, default `"byCategory"`) — keeps a single component, with a flat-table branch that lists every transaction in one table sorted newest-first and shows the category as a colored cell.
- Dashboard `Transactions` section gains a small segmented control: **All** (default) shows the flat list; **By Category** shows the existing accordion. Filter bar, action menu (recategorize / rename / ignore), hide toggle, and avatars/origin label work identically in both modes.
- Extracted `TransactionRow` and `TableHeaderRow` helpers inside `TransactionTable` so the row markup is shared between modes (with a conditional `Category` column only rendered in flat mode).
- New `src/utils/dates.ts` with `parseDateToNum`, `compareDatesAsc`, and `compareDatesDesc`. Handles `DD/MM/YYYY`, `YYYY-MM-DD`, and ISO `YYYY-MM-DDTHH:MM:SS.sssZ` uniformly.
- Replaced `a.date.localeCompare(b.date)` in `bankCategorizer`, `cardCategorizer`, and `familyCategorizer` with `compareDatesDesc`. The previous `localeCompare` was string-comparing mixed date formats (e.g., bank `21/04/2026` vs card `2026-04-21`), which placed older items above newer ones once data from both sources was merged.
- `App.tsx` `remoteToResult` now also sorts each category's transactions newest-first after rebuilding from the backend payload.
- `TransactionFilters` now imports the shared `parseDateToNum` instead of defining its own.
- New `table.category` and `app.tabAllTransactions` / `app.tabByCategory` i18n keys (EN + PT-BR).

## Phase 15: Open Finance Key Reconnect

Pierre API keys expire, and the 5-minute sync then fails silently from the user's point of view. There is no Pierre OAuth or key-rotation API, so reconnect stays a manual paste — but the app now detects the failure and walks the user through it.

Key changes:
- Pierre sync classifies `expired_api_key` / `invalid_api_key` responses and sets `apiKeyStatus: "expired"` on the affected account records. A successful sync, or saving a new key, clears the flag.
- `GET /accounts` exposes `apiKeyExpired` (never the key itself).
- Dashboard and Accounts pages show a reconnect banner with a button that opens https://pierre.finance/api-key. On iOS, expired accounts also get an in-place paste field so the new `sk-…` key can be saved without leaving the app.

Later: Pierre fetch is off. The reconnect banner lists Pluggy connections that need reconnect and does not open Connect.

## Phase 16: Limit Breach Push Notifications

At this phase, Pierre's 5-minute sync also evaluated category spending against each category's limit and could send an iOS push when spend crossed a user-defined percent (default 80%).

Key changes:
- `CATCONFIG` gains optional `limitAlertPercent` (1–100, default 80), editable on web and iOS Categories. `GET/PUT /categories` round-trips the field.
- New `DEVICE#<token>` records under `USER#<userId>` store APNs device tokens. `POST /devices` registers; `DELETE /devices/{token}` unregisters on sign-out. Family owners notify every active member who has a registered device.
- After each Pierre sync (scheduled or manual), the worker totals the current and next billing months (America/Sao_Paulo), compares spend to the monthly-equivalent limit, and sends an APNs alert for newly crossed thresholds. Dedup records `LIMITALERT#<YYYYMM>#<category>` ensure one push per category per month until spend drops back below the line and crosses again.
- Sending uses APNs HTTP/2 from the Pierre Lambda (`APNS_KEY_ID`, `APNS_KEY_P8`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, `APNS_PRODUCTION`). Local/dev device installs use the sandbox environment.
- iOS requests notification permission after sign-in via `expo-notifications` and registers the native device token.

Later: limit alerts run after a Pluggy import on the Pluggy Lambda, which holds the APNs env vars for those pushes. Pierre still holds APNs env for reminder pushes.

## Phase 17: Unmatched Transactions Stay Sem Categoria

CSV imports have always used keyword matching and fallen back to **Sem Categoria**. Pierre Open Finance sync (`02d68cf`) kept Pierre/Pluggy's own category labels when no keyword matched, which created extra dashboard groups that were not in the user's category list.

Key changes:
- Pierre mapping no longer copies Open Finance category names. Unmatched transactions are stored as `Sem Categoria`.
- Month apply (`POST /categories/apply`) uses the same rule: keyword match wins; otherwise keep the category only if it already exists in `CATCONFIG`; unknown labels fall back to `Sem Categoria`. Manual tags on existing categories are preserved.
- Opening a month re-applies rules, so previously imported Pierre categories collapse into Sem Categoria unless a keyword matches.

## Phase 18: Account Deletion & Sign in with Apple

App Store review needs in-app account deletion (Guideline 5.1.1(v)) and Sign in with Apple whenever a third-party login such as Google is offered on iOS (Guideline 4.8). Telos hit both; Aletheia ships them together.

Key changes:
- `POST /auth/apple` verifies the native identity token (JWKS, audience = bundle ID `com.lucasdelevy.aletheia`). Google and Apple identities that share an email are linked via `EMAILUSER#<email>` so they become one user.
- `DELETE /auth/me` hard-deletes the signed-in user's partition (`PROFILE`, sessions, devices, solo statements, category config, accounts, limit alerts) and the email lookup. Family members are removed; a remaining active member is promoted if the leaver was the owner; a sole remaining owner dissolves the family.
- iOS login shows the system Sign in with Apple button above Google. Web stays Google-only. Both clients expose **Delete account** in the side menu with a confirmation.
- Native Sign in with Apple does not need a Services ID or Sign in with Apple key — only the App ID capability.

## Phase 19: Family Admins

Family sharing had a single owner who could invite or remove people, while every member could already edit shared categories and hide transactions. Admins close that gap: they get the same powers as the owner except deleting the family itself.

Key changes:
- Member role is now `owner | admin | member`. Owners and admins (managers) can invite/remove members, rename the family, promote an active member to admin, edit categories, hide/recategorize, manage accounts, delete statements, and trigger Open Finance sync. At this phase that sync was Pierre. Live `POST /pierre/sync` returns 410; Pluggy sync is the import path. Regular members can view shared data and upload their own statements.
- `PUT /families/members/{email}` with `{ role: "admin" }` promotes a member. iOS: swipe right on a member card (same gesture as tagging a transaction). Web: **Make admin**. Pending invites cannot be promoted.
- `DELETE /families` is owner-only and wipes the family partition after clearing each member's `familyId`.
- `GET /auth/me` now includes `familyRole` so clients hide mutation controls instead of showing 403s.

## Phase 20: Email Sign-In for App Review

App Review needs a username and password. Everyday users still sign in with Apple or Google. Email login is a review-only path: `POST /auth/email` accepts the demo account, creates it if needed, and seeds August and September 2026 sample statements so the dashboard is not empty.

Key changes:
- iOS and web login screens add email and password under Apple/Google.
- There is no public email sign-up. Other addresses are rejected.
- Demo data is written once (`DEMOSEED`) on first successful login.

## Phase 21: Payment Reminders

Family admins needed a place for recurring bills (rent, utilities) that is not a bank account. Each reminder is a name plus a day of the month. Paid/unpaid is stored per calendar month so previous months stay visible. A push goes out on the due day at the time each user picks (America/Sao_Paulo, default 09:00).

Key changes:
- `REMINDER#<id>` under the family or solo PK; `REMINDEROCC#<YYYYMM>#<id>` for paid history; `PROFILE.reminderNotifyTime` per user.
- GET is open to every member. Create/edit/delete require a family manager (solo users can always mutate). Any member can toggle paid.
- Pierre's 5-minute schedule evaluates due reminders even when there is no Open Finance key, and sends APNs once per user per reminder per month.

## Phase 22: Reminder Recurrence

Payment reminders were monthly-only, with one row per template and a month picker. Creation now takes a first due date and a recurrence (once, monthly, or yearly). The list expands those series into occurrences for the current month plus the next eleven, so you mark a specific date paid instead of a calendar month.

Key changes:
- Reminder records store `startDate` (`YYYY-MM-DD`) and `recurrence`. Legacy rows without those fields still behave as monthly from `createdAt` + `dayOfMonth`.
- Paid/push keys are `REMINDEROCC#<YYYY-MM-DD>#<id>` and `REMINDERPUSH#<YYYY-MM-DD>#<id>#<userId>`; month-based keys from phase 21 are still read.
- `GET /reminders` returns `months` (grouped occurrences) and `series` (for edit). Create/edit is a separate view from the occurrence list.
- Pierre still sends one push per user per due date; paid checks use the occurrence date.

## Phase 23: Pluggy Connect and Sync

Bank connections go through Pluggy. The Pluggy client id and secret stay on the server. At this phase, web and iOS asked the backend for a short-lived Connect Token, opened the Pluggy widget, and sent the resulting Item id back so Aletheia could store the connection and import transactions into the existing statements.

Key changes:
- New `spendings-categorizer-pluggy` Lambda with `PLUGGY_CLIENT_ID` and `PLUGGY_CLIENT_SECRET`. Routes: `POST /pluggy/connect-token`, `GET`/`POST /pluggy/items`, `DELETE /pluggy/items/{id}`, `POST /pluggy/sync`.
- Connections are stored as `PLUGGY#<itemId>` under the family or solo user. The public projection never includes the client secret or the Pluggy API key.
- Manual and scheduled sync match or create local accounts, keep card closing-day billing months, and write `Pluggy Sync (...)` statements with the same category, ignore, rename, and dedup rules. Origin stays `openfinance`.
- A 5-minute Pluggy schedule was added to import transactions Pluggy has already collected and then run category limit alerts. Payment reminders stay on the Pierre schedule. Live CDK later set that Pluggy rule to `enabled: false`.
- `POST /pluggy/webhook` imports a stored Item when Pluggy reports an update.
- Pierre no longer fetches transactions. `POST /pierre/sync` returns 410, the Pierre schedule only evaluates payment reminders, and web and iOS no longer ask for a Pierre key. Historical `Pierre Sync` statements stay visible.

Later: Phase 24 removed the Connect, Sync now, and Disconnect actions from Accounts.

## Phase 24: Rename and Delete Accounts

The Accounts screen no longer offers the Pluggy connect flow. Connect bank, Sync now, and Disconnect are gone on web and iOS. Each account now has Rename and Delete, so duplicate Pierre and Pluggy rows can be cleaned up and a Pluggy-assigned name can be replaced. The dashboard reads the saved account name.

Key changes:
- Web and iOS Accounts drop the Pluggy connection panel and those three actions. Existing accounts stay until the user deletes them.
- Rename uses the existing `PUT /accounts/{id}` name field. Sync matches by Pluggy account id and does not overwrite a saved name.
- `DELETE /accounts/{id}` stores the Pluggy account id as `PLUGGYSKIP#<id>` before removing the local row. The next sync skips that Pluggy account, so it does not come back with the Pluggy name.
- Production skip-on-delete needs the accounts and Pluggy Lambdas deployed with this change.

Current Accounts UI: web and iOS list Pluggy vs other accounts, rename, delete, and (on web) create a manual account. `PluggyConnectionsPanel` and `PluggyConnectModal` remain in the tree and are not imported by any page or screen. The reconnect banner lists names and does not open Connect (`onManageAccounts` is not passed). iOS Accounts pull-to-refresh reloads accounts and connections. iOS Dashboard pull-to-refresh still posts `/pluggy/sync`.

## Phase 25: Personal Access Tokens

Signed-in users can mint a named API token for Muse or another agent. Tokens default to read-only, can optionally receive a `categorize` scope, are hashed at rest, shown once, and revoked without signing out of the apps.

Key changes:
- Public OpenAPI and a short human reference ship as static GitHub Pages files (`openapi.json` and `/api/`). They describe session JWT auth, PAT bearer auth, the read allowlist, the categorize write scope, 401/403, family vs solo scoping, and URL-encoding of `#` in statement ids.
- `GET`/`POST /auth/tokens` and `DELETE /auth/tokens/{id}` require a session JWT. The secret uses the `aletheia_pat_` prefix. DynamoDB stores a SHA-256 hash, a last-four hint, `userId`, scopes, and optional expiry.
- Shared request auth accepts the existing session JWT or a PAT. Read tokens may call the documented GET allowlist. `categorize` also allows `PUT /categories`, recategorize, rename, hide, and apply. `POST /categories/ignore` stays blocked because it removes matching transactions. Account changes, family admin, Pluggy connect/sync, statement import or delete, and account deletion stay session-only.
- For PAT callers, `GET /categories` does not seed or migrate config and ignores push-token headers.
- Production needs a CDK deploy for the new token routes and a handler update on every user-data Lambda.

## Phase 26: API Access on iOS

The iOS app can create, list, and revoke personal access tokens the same way as the web API access screen. After sign-in, the drawer lists **API access** / **Acesso à API** after Manage Months and above About.

Key changes:
- New iOS screen calls `GET`/`POST /auth/tokens` and `DELETE /auth/tokens/{id}` with the session JWT already stored in SecureStore.
- Create defaults the name to `Muse` and the scope to `read`. **Allow category updates** adds `categorize`. The secret is shown once and can be copied.
- The token list shows name, last-four hint, scopes, created time, and last used time. Revoke asks for confirmation.
- English and Portuguese strings match the web API access copy.

## Phase 27: Full month list and current-month open

`GET /statements` used to stop after the first DynamoDB Query page. A family partition larger than 1 MB dropped later months, so the apps treated October as the newest month and opened there. Listing now follows `LastEvaluatedKey` until every stored month is returned. After the list loads, web and iOS open the current calendar month when that month exists, and otherwise the newest available month. Card closing-day billing months and December purchase dates on the next bill are unchanged.

Key changes:
- `listStatements` and `getMonthStatements` loop on `ExclusiveStartKey` / `LastEvaluatedKey`.
- Web `App.tsx` and iOS `useDashboard` pick the open month with `pickOpenMonth`: current calendar month if present, else the newest stored month.
- Production listing stays truncated until the statements Lambda, and any Lambda that lists statements such as categories, is updated with this code.

## Phase 29: Hide later installments

The dashboard transaction list mixed one-off charges, first parcels, and later parcels from earlier purchases. Web and iOS now have a filter that hides later parcels (`N/M` where `N > 1`) and keeps non-installment rows and first parcels (`1/M`) visible. The filter starts off, so the full list still shows. First parcels use an indigo tag and later parcels use an amber tag. Summary totals, the pie chart, and the daily chart stay on the full bill, matching the other list filters. Category header totals inside the table follow the filtered rows.

Key changes:
- Shared `isLaterInstallment` / `installmentKind` parse the stored `installment` field.
- Web and iOS `TransactionFilters` add a hide-later-installments control used by both All and By Category lists.
- Web installment cells and iOS installment chips mark first parcels differently from later parcels.

## Phase 28: Dashboard opens on the current calendar month

After the full month list landed, a later billing month could still win. Future card installments are stored under February 2027, so a client that opened the newest stored month showed February on 1 January 2027. Web and iOS now open the current calendar month from today's date. If that month has no statement yet, they still select that calendar month rather than a later billing month. Card closing-day billing assignment is unchanged.

Key changes:
- Shared `pickOpenMonth` always returns the current calendar month.
- Web `App.tsx` and iOS `useDashboard` keep that month selected after `GET /statements` loads, including when the current month is missing from the list.
- iOS clears the dashboard splash when the current month has no stored statements, so an empty current month still opens.


