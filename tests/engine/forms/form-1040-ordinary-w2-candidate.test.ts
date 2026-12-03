import { ordinaryGovernmentUnemployment } from "../../fixtures/ordinary-government-unemployment.js";
import { ordinaryClassroomSupplies } from "../../fixtures/ordinary-classroom-supplies.js";
/** Spec: spec/federal/form-1040-ordinary-w2-candidate.yaml. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import {
  calculateOrdinaryW2Form1040, calculateOrdinaryW2Form1040WithEducatorExpense, calculateOrdinaryW2Form1040WithSaverCredit,
  calculateTwoOrdinaryW2Form1040, digestTwoOrdinaryW2Form1040Sources,
  calculateOrdinaryW2WithUnemployment, digestOrdinaryUnemploymentSources,
  digestOrdinaryW2EducatorForm1040Sources, digestOrdinaryW2Form1040Sources,
} from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { StandardDeductionFactsSchema, TaxpayerSchema, TaxYearInputSchema, W2Schema } from "@/models/inputs.js";
import { assertPdfExportAllowed } from "@/pdf/export-policy.js";

const observed = "2026-12-01";

function sources(taxYear: 2025 | 2026, federalWithheld: string) {
  return {
    taxpayer: {
      taxYear,
      filingStatus: "single" as const,
      primary: { firstName: "Test A", lastName: "Taxpayer", ssn: "123-45-6789", dateOfBirth: "1980-01-01" },
      address: { street: "1 Review St", city: "Harrisburg", state: "PA", zip: "17101" },
      dependents: [],
    },
    standardDeductionFacts: {
      primaryBlind: false, primaryCanBeClaimedAsDependent: false, dualStatusAlien: false,
      nonresidentAlien: false, shortTaxYear: false, primaryDeathDate: null,
    },
    w2: {
      taxYear, accountHolder: "primary" as const, employer: { name: "Example Employer", ein: "12-3456789" },
      wages: "35000.00", federalWithheld, medicareWages: "35000.00", medicareWithheld: "507.50",
    },
  };
}

function workpaper(current: ReturnType<typeof sources>, fullRefundRequested = false) {
  return {
    taxYear: current.taxpayer.taxYear,
    canonicalInputSha256: digestOrdinaryW2Form1040Sources(current),
    originalW2: {
      sourceTaxYear: current.taxpayer.taxYear,
      sourceReference: "Actual retained W-2 copy",
      originalEmployee: { firstName: "TEST A", lastName: "Taxpayer", ssn: "123456789" },
      record: current.w2,
    },
    settlementWorkpaperReference: "Confirmed actual annual source inventory",
    reconciledCurrentYearOriginalsConfirmed: true,
    onlyOrdinaryWagesAndWithholdingConfirmed: true,
    noQualifyingEicChildConfirmed: true,
    noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true,
    noSection1062ElectionOrTransferConfirmed: true,
    coveredCredits: { eic: "0.00", actc: "0", americanOpportunity: "0", adoption: "0" },
    fullRefundRequested,
  };
}

describe("Ordinary single W-2 Form 1040", () => {
  it("reconciles the Saver's Credit through Schedule 3 to the refund", () => {
    for (const year of [2025, 2026] as const) {
      const base = sources(year, "2000");
      const w2 = { ...base.w2, box12CodeD: "1000", socialSecurityWages: "36000", socialSecurityWithheld: "2232",
        medicareWages: "36000", medicareWithheld: "522" };
      const current = { ...base, w2 };
      const { noOtherTaxDeductionsCreditsOrPaymentsConfirmed: _, ...originals } = workpaper(current, true);
      const cutoff = `${year + 1}-04-14`;
      const asOf = `${year + 1}-04-15`;
      const saverCredit = { sourceReference: "Annual retirement and distribution records", notFullTimeStudentConfirmed: true,
        noOtherRetirementOrAbleContributionsConfirmed: true, noAgiRestorationsConfirmed: true,
        noCountableRecentDistributionsConfirmed: true, ordinaryUnextendedDueDateConfirmed: true,
        distributionRecordsFrom: `${year - 2}-01-01`, distributionRecordsThrough: cutoff };
      const traditional401k = { plan: "traditional-non-simple-401k", planSourceReference: "Plan annual statement",
        totalElectiveDeferrals: "1000", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
      const work = { ...originals, traditional401k, noOtherItemsExceptSaverCreditConfirmed: true, saverCredit };
      const { form1040, schedule3, form8880 } = calculateOrdinaryW2Form1040WithSaverCredit(current, work, asOf);
      expect(form8880.line12.toFixed()).toBe("100");
      expect(schedule3.lines).toEqual({ "4": "100", "8": "100" });
      expect(form1040.lines).toMatchObject({ "1a": "35000", "20": "100", "21": "100", "22": year === 2025 ? "1975" : "1923",
        "25a": "2000", "34": year === 2025 ? "25" : "77", "35a": year === 2025 ? "25" : "77" });
      expect(form1040.lines["37"]).toBeUndefined();
      const capped = { ...current, w2: { ...w2, box12CodeD: "2200.50" } };
      const withCap = calculateOrdinaryW2Form1040WithSaverCredit(capped, { ...work,
        canonicalInputSha256: digestOrdinaryW2Form1040Sources(capped),
        originalW2: { ...work.originalW2, record: capped.w2 },
        traditional401k: { ...traditional401k, totalElectiveDeferrals: "2200.50" },
      }, asOf);
      expect(withCap.form8880.line6a.toFixed()).toBe("2000");
      expect(withCap.form1040.lines["20"]).toBe("200");
      expect(() => calculateOrdinaryW2Form1040WithSaverCredit(capped, work, asOf)).toThrow();
      expect(() => calculateOrdinaryW2Form1040(current, work, asOf)).toThrow();
      expect(() => calculateOrdinaryW2Form1040WithSaverCredit(current, work, `${year + 1}-04-13`)).toThrow();
      for (const changes of [{ noAgiRestorationsConfirmed: false }, { notFullTimeStudentConfirmed: false },
        { noCountableRecentDistributionsConfirmed: false }, { ordinaryUnextendedDueDateConfirmed: false },
        { distributionRecordsFrom: `${year - 1}-01-01` }, { distributionRecordsThrough: `${year + 1}-04-13` }]) {
        expect(() => calculateOrdinaryW2Form1040WithSaverCredit(current, { ...work, saverCredit: { ...saverCredit, ...changes } }, asOf)).toThrow();
      }
    }
  });
  it("checks alternative minimum tax and the computation worksheet for higher ordinary wages", () => {
    for (const year of [2025, 2026] as const) {
      const base = sources(year, "24000");
      const current = { ...base, w2: { ...base.w2, wages: "130000", socialSecurityWages: "130000",
        socialSecurityWithheld: "8060", medicareWages: "130000", medicareWithheld: "1885" } };
      const work = workpaper(current, true);
      const minimumTax = { sourceReference: "Payroll, option and prior-return reconciliation",
        noOptionExerciseConfirmed: true, noOtherAmtAdjustmentsOrPreferencesConfirmed: true,
        noSeparateForm6251CreditRequirementsConfirmed: true };
      const projected = calculateOrdinaryW2Form1040(current, { ...work, minimumTax }, observed);
      expect(projected.authority.regularTaxMethod).toBe("computation-worksheet");
      expect(projected.lines).toMatchObject({ "1a": "130000", "15": year === 2025 ? "114250" : "113900",
        "16": year === 2025 ? "20267" : "19934", "25a": "24000", "35a": year === 2025 ? "3733" : "4066" });
      expect(() => calculateOrdinaryW2Form1040(current, work, observed)).toThrow();
      for (const bad of [{ noOptionExerciseConfirmed: false }, { noOtherAmtAdjustmentsOrPreferencesConfirmed: false },
        { noSeparateForm6251CreditRequirementsConfirmed: false }, { sourceReference: " " }]) {
        expect(() => calculateOrdinaryW2Form1040(current, { ...work, minimumTax: { ...minimumTax, ...bad } }, observed)).toThrow();
      }
    }
  });
  it("retains box 1 wages for a confirmed traditional 401(k) deferral", () => {
    for (const year of [2025, 2026] as const) {
      const base = sources(year, "4400");
      const w2 = { ...base.w2, wages: "55000", socialSecurityWages: "58000", socialSecurityWithheld: "3596",
        medicareWages: "58000", medicareWithheld: "841", box12CodeD: "3000.00" };
      const current = { ...base, w2 };
      const facts = { plan: "traditional-non-simple-401k", planSourceReference: "Year-end employer account statement",
        totalElectiveDeferrals: "3000", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
      const work = { ...workpaper(current), traditional401k: facts };
      expect(calculateOrdinaryW2Form1040(current, work, observed).lines).toMatchObject({
        "1a": "55000", "11a": "55000", "15": year === 2025 ? "39250" : "38900",
        "16": year === 2025 ? "4475" : "4423", "25a": "4400", "37": year === 2025 ? "75" : "23",
      });
      for (const traditional401k of [undefined, { ...facts, totalElectiveDeferrals: "3000.01" },
        { ...facts, onlyPlanConfirmed: false }, { ...facts, plan: "simple-401k" },
        { ...facts, noExcessOrCorrectiveDistributionsConfirmed: false }]) {
        expect(() => calculateOrdinaryW2Form1040(current, { ...work, traditional401k }, observed)).toThrow();
      }
      const mixedPlans = { ...current, w2: { ...w2, box12CodeE: "1" } };
      expect(() => calculateOrdinaryW2Form1040(mixedPlans, { ...workpaper(mixedPlans), traditional401k: facts }, observed)).toThrow(/ordinary W-2 boxes/);
      expect(() => calculateOrdinaryW2Form1040(current, { ...work, traditional401k: {
        ...facts, planSourceReference: work.originalW2.sourceReference,
      } }, observed)).toThrow(/separate plan statement/);
      const threshold = { ...current, w2: { ...w2, wages: year === 2025 ? "39500.49" : "40250.49" } };
      expect(() => calculateOrdinaryW2Form1040(threshold, { ...workpaper(threshold), traditional401k: facts }, observed)).toThrow(/8880/);
      const above = { ...threshold, w2: { ...threshold.w2, wages: year === 2025 ? "39500.50" : "40250.50" } };
      expect(calculateOrdinaryW2Form1040(above, { ...workpaper(above), traditional401k: facts }, observed).lines["11a"]).toBe(year === 2025 ? "39501" : "40251");
      const excess = { ...current, w2: { ...w2, box12CodeD: year === 2025 ? "23500.01" : "24500.01" } };
      expect(() => calculateOrdinaryW2Form1040(excess, { ...workpaper(excess), traditional401k: {
        ...facts, totalElectiveDeferrals: excess.w2.box12CodeD,
      } }, observed)).toThrow(/deferral/);
    }
  });
  it("transfers government unemployment and its withholding to separate printed lines", () => {
    for (const taxYear of [2025, 2026] as const) {
      const payroll = sources(taxYear, "2000.00");
      const unemployment = ordinaryGovernmentUnemployment(taxYear);
      const current = { ...payroll, unemployment };
      const { onlyOrdinaryWagesAndWithholdingConfirmed, ...proof } = workpaper(payroll);
      const originalGovernment = { sourceReference: "Original state recipient statement", taxpayerSsn: "123456789", record: unemployment };
      const work = { ...proof, canonicalInputSha256: digestOrdinaryUnemploymentSources(current), originalGovernment,
        onlyWagesAndGovernmentUnemploymentConfirmed: onlyOrdinaryWagesAndWithholdingConfirmed };
      const { form1040, schedule1 } = calculateOrdinaryW2WithUnemployment(current, work, observed);
      expect(schedule1.lines).toMatchObject({ "7": "2500", "10": "2500", "26": "0" });
      expect(form1040.lines).toMatchObject({ "1a": "35000", "8": "2500", "9": "37500", "25a": "2000", "25b": "250", "25d": "2250",
        "15": taxYear === 2025 ? "21750" : "21400", "16": taxYear === 2025 ? "2375" : "2323", "37": taxYear === 2025 ? "125" : "73" });
      expect(() => calculateOrdinaryW2WithUnemployment(current, { ...work, originalGovernment: {
        ...originalGovernment, taxpayerSsn: "234567890",
      } }, observed)).toThrow();
      for (const extra of [{ currentYearRepaid: "100" }, { taxableGrants: "1" }, { additionalWorksheetRequired: true },
        { federalWithheld: undefined }, { familyLeaveBenefits: "35" }, { stateTaxReporting: "single" }]) {
        expect(() => digestOrdinaryUnemploymentSources({ ...current, unemployment: { ...unemployment, ...extra } })).toThrow();
      }
    }
  });
  it("adds two original wage and withholding amounts before rounding each line", () => {
    for (const taxYear of [2025, 2026] as const) {
      const base = sources(taxYear, "899.25");
      const first = { ...base.w2, wages: "15000.25", medicareWages: "15000.25", medicareWithheld: "217.50",
        socialSecurityWages: "15000.25", socialSecurityWithheld: "930.02" };
      const second = { ...first, employer: { name: "Second employer", ein: "34-5678901" }, wages: "20000.25",
        medicareWages: "20000.25", medicareWithheld: "290.00", socialSecurityWages: "20000.25", socialSecurityWithheld: "1240.02",
        federalWithheld: "1100.25" };
      const current = { taxpayer: base.taxpayer, standardDeductionFacts: base.standardDeductionFacts, w2s: [first, second] };
      const { originalW2, onlyOrdinaryWagesAndWithholdingConfirmed, ...common } = workpaper(base);
      const originals = current.w2s.map((record, i) => ({ ...originalW2, record, sourceReference: `original ${i + 1}` }));
      const proof = { ...common, canonicalInputSha256: digestTwoOrdinaryW2Form1040Sources(current),
        onlyTwoOrdinaryW2sAndWithholdingConfirmed: onlyOrdinaryWagesAndWithholdingConfirmed, originalW2s: originals };
      expect(calculateTwoOrdinaryW2Form1040(current, proof, observed).lines).toMatchObject({
        "1a": "35001", "1z": "35001", "25a": "2000", "16": taxYear === 2025 ? "2075" : "2023", "37": taxYear === 2025 ? "75" : "23",
      });
      for (const mutation of [
        { ...originals[1], sourceReference: originals[0].sourceReference },
        { ...originals[1], originalEmployee: { ...originalW2.originalEmployee, ssn: "234567890" } },
        { ...originals[1], record: first },
      ]) expect(() => calculateTwoOrdinaryW2Form1040(current, { ...proof, originalW2s: [originals[0], mutation] }, observed)).toThrow();
      const repeated = { ...current, w2s: [first, first] };
      expect(() => calculateTwoOrdinaryW2Form1040(repeated, { ...proof, canonicalInputSha256: digestTwoOrdinaryW2Form1040Sources(repeated),
        originalW2s: [originals[0], { ...originals[1], record: first }] }, observed)).toThrow();
      const excess = { ...second, socialSecurityWithheld: "9000" };
      const changed = { ...current, w2s: [first, excess] };
      expect(() => calculateTwoOrdinaryW2Form1040(changed, { ...proof, canonicalInputSha256: digestTwoOrdinaryW2Form1040Sources(changed),
        originalW2s: [originals[0], { ...originals[1], record: excess }] }, observed)).toThrow("Social Security");
      expect(() => digestTwoOrdinaryW2Form1040Sources({ ...current, w2s: [first, { ...second, socialSecurityWages: undefined }] })).toThrow();
    }
  });
  it("uses the final 2025 Single Tax Table amount and exact printed lines", () => {
    const current = sources(2025, "1900.49");
    const ordinary = calculateOrdinaryW2Form1040(current, workpaper(current), observed);
    // Final IRS 2025 Publication 1040: Single, $19,250–$19,300 = $2,075.
    expect(ordinary).toEqual({
      taxYear: 2025,
      authority: { annualInstructions: "final", taxTable: "final-year-tax-table" },
      lines: {
        "1a": "35000", "1z": "35000", "9": "35000", "10": "0", "11a": "35000", "11b": "35000",
        "12e": "15750", "14": "15750", "15": "19250", "16": "2075", "17": "0", "18": "2075",
        "21": "0", "22": "2075", "23": "0", "24": "2075", "25a": "1900", "25b": "0", "25c": "0",
        "25d": "1900", "26": "0", "27a": "0", "28": "0", "29": "0", "30": "0", "31": "0", "32": "0",
        "33": "1900", "34": undefined, "35a": undefined, "37": "175",
      },
    });
    const baseline = calculateFederalTax(TaxYearInputSchema.parse({
      taxpayer: current.taxpayer, standardDeductionFacts: current.standardDeductionFacts, w2s: [current.w2],
    }));
    expect(baseline.totalTaxBeforeCredits.toString()).toBe("2075");
    expect(baseline.taxableIncome.toString()).toBe("19250");
  });

  it("projects 2026 on the final blank with provisional authority and closed public gates", () => {
    const blank = readFileSync(new URL("../../../forms/blank/2026/f1040.pdf", import.meta.url));
    expect(createHash("sha256").update(blank).digest("hex")).toBe("b9c7d6f6027374fdd5dc4688bd9c8b1098084fabe719910aa2607c8e897ee2ef");
    const current = sources(2026, "1800.49");
    const ordinary = calculateOrdinaryW2Form1040(current, workpaper(current), observed);
    expect(ordinary).toEqual({
      taxYear: 2026,
      authority: { annualInstructions: "awaiting-final", taxTable: "final-year-tax-table" },
      lines: {
        "1a": "35000", "1z": "35000", "9": "35000", "10": "0", "11a": "35000", "11b": "35000",
        "12e": "16100", "14": "16100", "15": "18900", "16": "2023", "17": "0", "18": "2023",
        "21": "0", "22": "2023", "23": "0", "24a": "2023", "24b": "0", "24c": "2023", "25a": "1800",
        "25b": "0", "25c": "0", "25d": "1800", "26": "0", "27a": "0", "28": "0", "29": "0", "30": "0", "31": "0",
        "32a": "0", "32b": "0", "32c": "0", "33": "1800", "34": undefined, "35a": undefined, "37": "223",
      },
    });
    expect(() => calculateFederalTax(TaxYearInputSchema.parse({
      taxpayer: current.taxpayer, standardDeductionFacts: current.standardDeductionFacts, w2s: [current.w2],
    }))).toThrow(/incomplete|not qualified/i);
    expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/Filing exports are unavailable/);
  });

  it("calculates exact refund, even and amount owed across IRS cent boundaries", () => {
    for (const [year, box2, payments, overpayment, owing] of [
      [2025, "2074.49", "2074", undefined, "1"], [2025, "2074.50", "2075", undefined, undefined],
      [2025, "2200.49", "2200", "125", undefined], [2026, "2022.49", "2022", undefined, "1"],
      [2026, "2022.50", "2023", undefined, undefined], [2026, "2200.50", "2201", "178", undefined],
    ] as const) {
      const current = sources(year, box2);
      const result = calculateOrdinaryW2Form1040(current, workpaper(current), observed);
      expect([result.lines["33"], result.lines["34"], result.lines["35a"], result.lines["37"]]).toEqual([payments, overpayment, undefined, owing]);
      expect(calculateOrdinaryW2Form1040(current, workpaper(current, true), observed).lines["35a"]).toBe(overpayment);
    }
    for (const [year, belowBoundary, taxable, tax] of [[2025, "34999.50", "19250", "2075"], [2026, "34999.50", "18900", "2023"]] as const) {
      const current = sources(year, "1800");
      current.w2.wages = belowBoundary;
      const { lines } = calculateOrdinaryW2Form1040(current, workpaper(current), observed);
      expect([lines["1a"], lines["15"], lines["16"]]).toEqual(["35000", taxable, tax]);
    }
  });

  it("binds the original employee and exact canonical source without exposing private material", () => {
    const current = sources(2025, "1900");
    const original = workpaper(current);
    const canonical = {
      taxpayer: TaxpayerSchema.parse(current.taxpayer),
      standardDeductionFacts: StandardDeductionFactsSchema.parse(current.standardDeductionFacts),
      w2: W2Schema.parse(current.w2),
    };
    expect(original.canonicalInputSha256).toBe(createHash("sha256").update(JSON.stringify(canonical)).digest("hex"));
    const result = calculateOrdinaryW2Form1040(current, original, observed);
    for (const secret of ["Test A", "Taxpayer", "123456789", "123-45-6789", "12-3456789", "Actual retained W-2 copy", original.canonicalInputSha256]) {
      expect(JSON.stringify(result)).not.toContain(secret);
    }
    expect(() => calculateOrdinaryW2Form1040({ ...current, w2: { ...current.w2, federalWithheld: "1900.01" } }, original, observed)).toThrow(/source facts/);
    for (const mutation of [
      { sourceTaxYear: 2026 },
      { originalEmployee: { ...original.originalW2.originalEmployee, ssn: "123456788" } },
      { originalEmployee: { ...original.originalW2.originalEmployee, firstName: " " } },
      { record: { ...current.w2, employer: { ...current.w2.employer, ein: "12-3456788" } } },
      { record: { ...current.w2, wages: "35000.01" } },
      { record: { ...current.w2, box12CodeTT: "1.00" } },
    ]) {
      expect(() => calculateOrdinaryW2Form1040(current, { ...original, originalW2: { ...original.originalW2, ...mutation } }, observed)).toThrow(/Form 1040/);
    }
  });

  it("holds unsupported or unconfirmed household and payroll facts", () => {
    const current = sources(2026, "1800");
    const { dependents: _omitted, ...withoutDependents } = current.taxpayer;
    const original = workpaper(current);
    for (const raw of [
      { ...current, taxpayer: withoutDependents },
      { ...current, w2: { ...current.w2, federalWithheld: undefined } },
      { ...current, w2: { ...current.w2, medicareWithheld: undefined } },
      { ...current, w2: { ...current.w2, wages: "35000.001" } },
      { ...current, form1099Int: [{ interestIncome: "20" }] },
    ]) expect(() => digestOrdinaryW2Form1040Sources(raw)).toThrow(/actual ordinary/);
    for (const unsupported of [
      { ...current, taxpayer: { ...current.taxpayer, primary: { ...current.taxpayer.primary, dateOfBirth: "2026-12-02" } } },
      { ...current, taxpayer: { ...current.taxpayer, primary: { ...current.taxpayer.primary, dateOfBirth: "1962-01-01" } } },
      { ...current, w2: { ...current.w2, taxYear: 2025 as const } },
      { ...current, w2: { ...current.w2, wages: "19539.99" } },
      { ...current, w2: { ...current.w2, wages: "90100.01" } },
      { ...current, w2: { ...current.w2, medicareWages: "200001" } },
      { ...current, w2: { ...current.w2, medicareWithheld: "1500" } },
      { ...current, w2: { ...current.w2, box12CodeTT: "1" } },
    ]) expect(() => calculateOrdinaryW2Form1040(unsupported, workpaper(unsupported), observed)).toThrow(/Form 1040/);
    const unconfirmedBlindness = { ...current, standardDeductionFacts: { ...current.standardDeductionFacts, primaryBlind: true } };
    expect(() => calculateOrdinaryW2Form1040(unconfirmedBlindness, workpaper(unconfirmedBlindness), observed))
      .toThrow(/year-end blindness and any required certified statement/);
    const historical = sources(2025, "1900");
    historical.taxpayer.primary.dateOfBirth = "2026-01-01";
    expect(() => calculateOrdinaryW2Form1040(historical, workpaper(historical), observed)).toThrow(/birth date/);
    expect(() => calculateOrdinaryW2Form1040(current, original, "2026-02-29")).toThrow(/observation date/);
    expect(() => calculateOrdinaryW2Form1040(current, { ...original, noSection1062ElectionOrTransferConfirmed: false }, observed)).toThrow(/confirmed/);
    expect(() => calculateOrdinaryW2Form1040(current, { ...original, coveredCredits: { ...original.coveredCredits, eic: "0.01" } }, observed)).toThrow(/zero/);
  });
});

function educatorSources(taxYear: 2025 | 2026) {
  return {
    ...sources(taxYear, "1900.49"),
    educatorExpenseSource: ordinaryClassroomSupplies(taxYear),
  };
}

function educatorWorkpaper(current: ReturnType<typeof educatorSources>) {
  const { educatorExpenseSource, ...wageOnly } = current;
  const { onlyOrdinaryWagesAndWithholdingConfirmed: _wagesOnly, ...confirmed } = workpaper(wageOnly);
  return {
    ...confirmed,
    canonicalInputSha256: digestOrdinaryW2EducatorForm1040Sources(current),
    onlyOrdinaryWagesWithholdingAndEducatorExpenseConfirmed: true,
    originalEducatorExpense: { sourceReference: "Confirmed educator worksheet", taxpayerSsn: "123-45-6789", record: educatorExpenseSource },
  };
}

describe("Ordinary single W-2 with classroom educator expenses", () => {
  it("pairs Schedule 1 and Form 1040 for an actual K–12 teacher in both years", () => {
    for (const [year, adjustment, agi, taxable, tax, balance, annualInstructions, taxTable] of [
      [2025, "300", "34700", "18950", "2039", "139", "final", "final-year-tax-table"],
      [2026, "350", "34650", "18550", "1981", "81", "awaiting-final", "final-year-tax-table"],
    ] as const) {
      const current = educatorSources(year);
      const { form1040, schedule1 } = calculateOrdinaryW2Form1040WithEducatorExpense(current, educatorWorkpaper(current), observed);
      expect(schedule1.lines).toEqual({ "9": "0", "10": "0", "11": adjustment, "25": "0", "26": adjustment });
      expect(form1040).toMatchObject({
        taxYear: year, authority: { annualInstructions, taxTable },
        lines: { "1a": "35000", "9": "35000", "10": adjustment, "11a": agi, "11b": agi, "15": taxable, "16": tax, "25a": "1900", "33": "1900", "37": balance },
      });
      const fullReturnInput = TaxYearInputSchema.parse({
        taxpayer: current.taxpayer, standardDeductionFacts: current.standardDeductionFacts, w2s: [current.w2],
        adjustments: { educatorExpenseSources: [current.educatorExpenseSource] },
      });
      if (year === 2025) {
        const baseline = calculateFederalTax(fullReturnInput);
        expect(baseline.schedule1?.totalAdjustments.toFixed()).toBe(adjustment);
        expect(baseline.agi.toFixed()).toBe(agi);
        expect(baseline.taxableIncome.toFixed()).toBe(taxable);
        expect(baseline.totalTaxBeforeCredits.toFixed()).toBe(tax);
      } else {
        expect(() => calculateFederalTax(fullReturnInput)).toThrow(/incomplete|not qualified/i);
      }
      expect(() => calculateOrdinaryW2Form1040(current, educatorWorkpaper(current), observed)).toThrow(/actual ordinary/);
    }
  });

  it("rounds the sum of exact receipts once and holds an itemized result", () => {
    const current = educatorSources(2026);
    const receipt = current.educatorExpenseSource.expenses[0];
    current.educatorExpenseSource.expenses = [
      { ...receipt, amount: "100.26" }, { ...receipt, sourceId: "Actual second receipt", amount: "50.24" },
    ];
    const { form1040, schedule1 } = calculateOrdinaryW2Form1040WithEducatorExpense(current, educatorWorkpaper(current), observed);
    expect([schedule1.lines["11"], schedule1.lines["26"], form1040.lines["10"], form1040.lines["11a"]]).toEqual(["151", "151", "151", "34849"]);
    receipt.amount = "20000";
    current.educatorExpenseSource.expenses = [receipt];
    expect(() => calculateOrdinaryW2Form1040WithEducatorExpense(current, educatorWorkpaper(current), observed)).toThrow(/itemized/);
  });

  it("holds a changed, future, misbound or unsupported educator record", () => {
    const current = educatorSources(2026);
    const confirmed = educatorWorkpaper(current);
    const educator = current.educatorExpenseSource;
    const receipt = educator.expenses[0];
    const original = confirmed.originalEducatorExpense;
    const alternate = (record: typeof educator) => ({ ...current, educatorExpenseSource: record });
    const changed = alternate({ ...educator, expenses: [{ ...receipt, amount: "410.26" }] });
    expect(() => calculateOrdinaryW2Form1040WithEducatorExpense(changed, confirmed, observed)).toThrow(/source facts/);
    const directOriginalMismatch = { ...confirmed, originalEducatorExpense: { ...original, record: changed.educatorExpenseSource } };
    expect(() => calculateOrdinaryW2Form1040WithEducatorExpense(current, directOriginalMismatch, observed)).toThrow(/educator original/);
    for (const mismatched of [
      { ...original, taxpayerSsn: "123-45-6788" }, { ...original, sourceReference: confirmed.originalW2.sourceReference },
      { ...original, record: { ...educator, taxYear: 2025 } },
    ]) expect(() => calculateOrdinaryW2Form1040WithEducatorExpense(current, { ...confirmed, originalEducatorExpense: mismatched }, observed)).toThrow(/educator original/);
    const future = alternate({ ...educator, expenses: [{ ...receipt, datePaid: "2026-12-02" }] });
    expect(() => calculateOrdinaryW2Form1040WithEducatorExpense(future, educatorWorkpaper(future), observed)).toThrow(/paid date/);
    const otherYear = alternate({ ...educator, expenses: [{ ...receipt, datePaid: "2025-12-01" }] });
    expect(() => calculateOrdinaryW2Form1040WithEducatorExpense(otherYear, educatorWorkpaper(otherYear), observed)).toThrow(/paid date/);
    const insufficient = alternate({ ...educator, schools: [{ ...educator.schools[0], hoursWorked: "899.99" }] });
    expect(() => calculateOrdinaryW2Form1040WithEducatorExpense(insufficient, educatorWorkpaper(insufficient), observed)).toThrow(/eligible|positive/);
    for (const unsupported of [
      alternate({ ...educator, sourceFactsConfirmed: false }),
      alternate({ ...educator, reimbursementsNotInWages: "0.01" }),
      alternate({ ...educator, excludedSavingsBondInterest: "0.01" }),
      alternate({ ...educator, expenses: [{ ...receipt, deductedElsewhere: true }] }),
      alternate({ ...educator, expenses: [{ ...receipt, amount: "410.251" }] }),
    ]) expect(() => digestOrdinaryW2EducatorForm1040Sources(unsupported)).toThrow(/confirmed educator/);
    expect(() => digestOrdinaryW2EducatorForm1040Sources({ ...current, adjustments: { educatorExpenses: "350" } })).toThrow(/confirmed educator/);
    expect(() => calculateOrdinaryW2Form1040WithEducatorExpense(current, { ...confirmed, onlyOrdinaryWagesWithholdingAndEducatorExpenseConfirmed: false }, observed)).toThrow(/confirmed/);
  });
});
