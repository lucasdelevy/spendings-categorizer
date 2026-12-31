# Task 07 — Feature log and architecture notes

**Epic:** [Aletheia-0005](./Aletheia-0005.md)  
**Status:** Done  
**Depends on:** [06-ios-connect-and-sync-ui.md](./06-ios-connect-and-sync-ui.md)

## Description

Record the Pluggy connection path as the next feature-log phase, as required by `AGENTS.md`:

- `docs/HISTORY.md` — Phase 23
- `web/src/pages/AboutPage.tsx` — `featureLog` entry
- `web/src/i18n/en.ts` and `web/src/i18n/pt-BR.ts` — `about.features.phase23Title` / `phase23Desc`

Update `docs/ARCHITECTURE.md` with the Pluggy records, routes, and the rule that client secret and API key stay on the server.

This docs pass does not rewrite `docs/ARCHITECTURE.md`.

## Current source

Phase 23 and Phase 24 are in HISTORY, web About, iOS About, English, and Portuguese. Live Open Finance behavior is Pluggy import, Pierre 410, Pluggy schedule disabled, Pierre schedule for reminders, and Connect unmounted on Accounts.

## Acceptance criteria

- [x] Phase 23 is in HISTORY, About, English, and Portuguese.
- [x] Architecture doc lists `/pluggy/*` routes and `PLUGGY#` records.
- [x] No secret values appear in the docs.

## Reference

- `AGENTS.md` feature log convention
- `docs/HISTORY.md` Phase 22
