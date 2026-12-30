import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeContext";

interface Props {
  pluggyReconnectNames?: string[];
  onManageAccounts?: () => void;
}

export default function OpenFinanceExpiredBanner({
  pluggyReconnectNames = [],
  onManageAccounts,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (pluggyReconnectNames.length === 0) return null;

  const names = pluggyReconnectNames.join(", ");

  return (
    <View
      style={[
        styles.banner,
        { backgroundColor: colors.dangerBg, borderColor: colors.dangerBorder },
      ]}
    >
      <Ionicons name="warning-outline" size={20} color={colors.danger} style={styles.icon} />
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.danger }]}>
          {t("accounts.pluggyReconnectBanner")}
        </Text>
        <Text style={[styles.body, { color: colors.danger }]}>
          {t("accounts.pluggyReconnectBody", { names })}
        </Text>
        {onManageAccounts ? (
          <Pressable onPress={onManageAccounts} hitSlop={8}>
            <Text style={[styles.link, { color: colors.danger }]}>
              {t("accounts.pluggyReconnect")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    gap: 10,
    marginBottom: 12,
  },
  icon: { marginTop: 1 },
  copy: { flex: 1, gap: 6 },
  title: { fontSize: 14, fontWeight: "600" },
  body: { fontSize: 12 },
  link: { fontSize: 13, fontWeight: "600", textDecorationLine: "underline", marginTop: 4 },
});
