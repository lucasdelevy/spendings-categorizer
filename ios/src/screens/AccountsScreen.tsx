import { useCallback, useMemo, useState } from "react";
import {
  Alert,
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
import { Button, TextField } from "../components/ui";
import { useAccounts } from "../hooks/useAccounts";
import { usePluggyConnections } from "../hooks/usePluggyConnections";
import { useTheme } from "../theme/ThemeContext";

function sortAccounts(accounts: Account[]): Account[] {
  return [...accounts].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export default function AccountsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { user } = useAuth();
  const canManage = canManageFamily(user);
  const { accounts, loading, refresh, update, remove } = useAccounts(true);
  const { connections, refresh: refreshConnections } = usePluggyConnections();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Account | null>(null);
  const [editName, setEditName] = useState("");
  const [editClosingDay, setEditClosingDay] = useState("");
  const [busy, setBusy] = useState(false);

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

  const onPullRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await refresh({ silent: true });
      await refreshConnections();
    } finally {
      setRefreshing(false);
    }
  };

  const startEdit = (account: Account) => {
    setEditing(account);
    setEditName(account.name);
    setEditClosingDay(account.closingDay ? String(account.closingDay) : "");
    setError(null);
  };

  const cancelEdit = () => {
    setEditing(null);
    setEditName("");
    setEditClosingDay("");
  };

  const handleUpdate = async () => {
    if (!editing || !editName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const input: { name?: string; closingDay?: number | null } = {};
      if (editName.trim() !== editing.name) input.name = editName.trim();
      if (editing.type === "card") {
        const cd = parseInt(editClosingDay || "", 10);
        input.closingDay = Number.isFinite(cd) ? cd : null;
      }
      await update(editing.accountId, input);
      cancelEdit();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("accounts.updateFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = (account: Account) => {
    Alert.alert(t("accounts.delete"), t("accounts.deleteConfirm", { name: account.name }), [
      { text: t("accounts.cancel"), style: "cancel" },
      {
        text: t("accounts.delete"),
        style: "destructive",
        onPress: () => {
          setBusy(true);
          setError(null);
          void remove(account.accountId)
            .then(() => {
              if (editing?.accountId === account.accountId) cancelEdit();
            })
            .catch((e) => {
              setError(e instanceof Error ? e.message : t("accounts.deleteFailed"));
            })
            .finally(() => setBusy(false));
        },
      },
    ]);
  };

  const renderAccount = (account: Account) => {
    const fromPluggy = isFromPluggy(account);
    const isEditing = editing?.accountId === account.accountId;
    return (
      <View
        key={account.accountId}
        style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        {isEditing ? (
          <View style={styles.editForm}>
            <TextField
              label={t("accounts.nameLabel")}
              value={editName}
              onChangeText={setEditName}
              placeholder={t("accounts.namePlaceholder")}
              autoFocus
            />
            {account.type === "card" && (
              <TextField
                label={t("accounts.closingDayLabel")}
                value={editClosingDay}
                onChangeText={setEditClosingDay}
                keyboardType="number-pad"
                placeholder="30"
              />
            )}
            <View style={styles.actions}>
              <Button
                compact
                variant="secondary"
                label={t("accounts.cancel")}
                disabled={busy}
                onPress={cancelEdit}
              />
              <Button
                compact
                label={t("accounts.save")}
                disabled={busy || !editName.trim()}
                onPress={() => {
                  void handleUpdate();
                }}
              />
            </View>
          </View>
        ) : (
          <>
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
            {canManage && (
              <View style={styles.actions}>
                <Button
                  compact
                  label={t("accounts.rename")}
                  disabled={busy}
                  onPress={() => startEdit(account)}
                />
                <Button
                  compact
                  variant="secondary"
                  label={t("accounts.delete")}
                  disabled={busy}
                  onPress={() => handleDelete(account)}
                />
              </View>
            )}
          </>
        )}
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

      <Text style={[styles.intro, { color: colors.textMuted }]}>{t("accounts.intro")}</Text>

      <OpenFinanceExpiredBanner
        pluggyReconnectNames={connections
          .filter((c) => c.needsReconnect)
          .map((c) => c.connectorName || c.itemId)}
      />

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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 160 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  heading: { fontSize: 22, fontWeight: "700" },
  intro: { fontSize: 13, marginBottom: 12, lineHeight: 18 },
  card: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 8, gap: 6 },
  name: { fontWeight: "600", flex: 1 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  editForm: { gap: 10 },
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
