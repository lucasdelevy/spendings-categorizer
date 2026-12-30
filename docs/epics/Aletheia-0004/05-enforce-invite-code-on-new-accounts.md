# Task 05 — Enforce invite code on new accounts

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Not started  
**Depends on:** [01-invite-code-records-and-service.md](./01-invite-code-records-and-service.md), [02-generate-invite-codes.md](./02-generate-invite-codes.md), [03-web-login-invite-code.md](./03-web-login-invite-code.md), [04-ios-login-invite-code.md](./04-ios-login-invite-code.md); remaining redemption open decisions (expiry, single-use vs reusable, email binding, family invite vs app gate, App Review seed, re-signup after deletion)

## Description

Require a valid invite code before creating a new account. This is the gate.

In `handleGoogleLogin` and `handleAppleLogin`, after the identity token is verified and `resolveUserId` runs:

- If a `PROFILE` already exists for that user (including a user reached by email linking), issue a session as today. Do not require a code.
- If creating the profile would be a new account, require a code that the task 01 service accepts under the decided rules. On success, redeem the code as decided, then `upsertUser`, family linking, and session issue.
- If the code is missing or invalid, do not call `upsertUser`, do not write `EMAILUSER#…`, do not create a session, and do not run `linkFamilyIfNeeded`. Return an error status that is not `401` when the identity token is valid, so the web client does not treat the failure as session expiry.

Apply the same rule to `ensureReviewAccount` if the App Review seed decision says that profile creation is gated.

Do not deploy this enforcement to production until the web app with the code field is live and new iOS users are on a build that can send the code.

## Acceptance criteria

- [ ] New Google or Apple signup without a code returns an error and leaves no `PROFILE` or `EMAILUSER` row.
- [ ] New signup with an unknown, or otherwise invalid, code likewise creates no account.
- [ ] New signup with a valid code creates the account and returns a JWT, then applies decided redemption (for example marking a single-use code spent).
- [ ] Existing users, including linked Google/Apple identities, sign in with no code.
- [ ] Pending family invite activation still happens only after a user exists, and only if the family-vs-gate decision allows that signup.
- [ ] Failed new signup does not consume a single-use code, if that policy was chosen.
- [ ] Gate errors use a non-`401` status when the OAuth token is valid.
- [ ] Tests cover existing login, new login without code, new login with bad code, and new login with a valid code.

## Reference

- `backend/src/handlers/auth.ts`
- `backend/src/services/userService.ts`
- `backend/src/services/reviewAccount.ts`
- Web `401` handling: `web/src/auth/api.ts`
