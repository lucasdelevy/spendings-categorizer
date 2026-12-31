# Task 06 — iOS connect and sync UI

**Epic:** [Aletheia-0005](./Aletheia-0005.md)  
**Status:** Done  
**Depends on:** [05-web-connect-and-sync-ui.md](./05-web-connect-and-sync-ui.md)

## Description

Give the iOS app the same Pluggy connect, reconnect, disconnect, and sync actions as web.

Accounts shows stored connections and a Connect button that loads a Connect Token and presents `react-native-pluggy-connect` (requires `react-native-webview`). Pull-to-refresh on Dashboard and Accounts calls `POST /pluggy/sync` in addition to the existing Pierre sync, so either provider can import until Pierre is retired.

The expired-connection banner includes Pluggy connections that need reconnect and navigates to Accounts. Pierre paste-key UI stays until task 08.

## Current source

Phase 24 removed Connect, Sync now, and Disconnect from Accounts. `PluggyConnectModal` is not imported by any screen. Accounts is a rename/delete list. Accounts pull-to-refresh reloads accounts and connections and does not call sync. Dashboard pull-to-refresh still posts `/pluggy/sync`. The reconnect banner lists names and does not open Connect (`onManageAccounts` is not passed). `createPluggyToken` / `registerPluggyItem` / `deletePluggyItem` / `syncPluggy` remain on the iOS hook.

## Acceptance criteria

- [x] Manager can connect from Accounts and the new Item is listed after success.
- [x] Pull-to-refresh requests a Pluggy sync.
- [x] Reconnect and disconnect are available for a stored connection.
- [x] Pierre key paste remains available when a Pierre key is expired.
- [x] iOS TypeScript check succeeds.

## Reference

- `ios/src/screens/AccountsScreen.tsx`
- `ios/src/screens/DashboardScreen.tsx`
- Pluggy Connect React Native SDK
