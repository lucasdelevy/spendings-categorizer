# Task 02 — Generate invite codes

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Not started  
**Depends on:** [01-invite-code-records-and-service.md](./01-invite-code-records-and-service.md)

## Description

Add the repo script that creates an invite code. Only that script can mint codes. There is no in-app generator on web or iOS, and ordinary users have no mint API.

The script is given the invitee's email. It generates the code, stores it through the task 01 service bound to that email, and prints or otherwise returns the code. The invitee does not choose the value. Codes do not expire and stay reusable for that email.

Keep family `POST /families/members` as the family email invite. It does not create app-gate codes.

Do not add a public HTTP route for generation. Leave CDK and `ensure-http-api-routes.py` unchanged. This commit still does not require a code at login.

How the invitee receives the code stays an open decision; the script only has to produce the code.

## Acceptance criteria

- [ ] A script in this repo creates a code when given an email.
- [ ] The stored record is bound to that email.
- [ ] The script outputs the generated code.
- [ ] Generated values are unguessable enough that login cannot succeed by trying empty or trivial strings.
- [ ] Web and iOS have no control that mints a code.
- [ ] No new public API Gateway route is added for generation.
- [ ] Login endpoints still create accounts without a code (enforcement is task 05).
- [ ] Tests or a documented dry run cover script generate and persistence of the email-bound record.

## Reference

- Family email invite (separate): `backend/src/handlers/families.ts`, `backend/src/services/familyService.ts` `addMember`
- Existing scripts: `infra/scripts/ensure-http-api-routes.py`
- Epic: [Aletheia-0004](./Aletheia-0004.md)
