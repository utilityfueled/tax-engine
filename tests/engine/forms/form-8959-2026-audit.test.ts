// Spec: spec/federal/form-8959-2026-audit.yaml. Draft constants are injected only here.
import Decimal from "decimal.js";
import { describe, expect, it, vi } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateForm8959 } from "@/engine/forms/form-8959.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import type { CalculatedLine } from "@/models/outputs.js";
import { rrtaTipInput } from "../../fixtures/rrta-tip-payroll.js";
import { simpleW2Fixture } from "../../fixtures/simple-w2.js";

vi.mock("@/models/constants.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...actual, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : actual.getConstants(year) };
});

function auditedAmounts(lines?: CalculatedLine[]) {
  return Object.fromEntries((lines ?? []).map(({ line, value }) => [line, value.toFixed()]));
}

function wageAndSelfEmploymentInput() {
  return TaxYearInputSchema.parse({
    ...simpleW2Fixture,
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 },
    w2s: [{
      ...simpleW2Fixture.w2s[0], taxYear: 2026, accountHolder: "primary", wages: "220000",
      socialSecurityWages: "184500", socialSecurityTips: "0", socialSecurityWithheld: "11439",
      medicareWages: "220000", medicareWithheld: "3370", federalWithheld: "60000",
    }],
    form1099Nec: [{ payer: "Fictional client", nonemployeeCompensation: "10000" }],
  });
}

describe("2026 Form 8959 draft audit", () => {
  it("routes wages and self-employment tax separately and credits withholding once", () => {
    const result = calculateFederalTax(wageAndSelfEmploymentInput());

    expect(auditedAmounts(result.form8959?.lines)).toEqual({
      "1": "220000", "2": "0", "3": "0", "4": "220000", "5": "200000", "6": "20000", "7": "180",
      "12": "180", "13": "9235", "14": "200000", "15": "220000", "16": "0", "17": "9235", "18": "83",
      "19": "3370", "20": "220000", "21": "3190", "22": "180", "24": "180",
    });
    expect(result.form8959?.additionalMedicareTax.toFixed()).toBe("263");
    expect(auditedAmounts(result.schedule2?.lines)).toMatchObject({ "11": "83", "17b": "180" });
    expect(auditedAmounts(result.allLines.filter(line => line.form === "1040"))).toMatchObject({
      "23": result.selfEmploymentTax.plus(263).toFixed(), "25a": "60000", "25c": "180", "25d": "60180",
    });
  });

  it("uses an independent RRTA threshold and routes its tax and withholding", () => {
    const result = calculateFederalTax(rrtaTipInput(2026, "230000", "0", "270"));

    expect(auditedAmounts(result.form8959?.lines)).toMatchObject({
      "1": "0", "2": "1000", "4": "1000", "7": "0", "8": "230000", "9": "200000",
      "10": "30000", "11": "270", "12": "270", "18": "0", "22": "0", "23": "270", "24": "270",
    });
    const lineNumbers = result.form8959?.lines.map(line => Number(line.line)) ?? [];
    expect(lineNumbers).toEqual(Array.from({ length: 24 }, (_, index) => index + 1));
    expect(auditedAmounts(result.schedule2?.lines)).toMatchObject({ "11": "0", "17b": "270" });
    expect(auditedAmounts(result.allLines.filter(line => line.form === "1040"))["25c"]).toBe("270");
  });

  it("routes supported Form 8919 wages through the wage part", () => {
    const base = wageAndSelfEmploymentInput();
    const input = TaxYearInputSchema.parse({
      ...base,
      w2s: [{ ...base.w2s[0], medicareWages: "198000", medicareWithheld: "2871" }],
      form8919: { wagesNotReportedOnW2: "4000" },
    });
    const result = calculateForm8959(input, new Decimal(0), "single", FEDERAL_2026_CONSTANTS);

    expect(auditedAmounts(result.lines)).toMatchObject({ "3": "4000", "4": "202000", "7": "18", "12": "18", "18": "0" });
  });

  it("reproduces the draft instructions' Carl example", () => {
    const input = wageAndSelfEmploymentInput();
    input.w2s = [{ ...input.w2s[0], wages: "130000", medicareWages: "130000", medicareWithheld: "1885" }];
    const result = calculateForm8959(input, new Decimal(145000), "single", FEDERAL_2026_CONSTANTS);

    expect(auditedAmounts(result.lines)).toMatchObject({
      "5": "200000", "7": "0", "12": "0", "13": "145000", "14": "200000", "15": "130000",
      "16": "70000", "17": "75000", "18": "675", "24": "0",
    });
  });

  it("uses half of the self-employment tax in the three-child payroll worksheet", () => {
    const input = wageAndSelfEmploymentInput();
    input.taxpayer.primary.employmentValidSsnIssuedByDueDate = true;
    input.taxpayer.primary.tinIssuedByDueDate = true;
    input.taxpayer.dependents = ["1", "2", "3"].map(suffix => ({
      firstName: `Synthetic${suffix}`, lastName: "Child", ssn: `999-88-777${suffix}`,
      relationship: "child", dateOfBirth: "2018-03-02", monthsLivedWithYou: 12,
      qualifiesForCTC: true, ctcSsnEligible: true,
    }));
    input.childTaxCredit = { bonaFidePuertoRicoResident: false, possessionIncomeExclusion: "0" };

    const result = calculateFederalTax(input);

    // W-2 payroll $14,809 plus $180 owed less $180 withheld, plus half of $83, rounds to $14,851.
    expect(auditedAmounts(result.form8812?.lines)["21"]).toBe("14851");
  });
});
