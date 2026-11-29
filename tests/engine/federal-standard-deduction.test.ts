// Spec: spec/federal/standard-deduction.yaml
// Draft constants are injected only here; production2026 readiness remains gated.
import { describe, it, expect, vi } from "vitest";
vi.mock("@/models/constants.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});
import { calculateFederalTax } from "@/engine/federal.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";
import { mortgageLoan } from "../fixtures/mortgage-source.js";

const facts = { primaryBlind: false, primaryCanBeClaimedAsDependent: false, primaryDeathDate: null,
  dualStatusAlien: false, nonresidentAlien: false, shortTaxYear: false };
const base = { ...simpleW2Fixture, taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 }, standardDeductionFacts: facts };
describe("Federal standard deduction integration", () => {
  it("uses only observed 2026 death dates for the standard and senior deductions", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 10, 29, 12));
      const senior = { ...base,
        taxpayer: { ...base.taxpayer, primary: { ...base.taxpayer.primary, dateOfBirth: "1962-01-01", employmentValidSsnIssuedByDueDate: true } },
        w2s: [{ ...base.w2s[0], wages: "50000", socialSecurityWages: "50000", medicareWages: "50000" }],
        schedule1A: { sourceTaxYear: 2026, sourceReference: "Synthetic household sources", sourceFactsConfirmed: true, allSourcesIncluded: true,
          primarySsnEligible: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0", seniorOwners: ["primary"],
          employeeTips: [], businessTips: [], overtime: [], vehicleLoans: [] },
      };
      const calc = (primaryDeathDate: string | null, asOfDate?: string) => calculateFederalTax(TaxYearInputSchema.parse({
        ...senior, standardDeductionFacts: { ...facts, primaryDeathDate },
      }), asOfDate === undefined ? undefined : { asOfDate });
      const alive = calc(null);
      expect(alive.standardDeduction.toFixed()).toBe("18150");
      expect(alive.schedule1A?.seniorDeduction.toFixed()).toBe("6000");
      const observed = calc("2026-11-29");
      expect(observed.standardDeduction.toFixed()).toBe("16100");
      expect(observed.schedule1A?.seniorDeduction.toFixed()).toBe("0");
      expect(calc("2026-11-28", "2026-11-28").schedule1A?.seniorDeduction.toFixed()).toBe("0");

      expect.soft(() => calc("2026-12-30")).toThrow(/actual.*death date.*as-of/i);
      expect.soft(() => calc("2026-11-29", "2026-11-28")).toThrow(/actual.*death date.*as-of/i);
      for (const cutoff of ["2026-02-30", "2026-12-30"]) {
        expect.soft(() => calc("2026-11-28", cutoff)).toThrow(/valid.*as-of/i);
      }
      const historic = calculateFederalTax(TaxYearInputSchema.parse({ ...senior, schedule1A: undefined,
        taxpayer: { ...senior.taxpayer, taxYear: 2025 }, standardDeductionFacts: { ...facts, primaryDeathDate: "2025-12-30" },
      }), { asOfDate: "2025-11-29" });
      expect(historic.standardDeduction.toFixed()).toBe("15750");
    } finally { vi.useRealTimers(); }
  });

  it("uses actual standard worksheet facts and rejects missing2026 facts", () => {
    const senior = calculateFederalTax(TaxYearInputSchema.parse({ ...base,
      taxpayer: { ...base.taxpayer, primary: { ...base.taxpayer.primary, dateOfBirth: "1962-01-01" } },
      standardDeductionFacts: { ...facts, primaryBlind: true } }));
    expect(senior.standardDeduction.toString()).toBe("20200"); //16100+2*2050
    expect(senior.deductionAmount.toString()).toBe("20200");
    expect(senior.allLines.find(l => l.form === "Standard Deduction Worksheet" && l.line === "total")?.value.toString()).toBe("20200");
    const dependent = calculateFederalTax(TaxYearInputSchema.parse({ ...base,
      standardDeductionFacts: { ...facts, primaryCanBeClaimedAsDependent: true, dependentEarnedIncome: "5000" } }));
    expect(dependent.standardDeduction.toString()).toBe("5450");
    expect(() => calculateFederalTax(TaxYearInputSchema.parse({ ...base, standardDeductionFacts: undefined }))).toThrow(/standard.*facts.*required/i);
  });

  it("honors the deduction election before and after the itemized limitation", () => {
    const mortgage = [{ sourceId: "1098-one", taxYear: 2026, lender: "Synthetic lender", mortgageInterestReceived: "16500", outstandingMortgagePrincipal: "100000", mortgageOriginationDate: "2020-01-01",
      refundOfOverpaidInterest: "0", mortgageInsurancePremiums: "0", pointsPaid: "0", propertyTax: "0" }];
    const actualMortgageWorksheet = (interestPaid: string) => ({
      sourceTaxYear: 2026, sourceReference: "Synthetic complete annual mortgage records", sourceFactsConfirmed: true,
      allHomeDebtIncluded: true, priorYearInterestRecoveries: [],
      loans: [mortgageLoan({ lenderName: "Synthetic lender", interestPaid,
        balance: { method: "highest_balance", amount: "100000", sourceReference: "Synthetic annual maximum balance" } })],
    });
    const highIncome = { ...base, form2210: { // Explicit synthetic prior-year exception; unrelated credit/deduction assertions stay intact.
      calendarYearTaxpayer:true,residentReturn:true,farmerOrFisher:false,disasterReliefClaimed:false,waiverRequested:false,
      calculationMethod:"regular" as const,withholdingMethod:"equal-installments" as const,priorYearTaxStatus:"no-tax-liability" as const,priorYearFullYear:true,
      priorYearResidentAllYear:true,priorYearTaxForForm2210:"0",priorYearTaxComputationConfirmed:true,
    }, w2s: [{ ...base.w2s[0], wages: "700000" }], form1098: mortgage, mortgageInterestWorksheet: actualMortgageWorksheet("16500") };
    const automatic = calculateFederalTax(TaxYearInputSchema.parse(highIncome));
    expect(automatic.deductionUsed).toBe("standard");
    expect(automatic.deductionAmount.toString()).toBe("16100");
    const elected = calculateFederalTax(TaxYearInputSchema.parse({ ...highIncome, deductionElection: "itemized" }));
    expect(elected.deductionUsed).toBe("itemized");
    expect(elected.deductionAmount.toString()).toBe("15608"); //16500-round(16500*2/37)
    // Spec: nonitemized-charitable-election.yaml, final-selection-audit.
    for (const result of [automatic, elected]) {
      const selection = result.allLines.filter(line => line.form === "Deduction Selection" && line.line === "method");
      expect(selection).toHaveLength(1);
      expect(selection[0]?.value.toFixed()).toBe(result.deductionAmount.toFixed());
      expect(selection[0]?.formula).toContain(result.deductionUsed);
    }
    const required = calculateFederalTax(TaxYearInputSchema.parse({ ...highIncome,
      standardDeductionFacts: { ...facts, shortTaxYear: true } }));
    expect(required.deductionUsed).toBe("itemized");
    expect(required.standardDeduction.toString()).toBe("0");
    expect(required.deductionAmount.toString()).toBe("15608");
    expect(() => calculateFederalTax(TaxYearInputSchema.parse({ ...highIncome, deductionElection: "standard",
      standardDeductionFacts: { ...facts, shortTaxYear: true } }))).toThrow(/standard deduction.*ineligible/i);
    const smallItemized = calculateFederalTax(TaxYearInputSchema.parse({ ...base, deductionElection: "itemized" }));
    expect(smallItemized.deductionUsed).toBe("itemized");
    expect(smallItemized.deductionAmount.toString()).toBe("0");
    const forcedStandard = calculateFederalTax(TaxYearInputSchema.parse({ ...highIncome, deductionElection: "standard",
      form1098: [{ ...mortgage[0], mortgageInterestReceived: "30000" }], mortgageInterestWorksheet: actualMortgageWorksheet("30000") }));
    expect(forcedStandard.deductionUsed).toBe("standard");
    expect(forcedStandard.deductionAmount.toString()).toBe("16100");
  });
});
