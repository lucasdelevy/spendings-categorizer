# Task 04 — iOS login invite code

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Not started  
**Depends on:** —

## Description

Let the iOS login screen collect an invite code and send it on Sign in with Apple and Google. Enforcement is task 05; until then the API still accepts login without a code.

`LoginScreen` already shows Apple, Google, and the App Review email form, and it already displays login errors. Add a code field, pass the value through `AuthContext.login` and `loginWithApple` when present, and keep existing-user sign-in working with an empty field. There is no iOS UI to generate codes. A future gate rejection includes a missing, unknown, or email-mismatched code.

Add EN and PT-BR strings in `ios/src/i18n/en.ts` and `ios/src/i18n/pt-BR.ts`.

A store build without this field cannot create a new account after the API starts requiring a code. This task lands the client change in the repo; releasing that binary is a separate ship step before task 05 is turned on in production.

## Acceptance criteria

- [ ] Login screen has an invite-code field a new user can fill before Apple or Google sign-in.
- [ ] When a code is entered, `POST /auth/apple` and `POST /auth/google` include it.
- [ ] When the field is empty, Apple and Google login still send the identity tokens as today.
- [ ] Existing users can sign in without a code.
- [ ] API errors, including a future gate rejection, remain visible on `LoginScreen`.
- [ ] Email/password App Review login is unchanged.
- [ ] New strings exist in EN and PT-BR.
- [ ] Light and dark mode layouts remain usable on the login screen.

## Reference

- `ios/src/screens/LoginScreen.tsx`
- `ios/src/auth/AuthContext.tsx`
- `docs/APP_STORE.md` (App Review still uses the demo email account)
