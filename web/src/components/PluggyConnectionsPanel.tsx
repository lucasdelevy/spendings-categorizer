import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PluggyConnect } from "react-pluggy-connect";
import type { Account } from "@aletheia/shared";
import { useTheme } from "../theme/ThemeContext";
import { usePluggyConnections } from "../hooks/usePluggyConnections";

interface Props {
  canManage: boolean;
  accounts?: Account[];
  onSynced?: () => void;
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

export default function PluggyConnectionsPanel({ canManage, accounts = [], onSynced }: Props) {
  const { t, i18n } = useTranslation();
  const { resolved } = useTheme();
  const { connections, refresh, createToken, register, remove, sync } = usePluggyConnections(true);
  const [token, setToken] = useState<string | null>(null);
  const [updateItem, setUpdateItem] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const includeSandbox =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  const openConnect = async (itemId?: string) => {
    setBusy(true);
    setError(null);
    try {
      const accessToken = await createToken(itemId);
      setUpdateItem(itemId);
      setToken(accessToken);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("accounts.pluggyConnectFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleSuccess = async (itemId: string) => {
    setToken(null);
    setBusy(true);
    setError(null);
    try {
      await register(itemId);
      await sync();
      await refresh();
      onSynced?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("accounts.pluggyConnectFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setBusy(true);
    setError(null);
    try {
      await sync();
      await refresh();
      onSynced?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("accounts.pluggySyncFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (itemId: string, name: string) => {
    if (!window.confirm(t("accounts.pluggyDisconnectConfirm", { name }))) return;
    setBusy(true);
    setError(null);
    try {
      await remove(itemId);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("accounts.pluggyDisconnectFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mb-8 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            {t("accounts.pluggyTitle")}
          </h2>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t("accounts.pluggyIntro")}</p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSync()}
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              {t("accounts.pluggySync")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void openConnect()}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {t("accounts.pluggyConnect")}
            </button>
          </div>
        )}
      </div>

      {error && (
        <p className="mb-3 text-xs text-red-600 dark:text-red-400">{error}</p>
      )}

      {connections.length === 0 ? (
        <p className="text-xs text-gray-400">{t("accounts.pluggyEmpty")}</p>
      ) : (
        <ul className="space-y-2">
          {connections.map((connection) => {
            const name = connectionTitle(connection, accounts);
            const connector = connection.connectorName;
            return (
              <li
                key={connection.itemId}
                className="flex flex-col gap-2 rounded-lg border border-gray-100 px-3 py-2 sm:flex-row sm:items-center sm:justify-between dark:border-gray-700"
              >
                <div className="min-w-0">
                  <div className="break-words text-sm font-medium text-gray-900 dark:text-gray-100">{name}</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    {[connector && connector !== name ? connector : null,
                      connection.needsReconnect
                        ? t("accounts.pluggyNeedsReconnect")
                        : connection.status]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
                {canManage && (
                  <div className="flex gap-2">
                    {connection.needsReconnect && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void openConnect(connection.itemId)}
                        className="rounded-lg border border-amber-200 px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                      >
                        {t("accounts.pluggyReconnect")}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemove(connection.itemId, name)}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                    >
                      {t("accounts.pluggyDisconnect")}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {token && (
        <PluggyConnect
          connectToken={token}
          includeSandbox={includeSandbox}
          updateItem={updateItem}
          language={i18n.language.toLowerCase().startsWith("pt") ? "pt" : "en"}
          theme={resolved}
          onSuccess={({ item }) => {
            void handleSuccess(item.id);
          }}
          onError={() => {
            setError(t("accounts.pluggyConnectFailed"));
            setToken(null);
          }}
          onClose={() => setToken(null)}
        />
      )}
    </section>
  );
}
