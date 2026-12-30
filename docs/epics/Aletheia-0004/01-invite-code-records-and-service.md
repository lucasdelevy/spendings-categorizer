# Task 01 — Invite code records and service

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Not started  
**Depends on:** Open decision **revocation**, if the stored record must support cancelling a code

## Description

Add persistence for app-gate invite codes in the existing DynamoDB table. This commit does not run the generator script, does not change `POST /auth/google`, `POST /auth/apple`, or `POST /auth/email`, and does not change web or iOS login.

Follow the single-table pattern in `docs/ARCHITECTURE.md` (`PK` / `SK`, no GSI required). Each record stores the generated code and the email it is tied to. Codes do not expire and are not single-use, so the record has no expiry timestamp and no spent-after-one-signup flag.

Lookup must distinguish unknown codes from codes that exist for a different email, so a later auth change can reject signup without creating a user.

If revocation is still undecided, do not add a cancel path. Leave the record able to gain a revoked marker later if that decision requires it.

## Acceptance criteria

- [ ] A service can write and read an invite-code record by the generated code value.
- [ ] The record stores the bound email.
- [ ] Records live in table `spendings-categorizer` and match the key style used by other entities.
- [ ] No expiry field is required for redemption.
- [ ] A successful lookup does not consume or delete the code.
- [ ] `POST /auth/google`, `POST /auth/apple`, and `POST /auth/email` behave as they do today.
- [ ] Unit tests cover write, lookup of a known code, lookup of an unknown code, and email stored on the record.

## Reference

- Table schema: `docs/ARCHITECTURE.md`
- Client and helpers: `backend/src/services/dynamoClient.ts`, `backend/src/types.ts`
- Epic: [Aletheia-0004](./Aletheia-0004.md)
