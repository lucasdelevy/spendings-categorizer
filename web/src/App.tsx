import { useState, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { StatementType, StatementResult, CategorySummary, CategoryConfig } from "@aletheia/shared";
import { limitProgress, parseCSV, processBankCSV, processCardCSV, processFamilyStatements, toEngineConfig, compareDatesDesc, removeIgnoredFromResult, pickOpenMonth } from "@aletheia/shared";
import { useCategoryConfig } from "./hooks/useCategoryConfig";
import { useAuth } from "./auth/AuthContext";
import { canManageFamily } from "./auth/permissions";
import { api } from "./auth/api";
import { currentYearMonth } from "./utils";
import type { SavedStatementItem } from "./utils";
import LoginPage from "./pages/LoginPage";
import ManageMonths from "./pages/SavedStatements";
import FamilyPage from "./pages/FamilyPage";
import CategoriesPage from "./pages/CategoriesPage";
import AccountsPage from "./pages/AccountsPage";
import RemindersPage from "./pages/RemindersPage";
import AboutPage from "./pages/AboutPage";
import ApiAccessPage from "./pages/ApiAccessPage";
import { useAccounts } from "./hooks/useAccounts";
import { usePluggyConnections } from "./hooks/usePluggyConnections";
import MonthSelector from "./components/MonthSelector";
import SaveConfirmBar from "./components/SaveConfirmBar";
import FamilyUploader from "./components/FamilyUploader";
import type { DetectedFile } from "./components/FamilyUploader";
import SummaryBar from "./components/SummaryBar";
import SpendingPieChart from "./components/SpendingPieChart";
import DailySpendingChart from "./components/DailySpendingChart";
import TransactionTable from "./components/TransactionTable";
import type { HidePayload } from "./components/TransactionTable";
import type { IgnorePayload } from "./components/TransactionActionModal";
import ActionToast from "./components/ActionToast";
import SideMenu from "./components/SideMenu";
import OpenFinanceExpiredBanner from "./components/OpenFinanceExpiredBanner";

interface RemoteStatement {
  id: string;
  fileName: string;
  uploadedAt: string;
  summary: {
    type: StatementType;
    totalIn: number;
    totalOut: number;
    balance: number;
    categories: { category: string; total: number; count: number }[];
  };
  transactions: StatementResult["transactions"];
}

function buildFamilyResult(
  files: DetectedFile[],
  catConfig: CategoryConfig | null,
): StatementResult | null {
  const engineConfig = catConfig ? toEngineConfig(catConfig) : undefined;

  const bankResults: StatementResult[] = [];
  const cardResults: StatementResult[] = [];

  for (const f of files) {
    const parsed = parseCSV(f.text);
    if (f.type === "bank") {
      bankResults.push(processBankCSV(parsed.headers, parsed.rows, engineConfig));
    } else {
      cardResults.push(processCardCSV(parsed.headers, parsed.rows, engineConfig));
    }
  }

  if (bankResults.length === 0 && cardResults.length === 0) return null;
  return processFamilyStatements(bankResults, cardResults);
}

function remoteToResult(remote: RemoteStatement): StatementResult {
  const catMap = new Map<string, CategorySummary>();
  for (let i = 0; i < remote.transactions.length; i++) {
    const t = { ...remote.transactions[i], _originalIndex: i };
    const existing = catMap.get(t.category);
    if (existing) {
      if (!t.hidden) {
        existing.total += t.amount;
        existing.count += 1;
      }
      existing.transactions.push(t);
    } else {
      catMap.set(t.category, {
        category: t.category,
        total: t.hidden ? 0 : t.amount,
        count: t.hidden ? 0 : 1,
        transactions: [t],
      });
    }
  }

  for (const cat of catMap.values()) {
    cat.transactions.sort((a, b) => compareDatesDesc(a.date, b.date));
  }

  return {
    type: remote.summary.type,
    transactions: remote.transactions.map((t, i) => ({ ...t, _originalIndex: i })),
    categories: Array.from(catMap.values()).sort(
      (a, b) => Math.abs(b.total) - Math.abs(a.total),
    ),
    totalIn: remote.summary.totalIn,
    totalOut: remote.summary.totalOut,
    balance: remote.summary.balance,
  };
}

export default function App() {
  const { t } = useTranslation();
  const { user, loading: authLoading, logout, deleteAccount } = useAuth();
  const canManage = canManageFamily(user);
  const { config: catConfig, refresh: refreshConfig, save: saveCatConfig } = useCategoryConfig(!!user);
  const { accounts, refresh: refreshAccounts } = useAccounts(!!user);
  const { connections: pluggyConnections, refresh: refreshPluggy } = usePluggyConnections(!!user);

  const [savedMonths, setSavedMonths] = useState<SavedStatementItem[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentYearMonth());
  const [result, setResult] = useState<StatementResult | null>(null);
  const [dataSource, setDataSource] = useState<"local" | "remote" | null>(null);
  const [familyFiles, setFamilyFiles] = useState<DetectedFile[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: "success" | "error" } | null>(null);
  const [showManage, setShowManage] = useState(false);
  const [showFamily, setShowFamily] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [showAccounts, setShowAccounts] = useState(false);
  const [showReminders, setShowReminders] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showApiAccess, setShowApiAccess] = useState(false);
  const [showUploadOverlay, setShowUploadOverlay] = useState(false);
  const [sideMenuOpen, setSideMenuOpen] = useState(false);
  const [chartTab, setChartTab] = useState<"category" | "daily">("category");
  const [transactionsTab, setTransactionsTab] = useState<"all" | "byCategory">("all");

  const monthCache = useRef<Map<string, StatementResult>>(new Map());
  const wasShowingAccounts = useRef(false);

  const availableMonths = Array.from(
    new Set(savedMonths.map((s) => s.id.split("#")[0])),
  ).sort((a, b) => b.localeCompare(a));

  const monthHasData = availableMonths.includes(selectedMonth);

  const loadSavedMonths = useCallback(async () => {
    try {
      const res = await api.get<{ statements: SavedStatementItem[] }>("/statements");
      setSavedMonths(res.statements);
      return res.statements;
    } catch {
      return [];
    }
  }, []);

  const loadMonthFromRemote = useCallback(async (ym: string, skipCache = false) => {
    if (!skipCache) {
      const cached = monthCache.current.get(ym);
      if (cached) {
        setResult(cached);
        setDataSource("remote");
        return;
      }
    }
    setLoadingData(true);
    setError(null);
    try {
      if (canManage) {
        await api.post("/categories/apply", { yearMonth: ym }).catch(() => {});
      }
      const remote = await api.get<RemoteStatement>(`/statements/${ym}%23family`);
      const parsed = remoteToResult(remote);
      monthCache.current.set(ym, parsed);
      setResult(parsed);
      setDataSource("remote");
    } catch {
      setResult(null);
      setDataSource(null);
    } finally {
      setLoadingData(false);
    }
  }, [canManage]);

  useEffect(() => {
    if (!user) return;
    void refreshPluggy();
  }, [user, refreshPluggy]);

  useEffect(() => {
    if (wasShowingAccounts.current && !showAccounts) {
      void refreshAccounts();
    }
    wasShowingAccounts.current = showAccounts;
  }, [showAccounts, refreshAccounts]);

  useEffect(() => {
    if (!user) return;
    loadSavedMonths().then((items) => {
      if (items.length > 0) {
        const months = Array.from(
          new Set(items.map((s) => s.id.split("#")[0])),
        );
        const openMonth = pickOpenMonth(months, currentYearMonth());
        if (openMonth) setSelectedMonth(openMonth);
      }
    });
  }, [user, loadSavedMonths]);

  useEffect(() => {
    if (!user || !monthHasData) {
      if (!monthHasData) {
        setResult(null);
        setDataSource(null);
        setFamilyFiles([]);
      }
      return;
    }
    loadMonthFromRemote(selectedMonth);
  }, [user, selectedMonth, monthHasData, loadMonthFromRemote]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), toast.variant === "error" ? 8000 : 4000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const handleFamilyFiles = useCallback((files: DetectedFile[]) => {
    setError(null);
    try {
      setFamilyFiles(files);
      const built = buildFamilyResult(files, catConfig);
      setResult(built);
      setDataSource(built ? "local" : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.processCsv"));
    }
  }, [catConfig]);

  const handleSaved = useCallback(async (ym: string) => {
    setSelectedMonth(ym);
    setFamilyFiles([]);
    setShowUploadOverlay(false);
    // Card statements with a closing day may have been bucketed into the
    // next/previous month, so clear the entire cache and reload.
    monthCache.current.clear();
    const items = await loadSavedMonths();
    const months = Array.from(new Set(items.map((s) => s.id.split("#")[0])));
    if (months.includes(ym)) {
      await loadMonthFromRemote(ym, true);
    }
  }, [loadSavedMonths, loadMonthFromRemote]);

  const handleAssignAccount = useCallback(async (id: string, accountId: string | null) => {
    try {
      await api.post(`/statements/${id.replace(/#/g, "%23")}/assign-account`, {
        accountId,
      });
      monthCache.current.clear();
      await loadSavedMonths();
      if (monthHasData) {
        await loadMonthFromRemote(selectedMonth, true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.assignAccount"));
    }
  }, [loadSavedMonths, loadMonthFromRemote, selectedMonth, monthHasData, t]);

  const handleDeleteMonth = useCallback(async (id: string) => {
    try {
      await api.delete(`/statements/${id.replace(/#/g, "%23")}`);
      const deletedYM = id.split("#")[0];
      monthCache.current.delete(deletedYM);
      const items = await loadSavedMonths();
      const remainingMonths = Array.from(
        new Set(items.map((s) => s.id.split("#")[0])),
      ).sort((a, b) => b.localeCompare(a));

      if (deletedYM === selectedMonth) {
        if (remainingMonths.includes(selectedMonth)) {
          await loadMonthFromRemote(selectedMonth, true);
        } else {
          setSelectedMonth(remainingMonths[0] ?? currentYearMonth());
          setResult(null);
          setDataSource(null);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.delete"));
    }
  }, [selectedMonth, loadSavedMonths, loadMonthFromRemote]);

  const applyConfigToMonth = useCallback(async (ym: string) => {
    try {
      await api.post("/categories/apply", { yearMonth: ym });
    } catch {
      // non-critical, ignore
    }
  }, []);

  const handleRecategorize = useCallback(async (payload: {
    globalIndex: number;
    newCategory: string;
    keyword: string;
    createCategory?: boolean;
    color?: string;
    applyToSimilar?: boolean;
  }) => {
    if (!result || dataSource !== "remote") return;
    try {
      await api.post("/categories/recategorize", {
        statementId: `${selectedMonth}#family`,
        transactionIndex: payload.globalIndex,
        newCategory: payload.newCategory,
        keyword: payload.keyword,
        createCategory: payload.createCategory,
        color: payload.color,
        applyToSimilar: payload.applyToSimilar,
      });
      await refreshConfig();
      monthCache.current.delete(selectedMonth);
      await loadMonthFromRemote(selectedMonth, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.recategorize"));
    }
  }, [result, dataSource, selectedMonth, refreshConfig, loadMonthFromRemote]);

  const handleRename = useCallback(async (payload: {
    globalIndex: number;
    newPayeeName: string;
  }) => {
    if (!result || dataSource !== "remote") return;
    try {
      await api.post("/categories/rename", {
        statementId: `${selectedMonth}#family`,
        transactionIndex: payload.globalIndex,
        newPayeeName: payload.newPayeeName,
      });
      await refreshConfig();
      monthCache.current.delete(selectedMonth);
      await loadMonthFromRemote(selectedMonth, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.rename"));
    }
  }, [result, dataSource, selectedMonth, refreshConfig, loadMonthFromRemote]);

  const handleIgnore = useCallback(async (payload: IgnorePayload) => {
    if (!result || dataSource !== "remote") return;
    const previous = result;
    const next = removeIgnoredFromResult(result, payload.originalDescription);
    setResult(next);
    monthCache.current.set(selectedMonth, next);
    setError(null);
    setToast({ message: t("modal.ignoredBanner"), variant: "success" });
    try {
      await api.post("/categories/ignore", {
        statementId: `${selectedMonth}#family`,
        transactionIndex: payload.globalIndex,
      });
      await refreshConfig();
      monthCache.current.delete(selectedMonth);
      await loadMonthFromRemote(selectedMonth, true);
    } catch (e) {
      setResult(previous);
      monthCache.current.set(selectedMonth, previous);
      const message = e instanceof Error ? e.message : t("error.ignoreTransaction");
      setError(message);
      setToast({ message, variant: "error" });
    }
  }, [result, dataSource, selectedMonth, refreshConfig, loadMonthFromRemote, t]);

  const handleHide = useCallback(async (payload: HidePayload) => {
    if (!result || dataSource !== "remote") return;
    try {
      await api.post("/categories/hide", {
        statementId: `${selectedMonth}#family`,
        transactionIndex: payload.globalIndex,
      });
      monthCache.current.delete(selectedMonth);
      await loadMonthFromRemote(selectedMonth, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.hideTransaction"));
    }
  }, [result, dataSource, selectedMonth, loadMonthFromRemote]);

  const handleMonthChange = useCallback((ym: string) => {
    setSelectedMonth(ym);
    setFamilyFiles([]);
    setShowUploadOverlay(false);
    const cached = monthCache.current.get(ym);
    if (cached) {
      setResult(cached);
      setDataSource("remote");
    } else {
      setResult(null);
      setDataSource(null);
    }
  }, []);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 dark:bg-gray-900">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
      </div>
    );
  }

  if (!user) return <LoginPage />;

  const activePage = showCategories
    ? "categories"
    : showAccounts
      ? "accounts"
      : showReminders
        ? "reminders"
        : showFamily
          ? "family"
          : showManage
            ? "manage"
            : showAbout
              ? "about"
              : showApiAccess
                ? "apiAccess"
                : "dashboard";

  const showUploader = activePage === "dashboard" && ((!monthHasData && dataSource !== "local") || showUploadOverlay);
  const showConfirmBar = activePage === "dashboard" && dataSource === "local" && result !== null;
  const showResults = activePage === "dashboard" && result !== null && !showUploadOverlay;
  const canAddFiles = activePage === "dashboard" && user.familyId && monthHasData && dataSource === "remote" && !showUploadOverlay;

  const selectorMonths = [
    ...availableMonths,
    ...(availableMonths.includes(currentYearMonth()) ? [] : [currentYearMonth()]),
  ].sort((a, b) => b.localeCompare(a));

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      {toast && (
        <ActionToast
          message={toast.message}
          variant={toast.variant}
          onDismiss={() => setToast(null)}
        />
      )}
      <SideMenu
        open={sideMenuOpen}
        onClose={() => setSideMenuOpen(false)}
        onDashboard={() => { setShowCategories(false); setShowAccounts(false); setShowReminders(false); setShowFamily(false); setShowManage(false); setShowAbout(false); setShowApiAccess(false); }}
        onCategories={() => { setShowAccounts(false); setShowReminders(false); setShowFamily(false); setShowManage(false); setShowAbout(false); setShowApiAccess(false); setShowCategories(true); }}
        onAccounts={() => { setShowCategories(false); setShowReminders(false); setShowFamily(false); setShowManage(false); setShowAbout(false); setShowApiAccess(false); setShowAccounts(true); }}
        onReminders={() => { setShowCategories(false); setShowAccounts(false); setShowFamily(false); setShowManage(false); setShowAbout(false); setShowApiAccess(false); setShowReminders(true); }}
        onFamily={() => { setShowCategories(false); setShowAccounts(false); setShowReminders(false); setShowManage(false); setShowAbout(false); setShowApiAccess(false); setShowFamily(true); }}
        onManage={() => { setShowCategories(false); setShowAccounts(false); setShowReminders(false); setShowFamily(false); setShowAbout(false); setShowApiAccess(false); setShowManage(true); }}
        onApiAccess={() => { setShowCategories(false); setShowAccounts(false); setShowReminders(false); setShowFamily(false); setShowManage(false); setShowAbout(false); setShowApiAccess(true); }}
        onAbout={() => { setShowCategories(false); setShowAccounts(false); setShowReminders(false); setShowFamily(false); setShowManage(false); setShowApiAccess(false); setShowAbout(true); }}
        user={user}
        onLogout={logout}
        onDeleteAccount={deleteAccount}
      />

      <header className="mb-8 flex items-center gap-4">
        <button
          onClick={() => setSideMenuOpen(true)}
          className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
          aria-label="Menu"
        >
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <div>
          <h1 className="flex items-baseline gap-2 text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
            {t("app.title")}
            <span className="inline-block scale-x-[-1] text-2xl font-light tracking-wide opacity-10">Ἀλήθεια</span>
          </h1>
        </div>
      </header>

      {activePage === "categories" && (
        <CategoriesPage
          config={catConfig}
          readOnly={!canManage}
          onSave={async (updated) => {
            await saveCatConfig(updated);
            monthCache.current.clear();
            await applyConfigToMonth(selectedMonth);
          }}
          onBack={() => {
            setShowCategories(false);
            if (monthHasData) loadMonthFromRemote(selectedMonth);
          }}
        />
      )}

      {activePage === "accounts" && (
        <AccountsPage onBack={() => { setShowAccounts(false); void refreshPluggy(); }} />
      )}

      {activePage === "reminders" && (
        <RemindersPage onBack={() => setShowReminders(false)} />
      )}

      {activePage === "family" && (
        <FamilyPage onBack={() => setShowFamily(false)} />
      )}

      {activePage === "manage" && (
        <ManageMonths
          items={savedMonths}
          accounts={accounts}
          onBack={() => setShowManage(false)}
          onView={(ym) => { setShowManage(false); handleMonthChange(ym); }}
          onDelete={canManage ? handleDeleteMonth : undefined}
          onAssignAccount={canManage ? handleAssignAccount : undefined}
        />
      )}

      {activePage === "about" && (
        <AboutPage onBack={() => setShowAbout(false)} />
      )}

      {activePage === "apiAccess" && (
        <ApiAccessPage onBack={() => setShowApiAccess(false)} />
      )}

      {activePage === "dashboard" && (
        <>
          <div className="mb-6 flex justify-center">
            <MonthSelector
              months={selectorMonths}
              selected={selectedMonth}
              onChange={handleMonthChange}
              allowNew
              loading={loadingData}
            />
          </div>

          <OpenFinanceExpiredBanner
              pluggyReconnectNames={pluggyConnections
                .filter((c) => c.needsReconnect)
                .map((c) => c.connectorName || c.itemId)}
            />

          {canAddFiles && (
            <div className="mb-6">
              <button
                onClick={() => setShowUploadOverlay(true)}
                className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 dark:hover:bg-indigo-900"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                {t("app.uploadStatements")}
              </button>
            </div>
          )}

          {showUploader && (
            <div className="mb-6">
              {showUploadOverlay && (
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {t("app.uploadOverlayDescription")}
                  </p>
                  <button
                    onClick={() => { setShowUploadOverlay(false); setFamilyFiles([]); setDataSource(null); }}
                    className="text-sm text-gray-500 underline hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                  >
                    {t("app.cancel")}
                  </button>
                </div>
              )}
              <FamilyUploader
                files={familyFiles}
                onFilesLoaded={handleFamilyFiles}
              />
            </div>
          )}

          {showConfirmBar && result && (
            <div className="mb-6">
              <SaveConfirmBar result={result} files={familyFiles} catConfig={catConfig} accounts={accounts} onSaved={handleSaved} />
            </div>
          )}

          {error && (
            <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
              {error}
            </div>
          )}

          {showResults && result && (
            <div className="space-y-6">
              <SummaryBar
                type={result.type}
                totalIn={result.totalIn}
                totalOut={result.totalOut}
                balance={result.balance}
                transactionCount={result.transactions.filter((t) => !t.hidden).length}
                hiddenCount={result.transactions.filter((t) => t.hidden).length}
                limitsExceeded={(() => {
                  if (!catConfig) return 0;
                  return result.categories.filter((cat) => {
                    const limit = catConfig.categories[cat.category]?.limit;
                    if (!limit || limit.amount <= 0) return false;
                    return limitProgress(cat.total, limit, selectedMonth) >= 1;
                  }).length;
                })()}
              />

              {(() => {
                if (!catConfig) return null;
                const breached = result.categories.filter((cat) => {
                  const limit = catConfig.categories[cat.category]?.limit;
                  if (!limit || limit.amount <= 0) return false;
                  return limitProgress(cat.total, limit, selectedMonth) >= 1;
                });
                if (breached.length === 0) return null;
                return (
                  <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 dark:border-red-800 dark:bg-red-950">
                    <svg className="mt-0.5 h-5 w-5 shrink-0 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <div>
                      <p className="text-sm font-medium text-red-800 dark:text-red-200">
                        {t("limits.breachBanner", { count: breached.length })}
                      </p>
                      <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">
                        {breached.map((c) => c.category).join(", ")}
                      </p>
                    </div>
                  </div>
                );
              })()}

              <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
                <div className="flex border-b border-gray-200 dark:border-gray-700">
                  <button
                    onClick={() => setChartTab("category")}
                    className={`px-5 py-3 text-sm font-medium transition ${
                      chartTab === "category"
                        ? "border-b-2 border-indigo-500 text-indigo-600 dark:text-indigo-400"
                        : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                    }`}
                  >
                    {t("app.tabCategory")}
                  </button>
                  <button
                    onClick={() => setChartTab("daily")}
                    className={`px-5 py-3 text-sm font-medium transition ${
                      chartTab === "daily"
                        ? "border-b-2 border-indigo-500 text-indigo-600 dark:text-indigo-400"
                        : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                    }`}
                  >
                    {t("app.tabDaily")}
                  </button>
                </div>
                <div className="p-6">
                  {chartTab === "category" ? (
                    <SpendingPieChart
                      categories={result.categories}
                      showExpensesOnly
                    />
                  ) : (
                    <DailySpendingChart
                      transactions={result.transactions.filter((t) => !t.hidden)}
                    />
                  )}
                </div>
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="text-sm font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    {t("app.transactions")}
                  </h2>
                  <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs font-medium dark:border-gray-700 dark:bg-gray-800">
                    <button
                      onClick={() => setTransactionsTab("all")}
                      className={`rounded-md px-3 py-1.5 transition ${
                        transactionsTab === "all"
                          ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300"
                          : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                      }`}
                    >
                      {t("app.tabAllTransactions")}
                    </button>
                    <button
                      onClick={() => setTransactionsTab("byCategory")}
                      className={`rounded-md px-3 py-1.5 transition ${
                        transactionsTab === "byCategory"
                          ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300"
                          : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                      }`}
                    >
                      {t("app.tabByCategory")}
                    </button>
                  </div>
                </div>
                <TransactionTable
                  categories={result.categories}
                  statementType={result.type}
                  catConfig={catConfig}
                  yearMonth={selectedMonth}
                  mode={transactionsTab === "all" ? "all" : "byCategory"}
                  accounts={accounts}
                  onRecategorize={dataSource === "remote" && canManage ? handleRecategorize : undefined}
                  onRename={dataSource === "remote" && canManage ? handleRename : undefined}
                  onIgnore={dataSource === "remote" && canManage ? handleIgnore : undefined}
                  onHide={dataSource === "remote" && canManage ? handleHide : undefined}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
