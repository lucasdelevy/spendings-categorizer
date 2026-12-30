# Task 08 — Retire Pierre sync in source

**Epic:** [Aletheia-0005](./Aletheia-0005.md)  
**Status:** Done  
**Depends on:** [07-feature-log-and-architecture.md](./07-feature-log-and-architecture.md)

## Description

Pluggy sandbox import was verified first: a Pluggy Bank item returned a bank account and a credit card, and both returned transactions. After that, source stops using Pierre for transactions.

- Pierre Lambda scheduled handler keeps evaluating payment reminders only. It no longer fetches Pierre transactions.
- `POST /pierre/sync` returns 410 and does not call Pierre.
- Pluggy schedule continues import and limit alerts. Payment reminders stay on the Pierre schedule.
- Web and iOS remove Pierre key paste, Pierre key links, and Pierre sync calls.
- Account API still accepts stored keys so a later deploy does not have to migrate ciphertext in this task; the UI no longer asks for them.
- Historical `Pierre Sync` statements remain visible under Open Finance.

Do not deploy, do not disable the live Pierre Lambda or its EventBridge rule, and do not change `APNS_PRODUCTION`. Applying this task to production waits for Lucas.

## Acceptance criteria

- [x] Source no longer calls the Pierre transactions API.
- [x] Payment reminders still have a scheduled evaluator.
- [x] Web and iOS Open Finance actions go through Pluggy.
- [x] Manage Months still lists old Pierre sync statements.
- [x] No AWS deploy is performed as part of this task.

## Reference

- `backend/src/handlers/pierre.ts`
- `web/src/pages/AccountsPage.tsx`
- `ios/src/screens/AccountsScreen.tsx`
