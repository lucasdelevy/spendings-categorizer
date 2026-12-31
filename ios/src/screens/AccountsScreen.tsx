import { useCallback, useMemo, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { isFromPluggy, type Account } from "@aletheia/shared";
import { useAuth } from "../auth/AuthContext";
import { canManageFamily } from "../auth/permissions";
import OpenFinanceExpiredBanner from "../components/OpenFinanceExpiredBanner";
import { Button } from "../components/ui";
import PluggyConnectModal from "../components/PluggyConnectModal";
import { useAccounts } from "../hooks/useAccounts";
import {
  createPluggyToken,
  deletePluggyItem,
  registerPluggyItem,
  syncPluggy,
  usePluggyConnections,
} from "../hooks/usePluggyConnections";
import { useTheme } from "../theme/ThemeContext";

function sortAccounts(accounts: Account[]): Account[] {
  return [...accounts].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

function connectionTitle(
  connection: { itemId: string; connectorName?: string },
  accounts: Account[],
): string {
  const linked = accounts
    .filter((account) => account.pluggyItemId === connection.itemId)
    .map((account) => account.name)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (linked.length > 0) return linked.join(" · ");
  return connection.connectorName || connection.itemId;
}

export default function AccountsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { user } = useAuth();
  const canManage = canManageFamily(user);
  const { accounts, loading, refresh } = useAccounts(true);
  const { connections, refresh: refreshConnections } = usePluggyConnections();
  const [connectToken, setConnectToken] = useState<string | null>(null);
  const [updateItemId, setUpdateItemId] = useState<string | undefined>();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pluggyAccounts = useMemo(
    () => sortAccounts(accounts.filter((account) => isFromPluggy(account))),
    [accounts],
  );
  const otherAccounts = useMemo(
    () => sortAccounts(accounts.filter((account) => !isFromPluggy(account))),
    [accounts],
  );

  useFocusEffect(
    useCallback(() => {
      void refresh({ silent: true });
      void refreshConnections();
    }, [refresh, refreshConnections]),
  );

  const syncAndRefresh = async () => {
    await syncPluggy().catch(() => undefined);
    await refresh({ silent: true });
    await refreshConnections();
  };

  const openConnect = async (itemId?: string) => {
    setError(null);
    try {
      const token = await createPluggyToken(itemId);
      setUpdateItemId(itemId);
      setConnectToken(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("accounts.pluggyConnectFailed"));
    }
  };

  const onConnectSuccess = async (itemId: string) => {
    setConnectToken(null);
    try {
      await registerPluggyItem(itemId);
      await syncAndRefresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("accounts.pluggyConnectFailed"));
    }
  };

  const onPullRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await refresh({ silent: true });
      await syncAndRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const renderAccount = (account: Account) => {
    const fromPluggy = isFromPluggy(account);
    return (
      <View
        key={account.accountId}
        style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <View style={styles.accountHeader}>
          <Text style={[styles.name, { color: colors.text }]}>{account.name}</Text>
          <Text
            style={[
              styles.tag,
              fromPluggy
                ? { color: colors.success, backgroundColor: colors.successBg }
                : { color: colors.textMuted, backgroundColor: colors.background },
            ]}
          >
            {fromPluggy ? t("accounts.fromPluggy") : t("accounts.notFromPluggy")}
          </Text>
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>
          {account.type === "card" ? t("accounts.card", "Card") : t("accounts.bank", "Bank")}
          {account.closingDay ? ` · ${t("accounts.closingDay", "Closing")} ${account.closingDay}` : ""}
        </Text>
      </View>
    );
  };

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void onPullRefresh();
          }}
          tintColor={colors.primary}
        />
      }
    >
      <View style={styles.header}>
        <Text style={[styles.heading, { color: colors.text }]}>{t("app.accounts")}</Text>
      </View>

      <OpenFinanceExpiredBanner
        pluggyReconnectNames={connections
          .filter((c) => c.needsReconnect)
          .map((c) => c.connectorName || c.itemId)}
      />

      {canManage && (
        <View style={styles.pluggyActions}>
          <Button compact label={t("accounts.pluggyConnect")} onPress={() => void openConnect()} />
          <Button
            compact
            label={t("accounts.pluggySync")}
            onPress={() => {
              void syncAndRefresh();
            }}
          />
        </View>
      )}
      {connections.length === 0 ? (
        <Text style={{ color: colors.textMuted, marginBottom: 12 }}>{t("accounts.pluggyEmpty")}</Text>
      ) : (
        connections.map((connection) => {
          const name = connectionTitle(connection, accounts);
          const connector = connection.connectorName;
          return (
            <View
              key={connection.itemId}
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Text style={[styles.name, { color: colors.text }]}>{name}</Text>
              <Text style={{ color: connection.needsReconnect ? colors.danger : colors.textMuted, fontSize: 12 }}>
                {[connector && connector !== name ? connector : null,
                  connection.needsReconnect ? t("accounts.pluggyNeedsReconnect") : connection.status]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {canManage && (
                <View style={styles.pluggyActions}>
                  {connection.needsReconnect && (
                    <Button
                      compact
                      label={t("accounts.pluggyReconnect")}
                      onPress={() => void openConnect(connection.itemId)}
                    />
                  )}
                  <Button
                    compact
                    label={t("accounts.pluggyDisconnect")}
                    onPress={() => {
                      void deletePluggyItem(connection.itemId)
                        .then(() => refreshConnections())
                        .catch((e) =>
                          setError(e instanceof Error ? e.message : t("accounts.pluggyDisconnectFailed")),
                        );
                    }}
                  />
                </View>
              )}
            </View>
          );
        })
      )}

      {error && (
        <Text style={{ color: colors.danger, marginBottom: 12 }}>{error}</Text>
      )}
      {loading && accounts.length === 0 && (
        <Text style={{ color: colors.textMuted }}>{t("app.loading", "Loading…")}</Text>
      )}
      {pluggyAccounts.length > 0 && (
        <>
          <Text style={[styles.groupTitle, { color: colors.textMuted }]}>{t("accounts.pluggyAccounts")}</Text>
          {pluggyAccounts.map(renderAccount)}
        </>
      )}
      {otherAccounts.length > 0 && (
        <>
          <Text style={[styles.groupTitle, { color: colors.textMuted }]}>{t("accounts.otherAccounts")}</Text>
          {otherAccounts.map(renderAccount)}
        </>
      )}
      {accounts.length === 0 && !loading && (
        <Text style={{ color: colors.textMuted }}>{t("accounts.empty", "No accounts yet")}</Text>
      )}
      <PluggyConnectModal
        connectToken={connectToken}
        updateItem={updateItemId}
        onSuccess={(itemId) => {
          void onConnectSuccess(itemId);
        }}
        onError={(message) => {
          setConnectToken(null);
          setError(message || t("accounts.pluggyConnectFailed"));
        }}
        onClose={() => setConnectToken(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 160 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  heading: { fontSize: 22, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 8, gap: 6 },
  name: { fontWeight: "600", flex: 1 },
  pluggyActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  groupTitle: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginTop: 8,
    marginBottom: 8,
  },
  accountHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  tag: {
    fontSize: 10,
    fontWeight: "700",
    textTransform: "uppercase",
    overflow: "hidden",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
});
