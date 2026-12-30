import { Modal, StyleSheet, View } from "react-native";
import { PluggyConnect } from "react-native-pluggy-connect";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeContext";

interface Props {
  connectToken: string | null;
  updateItem?: string;
  onSuccess: (itemId: string) => void;
  onClose: () => void;
  onError: (message: string) => void;
}

export default function PluggyConnectModal({
  connectToken,
  updateItem,
  onSuccess,
  onClose,
  onError,
}: Props) {
  const { i18n } = useTranslation();
  const { isDark, colors } = useTheme();

  return (
    <Modal visible={!!connectToken} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {connectToken ? (
          <PluggyConnect
            connectToken={connectToken}
            updateItem={updateItem}
            includeSandbox={__DEV__}
            language={i18n.language.toLowerCase().startsWith("pt") ? "pt" : "en"}
            theme={isDark ? "dark" : "light"}
            onSuccess={({ item }) => onSuccess(item.id)}
            onError={({ message }) => onError(message)}
            onClose={onClose}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
