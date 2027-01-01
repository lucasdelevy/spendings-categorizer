import { describe, expect, it } from "vitest";
import { installmentKind, isLaterInstallment, parseInstallment } from "./installments";

describe("parseInstallment", () => {
  it("parses N/M values", () => {
    expect(parseInstallment("1/3")).toEqual({ current: 1, total: 3 });
    expect(parseInstallment(" 2/6 ")).toEqual({ current: 2, total: 6 });
  });

  it("returns null for empty or malformed values", () => {
    expect(parseInstallment("")).toBeNull();
    expect(parseInstallment(undefined)).toBeNull();
    expect(parseInstallment("Parcela 2/6")).toBeNull();
    expect(parseInstallment("0/3")).toBeNull();
  });
});

describe("installmentKind", () => {
  it("treats empty as none, 1/M as first, and N>1 as later", () => {
    expect(installmentKind("")).toBe("none");
    expect(installmentKind("1/10")).toBe("first");
    expect(installmentKind("1/1")).toBe("first");
    expect(installmentKind("2/6")).toBe("later");
    expect(installmentKind("5/12")).toBe("later");
  });
});

describe("isLaterInstallment", () => {
  it("hides only later parcels", () => {
    expect(isLaterInstallment("")).toBe(false);
    expect(isLaterInstallment("1/3")).toBe(false);
    expect(isLaterInstallment("2/6")).toBe(true);
  });
});
