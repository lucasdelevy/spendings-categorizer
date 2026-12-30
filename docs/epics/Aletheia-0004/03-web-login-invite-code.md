# Task 03 — Web login invite code

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Not started  
**Depends on:** —

## Description

Let the web login card collect an invite code and send it on Google sign-in. Enforcement is task 05; until then the API still accepts login without a code, so this commit stays compatible with the current backend.

Today `GoogleSignIn` posts only `{ idToken }` and `LoginPage` does not catch errors from `login()`. After this task, a new user can type a code, `AuthContext.login` includes it on `POST /auth/google` when present, and login errors (including a future gate rejection for a missing, unknown, or email-mismatched code) are visible on the card. There is no web UI to generate codes.

Existing users must still be able to sign in with an empty code field. The App Review email form stays email/password only.

Add EN and PT-BR strings under `login.*` in `web/src/i18n/en.ts` and `web/src/i18n/pt-BR.ts`.

## Acceptance criteria

- [ ] Login page has an invite-code field (or an equivalent prompt) that a new user can fill before or as part of Google sign-in.
- [ ] When a code is entered, `POST /auth/google` includes it; when the field is empty, login still sends the ID token as today.
- [ ] Google sign-in failures, including API error text, appear on `LoginPage`.
- [ ] Existing Google users can complete sign-in without entering a code.
- [ ] Email/password App Review login is unchanged.
- [ ] New strings exist in EN and PT-BR.
- [ ] Light and dark mode layouts remain usable on the login card.

## Reference

- `web/src/pages/LoginPage.tsx`
- `web/src/auth/GoogleSignIn.tsx`
- `web/src/auth/AuthContext.tsx`
- `web/src/auth/api.ts` (`401` clears the session and reloads when a token is stored)
