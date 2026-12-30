# Task 04 — Scheduled import of collected Pluggy data

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Pending  
**Depends on:** [03-sync-accounts-and-transactions.md](./03-sync-accounts-and-transactions.md)

## Description

Invoke the Pluggy Lambda on an EventBridge schedule every 5 minutes. Each run re-reads Items already stored (and Items returned by list, when allowed) and imports new transactions. The schedule does not `PATCH` Items and does not open bank sessions.

After each owner import, evaluate category limit alerts, matching the Pierre scheduled path.

Payment reminders stay on the Pierre schedule in this task so two Lambdas do not send the same reminder. The retirement task moves reminders when Pierre sync stops.

Infra source adds the schedule. Do not deploy it.

## Acceptance criteria

- [ ] Scheduled event calls the Pluggy import for every owner that has a stored connection.
- [ ] Scheduled import does not update Items at the institution.
- [ ] Limit alerts run after an owner import.
- [ ] Payment reminders are not moved yet.
- [ ] CDK source includes the 5-minute Pluggy rule. The Pierre rule is unchanged.

## Reference

- `backend/src/handlers/pierre.ts` `handleScheduled`
- `infra/lib/stack.ts` `PierreSyncSchedule`
