import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../auth/api";

interface AccessToken {
  id: string;
  name: string;
  scopes: string[];
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
}

interface Props {
  onBack: () => void;
}

const API_DOCS_URL = `${import.meta.env.BASE_URL}api/`;
const OPENAPI_URL = `${import.meta.env.BASE_URL}openapi.json`;

export default function ApiAccessPage({ onBack }: Props) {
  const { t } = useTranslation();
  const [tokens, setTokens] = useState<AccessToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("Muse");
  const [allowCategorize, setAllowCategorize] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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

  useEffect(() => {
    void loadTokens();
  }, [loadTokens]);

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

  const handleRevoke = async (id: string) => {
    if (!window.confirm(t("apiAccess.revokeConfirm"))) return;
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

  const handleCopy = async () => {
    if (!createdSecret) return;
    try {
      await navigator.clipboard.writeText(createdSecret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div>
      <button
        onClick={onBack}
        className="mb-6 text-sm font-medium text-indigo-600 transition hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300"
      >
        {t("apiAccess.back")}
      </button>

      <h2 className="mb-2 text-2xl font-bold text-gray-900 dark:text-gray-100">
        {t("apiAccess.title")}
      </h2>
      <p className="mb-6 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
        {t("apiAccess.intro")}
      </p>

      <p className="mb-6 text-sm text-gray-600 dark:text-gray-300">
        <a
          href={API_DOCS_URL}
          className="font-medium text-indigo-600 underline hover:text-indigo-800 dark:text-indigo-400"
          target="_blank"
          rel="noreferrer"
        >
          {t("apiAccess.docsLink")}
        </a>
        {" · "}
        <a
          href={OPENAPI_URL}
          className="font-medium text-indigo-600 underline hover:text-indigo-800 dark:text-indigo-400"
          target="_blank"
          rel="noreferrer"
        >
          {t("apiAccess.openApiLink")}
        </a>
      </p>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
          {error}
        </div>
      )}

      {createdSecret && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950">
          <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
            {t("apiAccess.secretOnce")}
          </p>
          <code className="mt-2 block break-all rounded-lg bg-white px-3 py-2 text-sm text-gray-900 dark:bg-gray-900 dark:text-gray-100">
            {createdSecret}
          </code>
          <button
            onClick={() => void handleCopy()}
            className="mt-3 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
          >
            {copied ? t("apiAccess.copied") : t("apiAccess.copy")}
          </button>
        </div>
      )}

      <section className="mb-8 rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
        <h3 className="mb-3 text-lg font-semibold text-gray-900 dark:text-gray-100">
          {t("apiAccess.createTitle")}
        </h3>
        <label className="mb-3 block text-sm text-gray-700 dark:text-gray-300">
          {t("apiAccess.nameLabel")}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100"
            maxLength={64}
          />
        </label>
        <label className="mb-4 flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
          <input
            type="checkbox"
            checked={allowCategorize}
            onChange={(e) => setAllowCategorize(e.target.checked)}
            className="mt-1"
          />
          <span>
            <span className="font-medium">{t("apiAccess.categorizeLabel")}</span>
            <span className="mt-0.5 block text-gray-500 dark:text-gray-400">
              {t("apiAccess.categorizeHelp")}
            </span>
          </span>
        </label>
        <button
          onClick={() => void handleCreate()}
          disabled={busy || !name.trim()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {t("apiAccess.create")}
        </button>
      </section>

      <section>
        <h3 className="mb-3 text-lg font-semibold text-gray-900 dark:text-gray-100">
          {t("apiAccess.listTitle")}
        </h3>
        {loading ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("apiAccess.loading")}</p>
        ) : tokens.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("apiAccess.empty")}</p>
        ) : (
          <ul className="space-y-3">
            {tokens.map((token) => (
              <li
                key={token.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"
              >
                <div>
                  <p className="font-medium text-gray-900 dark:text-gray-100">{token.name}</p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {t("apiAccess.hint", { hint: token.hint })} · {token.scopes.join(", ")}
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    {t("apiAccess.created", { date: new Date(token.createdAt).toLocaleString() })}
                    {token.lastUsedAt
                      ? ` · ${t("apiAccess.lastUsed", { date: new Date(token.lastUsedAt).toLocaleString() })}`
                      : ""}
                  </p>
                </div>
                <button
                  onClick={() => void handleRevoke(token.id)}
                  disabled={busy}
                  className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
                >
                  {t("apiAccess.revoke")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
