# Task 08 — Retire Pierre sync in source

**Epic:** [Aletheia-0005](./Aletheia-0005.md)  
**Status:** Deferred  
**Depends on:** [07-feature-log-and-architecture.md](./07-feature-log-and-architecture.md)

## Description

Deferred. Lucas asked to leave Pierre enabled while he decides the webhook timing. Do not implement this task until he asks to disable Pierre.

Original plan, not executed:

- Pierre Lambda scheduled handler keeps evaluating payment reminders only. It no longer fetches Pierre transactions.
- `POST /pierre/sync` returns a gone/disabled response and does not call Pierre.
- Pluggy schedule continues import and limit alerts, and also evaluates payment reminders.
- Web and iOS remove Pierre key paste, Pierre key links, and Pierre sync calls.
- Account API still accepts stored keys so a later deploy does not have to migrate ciphertext in this task; the UI no longer asks for them.
- Historical `Pierre Sync` statements remain visible under Open Finance.

Do not deploy, do not disable the live Pierre EventBridge rule, and do not change `APNS_PRODUCTION`. Applying this task to production waits for Lucas.

## Acceptance criteria

- [ ] Source no longer calls the Pierre transactions API.
- [ ] Payment reminders still have a scheduled evaluator.
- [ ] Web and iOS Open Finance actions go through Pluggy.
- [ ] Manage Months still lists old Pierre sync statements.
- [ ] No AWS deploy is performed as part of this task.

## Reference

- `backend/src/handlers/pierre.ts`
- `web/src/pages/AccountsPage.tsx`
- `ios/src/screens/AccountsScreen.tsx`
