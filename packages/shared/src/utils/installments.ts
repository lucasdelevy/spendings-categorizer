const INSTALLMENT_VALUE_RE = /^(\d+)\/(\d+)$/;

export interface ParsedInstallment {
  current: number;
  total: number;
}

export type InstallmentKind = "none" | "first" | "later";

/** Parses stored installment text such as `"2/6"`. Empty or malformed values return null. */
export function parseInstallment(raw: string | undefined | null): ParsedInstallment | null {
  if (!raw) return null;
  const match = INSTALLMENT_VALUE_RE.exec(raw.trim());
  if (!match) return null;
  const current = Number(match[1]);
  const total = Number(match[2]);
  if (!Number.isInteger(current) || !Number.isInteger(total) || current < 1 || total < 1) {
    return null;
  }
  return { current, total };
}

export function installmentKind(raw: string | undefined | null): InstallmentKind {
  const parsed = parseInstallment(raw);
  if (!parsed) return "none";
  return parsed.current > 1 ? "later" : "first";
}

/** True for later parcels (`2/6`, `3/4`). First parcels (`1/3`) and non-installments stay visible. */
export function isLaterInstallment(raw: string | undefined | null): boolean {
  return installmentKind(raw) === "later";
}
