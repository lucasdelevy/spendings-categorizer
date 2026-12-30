# Task 07 — Feature log and architecture notes

**Epic:** [Aletheia-0005](./Aletheia-0005.md)  
**Status:** Pending  
**Depends on:** [06-ios-connect-and-sync-ui.md](./06-ios-connect-and-sync-ui.md)

## Description

Record the Pluggy connection path as the next feature-log phase, as required by `AGENTS.md`:

- `docs/HISTORY.md` — Phase 23
- `web/src/pages/AboutPage.tsx` — `featureLog` entry
- `web/src/i18n/en.ts` and `web/src/i18n/pt-BR.ts` — `about.features.phase23Title` / `phase23Desc`

Update `docs/ARCHITECTURE.md` with the Pluggy records, routes, and the rule that client secret and API key stay on the server. Note that production deploy is still pending.

## Acceptance criteria

- [ ] Phase 23 is in HISTORY, About, English, and Portuguese.
- [ ] Architecture doc lists `/pluggy/*` routes and `PLUGGY#` records.
- [ ] No secret values appear in the docs.

## Reference

- `AGENTS.md` feature log convention
- `docs/HISTORY.md` Phase 22
