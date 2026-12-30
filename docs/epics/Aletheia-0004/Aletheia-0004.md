# Aletheia-0004 — Invite-only signup

**Status:** Not started  
**Priority:** High

## Summary

Today anyone who can complete Google or Apple sign-in gets an Aletheia account. `POST /auth/google` and `POST /auth/apple` verify the identity token, resolve a `userId`, and call `upsertUser`, which writes `USER#<userId>` / `PROFILE` when none exists. There is no separate signup API. Web does this from `LoginPage` (Google). iOS does it from `LoginScreen` (Sign in with Apple or Google).

This epic gates **new** account creation: a profile is created only when the person redeems an invite code that a repo script generated for their email. Existing accounts keep signing in as they do today.

Family invites (`POST /families/members`) add an email to a family. A family invite is not enough to create an Aletheia account. The person must be invited with an app code, then create an account, then join or create a family.

## Goals

- New Google and Apple accounts require a generated invite code bound to that person's email. Whether first-time App Review seed of `review-aletheia` also needs a code is an open decision.
- Only a script in this repo creates invite codes. There is no in-app generator for ordinary users.
- Codes do not expire, are reusable, and are tied to an email.
- Signup without a valid code for that email does not create a user, email lookup, or session.
- People who already have an account continue to log in without a code.
- Web and iOS login collect and send the code when the backend needs it for a new account.
- After the account exists, the person can join or create a family through the existing family flows.

## Out of scope

- Changing family invite, membership, or roles, except that family invite alone cannot create an account.
- Public email/password registration (email login remains the App Review demo path).
- An in-app screen or API for ordinary users to mint invite codes.
- Android.
- Implementing the gate in this epic write-up. Implementation starts only after this epic is reviewed. Remaining open decisions still block the tasks that depend on them.

## How accounts are created today

1. The client obtains a Google ID token or an Apple identity token and posts it to `POST /auth/google` or `POST /auth/apple`.
2. Auth Lambda verifies the token and calls `resolveUserId` (existing `PROFILE`, `EMAILUSER#<email>`, family email match, or the OAuth `sub`).
3. `upsertUser` creates the profile if it is missing (`createdAt = if_not_exists`) and writes `EMAILUSER#<email>` when an email is present.
4. `linkFamilyIfNeeded` activates a pending family invite when the email matches.
5. The handler issues a JWT session.

A returning Google or Apple identity that already maps to a profile is a login. Linking Apple to an existing Google user (or the reverse) via the same email is also a login to that account, not a new signup.

`POST /auth/email` accepts only the seeded App Review credentials. On success it calls `ensureReviewAccount`, which upserts `review-aletheia` if that profile is missing. Other addresses are rejected. There is no public email sign-up.

`DELETE /auth/me` removes the profile and `EMAILUSER#<email>`. The next successful OAuth login for that identity creates a profile again. Whether that later login needs a (possibly still-valid, reusable) invite code is an open decision.

Web Google sign-in currently awaits `login()` with no `catch`, so a rejected `POST /auth/google` is not shown on `LoginPage`. iOS `LoginScreen` already surfaces login errors.

## Decided product rules

- No one can create a new account unless they are invited with a generated code.
- Only a script in this repo can create an invite code. Ordinary users have no in-app generator.
- Codes do not expire.
- Codes are reusable.
- Each code is tied to an email. That binding is what lets a code be reusable.
- A family invite is not enough. Order: app-code invite, then account creation, then join or create a family.
- Existing accounts are not the target of the gate.

## Who can generate invite codes

Only a script in this repository. No signed-in user, family owner, or family admin mints codes from the web or iOS apps.

Family owners and admins already invite people **into a family** by email. That family action does not mint an app-gate code and does not create an account.

## How a code is created

1. Someone with access to this repo runs the script and supplies the invitee's email.
2. The script generates the code (the invitee does not choose it) and stores a record in the `spendings-categorizer` table bound to that email.
3. The script returns the code so it can be given to the invited person. How that handoff happens (in person, message, link) stays an open decision.

Stored fields follow the decided rules: the code value, the bound email, and whatever a later revocation decision requires. Do not store an expiry. Do not mark the code spent after one successful signup.

Exact key layout, alphabet, length, and script path are implementation details, as long as a guessed or empty value cannot create an account and app clients cannot mint codes. Generation does not need a public HTTP route. If the script writes DynamoDB directly, leave `infra/lib/stack.ts` and `infra/scripts/ensure-http-api-routes.py` unchanged.

## How a code is redeemed

Redemption happens on the same login requests that create accounts today. There is no separate public signup screen in the current apps.

1. The person signs in with Google (web or iOS) or Apple (iOS) and supplies the invite code when the client collects it.
2. The auth handler verifies the identity token and resolves `userId` as it does now.
3. If that resolution finds an **existing** account, the handler logs them in and does not require a code.
4. If that resolution would **create** a new `PROFILE`, the handler requires a stored code whose bound email matches the identity email (normalized the same way as other email lookups). The code does not expire and is not consumed by a successful signup, so the same email can use it again. Then `upsertUser` runs, and the handler continues with session issue.

A family invite does not substitute for the app code. Family join or create happens only after the account exists.

`POST /auth/email` stays limited to App Review credentials. Whether seeding `review-aletheia` when that profile is missing needs an invite code is an open decision, because that path can create a profile.

Apple Hide My Email (`@privaterelay.appleid.com`) will not match a different bound address, the same limitation already documented for family invites. The identity used at signup must present the email the code was tied to.

## Signup without a valid code

If the login would create a new account and the code is missing, unknown, tied to a different email, or otherwise invalid:

- Do not write `USER#…` / `PROFILE`.
- Do not write `EMAILUSER#…`.
- Do not create a session or return a JWT.
- Do not activate a pending family invite (family linking runs only after a user exists).
- Return an error the client can show. Use a status other than `401` if the identity token itself is valid: the web API client treats `401` as an expired session and, when a token is stored, clears it and reloads the page.

The person stays signed out. Existing accounts are unaffected.

## Existing accounts

- A login that resolves to an existing `PROFILE` succeeds without an invite code, including after JWT expiry or logout.
- Google/Apple identity linking for the same email continues to land on the existing user.
- Current sessions, `GET /auth/me`, statements, categories, accounts, and family membership stay as they are.
- The App Review demo user, once it already exists, signs in with email/password without an invite code.
- Accounts created before the gate is enforced remain valid. No backfill of invite records is required for them.

A profile that was deleted with `DELETE /auth/me` no longer exists. The next OAuth login is a new account. Whether that re-signup needs a code, and whether a still-stored reusable code for that email is enough, stays an open decision.

## Web signup

Web has no dedicated signup page. `LoginPage` shows Google Sign-In and the App Review email form. `GoogleSignIn` posts `{ idToken }` to `POST /auth/google` through `AuthContext.login`. There is no web UI to generate invite codes.

Required behavior after the gate:

- A new Google user can enter an invite code and complete sign-in when the code is tied to that Google email.
- An existing Google user can still sign in without a code.
- A missing, unknown, or email-mismatched code shows an error on the login card (today Google failures are not displayed).
- Copy is added in EN and PT-BR.
- The email form stays App Review only.

When the code field is shown (always vs only after the API says a code is required) can follow the client design as long as a new account cannot be created without a valid code for that email and an existing account is not blocked.

## iOS signup

iOS has no dedicated signup screen. `LoginScreen` offers Sign in with Apple, Google, and the App Review email form. Tokens go to `POST /auth/apple` or `POST /auth/google`. There is no iOS UI to generate invite codes.

Required behavior after the gate:

- A new Apple or Google user can enter an invite code and complete sign-in when the code is tied to that identity email.
- An existing user can still use Apple, Google, or a linked identity without a code.
- A missing, unknown, or email-mismatched code is shown on `LoginScreen`.
- Copy is added in `ios/src/i18n/en.ts` and `pt-BR.ts`.
- The email form stays App Review only.

The App Store binary must be able to send a code before the API rejects new accounts that omit one. Otherwise a new iOS user on the current store build cannot finish signup. Shipping the iOS client change in git is not the same as that binary being installed.

## Open decisions

Settled: who generates codes (repo script), no generator UI, no expiry, reusable codes, email binding, family invite is not enough.

Still open. Do not implement past these until they are answered:

1. **Revocation** — whether a code can be cancelled, and by whom.
2. **App Review seed** — whether `ensureReviewAccount` may create `review-aletheia` without an invite code.
3. **Re-signup after account deletion** — whether a deleted identity needs a code again, and whether the existing reusable code for that email is enough.
4. **How the invitee receives the code** — only if the product must send it (email, link) rather than sharing it out of band.

## Tasks

| # | Task | File | Status |
|---|------|------|--------|
| 1 | Invite code records and service | [01-invite-code-records-and-service.md](./01-invite-code-records-and-service.md) | Not started |
| 2 | Generate invite codes | [02-generate-invite-codes.md](./02-generate-invite-codes.md) | Not started |
| 3 | Web login invite code | [03-web-login-invite-code.md](./03-web-login-invite-code.md) | Not started |
| 4 | iOS login invite code | [04-ios-login-invite-code.md](./04-ios-login-invite-code.md) | Not started |
| 5 | Enforce invite code on new accounts | [05-enforce-invite-code-on-new-accounts.md](./05-enforce-invite-code-on-new-accounts.md) | Not started |
| 6 | Document the invite gate | [06-document-invite-gate.md](./06-document-invite-gate.md) | Not started |

## Suggested implementation order

1. **Store (1):** Persistence and lookup, including bound email. No login change. Revocation fields wait on that open decision.
2. **Generate (2):** Repo script that mints an email-bound code. Still no login change. No in-app generator.
3. **Clients (3–4):** Web and iOS can send an optional code. Login still works without one so current users and the store build keep working.
4. **Enforce (5):** New `PROFILE` writes require a valid code for that email. Family invite alone is rejected. Do this only after web is deployed with the field and the iOS build that sends the code is the one new users run. App Review seed and re-signup after deletion wait on those open decisions.
5. **Docs (6):** Architecture, history, About feature log, and i18n already used by the clients.

Each task is meant to land as its own commit.

## Current files this epic touches (when implemented)

- New repo script for minting codes (path chosen at implementation)
- `backend/src/handlers/auth.ts` — Google, Apple, and email login; `upsertUser` on first sight
- `backend/src/services/userService.ts` — `resolveUserId`, `upsertUser`
- `backend/src/services/reviewAccount.ts` — `ensureReviewAccount`
- `web/src/pages/LoginPage.tsx`, `web/src/auth/GoogleSignIn.tsx`, `web/src/auth/AuthContext.tsx`
- `ios/src/screens/LoginScreen.tsx`, `ios/src/auth/AuthContext.tsx`
- `docs/ARCHITECTURE.md`, `docs/HISTORY.md`, About + i18n feature log

## Gate checklist

- [x] Who generates codes: repo script only
- [x] No in-app generator
- [x] Codes do not expire
- [x] Codes are reusable
- [x] Each code is tied to an email
- [x] Family invite is not enough to create an account
- [ ] Remaining open decisions recorded when answered
- [ ] Invite codes can be generated by the repo script and stored
- [ ] New Google account on web requires a valid code for that email
- [ ] New Google or Apple account on iOS requires a valid code for that email
- [ ] Missing or invalid code creates no profile, email lookup, or session
- [ ] Existing accounts sign in without a code (web and iOS)
- [ ] Identity linking for an existing email does not require a code
- [ ] Family email invite still does not create an account by itself
- [ ] App Review email login still works for the demo user, subject to the seed decision
- [ ] Web and iOS show the rejection in EN and PT-BR
- [ ] Architecture and feature log updated when the feature ships
