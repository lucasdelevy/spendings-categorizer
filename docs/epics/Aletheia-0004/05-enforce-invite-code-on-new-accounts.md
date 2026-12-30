# Task 05 — Enforce invite code on new accounts

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Not started  
**Depends on:** [01-invite-code-records-and-service.md](./01-invite-code-records-and-service.md), [02-generate-invite-codes.md](./02-generate-invite-codes.md), [03-web-login-invite-code.md](./03-web-login-invite-code.md), [04-ios-login-invite-code.md](./04-ios-login-invite-code.md); remaining open decisions **App Review seed** and **re-signup after account deletion** for those two paths

## Description

Require a valid invite code before creating a new account. This is the gate.

In `handleGoogleLogin` and `handleAppleLogin`, after the identity token is verified and `resolveUserId` runs:

- If a `PROFILE` already exists for that user (including a user reached by email linking), issue a session as today. Do not require a code.
- If creating the profile would be a new account, require a stored code whose bound email matches the identity email. Codes do not expire. A successful signup does not consume the code. Then `upsertUser` and session issue.
- If the code is missing, unknown, or tied to a different email, do not call `upsertUser`, do not write `EMAILUSER#…`, do not create a session, and do not run `linkFamilyIfNeeded`. Return an error status that is not `401` when the identity token is valid, so the web client does not treat the failure as session expiry.

A pending family invite is not enough to create the account. After a gated signup succeeds, existing family join or create flows can run.

Apply the same rule to `ensureReviewAccount` only if the App Review seed decision says that profile creation is gated. Re-signup after `DELETE /auth/me` follows the re-signup decision once it is recorded.

Do not deploy this enforcement to production until the web app with the code field is live and new iOS users are on a build that can send the code.

## Acceptance criteria

- [ ] New Google or Apple signup without a code returns an error and leaves no `PROFILE` or `EMAILUSER` row.
- [ ] New signup with an unknown code, or a code tied to a different email, likewise creates no account.
- [ ] New signup with a valid code for that email creates the account and returns a JWT.
- [ ] The same code can be used again for that email; it is not expired and not marked single-use.
- [ ] Existing users, including linked Google/Apple identities, sign in with no code.
- [ ] A family invite without a matching app code does not create an account.
- [ ] Gate errors use a non-`401` status when the OAuth token is valid.
- [ ] Tests cover existing login, new login without code, new login with bad or mismatched code, and new login with a valid email-bound code.

## Reference

- `backend/src/handlers/auth.ts`
- `backend/src/services/userService.ts`
- `backend/src/services/reviewAccount.ts`
- Web `401` handling: `web/src/auth/api.ts`
