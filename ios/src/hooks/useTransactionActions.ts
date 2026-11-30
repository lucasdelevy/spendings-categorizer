import { useCallback, type MutableRefObject } from "react";
import { removeIgnoredFromResult, type StatementResult } from "@aletheia/shared";
import { api } from "../auth/api";
import type { IgnorePayload, RecategorizePayload } from "../components/TransactionTable";

interface IgnoreHelpers {
  result: StatementResult | null;
  setResult: (result: StatementResult | null) => void;
  monthCache: MutableRefObject<Map<string, StatementResult>>;
  setError: (message: string | null) => void;
  showToast: (toast: { message: string; variant: "success" | "error" }) => void;
  t: (key: string) => string;
}

export function useTransactionActions(
  selectedMonth: string,
  dataSource: "local" | "remote" | null,
  refreshConfig: () => Promise<void>,
  reloadMonth: () => Promise<void>,
  canManage = true,
  helpers?: IgnoreHelpers,
) {
  const statementId = `${selectedMonth}#family`;
  const enabled = dataSource === "remote" && canManage;

  const handleRecategorize = useCallback(
    async (payload: RecategorizePayload) => {
      if (!enabled) return;
      try {
        await api.post("/categories/recategorize", {
          statementId,
          transactionIndex: payload.globalIndex,
          newCategory: payload.newCategory,
          keyword: payload.keyword,
          createCategory: payload.createCategory,
          color: payload.color,
          applyToSimilar: payload.applyToSimilar,
        });
        await refreshConfig();
        await reloadMonth();
      } catch (e) {
        helpers?.setError(e instanceof Error ? e.message : helpers.t("error.recategorize"));
      }
    },
    [enabled, statementId, refreshConfig, reloadMonth, helpers],
  );

  const handleRename = useCallback(
    async (payload: { globalIndex: number; newPayeeName: string }) => {
      if (!enabled) return;
      try {
        await api.post("/categories/rename", {
          statementId,
          transactionIndex: payload.globalIndex,
          newPayeeName: payload.newPayeeName,
        });
        await refreshConfig();
        await reloadMonth();
      } catch (e) {
        helpers?.setError(e instanceof Error ? e.message : helpers.t("error.rename"));
      }
    },
    [enabled, statementId, refreshConfig, reloadMonth, helpers],
  );

  const handleIgnore = useCallback(
    async (payload: IgnorePayload) => {
      if (!enabled || !helpers?.result) return;
      const previous = helpers.result;
      const next = removeIgnoredFromResult(previous, payload.originalDescription);
      helpers.setResult(next);
      helpers.monthCache.current.set(selectedMonth, next);
      helpers.setError(null);
      helpers.showToast({ message: helpers.t("modal.ignoredBanner"), variant: "success" });
      try {
        await api.post("/categories/ignore", { statementId, transactionIndex: payload.globalIndex });
        await refreshConfig();
        helpers.monthCache.current.delete(selectedMonth);
        await reloadMonth();
      } catch (e) {
        helpers.setResult(previous);
        helpers.monthCache.current.set(selectedMonth, previous);
        const message = e instanceof Error ? e.message : helpers.t("error.ignoreTransaction");
        helpers.setError(message);
        helpers.showToast({ message, variant: "error" });
      }
    },
    [enabled, statementId, refreshConfig, reloadMonth, helpers, selectedMonth],
  );

  const handleHide = useCallback(
    async (payload: { globalIndex: number }) => {
      if (!enabled) return;
      try {
        await api.post("/categories/hide", { statementId, transactionIndex: payload.globalIndex });
        await reloadMonth();
      } catch (e) {
        helpers?.setError(e instanceof Error ? e.message : helpers.t("error.hideTransaction"));
      }
    },
    [enabled, statementId, reloadMonth, helpers],
  );

  return {
    onRecategorize: enabled ? handleRecategorize : undefined,
    onRename: enabled ? handleRename : undefined,
    onIgnore: enabled ? handleIgnore : undefined,
    onHide: enabled ? handleHide : undefined,
  };
}
