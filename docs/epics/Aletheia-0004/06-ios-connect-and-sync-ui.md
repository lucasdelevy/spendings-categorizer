# Task 06 — iOS connect and sync UI

**Epic:** [Aletheia-0004](./Aletheia-0004.md)  
**Status:** Pending  
**Depends on:** [05-web-connect-and-sync-ui.md](./05-web-connect-and-sync-ui.md)

## Description

Give the iOS app the same Pluggy connect, reconnect, disconnect, and sync actions as web.

Accounts shows stored connections and a Connect button that loads a Connect Token and presents `react-native-pluggy-connect` (requires `react-native-webview`). Pull-to-refresh on Dashboard and Accounts calls `POST /pluggy/sync` in addition to the existing Pierre sync, so either provider can import until Pierre is retired.

The expired-connection banner includes Pluggy connections that need reconnect and navigates to Accounts. Pierre paste-key UI stays until task 08.

## Acceptance criteria

- [ ] Manager can connect from Accounts and the new Item is listed after success.
- [ ] Pull-to-refresh requests a Pluggy sync.
- [ ] Reconnect and disconnect are available for a stored connection.
- [ ] Pierre key paste remains available when a Pierre key is expired.
- [ ] iOS TypeScript check succeeds.

## Reference

- `ios/src/screens/AccountsScreen.tsx`
- `ios/src/screens/DashboardScreen.tsx`
- Pluggy Connect React Native SDK
