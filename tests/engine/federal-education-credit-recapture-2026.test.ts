// Spec: spec/federal/education-credit-recapture-2026.yaml.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { calculateFederalTax, parseInput } from "@/index.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { assertPdfExportAllowed } from "@/pdf/export-policy.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

vi.mock("@/models/constants.js", async importOriginal => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

const priorReturn = {
  taxYear: 2025, filingStatus: "single", taxpayerTin: "123456789", filedOn: "2026-02-14",
  returnAndWorksheetConfirmed: true, liabilityAndCreditsUnchangedConfirmed: true,
  soleLifetimeLearningCreditConfirmed: true, noEducationMagiExclusionsConfirmed: true,
  form1040Line11b: "70000",
  form1040Line18: "6855", form1040Line19: "0", form1040Line20: "1860", form1040Line23: "0", form1040Line24: "4995", form1040Line29: "0",
  form1040Line32: "0",
  schedule3Line3: "1860", form8863Line9: "0", form8863Line10: "9300", form8863Line14: "70000",
  form8863Line17: "1.000", form8863Line18: "1860", form8863Line19: "1860", form8863Line31: "9300",
  creditLimitWorksheetLine4: "6855", creditLimitWorksheetLine5: "0", creditLimitWorksheetLine6: "6855", creditLimitWorksheetLine7: "1860",
};
const tuition = {
  paidOn: "2025-12-10", amountPaid: "9300.00", studentTin: "234567891", studentRole: "dependent",
  institutionEin: "12-3456780", studentAccountReference: "Fictional account A", paymentReference: "Fictional prior payment A",
  filedStudentAndPaymentConfirmed: true, no2026ExpensesForSamePeriodConfirmed: true,
};
const refund = {
  receivedOn: "2026-03-13", amountReceived: "2900.00", institutionEin: "123456780", studentTin: "234-56-7891",
  studentAccountReference: "Fictional account A", paymentReference: "Fictional prior payment A", receiptReference: "Fictional posted refund A",
  actualInstitutionRefundConfirmed: true,
};
const proof = { priorReturn, tuition, refunds: [refund] };
const current = {
  ...simpleW2Fixture,
  taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 },
  w2s: [{ ...simpleW2Fixture.w2s[0], taxYear: 2026, accountHolder: "primary" }],
  form2210: {
    calendarYearTaxpayer: true, residentReturn: true, farmerOrFisher: false, disasterReliefClaimed: false, waiverRequested: false,
    calculationMethod: "regular", withholdingMethod: "equal-installments", priorYearTaxStatus: "return-filed",
    priorYearFullYear: true, priorYearResidentAllYear: true, priorYearJointReturn: false,
    priorYearTaxForForm2210: "4995", priorYearAgiForForm2210: "70000", priorYearTaxComputationConfirmed: true,
  },
};
const withProof = (source: unknown = proof) => ({ ...current, educationCreditRecapture2026: source });
const run = (raw: unknown, asOfDate?: string) => calculateFederalTax(parseInput(JSON.parse(JSON.stringify(raw))), { asOfDate });
const auditValue = (result: ReturnType<typeof calculateFederalTax>, form: string, line: string) =>
  result.allLines.find(entry => entry.form === form && entry.line === line)?.value.toFixed();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 1, 12));
});
afterEach(() => vi.useRealTimers());

it("replays the IRS lifetime learning example on 2026 Form 1040 line 16", () => {
  const ordinary = run(current);
  const result = run(withProof(), refund.receivedOn);
  expect(auditValue(ordinary, "1040", "16")).toBe("9876");
  expect(result.allLines.filter(({ form, line }) => form === "1040" && line === "16")).toHaveLength(1);
  expect(auditValue(result, "1040", "16")).toBe("10456");
  expect(auditValue(result, "1040", "18")).toBe("10456");
  expect(auditValue(result, "1040", "24")).toBe("10456");
  expect(auditValue(result, "Education Credit Recapture", "refigured-credit")).toBe("1280");
  expect(auditValue(result, "Education Credit Recapture", "ECR")).toBe("580");
  expect(auditValue(result, "1040", "23")).toBe(auditValue(ordinary, "1040", "23"));
  expect(result.agi.toFixed()).toBe(ordinary.agi.toFixed());
  expect(result.form8863).toBeUndefined();
  expect(JSON.stringify(result.allLines)).not.toMatch(/Fictional (account|prior payment|posted refund)|234567891|12-3456780/);
  expect(auditValue(run(withProof()), "1040", "16")).toBe("10456");
  expect(() => assertPdfExportAllowed(2026, 2026)).toThrow(/No qualified review PDF/);
  expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/Filing exports are unavailable/);
});

it("holds chronology, identity, and duplicate sources at the public and direct boundaries", () => {
  const direct = (raw: unknown, asOfDate?: string) => calculateFederalTax(raw as TaxYearInput, { asOfDate });
  for (const invalid of [
    withProof({ ...proof, refunds: [refund, refund] }),
    withProof({ ...proof, refunds: [{ ...refund, receivedOn: priorReturn.filedOn }] }),
    withProof({ ...proof, refunds: [{ ...refund, receivedOn: "2026-02-13" }] }),
    withProof({ ...proof, refunds: [{ ...refund, receivedOn: "2026-02-30" }] }),
    withProof({ ...proof, refunds: [{ ...refund, receivedOn: "2025-12-31" }] }),
    withProof({ ...proof, tuition: { ...tuition, paidOn: "2026-01-05" } }),
    withProof({ ...proof, priorReturn: { ...priorReturn, taxpayerTin: "345678912" } }),
    withProof({ ...proof, refunds: [{ ...refund, studentTin: "123456789" }] }),
    withProof({ ...proof, refunds: [{ ...refund, institutionEin: "12-3456781" }] }),
    withProof({ ...proof, refunds: [{ ...refund, studentAccountReference: "Unrelated account" }] }),
    withProof({ ...proof, refunds: [{ ...refund, paymentReference: "Unrelated payment" }] }),
    withProof({ ...proof, tuition: { ...tuition, no2026ExpensesForSamePeriodConfirmed: false } }),
    withProof({ ...proof, refunds: [{ ...refund, amountReceived: "9300.01" }] }),
    { ...withProof(), taxpayer: { ...current.taxpayer, taxYear: 2025 }, w2s: simpleW2Fixture.w2s },
    { ...withProof(), form2210: { ...current.form2210, calculationMethod: "annualized" } },
  ]) {
    expect(() => run(invalid)).toThrow();
    expect(() => direct(invalid)).toThrow();
  }
  for (const date of ["2026-03-12", "2026-02-29", "2026-12-02"]) {
    expect(() => run(withProof(), date)).toThrow(/observed|date/i);
    expect(() => direct(withProof(), date)).toThrow(/observed|date/i);
  }
  expect(() => run({
    ...withProof(), form1099Div: [{ payer: "Synthetic fund", ordinaryDividends: "1000", foreignTaxPaid: "25" }],
  })).toThrow(/separate foreign tax method/i);
  expect(() => run({ ...withProof(), form3800: { currentYearCredits: "25" } })).toThrow(/separate general business credit method/i);
  expect(() => run({ ...withProof(), educationExpenses: { llcExpenses: "100" } })).toThrow(/competing tax or credit worksheets/i);
  expect(() => run({
    ...withProof(), form2210: { ...current.form2210, priorYearTaxForForm2210: "4994" },
  })).toThrow(/same filed 2025 tax/i);
});

it("reconciles the filed liability and preserves a known zero recapture", () => {
  for (const disagree of [
    { form1040Line18: "6856" }, { creditLimitWorksheetLine5: "100" }, { creditLimitWorksheetLine6: "5000" },
    { creditLimitWorksheetLine7: "1800" }, { schedule3Line3: "1859" }, { form8863Line19: "1500" },
    { form1040Line19: "1" }, { form1040Line24: "4994" }, { form8863Line9: "10" }, { form8863Line31: "9299" },
    { form8863Line17: "0.998" }, { form8863Line18: "1859" }, { liabilityAndCreditsUnchangedConfirmed: false },
  ]) expect(() => run(withProof({ ...proof, priorReturn: { ...priorReturn, ...disagree } }))).toThrow();

  const priorLimited = {
    ...priorReturn, form1040Line18: "1000", form1040Line20: "1000", form1040Line24: "0", schedule3Line3: "1000",
    form8863Line19: "1000", creditLimitWorksheetLine4: "1000", creditLimitWorksheetLine6: "1000", creditLimitWorksheetLine7: "1000",
  };
  const priorCapped = {
    ...priorReturn, form1040Line20: "2000", form1040Line24: "4855", schedule3Line3: "2000", form8863Line10: "12000",
    form8863Line18: "2000", form8863Line19: "2000", form8863Line31: "12000", creditLimitWorksheetLine7: "2000",
  };
  for (const valid of [
    { ...proof, priorReturn: priorLimited },
    { ...proof, priorReturn: priorCapped, tuition: { ...tuition, amountPaid: "12000.00" }, refunds: [{ ...refund, amountReceived: "1000.00" }] },
  ]) {
    const result = run({
      ...withProof(valid), form2210: { ...current.form2210, priorYearTaxForForm2210: valid.priorReturn.form1040Line24 },
    });
    expect(auditValue(result, "Education Credit Recapture", "ECR")).toBe("0");
    expect(auditValue(result, "1040", "16")).toBe("9876");
  }

  const priorPhasedOut = {
    ...priorReturn, form1040Line11b: "85000", form1040Line20: "930", form1040Line24: "5925", schedule3Line3: "930", form8863Line14: "85000",
    form8863Line17: "0.500", form8863Line18: "930", form8863Line19: "930", creditLimitWorksheetLine7: "930",
  };
  const phased = run({
    ...withProof({ ...proof, priorReturn: priorPhasedOut }),
    form2210: { ...current.form2210, priorYearTaxForForm2210: "5925", priorYearAgiForForm2210: "85000" },
  });
  expect(auditValue(phased, "Education Credit Recapture", "ECR")).toBe("290");
});

it("binds the Form 2210 safe harbor and education MAGI to actual filed AGI", () => {
  const good = { ...withProof(), w2s: [{ ...current.w2s[0], federalWithheld: "5000" }] };
  const ordinary = run(good);
  expect(auditValue(ordinary, "Form 2210", "8")).toBe("4995");
  expect(ordinary.form2210?.safeHarborMet).toBe(true);

  for (const conflictingAgi of ["200000", "69999"]) {
    const conflicting = { ...good, form2210: { ...good.form2210, priorYearAgiForForm2210: conflictingAgi } };
    expect(() => run(conflicting)).toThrow(/same filed 2025 AGI/);
    expect(() => calculateFederalTax(conflicting as TaxYearInput)).toThrow(/same filed 2025 AGI/);
  }
  expect(() => run(withProof({ ...proof, priorReturn: { ...priorReturn, form8863Line14: "75000" } })))
    .toThrow(/line 14 to match the 2025 Form 1040 AGI/);
  for (const missingOrContradictory of [
    { form1040Line11b: undefined }, { noEducationMagiExclusionsConfirmed: undefined }, { noEducationMagiExclusionsConfirmed: false },
  ]) expect(() => run(withProof({ ...proof, priorReturn: { ...priorReturn, ...missingOrContradictory } }))).toThrow();
  const withoutParallelAgi = run({ ...withProof(), form2210: { ...current.form2210, priorYearAgiForForm2210: undefined } });
  expect(auditValue(withoutParallelAgi, "Education Credit Recapture", "ECR")).toBe("580");
});

it("holds unknown or positive prior refundable amounts when Form 2210 proof is present", () => {
  const missingLine32 = { ...proof, priorReturn: { ...priorReturn, form1040Line32: undefined } };
  expect(() => run(withProof(missingLine32))).toThrow(/Form 1040 line 32/i);

  // Prior Form 1040 line 32 includes $800 of net PTC carried from Schedule 3 line 9.
  const priorNetPtc = { ...proof, priorReturn: { ...priorReturn, form1040Line32: "800" } };
  expect(() => run(withProof(priorNetPtc))).toThrow(/Form 1040 line 32/i);
  expect(auditValue(run({ ...withProof(priorNetPtc), form2210: undefined }), "Education Credit Recapture", "ECR")).toBe("580");
  expect(auditValue(run({ ...withProof(missingLine32), form2210: undefined }), "Education Credit Recapture", "ECR")).toBe("580");
});

it("uses ordinary AMT with verified zero Schedule 2 additions and holds positive additions", () => {
  const returnWithAptc = (advancePremiumTaxCredit: string) => {
    const months = Array.from({ length: 12 }, (_, index) => ({
      month: index + 1, enrolleePremium: "500", slcsp: "700", advancePremiumTaxCredit,
      coverageEligible: true, incomeBasedSepEnrollment: false,
    }));
    return {
      ...current,
      w2s: [{
        ...current.w2s[0], wages: "70000", federalWithheld: "0", socialSecurityWages: "70000",
        socialSecurityWithheld: "4340", medicareWages: "70000", medicareWithheld: "1015",
      }],
      form1095A: [{ taxYear: 2026, marketplace: "Synthetic exchange", policyNumber: "Synthetic policy", monthlyPremiums: months }],
      form8962: {
        taxFamilySize: 1, fplRegion: "contiguous", taxpayerModifiedAGI: "170000", requiredFilingDependentsModifiedAGI: "0",
        householdFactsConfirmed: true, canBeClaimedAsDependent: false, belowPovertyException: "none", coverageFactsConfirmed: true,
        allocationRequired: false, alternativeMarriageCalculationElected: false, selfEmployedHealthInsuranceCoordinationRequired: false,
        lawfulPresenceReconciliationRequired: false, qsehraAffected: false, monthlyReconciliation: months,
      },
      form1099Int: [{
        payer: "Fictional bond dealer", accountHolder: "primary", taxExemptInterest: "100000",
        interestIncome: "0", privateActivityBondInterest: "100000",
        privateActivityBondFacts: { taxYear: 2026, sourceId: "Synthetic private activity bond", recipientAmountsConfirmed: true, otherwiseAllowableDeduction: "0" },
      }],
    };
  };

  const zeroAdditions = run({ ...returnWithAptc("0"), educationCreditRecapture2026: proof });
  expect(auditValue(zeroAdditions, "Sched 2", "1z")).toBe("0");
  expect(auditValue(zeroAdditions, "Education Credit Recapture", "ECR")).toBe("580");
  expect(auditValue(zeroAdditions, "1040", "16")).toBe("7156");
  expect(auditValue(zeroAdditions, "Form 6251", "10")).toBe("7156");
  expect(auditValue(zeroAdditions, "Form 6251", "11")).toBe("13618");
  expect(auditValue(zeroAdditions, "1040", "24")).toBe("20774");

  const positiveAdditions = returnWithAptc("300");
  expect(auditValue(run(positiveAdditions), "Sched 2", "1z")).toBe("3600");
  expect(() => run({ ...positiveAdditions, educationCreditRecapture2026: proof })).toThrow(/separate.*Schedule 2 Part I/i);
});
