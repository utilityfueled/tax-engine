// Spec: spec/federal/guided-education-credit-recapture-2026.yaml.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { calculateFederalTax, parseInput } from "@/index.js";
import { assertPdfExportAllowed } from "@/pdf/export-policy.js";
import { emptyEstimatedTaxFacts } from "@/lib/guided-estimated-tax-facts";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyCreditsData, emptyPaymentData, parseGuidedFlowState, setInterviewTaxYear, updateSectionData, validateSection } from "@/lib/guided-interview-flow";
import { computeGuidedPreviewOutcome } from "@/lib/guided-preview-compute";
import { completeAocEligibility, completeEducationClaimant, completePersonalInfo, completeW2Entry, startCompleteInterview } from "./complete-facts";

vi.mock("@/models/constants.js", async importOriginal => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

const proof = {
  priorReturn: {
    taxpayerTin: "111223333", filedOn: "2026-02-14", returnAndWorksheetConfirmed: true,
    liabilityAndCreditsUnchangedConfirmed: true, soleLifetimeLearningCreditConfirmed: true, noEducationMagiExclusionsConfirmed: true,
    form1040Line11b: "70000", form1040Line18: "6855", form1040Line19: "0", form1040Line20: "1860",
    form1040Line23: "0", form1040Line24: "4995", form1040Line29: "0", form1040Line32: "0", schedule3Line3: "1860",
    form8863Line9: "0", form8863Line10: "9300", form8863Line14: "70000", form8863Line17: "1.000",
    form8863Line18: "1860", form8863Line19: "1860", form8863Line31: "9300",
    creditLimitWorksheetLine4: "6855", creditLimitWorksheetLine5: "0", creditLimitWorksheetLine6: "6855", creditLimitWorksheetLine7: "1860",
  },
  tuition: {
    paidOn: "2025-12-10", amountPaid: "9,300.00", studentTin: "234567891", studentRole: "dependent" as const,
    institutionEin: "12-3456780", studentAccountReference: "Fictional account A", paymentReference: "Fictional prior payment A",
    filedStudentAndPaymentConfirmed: true, no2026ExpensesForSamePeriodConfirmed: true,
  },
  refund: {
    receivedOn: "2026-03-13", amountReceived: "2,900.00", institutionEin: "123456780", studentTin: "234-56-7891",
    studentAccountReference: "Fictional account A", paymentReference: "Fictional prior payment A", receiptReference: "Fictional refund A",
    actualInstitutionRefundConfirmed: true,
  },
};

function fixture(year = 2026) {
  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: "OH" });
  return { ...state, taxYear: year, sectionData: { ...state.sectionData,
    "income-w2": { entries: [{ ...completeW2Entry, sourceTaxYear: String(year), wages: "70000", federalWithheld: "7000", socialSecurityWages: "70000",
      socialSecurityWithheld: "4340", medicareWages: "70000", medicareWithheld: "1015" }] },
    credits: { ...emptyCreditsData, educationRecapture: structuredClone(proof) },
  } };
}

function tax(state: ReturnType<typeof fixture> | NonNullable<ReturnType<typeof parseGuidedFlowState>>) {
  return calculateFederalTax(parseInput(buildTaxInputFromGuidedData(state)));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 1, 12));
});
afterEach(() => vi.useRealTimers());

it("reopens actual proof and adds the one refund recapture to current tax", () => {
  const reopened = parseGuidedFlowState(JSON.stringify(fixture()));
  if (!reopened?.sectionData.credits) throw new Error("Synthetic guide did not reopen");
  expect(reopened.sectionData.credits.educationRecapture).toEqual(proof);
  expect(validateSection(reopened, "credits").status).toBe("complete");
  const input = parseInput(buildTaxInputFromGuidedData(reopened));
  expect(input.educationCreditRecapture2026).toMatchObject({
    priorReturn: { taxYear: 2025, filingStatus: "single", form1040Line32: "0", form8863Line17: "1.000" },
    tuition: { studentRole: "dependent", amountPaid: "9300.00" }, refunds: [{ amountReceived: "2900.00" }],
  });
  expect(input.taxpayer.dependents).toEqual([]);
  expect(input.educationExpenses).toBeUndefined();
  const result = tax(reopened);
  expect(result.allLines.find(entry => entry.form === "Education Credit Recapture" && entry.line === "ECR")?.value.toFixed()).toBe("580");
  expect(result.allLines.find(entry => entry.form === "1040" && entry.line === "16")?.value.toFixed()).toBe("7156");
  expect(result.form8863).toBeUndefined();
  expect(computeGuidedPreviewOutcome(reopened).metrics).not.toBeNull();
  expect(() => assertPdfExportAllowed(2026, 2026)).toThrow(/No qualified review PDF/);
});

it("holds edited and stale originals without deleting the saved proof", () => {
  const draft = fixture();
  const credits = draft.sectionData.credits;
  const receipt = updateSectionData(draft, "credits", { ...credits, educationRecapture: {
    ...proof, refund: { ...proof.refund, amountReceived: "2,899.99" },
  } });
  expect(receipt.sectionData.credits?.educationRecapture).toMatchObject({
    priorReturn: proof.priorReturn, tuition: proof.tuition,
    refund: { amountReceived: "2,899.99", actualInstitutionRefundConfirmed: null },
  });
  const tuition = updateSectionData(draft, "credits", { ...credits, educationRecapture: {
    ...proof, tuition: { ...proof.tuition, paymentReference: "New fictional receipt" },
  } });
  expect(tuition.sectionData.credits?.educationRecapture).toMatchObject({ priorReturn: proof.priorReturn,
    tuition: { paymentReference: "New fictional receipt", filedStudentAndPaymentConfirmed: null },
    refund: { actualInstitutionRefundConfirmed: null },
  });
  const owner = updateSectionData(draft, "personal-info", { ...completePersonalInfo, ssn: "444-55-6666" });
  const year = setInterviewTaxYear(draft, 2025);
  for (const edited of [owner, year]) {
    expect(edited.sectionData.credits?.educationRecapture).toMatchObject({
      priorReturn: { taxpayerTin: "111223333", returnAndWorksheetConfirmed: null },
      refund: { amountReceived: "2,900.00", actualInstitutionRefundConfirmed: null },
    });
  }
  const future = fixture();
  future.sectionData.credits.educationRecapture.refund.receivedOn = "2026-12-02";
  const blank = fixture();
  blank.sectionData.credits.educationRecapture.priorReturn.form1040Line19 = "";
  const both = { ...draft, segmentation: { ...draft.segmentation, filingStatus: "mfj" as const } };
  for (const edited of [receipt, tuition, owner, year, future, blank, both]) {
    expect(validateSection(edited, "credits").fieldErrors).toHaveProperty("educationRecapture");
    expect(buildTaxInputFromGuidedData(edited)).toBeNull();
  }
});

it("preserves unknown prior refunds without Form 2210 and holds incompatible prior tax facts with it", () => {
  const draft = fixture();
  draft.sectionData.credits.educationRecapture.priorReturn.form1040Line32 = "";
  expect(tax(draft).allLines.find(entry => entry.line === "ECR")?.value.toFixed()).toBe("580");
  const payments = { ...emptyPaymentData, estimatedTaxFacts: { ...structuredClone(emptyEstimatedTaxFacts),
    sourceTaxYear: "2026", sourceReference: "Actual filed prior return and payment history", sourceFactsConfirmed: true,
    allPaymentRecordsIncluded: true, calendarYearTaxpayer: true, residentReturn: true, farmerOrFisher: false, disasterReliefClaimed: false,
    waiverRequested: false, calculationMethod: "regular" as const, withholdingMethod: "equal-installments" as const,
    priorYearTaxStatus: "return-filed" as const, priorYearFullYear: true, priorYearJointReturn: false,
    priorYearResidentAllYear: true, priorYearTaxComputationConfirmed: true, priorYearTaxForForm2210: "4995", priorYearAgiForForm2210: "70000",
    earlyReturnExceptionClaimed: false,
  } };
  const combined = { ...draft, sectionData: { ...draft.sectionData, payments } };
  expect(() => tax(combined)).toThrow(/actual zero on 2025 Form 1040 line 32/i);
  draft.sectionData.credits.educationRecapture.priorReturn.form1040Line32 = "825";
  expect(() => tax(combined)).toThrow(/actual zero on 2025 Form 1040 line 32/i);
  draft.sectionData.credits.educationRecapture.priorReturn.form1040Line32 = "0";
  expect(tax(combined).allLines.find(entry => entry.line === "ECR")?.value.toFixed()).toBe("580");
  payments.estimatedTaxFacts.priorYearAgiForForm2210 = "200000";
  expect(() => tax(combined)).toThrow(/same filed 2025 AGI/i);
  expect(computeGuidedPreviewOutcome(combined)).toMatchObject({ metrics: null, blockedBy: expect.stringMatching(/same filed 2025 AGI/i) });
});

it("preserves 2025 current education and leaves the competing 2026 credit held", () => {
  function ordinary(year: number, includeRefund: boolean) {
    const state = fixture(year);
    return updateSectionData(state, "credits", { ...emptyCreditsData,
      educationRecapture: includeRefund ? proof : undefined,
      education: { ...completeEducationClaimant, aocStudents: [], llcExpenses: "",
        llcStudents: [{ ...completeAocEligibility, name: "Jordan Example", qualifiedExpenses: "1000", courseEligibilityConfirmed: true }],
      },
    });
  }
  const historical = ordinary(2025, false);
  expect(validateSection(historical, "credits").status).toBe("complete");
  const input = parseInput(buildTaxInputFromGuidedData(historical));
  expect(input.educationCreditRecapture2026).toBeUndefined();
  expect(tax(historical).form8863?.totalNonrefundable.toFixed()).toBe("200");
  const combined = ordinary(2026, true);
  expect(validateSection(combined, "credits").status).toBe("complete");
  expect(() => tax(combined)).toThrow(/competing tax or credit worksheets/i);
});
