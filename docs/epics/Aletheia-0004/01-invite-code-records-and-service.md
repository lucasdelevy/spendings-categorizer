# Task 01 — Invite code records and service

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Not started  
**Depends on:** Open decisions that affect stored fields (expiry, single-use vs reusable, email binding, revocation) recorded in the epic

## Description

Add persistence for app-gate invite codes in the existing DynamoDB table. This commit does not mint codes over HTTP, does not change `POST /auth/google`, `POST /auth/apple`, or `POST /auth/email`, and does not change web or iOS login.

Follow the single-table pattern in `docs/ARCHITECTURE.md` (`PK` / `SK`, no GSI required). Store each code with the metadata redemption will need once the open decisions are filled in. Do not encode a default expiry, reuse policy, or email binding.

Lookup must distinguish unknown codes from codes that exist but cannot be redeemed under the decided rules, so a later auth change can reject signup without creating a user.

## Acceptance criteria

- [ ] A service can write and read an invite-code record by the generated code value.
- [ ] Records live in table `spendings-categorizer` and match the key style used by other entities.
- [ ] Stored fields cover the decided expiry, use, binding, and revocation rules; undecided policies are not hard-coded as product defaults.
- [ ] `POST /auth/google`, `POST /auth/apple`, and `POST /auth/email` behave as they do today.
- [ ] Unit tests cover write, lookup of a known code, and lookup of an unknown code.

## Reference

- Table schema: `docs/ARCHITECTURE.md`
- Client and helpers: `backend/src/services/dynamoClient.ts`, `backend/src/types.ts`
- Epic open decisions: [Aletheia-0004](./Aletheia-0004.md)
