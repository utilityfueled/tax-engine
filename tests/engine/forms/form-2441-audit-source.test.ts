// Spec: spec/federal/form-2441.yaml lines 4-11; official 2025 form page 1.
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { calculateForm2441, type Form2441Input } from "@/engine/forms/form-2441.js";

const d = (value: string) => new Decimal(value);
const source = (overrides: Partial<Form2441Input> = {}): Form2441Input => ({
  taxYear: 2025, filingStatus: "married_filing_jointly", careExpenses: d("6000"), qualifyingIndividuals: 2,
  earnedIncome: d("30000"), spouseEarnedIncome: d("2000"), agi: d("19000"),
  eligibilityConfirmed: true, excludedDependentCareBenefits: d("0"), earnedIncomeFactsVerified: true,
  priorYearExpenseCredit: d("40.25"), taxLiabilityLimit: d("123"), ...overrides,
});

describe("Form2441 source audit", () => {
  it("care audit preserves separate earned incomes and tentative credit", () => {
    const result = calculateForm2441(source());
    const values = Object.fromEntries(result.lines.map(line => [line.line, line.value.toString()]));
    // Independently: 33% of min(6000,30000,2000)=660; plus prior40=700; tax limit123.
    expect(values).toMatchObject({ "3": "6000", "4": "30000", "5": "2000", "6": "2000", "7": "19000",
      "8": "0.33", "9a": "660", "9b": "40", "9c": "700", "10": "123", "11": "123" });
    expect(result.credit.toString()).toBe("123");
    expect(result.earnedIncomeFactsVerified).toBe(true);
  });

  it("care prior-year amount preserves unknown and exact zero", () => {
    const unknown = calculateForm2441(source({ priorYearExpenseCredit: undefined, earnedIncomeFactsVerified: undefined }));
    expect(unknown.lines.some(line => ["9b", "9c"].includes(line.line))).toBe(false);
    expect(unknown.earnedIncomeFactsVerified).toBe(false);
    const known = calculateForm2441(source({ priorYearExpenseCredit: d("0") }));
    expect(known.lines.find(line => line.line === "9b")?.value.toString()).toBe("0");
    expect(() => calculateForm2441(source({ taxYear: 2026, priorYearExpenseCredit: undefined }))).toThrow(/prior-year/i);
    for (const value of ["-1", "NaN", "Infinity"]) expect(() => calculateForm2441(source({ priorYearExpenseCredit: d(value) }))).toThrow(/prior-year/i);
  });

  // Spec: spec/federal/form-2441.yaml, worksheet-a-mfs-2026
  it("uses the confirmed 2026 Worksheet A exception without allowing current expenses", () => {
    const priorOnly = source({
      taxYear: 2026, filingStatus: "married_filing_separately", careExpenses: d("0"), qualifyingIndividuals: 1,
      receivedBenefits: false, eligibilityConfirmed: false, priorYearExpenseCredit: d("200"),
      mfsLivingApart: { spouseLivedApartLast6Months: false, paidOverHalfHomeCost: true, qualifyingPersonMainHomeOverHalfYear: true },
      mfsPriorYearExpenseEligibilityConfirmed: true,
    });
    const lines = (overrides: Partial<Form2441Input> = {}) => Object.fromEntries(
      calculateForm2441({ ...priorOnly, ...overrides }).lines.map(line => [line.line, line.value.toFixed()]),
    );
    expect(lines()).toMatchObject({ A: "1", "3": "0", "9a": "0", "9b": "200", "9c": "200", "11": "123" });
    for (const patch of [
      { mfsPriorYearExpenseEligibilityConfirmed: undefined },
      { mfsPriorYearExpenseEligibilityConfirmed: false },
      { mfsLivingApart: { spouseLivedApartLast6Months: false } },
      { mfsLivingApart: undefined },
      { receivedBenefits: undefined },
      { receivedBenefits: true },
      { excludedDependentCareBenefits: d("1") },
      { careExpenses: d("1") },
      { qualifyingIndividuals: 0 },
      { priorYearExpenseCredit: d("0.49") },
      { priorYearExpenseCredit: d("1051") },
      { qualifyingIndividuals: 2, priorYearExpenseCredit: d("2101") },
      { taxYear: 2025 },
    ]) expect(lines(patch)).toMatchObject({ A: "0", "9a": "0", "9b": "0", "11": "0" });
    expect(lines({ priorYearExpenseCredit: d("1050") })["9b"]).toBe("1050");
    expect(lines({ qualifyingIndividuals: 2, priorYearExpenseCredit: d("2100") })["9b"]).toBe("2100");
  });

  it("care signed income stays on the actual source lines while line6 floors at zero", () => {
    const result = calculateForm2441(source({ earnedIncome: d("-0.75"), spouseEarnedIncome: d("100"), agi: d("-10"), priorYearExpenseCredit: d("0") }));
    const values = Object.fromEntries(result.lines.map(line => [line.line, line.value.toString()]));
    expect(values).toMatchObject({ "4": "-0.75", "5": "100", "6": "0", "7": "-10", "9a": "0", "11": "0" });
  });

  it("uses only the surviving filer earnings when the 2026 Part II choice omits deceased spouse income", () => {
    const joint = { ...source({ taxYear: 2026, careExpenses: d("3000"), qualifyingIndividuals: 1,
      earnedIncome: d("50000"), spouseEarnedIncome: d("0"), agi: d("50000"),
      priorYearExpenseCredit: d("0"), taxLiabilityLimit: d("5000") }), primarySurvivingSpouse: true };
    const omit = calculateForm2441({ ...joint, useDeceasedSpouseEarnedIncome: false });
    const line5 = omit.lines.find(line => line.line === "5");
    expect.soft(line5?.value.toFixed()).toBe("50000");
    expect.soft(line5?.inputs?.["Actual deceased spouse earned income"]?.toString()).toBe("0");
    expect.soft(omit.credit.toFixed()).toBe("1050");
    expect.soft(calculateForm2441({ ...joint, useDeceasedSpouseEarnedIncome: true }).credit.toFixed()).toBe("0");
    expect.soft(() => calculateForm2441(joint)).toThrow(/surviving spouse.*choice/i);
    expect.soft(() => calculateForm2441({ ...joint, primarySurvivingSpouse: false, useDeceasedSpouseEarnedIncome: false }))
      .toThrow(/surviving spouse.*joint return/i);
    expect.soft(() => calculateForm2441({ ...joint, spouseEarnedIncome: undefined, useDeceasedSpouseEarnedIncome: true }))
      .toThrow(/spouse earned income/i);
    expect(calculateForm2441({ ...joint, spouseEarnedIncome: undefined, useDeceasedSpouseEarnedIncome: false }).credit.toFixed()).toBe("1050");
  });
});
