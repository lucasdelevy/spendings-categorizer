import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isFromPluggy, type Account, type AccountType } from "@aletheia/shared";
import { useAccounts } from "../hooks/useAccounts";
import type { CreateAccountInput, UpdateAccountInput } from "../hooks/useAccounts";
import { useAuth } from "../auth/AuthContext";
import { canManageFamily } from "../auth/permissions";
import OpenFinanceExpiredBanner from "../components/OpenFinanceExpiredBanner";
import PluggyConnectionsPanel from "../components/PluggyConnectionsPanel";
import { usePluggyConnections } from "../hooks/usePluggyConnections";

interface Props {
  onBack: () => void;
}

interface FormState {
  name: string;
  type: AccountType;
  closingDay: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  type: "card",
  closingDay: "30",
};

function formatDayLabel(day: number | undefined): string {
  if (!day) return "—";
  return String(day);
}

function sortAccounts(accounts: Account[]): Account[] {
  return [...accounts].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export default function AccountsPage({ onBack }: Props) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const canManage = canManageFamily(user);
  const { accounts, loading, refresh, create, update, remove } = useAccounts(true);
  const { connections, refresh: refreshConnections } = usePluggyConnections(true);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editing, setEditing] = useState<Account | null>(null);
  const [editForm, setEditForm] = useState<FormState>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    refresh();
    void refreshConnections();
  }, [refresh, refreshConnections]);

  const startEdit = (account: Account) => {
    setEditing(account);
    setEditForm({
      name: account.name,
      type: account.type,
      closingDay: account.closingDay ? String(account.closingDay) : "",
    });
  };

  const cancelEdit = () => {
    setEditing(null);
  };

  const handleCreate = async () => {
    if (!form.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const input: CreateAccountInput = {
        name: form.name.trim(),
        type: form.type,
      };
      if (form.type === "card") {
        const cd = parseInt(form.closingDay || "30", 10);
        if (Number.isFinite(cd)) input.closingDay = cd;
      }
      await create(input);
      setForm(EMPTY_FORM);
      setCreating(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.createAccount"));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async () => {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      const input: UpdateAccountInput = {};
      if (editForm.name.trim() && editForm.name.trim() !== editing.name) {
        input.name = editForm.name.trim();
      }
      if (editing.type === "card") {
        const cd = parseInt(editForm.closingDay || "", 10);
        input.closingDay = Number.isFinite(cd) ? cd : null;
      }
      await update(editing.accountId, input);
      cancelEdit();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.updateAccount"));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (account: Account) => {
    if (!window.confirm(t("accounts.deleteConfirm", { name: account.name }))) return;
    setBusy(true);
    setError(null);
    try {
      await remove(account.accountId);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("error.deleteAccount"));
    } finally {
      setBusy(false);
    }
  };

  const reconnectNames = connections
    .filter((c) => c.needsReconnect)
    .map((c) => c.connectorName || c.itemId);

  const pluggyAccounts = useMemo(
    () => sortAccounts(accounts.filter((account) => isFromPluggy(account))),
    [accounts],
  );
  const otherAccounts = useMemo(
    () => sortAccounts(accounts.filter((account) => !isFromPluggy(account))),
    [accounts],
  );

  return (
    <>
      <div className="mb-6 flex items-center gap-3">
        <button
          onClick={onBack}
          className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          {t("accounts.back")}
        </button>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
          {t("accounts.title")}
        </h1>
      </div>

      <p className="mb-6 max-w-2xl text-sm text-gray-500 dark:text-gray-400">
        {t("accounts.intro")}
      </p>

      <OpenFinanceExpiredBanner pluggyReconnectNames={reconnectNames} />

      <PluggyConnectionsPanel
        canManage={canManage}
        accounts={accounts}
        onSynced={() => void refresh()}
      />

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="space-y-3">
        {loading && accounts.length === 0 && (
          <p className="text-sm text-gray-400">{t("accounts.loading")}</p>
        )}
        {!loading && accounts.length === 0 && (
          <p className="rounded-lg border border-dashed border-gray-200 bg-white px-4 py-8 text-center text-sm text-gray-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-500">
            {t("accounts.empty")}
          </p>
        )}

        {pluggyAccounts.length > 0 && (
          <AccountGroup
            title={t("accounts.pluggyAccounts")}
            accounts={pluggyAccounts}
            editing={editing}
            editForm={editForm}
            setEditForm={setEditForm}
            canManage={canManage}
            busy={busy}
            onEdit={startEdit}
            onDelete={handleDelete}
            onUpdate={handleUpdate}
            onCancelEdit={cancelEdit}
          />
        )}
        {otherAccounts.length > 0 && (
          <AccountGroup
            title={t("accounts.otherAccounts")}
            accounts={otherAccounts}
            editing={editing}
            editForm={editForm}
            setEditForm={setEditForm}
            canManage={canManage}
            busy={busy}
            onEdit={startEdit}
            onDelete={handleDelete}
            onUpdate={handleUpdate}
            onCancelEdit={cancelEdit}
          />
        )}
      </div>

      {canManage &&
        (creating ? (
        <div className="mt-6 rounded-xl border border-indigo-200 bg-white p-4 dark:border-indigo-800 dark:bg-gray-800">
          <h3 className="mb-3 text-sm font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
            {t("accounts.newTitle")}
          </h3>
          <AccountForm
            form={form}
            setForm={setForm}
            onSubmit={handleCreate}
            onCancel={() => {
              setCreating(false);
              setForm(EMPTY_FORM);
            }}
            submitLabel={t("accounts.create")}
            busy={busy}
          />
        </div>
      ) : (
        <button
          onClick={() => setCreating(true)}
          className="mt-6 w-full rounded-xl border border-dashed border-gray-300 px-4 py-3 text-sm font-medium text-gray-500 transition hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-600 dark:border-gray-600 dark:text-gray-400 dark:hover:border-indigo-500 dark:hover:bg-indigo-950"
        >
          + {t("accounts.addNew")}
        </button>
      ))}
    </>
  );
}

interface AccountGroupProps {
  title: string;
  accounts: Account[];
  editing: Account | null;
  editForm: FormState;
  setEditForm: (updater: (state: FormState) => FormState) => void;
  canManage: boolean;
  busy: boolean;
  onEdit: (account: Account) => void;
  onDelete: (account: Account) => void;
  onUpdate: () => void;
  onCancelEdit: () => void;
}

function AccountGroup({
  title,
  accounts,
  editing,
  editForm,
  setEditForm,
  canManage,
  busy,
  onEdit,
  onDelete,
  onUpdate,
  onCancelEdit,
}: AccountGroupProps) {
  const { t } = useTranslation();

  return (
    <section className="space-y-3">
      <h2 className="pt-2 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
        {title}
      </h2>
      {accounts.map((account) => {
        const isEditing = editing?.accountId === account.accountId;
        const fromPluggy = isFromPluggy(account);
        return (
          <div
            key={account.accountId}
            className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"
          >
            {!isEditing ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        account.type === "bank"
                          ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300"
                      }`}
                    >
                      {t(`accounts.type.${account.type}`)}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        fromPluggy
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300"
                          : "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300"
                      }`}
                    >
                      {fromPluggy ? t("accounts.fromPluggy") : t("accounts.notFromPluggy")}
                    </span>
                  </div>
                  <div className="break-words text-sm font-semibold text-gray-900 dark:text-gray-100">
                    {account.name}
                  </div>
                  {account.type === "card" && (
                    <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                      {t("accounts.closingDayLabel")}:{" "}
                      <strong className="text-gray-700 dark:text-gray-300">
                        {formatDayLabel(account.closingDay)}
                      </strong>
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {canManage && (
                    <>
                      <button
                        onClick={() => onEdit(account)}
                        className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
                      >
                        {t("accounts.edit")}
                      </button>
                      <button
                        onClick={() => onDelete(account)}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
                      >
                        {t("accounts.delete")}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <AccountForm
                form={editForm}
                setForm={setEditForm}
                fixedType={account.type}
                onSubmit={onUpdate}
                onCancel={onCancelEdit}
                submitLabel={t("accounts.save")}
                busy={busy}
              />
            )}
          </div>
        );
      })}
    </section>
  );
}

interface AccountFormProps {
  form: FormState;
  setForm: (updater: (state: FormState) => FormState) => void;
  fixedType?: AccountType;
  onSubmit: () => void;
  onCancel: () => void;
  submitLabel: string;
  busy: boolean;
}

function AccountForm({
  form,
  setForm,
  fixedType,
  onSubmit,
  onCancel,
  submitLabel,
  busy,
}: AccountFormProps) {
  const { t } = useTranslation();
  const type = fixedType ?? form.type;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("accounts.nameLabel")}>
          <input
            type="text"
            value={form.name}
            onChange={(e) =>
              setForm((s) => ({ ...s, name: e.target.value }))
            }
            placeholder={t("accounts.namePlaceholder")}
            className="w-full rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200 dark:placeholder-gray-500"
          />
        </Field>
        {!fixedType && (
          <Field label={t("accounts.typeLabel")}>
            <select
              value={form.type}
              onChange={(e) =>
                setForm((s) => ({ ...s, type: e.target.value as AccountType }))
              }
              className="w-full rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
            >
              <option value="card">{t("accounts.type.card")}</option>
              <option value="bank">{t("accounts.type.bank")}</option>
            </select>
          </Field>
        )}
      </div>

      {type === "card" && (
        <Field
          label={t("accounts.closingDayLabel")}
          hint={t("accounts.closingDayHint")}
        >
          <input
            type="number"
            min={1}
            max={31}
            value={form.closingDay}
            onChange={(e) =>
              setForm((s) => ({ ...s, closingDay: e.target.value }))
            }
            placeholder="30"
            className="w-full rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
          />
        </Field>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <button
          onClick={onCancel}
          disabled={busy}
          className="rounded-lg border border-gray-200 px-4 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          {t("accounts.cancel")}
        </button>
        <button
          onClick={onSubmit}
          disabled={busy || !form.name.trim()}
          className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {submitLabel}
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-400">{hint}</span>}
    </label>
  );
}
