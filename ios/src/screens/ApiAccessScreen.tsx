import { useCallback, useLayoutEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Clipboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { api } from "../auth/api";
import { Button, TextField } from "../components/ui";
import { resolveLocale } from "../i18n";
import { useTheme } from "../theme/ThemeContext";

interface AccessToken {
  id: string;
  name: string;
  scopes: string[];
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

const API_DOCS_URL = "https://lucasdelevy.github.io/spendings-categorizer/api/";
const OPENAPI_URL = "https://lucasdelevy.github.io/spendings-categorizer/openapi.json";

function formatTokenDate(iso: string): string {
  return new Date(iso).toLocaleString(resolveLocale());
}

export default function ApiAccessScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation();
  const [tokens, setTokens] = useState<AccessToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("Muse");
  const [allowCategorize, setAllowCategorize] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("apiAccess.title") });
  }, [navigation, t]);

  const loadTokens = useCallback(async () => {
    try {
      const res = await api.get<{ tokens: AccessToken[] }>("/auth/tokens");
      setTokens(res.tokens);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("apiAccess.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      void loadTokens();
    }, [loadTokens]),
  );

  const handleCreate = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const scopes = allowCategorize ? ["read", "categorize"] : ["read"];
      const res = await api.post<{ token: string; accessToken: AccessToken }>("/auth/tokens", {
        name: name.trim(),
        scopes,
      });
      setCreatedSecret(res.token);
      setAllowCategorize(false);
      await loadTokens();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("apiAccess.createFailed"));
    } finally {
      setBusy(false);
    }
  };

  const revokeToken = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/auth/tokens/${id}`);
      if (createdSecret) setCreatedSecret(null);
      await loadTokens();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("apiAccess.revokeFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = (id: string) => {
    Alert.alert(t("apiAccess.revoke"), t("apiAccess.revokeConfirm"), [
      { text: t("app.cancel"), style: "cancel" },
      {
        text: t("apiAccess.revoke"),
        style: "destructive",
        onPress: () => {
          void revokeToken(id);
        },
      },
    ]);
  };

  const handleCopy = () => {
    if (!createdSecret) return;
    Clipboard.setString(createdSecret);
    setCopied(true);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.intro, { color: colors.textMuted }]}>{t("apiAccess.intro")}</Text>

        <View style={styles.docsRow}>
          <Pressable onPress={() => void Linking.openURL(API_DOCS_URL)}>
            <Text style={[styles.link, { color: colors.primary }]}>{t("apiAccess.docsLink")}</Text>
          </Pressable>
          <Text style={{ color: colors.textMuted }}> · </Text>
          <Pressable onPress={() => void Linking.openURL(OPENAPI_URL)}>
            <Text style={[styles.link, { color: colors.primary }]}>{t("apiAccess.openApiLink")}</Text>
          </Pressable>
        </View>

        {error ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
            ]}
          >
            <Text style={{ color: colors.danger }}>{error}</Text>
          </View>
        ) : null}

        {createdSecret ? (
          <View
            style={[
              styles.secretBox,
              { backgroundColor: colors.surface, borderColor: colors.chartLine },
            ]}
          >
            <Text style={[styles.secretOnce, { color: colors.text }]}>{t("apiAccess.secretOnce")}</Text>
            <Text selectable style={[styles.secret, { color: colors.text, backgroundColor: colors.background }]}>
              {createdSecret}
            </Text>
            <Button
              compact
              label={copied ? t("apiAccess.copied") : t("apiAccess.copy")}
              onPress={handleCopy}
            />
          </View>
        ) : null}

        <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{t("apiAccess.createTitle")}</Text>
          <TextField
            label={t("apiAccess.nameLabel")}
            value={name}
            onChangeText={setName}
            maxLength={64}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={styles.scopeRow}>
            <View style={styles.scopeText}>
              <Text style={[styles.scopeLabel, { color: colors.text }]}>
                {t("apiAccess.categorizeLabel")}
              </Text>
              <Text style={[styles.scopeHelp, { color: colors.textMuted }]}>
                {t("apiAccess.categorizeHelp")}
              </Text>
            </View>
            <Switch value={allowCategorize} onValueChange={setAllowCategorize} />
          </View>
          <Button
            label={t("apiAccess.create")}
            disabled={busy || !name.trim()}
            onPress={() => {
              void handleCreate();
            }}
          />
        </View>

        <Text style={[styles.sectionTitle, { color: colors.text }]}>{t("apiAccess.listTitle")}</Text>
        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.primary} />
            <Text style={{ color: colors.textMuted }}>{t("apiAccess.loading")}</Text>
          </View>
        ) : tokens.length === 0 ? (
          <Text style={{ color: colors.textMuted }}>{t("apiAccess.empty")}</Text>
        ) : (
          tokens.map((token) => (
            <View
              key={token.id}
              style={[styles.tokenCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <View style={styles.tokenBody}>
                <Text style={[styles.tokenName, { color: colors.text }]}>{token.name}</Text>
                <Text style={[styles.tokenMeta, { color: colors.textMuted }]}>
                  {t("apiAccess.hint", { hint: token.hint })} · {token.scopes.join(", ")}
                </Text>
                <Text style={[styles.tokenMeta, { color: colors.textMuted }]}>
                  {t("apiAccess.created", { date: formatTokenDate(token.createdAt) })}
                  {token.lastUsedAt
                    ? ` · ${t("apiAccess.lastUsed", { date: formatTokenDate(token.lastUsedAt) })}`
                    : ""}
                </Text>
              </View>
              <Pressable
                disabled={busy}
                onPress={() => handleRevoke(token.id)}
                style={[
                  styles.revokeBtn,
                  { borderColor: colors.dangerBorder, opacity: busy ? 0.5 : 1 },
                ]}
              >
                <Text style={{ color: colors.danger, fontWeight: "600", fontSize: 13 }}>
                  {t("apiAccess.revoke")}
                </Text>
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  intro: { fontSize: 14, lineHeight: 20, marginBottom: 12 },
  docsRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginBottom: 16 },
  link: { fontSize: 14, fontWeight: "600", textDecorationLine: "underline" },
  errorBox: { padding: 12, borderRadius: 8, borderWidth: 1, marginBottom: 12 },
  secretBox: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 16, gap: 10 },
  secretOnce: { fontSize: 14, fontWeight: "600" },
  secret: { fontSize: 13, padding: 10, borderRadius: 8 },
  section: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 20, gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: "600", marginBottom: 12 },
  scopeRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  scopeText: { flex: 1 },
  scopeLabel: { fontSize: 14, fontWeight: "600" },
  scopeHelp: { fontSize: 12, marginTop: 4, lineHeight: 16 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  tokenCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  tokenBody: { flex: 1 },
  tokenName: { fontSize: 15, fontWeight: "600" },
  tokenMeta: { fontSize: 12, marginTop: 4 },
  revokeBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
});
