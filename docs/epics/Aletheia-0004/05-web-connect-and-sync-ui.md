# Task 05 — Web connect and sync UI

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Pending  
**Depends on:** [03-sync-accounts-and-transactions.md](./03-sync-accounts-and-transactions.md)

## Description

Replace the web path for adding an Open Finance connection with Pluggy Connect, while leaving the Pierre key fields in place until the retirement task.

On Accounts:

- A Connect action asks the backend for a Connect Token and opens `react-pluggy-connect`.
- On success, register the Item and call `POST /pluggy/sync`.
- List stored connections with status. Reconnect opens Connect with `updateItem`. Disconnect deletes the connection.
- A Sync button calls `POST /pluggy/sync`.

The dashboard banner also covers Pluggy connections that need reconnect, and sends the user to Accounts. Pierre expired-key copy stays until task 08.

Use the app language and dark mode for the widget. Show sandbox connectors only on localhost. Allow the Pluggy Connect domains already required by the widget if the web CSP or Vite setup blocks them; GitHub Pages has no custom CSP today.

## Acceptance criteria

- [ ] Family manager can open Connect from Accounts; a read-only member cannot.
- [ ] Success registers the Item and refreshes accounts.
- [ ] Connections that need reconnect are visible, with a reconnect action.
- [ ] Pierre key form is still present.
- [ ] Web production build succeeds.

## Reference

- `web/src/pages/AccountsPage.tsx`
- `web/src/components/OpenFinanceExpiredBanner.tsx`
- Pluggy Connect React SDK
