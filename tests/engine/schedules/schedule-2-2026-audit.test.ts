// Spec: spec/federal/schedule-2-2026-audit.yaml
import Decimal from "decimal.js";
import { describe, expect, it, vi } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateSchedule2 } from "@/engine/schedules/schedule-2.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { annualCashQtpFixture } from "../../fixtures/education-annual-cash.js";
import { hsaExcessSource, hsaOwnerInput } from "../../fixtures/hsa-excess-owner.js";
import { rrtaTipInput } from "../../fixtures/rrta-tip-payroll.js";
import { simpleW2Fixture } from "../../fixtures/simple-w2.js";

vi.mock("@/models/constants.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...actual, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : actual.getConstants(year) };
});

const d = (value: string) => new Decimal(value);

function auditedAmounts(rows: ReturnType<typeof calculateSchedule2>["lines"]) {
  return Object.fromEntries(rows.map(({ line, value }) => [line, value.toFixed(2)]));
}

function run2026(overrides: Record<string, unknown>) {
  return calculateFederalTax(TaxYearInputSchema.parse({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 },
    ...overrides,
  }));
}

describe("2026 Schedule 2 draft audit", () => {
  it("routes each supported 2026 source and reconciles both Part II sections", () => {
    const result = calculateSchedule2({
      taxYear: 2026,
      amt: d("100"),
      excessAPTCRepayment: d("20"),
      newVehicleTransferRepayment: d("3"),
      usedVehicleTransferRepayment: d("2"),
      selfEmploymentTax: d("10.01"),
      taxOnDistributions: d("20.02"),
      niitTax: d("30.03"),
      additionalMedicareTaxOnSelfEmployment: d("40.04"),
      hsaAdditionalTax: d("50.05"),
      hsaRecaptureTax: d("60.06"),
      unreportedSSTax: d("70.07"),
      form8919Tax: d("80.08"),
      householdEmploymentTax: d("90.09"),
      additionalMedicareTaxOnWagesAndRRTA: d("100.10"),
      uncollectedSSTax: d("110.11"),
      taxOnExcessContributionsAndAccumulations: d("120.12"),
      estimatedTaxPenalty: d("900"),
    });

    const amounts = auditedAmounts(result.lines);
    expect(amounts).toMatchObject({
      "1z": "25.00", "3": "125.00", "4": "10.01", "5": "20.02", "6": "30.03",
      "11": "40.04", "13c": "50.05", "13d": "60.06", "14": "110.11", "15": "210.21",
      "16a": "70.07", "16b": "80.08", "16c": "150.15", "17a": "90.09", "17b": "100.10",
      "17c": "110.11", "17d": "300.30", "18": "120.12", "20": "570.57", "21": "780.78",
    });
    for (const formerLine of ["7", "8", "9", "12", "13", "19"]) expect(amounts).not.toHaveProperty(formerLine);
    expect(result.partITotal.eq("125")).toBe(true);
    expect(result.partIITotal.eq("780.78")).toBe(true);
    expect(result.totalAdditionalTaxes.eq(result.partIITotal)).toBe(true);
    expect(result.additionalMedicareTax.eq("140.14")).toBe(true);
  });

  it("keeps the 2025 and unspecified-year audit identical", () => {
    const inputs = {
      selfEmploymentTax: d("10.01"), additionalMedicareTax: d("40.04"), niitTax: d("30.03"),
      unreportedSSTax: d("70.07"), form8919Tax: d("80.08"), penaltyTax: d("20.02"),
      householdEmploymentTax: d("90.09"), hsaAdditionalTax: d("50.05"), hsaRecaptureTax: d("60.06"),
    };
    const result = calculateSchedule2({ ...inputs, taxYear: 2025 });

    expect(result).toEqual(calculateSchedule2(inputs));
    expect(auditedAmounts(result.lines)).toMatchObject({
      "5": "70.07", "6": "80.08", "7": "150.15", "8": "20.02", "9": "90.09", "11": "40.04",
      "12": "30.03", "17c": "50.05", "17d": "60.06", "18": "110.11", "21": "450.45",
    });
  });

  it("retains the 2025 federal Form 8959 result shape", () => {
    const result = calculateFederalTax(TaxYearInputSchema.parse(simpleW2Fixture));
    expect(Object.keys(result.form8959 ?? {})).toEqual([
      "medicareWages", "unreportedTips", "form8919Wages", "selfEmploymentEarnings", "totalEarnings",
      "threshold", "excessOverThreshold", "additionalMedicareTax", "withholdingCredit", "lines",
    ]);
  });

  it("transfers Form 8959 wage and self-employment tax separately to Form 1040", () => {
    const result = run2026({
      w2s: [{
        ...simpleW2Fixture.w2s[0],
        taxYear: 2026, wages: "220000", socialSecurityWages: "184500", socialSecurityTips: "0", socialSecurityWithheld: "11439",
        medicareWages: "220000", medicareWithheld: "3370", federalWithheld: "60000",
      }],
      form1099Nec: [{ payer: "Fictional client", nonemployeeCompensation: "10000" }],
    });

    expect(auditedAmounts(result.schedule2?.lines ?? [])).toMatchObject({ "11": "83.00", "17b": "180.00" });
    const components = result.form8959?.schedule2TaxComponents2026;
    expect(components?.additionalMedicareTaxOnSelfEmployment.toFixed()).toBe("83");
    expect(components?.additionalMedicareTaxOnWagesAndRRTA.toFixed()).toBe("180");
    expect(result.form8959?.additionalMedicareTax.toFixed()).toBe("263");
    expect(result.form8959?.withholdingCredit.toFixed()).toBe("180");
    const additionalTaxes = result.selfEmploymentTax.plus("263");
    expect(result.schedule2?.partIITotal.eq(additionalTaxes)).toBe(true);
    expect(result.allLines.find(row => row.form === "1040" && row.line === "23")?.value.eq(additionalTaxes)).toBe(true);
  });

  it("carries actual RRTA compensation and Form 4137 tax to separate audit lines", () => {
    const result = calculateFederalTax(rrtaTipInput(2026, "230000", "0", "270"));

    expect(auditedAmounts(result.schedule2?.lines ?? [])).toMatchObject({
      "11": "0.00", "16a": "15.00", "16c": "15.00", "17b": "270.00", "20": "285.00", "21": "285.00",
    });
    expect(result.form8959?.additionalMedicareTax.toFixed()).toBe("270");
    expect(result.form8959?.withholdingCredit.toFixed()).toBe("270");
  });

  it("routes household taxes and the two Form 5329 categories independently", () => {
    const result = run2026({
      form5329: {
        earlyDistributionsIncludedInIncome: "200.50",
        educationAccountDistributionsIncludedInIncome: "75.25",
        traditionalIRACurrentYearExcessContributions: "100.25",
        traditionalIRAValueDec31: "50000",
      },
      scheduleH: {
        employees: [{ name: "Household employee", cashWages: "20000", isSpouse: false,
          isChildUnder21: false, isParent: false, isUnder18NonPrincipal: false }],
        futaApplies: true,
        futaSectionA: true,
      },
    });

    expect(result.form5329?.line4.toFixed()).toBe("20.05");
    expect(result.form5329?.line8.toFixed()).toBe("7.525");
    expect(result.form5329?.line17.toFixed()).toBe("6.015");
    expect(result.scheduleH?.totalTax.toFixed()).toBe("3102");
    const rows = result.schedule2?.lines ?? [];
    expect(rows.find(row => row.line === "5")?.value.toFixed()).toBe("27.575");
    expect(rows.find(row => row.line === "18")?.value.toFixed()).toBe("6.015");
    expect(auditedAmounts(rows)).toMatchObject({ "17a": "3102.00", "21": "3135.59" });
  });

  it("reports the source-backed 1099-Q tax once as a distribution tax", () => {
    const { input } = annualCashQtpFixture(2026);
    const result = calculateFederalTax(input);

    expect(result.form1099Q?.netPenalty.toFixed()).toBe("350");
    expect(auditedAmounts(result.schedule2?.lines ?? [])).toMatchObject({
      "5": "350.00", "15": "350.00", "18": "0.00", "20": "0.00", "21": "350.00",
    });
  });

  it("adds each owner's HSA excess tax on line 18", () => {
    const input = hsaOwnerInput();
    const yearSources = { sourceTaxYear: 2026, priorYearSourceTaxYear: 2025 };
    const result = calculateFederalTax(TaxYearInputSchema.parse({
      ...input,
      taxpayer: { ...input.taxpayer, taxYear: 2026 },
      form5329HsaByOwner: {
        primary: hsaExcessSource({ ...yearSources, valueDec31: "100" }),
        spouse: hsaExcessSource(yearSources),
      },
    }));

    expect(result.form5329HsaByOwner?.primary?.line49.toFixed()).toBe("6");
    expect(result.form5329HsaByOwner?.spouse?.line49.toFixed()).toBe("36");
    expect(auditedAmounts(result.schedule2?.lines ?? [])).toMatchObject({
      "5": "0.00", "13d": "0.00", "18": "42.00", "20": "42.00", "21": "42.00",
    });
  });
});
