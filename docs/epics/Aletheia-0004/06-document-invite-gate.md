# Task 06 — Document the invite gate

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Not started  
**Depends on:** [05-enforce-invite-code-on-new-accounts.md](./05-enforce-invite-code-on-new-accounts.md)

## Description

Record the shipped gate in the same places other major features are documented. Do this after enforcement is in place so the docs describe the real login behavior and the decided code rules, not the open questions.

Feature-log convention from `AGENTS.md`: append a `docs/HISTORY.md` phase, add the matching `featureLog` entry on `web/src/pages/AboutPage.tsx`, and add `about.features.phaseNTitle` / `phaseNDesc` in web and iOS `en.ts` and `pt-BR.ts`. Also update `docs/ARCHITECTURE.md` auth flow and, if routes were added, the endpoint table. Update `docs/epics/README.md` and this epic's status when the work is done.

## Acceptance criteria

- [ ] `docs/ARCHITECTURE.md` states that new accounts require a repo-script invite code tied to the person's email, that codes do not expire and are reusable, that a family invite is not enough, and that existing accounts log in without a code.
- [ ] `docs/HISTORY.md` has a new phase describing the gate: script-only generation, email-bound reusable codes, no expiry, and family invite after account creation.
- [ ] About feature log entries exist on web, with EN and PT-BR strings.
- [ ] iOS About / i18n feature strings match if that page lists the same phases.
- [ ] `docs/epics/README.md` lists Aletheia-0004 with the correct status.
- [ ] App Review notes in `docs/APP_STORE.md` still describe how a reviewer signs in after the gate.

## Reference

- Feature log convention: `AGENTS.md`
- `docs/ARCHITECTURE.md` Authentication Flow
- `web/src/pages/AboutPage.tsx`
