# Task 04 — Scheduled import of collected Pluggy data

**Epic:** [Aletheia-0005](./Aletheia-0005.md)  
**Status:** Done  
**Depends on:** [03-sync-accounts-and-transactions.md](./03-sync-accounts-and-transactions.md)

## Description

Invoke the Pluggy Lambda on an EventBridge schedule every 5 minutes. Each run re-reads Items already stored (and Items returned by list, when allowed) and imports new transactions. The schedule does not `PATCH` Items and does not open bank sessions.

After each owner import, evaluate category limit alerts, matching the Pierre scheduled path.

Payment reminders stay on the Pierre schedule in this task so two Lambdas do not send the same reminder. After Pierre fetch was retired, reminders stayed on the Pierre schedule.

Infra source adds the schedule. Later CDK set that Pluggy rule to `enabled: false`. The Pierre rule stays enabled and evaluates payment reminders only.

## Current source

The 5-minute Pluggy rule is in `infra/lib/stack.ts` with `enabled: false`. Limit alerts still run after a Pluggy import (`POST /pluggy/sync` or webhook).

## Acceptance criteria

- [x] Scheduled event calls the Pluggy import for every owner that has a stored connection.
- [x] Scheduled import does not update Items at the institution.
- [x] Limit alerts run after an owner import.
- [x] Payment reminders are not moved yet.
- [x] CDK source includes the 5-minute Pluggy rule. The Pierre rule is unchanged.

## Reference

- `backend/src/handlers/pierre.ts` `handleScheduled`
- `infra/lib/stack.ts` `PierreSyncSchedule`
