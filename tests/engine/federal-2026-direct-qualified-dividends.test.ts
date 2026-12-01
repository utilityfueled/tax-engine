// Spec: spec/federal/form-1040.yaml (2026 observed common-stock source).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

vi.mock("@/models/constants.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

const facts = {
  sourceTaxYear: 2026, sourceAsOfDate: "2026-08-21",
  statementReference: "Broker's confirmed annual statement 7",
  accountReference: "Synthetic account 7", accountHolder: "primary",
  issuerName: "Synthetic Domestic Corporation", securityIdentifier: "SYNTH-DIV",
  lotReference: "Held lot 8", paymentReference: "Paid dividend 3",
  positionReference: "Observed position 4", relatedPaymentReference: "No related payment per original account record",
  originalBox1bAmount: "500.00", acquiredOn: "2026-07-08",
  exDividendOn: "2026-07-16", paidOn: "2026-08-20", heldThrough: "2026-08-11",
  positionEnded: true, sourceFactsConfirmed: true, singleDomesticCommonStockLotConfirmed: true,
  entireBox1bAllocatedConfirmed: true, noDiminishedRiskConfirmed: true,
  relatedPaymentObligation: false, relatedPaymentAmount: "0",
} as const;

const statement = {
  taxYear: 2026, payer: "Synthetic Brokerage", accountReference: facts.accountReference,
  originalStatementReference: facts.statementReference, accountHolder: facts.accountHolder,
  ordinaryDividends: "500.00", qualifiedDividends: "500.00", directQualifiedDividendFacts2026: facts,
};

function draft(statements: unknown[], taxYear = 2026, overrides: Record<string, unknown> = {}) {
  return TaxYearInputSchema.parse({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear },
    w2s: [{ ...simpleW2Fixture.w2s[0], wages: "85000", socialSecurityWages: "85000", medicareWages: "85000" }],
    form1099Div: statements,
    ...overrides,
  });
}

describe("2026 direct qualified dividends", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 1, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("retains the original boxes and removes the short-hold amount from line 3a", () => {
    const input = draft([statement]);
    const result = calculateFederalTax(input);
    const longHold = calculateFederalTax(draft([{ ...statement, directQualifiedDividendFacts2026: { ...facts, acquiredOn: "2026-06-10" } }]));
    const line = (result: ReturnType<typeof calculateFederalTax>, printed: string) => {
      const entry = result.allLines.find(item => item.form === "1040" && item.line === printed);
      if (!entry) throw new Error(`Missing Form 1040 line ${printed}`);
      return entry.value;
    };
    expect(line(result, "3a").toFixed()).toBe("0");
    expect(line(result, "3b").toFixed()).toBe("500");
    expect(line(longHold, "3a").toFixed()).toBe("500");
    // $500 taxed at 22% instead of 15% increases regular tax by $35.
    expect(line(result, "16").minus(line(longHold, "16")).toFixed()).toBe("35");
    expect(input.form1099Div[0].qualifiedDividends).toBe("500.00");
    expect(JSON.stringify(result.allLines)).not.toMatch(/Synthetic account|Held lot|annual statement/);
  });

  it("holds missing or mismatched originals and duplicate payment evidence", () => {
    for (const input of [
      draft([{ ...statement, directQualifiedDividendFacts2026: undefined }]),
      draft([{ ...statement, accountReference: "Different account" }]),
      draft([{ ...statement, originalStatementReference: "Different statement" }]),
      draft([{ ...statement, taxYear: 2025 }]),
      draft([{ ...statement, directQualifiedDividendFacts2026: { ...facts, sourceAsOfDate: "2026-12-02" } }]),
      draft([statement, statement]),
    ]) expect(() => calculateFederalTax(input)).toThrow(/Box 1b|Form 1099-DIV source year/);
    expect(() => calculateFederalTax(draft([statement]), { asOfDate: "2026-08-20" })).toThrow(/Box 1b/);
  });

  it("holds stale alternate dividend amounts and unreconciled annualized periods", () => {
    const staleAmt = draft([statement], 2026, {
      amtCapitalGains: {
        sourceFactsConfirmed: true, sourceTaxYear: 2026, sourceReference: "Prior AMT worksheet",
        qualifiedDividends: "500", netCapitalGain: "0", section1250Gain: "0", collectiblesGain: "0",
      },
    });
    expect(() => calculateFederalTax(staleAmt)).toThrow(/AMT qualified dividend amount.*Box 1b/);
    const unreconciledAnnualization = draft([statement], 2026, {
      form2210: { calculationMethod: "annualized" },
    });
    expect(() => calculateFederalTax(unreconciledAnnualization)).toThrow(/Box 1b.*Schedule AI period/);
  });

  it("keeps blank and zero amounts and the same historical treatment", () => {
    for (const value of [undefined, "0"] as const) {
      const input = draft([{ ...statement, qualifiedDividends: value, directQualifiedDividendFacts2026: undefined }]);
      expect(calculateFederalTax(input).allLines.find(entry => entry.form === "1040" && entry.line === "3a")?.value.toFixed()).toBe("0");
      expect(input.form1099Div[0].qualifiedDividends).toBe(value);
    }
    const historical = calculateFederalTax(draft([{ payer: "Synthetic Brokerage", ordinaryDividends: "500", qualifiedDividends: "500" }], 2025));
    expect(historical.allLines.find(entry => entry.form === "1040" && entry.line === "3a")?.value.toFixed()).toBe("500");
  });
});
