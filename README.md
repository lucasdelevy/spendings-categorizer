# Aletheia (Spendings Categorizer)

Authenticated spending app for bank statements and credit-card bills. CSV upload still runs in the client. Open Finance import runs on the Pluggy Lambda. Pierre no longer fetches transactions.

## What it does

- Google, Apple (iOS), and App Review demo email sign-in
- Family sharing with owner, admin, and member roles
- CSV upload with automatic bank vs card detection
- Keyword categorization, ignore lists, rename rules, and spending limits
- Accounts and cards, including rename and delete
- Pluggy Open Finance import into the same monthly statements
- Payment reminders with iOS push
- Dashboard with All / By Category views, pie chart, filters, and in/out/balance

Web is a Vite React app on GitHub Pages. iOS is an Expo app. Shared types and the categorization engine live in `packages/shared`.

## Current Open Finance path

- Nine Lambdas: auth, statements, categories, families, accounts, devices, reminders, pierre, pluggy
- Pluggy imports transactions (`POST /pluggy/sync` and `POST /pluggy/webhook`)
- `POST /pierre/sync` returns 410
- The Pluggy EventBridge rule exists and is disabled (`enabled: false`)
- The Pierre EventBridge rule still runs every 5 minutes and only evaluates payment reminders
- Web and iOS Accounts list, rename, and delete accounts. Connect, Sync now, and Disconnect are not mounted there

## Development

This repo is an npm workspace (`web`, `ios`, `packages/*`). Install from the root:

```bash
npm install
cd web && npm run dev
```

Web dev server: port 5173 at `/spendings-categorizer/`.

iOS setup: [`ios/README.md`](ios/README.md).

## Deploy

- **Web:** push to `main` when files under the Pages workflow path filters change (`web/src/**` and related web files). GitHub Actions builds and deploys GitHub Pages.
- **Backend:** push to `main` under `backend/**` or `infra/**` runs `.github/workflows/deploy-backend.yml` (CDK). Manual Lambda zip deploy is documented in [`AGENTS.md`](AGENTS.md).

Epics and tasks: [`docs/epics/`](docs/epics/). History: [`docs/HISTORY.md`](docs/HISTORY.md).
