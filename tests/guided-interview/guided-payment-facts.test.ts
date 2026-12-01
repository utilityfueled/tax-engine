// Spec: spec/federal/guided-input.yaml, payment-categories, federal-paid-date, 2026-applied-refund-distinctness, federal-payment-application
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyPaymentData, getGuidedFlowStorageKey, jumpToSection, loadGuidedFlowState, saveGuidedFlowState, shouldPromptBeforeAdvance, type PaymentData, updateSectionData, validateSection } from "@/lib/guided-interview-flow";
import { startCompleteInterview } from "./complete-facts";

function stateWith(data: PaymentData) {
  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: null });
  return { ...state, sectionData: { ...state.sectionData, payments: data } };
}

describe("classified guided payments", () => {
  afterEach(() => vi.useRealTimers());

  it("requires legacy other payments to be classified instead of dropping them", () => {
    const state = stateWith({ ...emptyPaymentData, otherPayments: "100.01" });
    expect(validateSection(state, "payments").status).toBe("partial");
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
  });
  it("preserves extension dates and prior-year credits with exact amounts and zero", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 3, 15, 12));
    const state = stateWith({ ...emptyPaymentData, otherPayments: "100.01", extensionPayments: [{ amount: "0", date: "2026-04-15" }], priorYearAppliedCredits: [{ amount: "100.01", sourceTaxYear: "2024" }] });
    expect(validateSection(state, "payments").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(state)?.adjustments).toMatchObject({ extensionPayments: [{ amount: "0", date: "2026-04-15", type: "federal" }], priorYearAppliedCredits: [{ amount: "100.01", sourceTaxYear: 2024, type: "federal" }] });
  });
  it("reconciles the saved other-payment total without rounding classified entries", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 3, 15, 12));
    const payments = {
      ...emptyPaymentData,
      extensionPayments: [{ amount: "1,000,000,000,000,000,000", date: "2026-04-15" }],
      priorYearAppliedCredits: [{ amount: "0.01", sourceTaxYear: "2024" }],
    };

    const roundedTotal = stateWith({ ...payments, otherPayments: "1000000000000000000" });
    expect(validateSection(roundedTotal, "payments").fieldErrors?.otherPayments).toEqual(expect.stringMatching(/classify/i));
    expect(buildTaxInputFromGuidedData(roundedTotal)).toBeNull();

    const exactTotal = stateWith({ ...payments, otherPayments: "1000000000000000000.01" });
    expect(validateSection(exactTotal, "payments").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(exactTotal)?.adjustments).toMatchObject({
      extensionPayments: [{ amount: "1000000000000000000" }],
      priorYearAppliedCredits: [{ amount: "0.01" }],
    });
  });
  it.each([2025, 2026])("holds future paid dates after reopening a %s return", taxYear => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(taxYear, 10, 26, 12));
      const zero = { date: `${taxYear}-11-25`, amount: "0.00" };
      const today = { date: `${taxYear}-11-26`, amount: "123.45" };
      const future = { date: `${taxYear}-12-20`, amount: "100.01" };
      const afterYearEnd = { date: `${taxYear + 1}-01-15`, amount: "250.02" };
      const application = { taxYear: String(taxYear), confirmed: true };
      const payments = {
        ...emptyPaymentData,
        estimatedPayments: [zero, today, future, { ...afterYearEnd, application }],
        extensionPayments: [{ ...afterYearEnd, amount: "0.00" }],
      };
      const values = new Map<string, string>();
      const storage = {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      } as Storage;
      const draft = updateSectionData({ ...stateWith(emptyPaymentData), taxYear }, "payments", payments);
      expect(saveGuidedFlowState(storage, "paid-date", draft)).toBe(true);
      const reopened = loadGuidedFlowState(storage, "paid-date");
      if (!reopened) throw new Error("Expected the paid-date draft to reopen");
      expect(reopened.sectionData.payments).toEqual(payments);
      expect.soft(shouldPromptBeforeAdvance(jumpToSection(reopened, "payments"))).toMatchObject({ status: "partial", allowSkip: false });
      expect.soft(validateSection(reopened, "payments").fieldErrors).toEqual({
        "payment-2-date": expect.stringMatching(/future/i),
        "payment-3-date": expect.stringMatching(/future/i),
        "extension-payment-0-date": expect.stringMatching(/future/i),
      });
      expect.soft(buildTaxInputFromGuidedData(reopened)).toBeNull();

      vi.setSystemTime(new Date(taxYear + 1, 0, 15, 12));
      expect(validateSection(reopened, "payments").status).toBe("complete");
      expect(buildTaxInputFromGuidedData(reopened)?.adjustments).toMatchObject({
        estimatedTaxPayments: [
          ...[zero, today, future].map(payment => ({ ...payment, type: "federal" })),
          { ...afterYearEnd, type: "federal", application: { taxYear, confirmed: true } },
        ],
        extensionPayments: [{ ...afterYearEnd, amount: "0.00", type: "federal" }],
      });
    } finally {
      vi.useRealTimers();
    }
  });
  it("holds a repeated positive 2026 applied refund after reopening", () => {
    const actual = { sourceTaxYear: "2025", amount: "1000.01", rowId: "local-credit-1" };
    const repeated = { ...actual, amount: "1,000.010", rowId: "local-credit-2" };
    const distinct = { ...actual, amount: "1000.02", rowId: "local-credit-3" };
    const zero = { sourceTaxYear: "2025", amount: "0.00" };
    const payments = { ...emptyPaymentData, priorYearAppliedCredits: [actual, distinct, repeated, zero, zero] };
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    } as Storage;
    const draft = updateSectionData({ ...stateWith(emptyPaymentData), taxYear: 2026 }, "payments", payments);
    expect(saveGuidedFlowState(storage, "applied-credit", draft)).toBe(true);
    const reopened = loadGuidedFlowState(storage, "applied-credit");
    if (!reopened) throw new Error("Expected the applied-credit draft to reopen");
    expect(reopened.sectionData.payments?.priorYearAppliedCredits).toEqual([actual, distinct, repeated, zero, zero]);
    const prompt = shouldPromptBeforeAdvance(jumpToSection(reopened, "payments"));
    expect(prompt).toMatchObject({ status: "partial", allowSkip: false });
    expect(prompt?.fieldErrors).toEqual({
      "credit-0-amount": expect.stringContaining("Applied refund #1"),
      "credit-1-amount": expect.stringContaining("Applied refund #2"),
      "credit-2-amount": expect.stringContaining("Applied refund #3"),
    });
    expect(buildTaxInputFromGuidedData(reopened)).toBeNull();

    const wrongYear = updateSectionData(reopened, "payments", {
      ...payments, priorYearAppliedCredits: [actual, { ...repeated, sourceTaxYear: "2024" }],
    });
    expect(validateSection(wrongYear, "payments").fieldErrors).toEqual({ "credit-1-year": expect.any(String) });
    expect(buildTaxInputFromGuidedData(wrongYear)).toBeNull();

    const reconciled = updateSectionData(reopened, "payments", { ...payments, priorYearAppliedCredits: [actual, zero, zero] });
    expect(validateSection(reconciled, "payments").status).toBe("complete");
    expect(shouldPromptBeforeAdvance(jumpToSection(reconciled, "payments"))).toBeNull();
    expect(buildTaxInputFromGuidedData(reconciled)?.adjustments?.priorYearAppliedCredits).toEqual([
      { sourceTaxYear: 2025, amount: "1000.01", type: "federal" },
      { sourceTaxYear: 2025, amount: "0.00", type: "federal" },
      { sourceTaxYear: 2025, amount: "0.00", type: "federal" },
    ]);
  });

  it("keeps two equal credits only after separate prior return owners are confirmed", () => {
    const state = startCompleteInterview({ filingStatus: "mfj", incomeTypes: [], lifeEvents: [], stateCode: null });
    state.taxYear = 2026;
    const primary = { sourceTaxYear: "2025", amount: "1000.01", priorReturnOwner: "primary" as const };
    const spouse = { sourceTaxYear: "2025", amount: "1,000.010", priorReturnOwner: "spouse" as const };
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value),
    } as Storage;
    const draft = updateSectionData(state, "payments", { ...emptyPaymentData, priorYearAppliedCredits: [primary, spouse] });
    expect(saveGuidedFlowState(storage, "joint-applied-credit", draft)).toBe(true);
    const reopened = loadGuidedFlowState(storage, "joint-applied-credit");
    if (!reopened) throw new Error("Expected the joint credit sources to reopen");
    expect(validateSection(reopened, "payments").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(reopened)?.adjustments?.priorYearAppliedCredits).toEqual([
      { sourceTaxYear: 2025, amount: "1000.01", type: "federal", priorReturnOwner: "primary" },
      { sourceTaxYear: 2025, amount: "1000.010", type: "federal", priorReturnOwner: "spouse" },
    ]);
    const unconfirmed = updateSectionData(reopened, "payments", {
      ...emptyPaymentData, priorYearAppliedCredits: [primary, { ...spouse, priorReturnOwner: undefined, amount: "1000.02" }],
    });
    expect(validateSection(unconfirmed, "payments").fieldErrors).toHaveProperty("credit-1-amount");
    expect(buildTaxInputFromGuidedData(unconfirmed)).toBeNull();
  });
  it("rejects unknown dates, conflicting source years and unreconciled totals", () => {
    for (const data of [
      { ...emptyPaymentData, extensionPayments: [{ amount: "100", date: "" }] },
      { ...emptyPaymentData, priorYearAppliedCredits: [{ amount: "100", sourceTaxYear: "2023" }] },
      { ...emptyPaymentData, otherPayments: "100", priorYearAppliedCredits: [{ amount: "99", sourceTaxYear: "2024" }] },
      { ...emptyPaymentData, otherPayments: "-" },
    ]) {
      const state = stateWith(data);
      expect(validateSection(state, "payments").status).toBe("partial");
      expect(buildTaxInputFromGuidedData(state)).toBeNull();
    }
  });
  it("requires actual tax-year application for ambiguous federal estimates while retaining saved payment facts", () => {
    for (const [taxYear, date] of [
      [2025, "2025-01-16"],
      [2025, "2026-01-15"],
      [2026, "2026-01-15"],
      [2025, "2026-04-15"],
    ] as const) {
      const payment = { date, amount: "0.00" };
      const state = { ...stateWith({ ...emptyPaymentData, estimatedPayments: [payment] }), taxYear };
      const snapshot = JSON.stringify(state);
      const restored = loadGuidedFlowState({ getItem: () => snapshot } as Storage, "payments");
      if (!restored) throw new Error("Expected the saved interview to reopen");
      expect(restored.taxYear).toBe(taxYear);
      expect(restored.sectionData.payments?.estimatedPayments).toEqual([payment]);
      expect(validateSection(restored, "payments").status).toBe("partial");
      expect(buildTaxInputFromGuidedData(restored)).toBeNull();

      const confirmed = {
        ...restored,
        sectionData: {
          ...restored.sectionData,
          payments: { ...emptyPaymentData, estimatedPayments: [{ ...payment, application: { taxYear: String(taxYear), confirmed: true } }] },
        },
      };
      expect(validateSection(confirmed, "payments").status).toBe("complete");
      expect(buildTaxInputFromGuidedData(confirmed)?.adjustments?.estimatedTaxPayments).toEqual([
        { ...payment, type: "federal", application: { taxYear, confirmed: true } },
      ]);
    }
  });

  it("replays confirmed payment application with exact amounts for both payment categories", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2028, 3, 16, 12));
    const application = { taxYear: "2026", confirmed: true };
    const state = { ...stateWith({
      ...emptyPaymentData,
      estimatedPayments: [
        { date: "2028-02-29", amount: "9007199254740993.01", application },
        { date: "2027-01-15", amount: "101.01", application },
      ],
      extensionPayments: [{ date: "2028-04-15", amount: "0", application }],
    }), taxYear: 2026 };
    const snapshot = JSON.stringify(state);
    const restored = loadGuidedFlowState({ getItem: (key: string) => key === getGuidedFlowStorageKey("payments") ? snapshot : null } as Storage, "payments");
    if (!restored) throw new Error("Expected the saved interview to reopen");
    expect(restored.sectionData.payments).toEqual(state.sectionData.payments);
    expect(validateSection(restored, "payments").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(restored)?.adjustments).toMatchObject({
      estimatedTaxPayments: [
        { date: "2028-02-29", amount: "9007199254740993.01", type: "federal", application: { taxYear: 2026, confirmed: true } },
        { date: "2027-01-15", amount: "101.01", type: "federal", application: { taxYear: 2026, confirmed: true } },
      ],
      extensionPayments: [{ date: "2028-04-15", amount: "0", type: "federal", application: { taxYear: 2026, confirmed: true } }],
    });
  });
  it.each(["estimatedPayments", "extensionPayments"] as const)("blocks missing or conflicting tax-year application in %s", category => {
    for (const entry of [
      { date: "2027-01-15", amount: "0", application: { taxYear: "2024", confirmed: true } },
      { date: "2027-01-15", amount: "0", application: { taxYear: "2025", confirmed: false } },
      { date: "2027-01-15", amount: "0", application: { taxYear: "2025", confirmed: null } },
      { date: "2027-01-15", amount: "0" },
      { date: "2026-02-30", amount: "0", application: { taxYear: "2025", confirmed: true } },
      { date: "0000-01-01", amount: "0", application: { taxYear: "2025", confirmed: true } },
      { date: "2026-01-15", amount: "0", application: { taxYear: "2022", confirmed: true } },
      { date: "2026-01-15", amount: "0", application: { taxYear: "", confirmed: true } },
      { date: "2026-01-15", amount: "0", application: { taxYear: "2025", confirmed: false } },
    ]) {
      const state = stateWith({ ...emptyPaymentData, [category]: [entry] });
      expect(validateSection(state, "payments").status, JSON.stringify(entry)).toBe("partial");
      expect(buildTaxInputFromGuidedData(state), JSON.stringify(entry)).toBeNull();
    }
  });
});
