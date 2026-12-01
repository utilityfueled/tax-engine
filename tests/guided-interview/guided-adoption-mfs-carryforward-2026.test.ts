// Spec: spec/federal/guided-form-8839-mfs-carryforward-2026.yaml.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { calculateFederalTax, parseInput } from "../../src/index.js";
import type { AdoptionCreditData, GuidedMfsAdoptionCarryforward } from "@/lib/guided-adoption-facts";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyCreditsData, parseGuidedFlowState, setInterviewTaxYear, updateSectionData, validateSection } from "@/lib/guided-interview-flow";
import { completePersonalInfo, completeW2Entry, startCompleteInterview } from "./complete-facts";

vi.mock("@/models/constants.js", async importOriginal => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

const filed = {
  priorReturnReference: "Filed return 2025 and worksheet",
  priorReturnFiledOn: "2026-04-10",
  priorTaxpayerTin: "111223333",
  priorChildTin: "333445555",
  filedChildLine3: "0.00",
  filedChildLine6: "7,280.00",
  filedForm8839Line14: "2,280.00",
  filedForm8839Line18: "0.00",
  correctedWorksheetLine20: "2,280.00",
  correctedWorksheetLine23: "2,280.00",
  filedSingleReturnConfirmed: true,
  correctedCarryforwardReconciled: true,
  noPre2025CarryforwardConfirmed: true,
  noCurrentAdoptionCreditOrBenefitsConfirmed: true,
} satisfies GuidedMfsAdoptionCarryforward;

const actualChild = {
  childFirstName: "Alex", childLastName: "Example", childBirthYear: "2025", childIdentifyingNumber: "333-44-5555",
  childPermanentlyDisabled: false, isSpecialNeeds: false, isForeignAdoption: false, adoptionFinalized: true,
  adoptionFinalizedYear: "2025", expensesConfirmed: true, expensesByYear: [], employerBenefits: "0", employerPlanQualified: false,
  priorYearExclusionsClaimed: "0",
};

const actualW2 = {
  ...completeW2Entry, wages: "60000", federalWithheld: "7000", socialSecurityWages: "60000",
  socialSecurityWithheld: "3720", medicareWages: "60000", medicareWithheld: "870", box12CodeT: "0",
};

function fixture(proof: GuidedMfsAdoptionCarryforward = filed) {
  const state = startCompleteInterview({ filingStatus: "mfs", incomeTypes: ["w2"], lifeEvents: [], stateCode: "OH" });
  const adoption: AdoptionCreditData = {
    eligibilityConfirmed: true, carryforwardHistoryConfirmed: true, children: [actualChild], mfsCarryforward2026: proof,
    foreignEarnedIncomeExclusion: "0", foreignHousingExclusion: "0", possessionIncomeExclusion: "0",
  };
  return { ...state, taxYear: 2026, sectionData: { ...state.sectionData,
    "income-w2": { entries: [actualW2] }, credits: { ...emptyCreditsData, adoption },
  } };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 1, 12));
});
afterEach(() => vi.useRealTimers());

it("reopens the exact original worksheet and applies its nonrefundable balance once", () => {
  const reopened = parseGuidedFlowState(JSON.stringify(fixture()));
  expect(reopened?.sectionData.credits?.adoption?.mfsCarryforward2026).toEqual(filed);
  if (!reopened) throw new Error("Synthetic local guided draft did not reopen");
  expect(validateSection(reopened, "credits").status).toBe("complete");
  const input = parseInput(buildTaxInputFromGuidedData(reopened));
  expect(input.form8839?.mfsCarryforward2026).toMatchObject({
    priorTaxYear: 2025, priorFilingStatus: "single", priorReturnFiledOn: "2026-04-10", priorTaxpayerTin: "111223333",
    priorChildTin: "333445555", filedForm8839Line14: "2280.00", filedForm8839Line18: "0.00",
    correctedWorksheetLine20: "2280.00", correctedWorksheetLine23: "2280.00",
  });
  expect(input.form8839?.carryforwards).toEqual([]);
  expect(input.form8839?.children[0].priorYearCreditsClaimed).toBe("7280");
  const result = calculateFederalTax(input, { asOfDate: "2026-04-10" });
  expect(result.schedule3?.adoptionCredit.toFixed()).toBe("2280");
  expect(result.form8839?.refundableAdoptionCredit.toFixed()).toBe("0");
  expect(result.form8839?.adoptionIncomeAdjustment.toFixed()).toBe("0");
  const pastSpecialNeeds = fixture();
  pastSpecialNeeds.sectionData.credits.adoption.children = [{ ...actualChild, isSpecialNeeds: true, employerPlanQualified: true }];
  expect(validateSection(pastSpecialNeeds, "credits").status).toBe("complete");
  expect(buildTaxInputFromGuidedData(pastSpecialNeeds)?.form8839?.exclusionMagi).toBeUndefined();
});

it("holds changed and conflicting originals while preserving the entered proof", () => {
  const state = fixture();
  for (const patch of [
    { priorReturnFiledOn: "2026-12-02" }, { priorTaxpayerTin: "222334444" }, { priorChildTin: "333445556" },
    { filedForm8839Line18: "" }, { correctedWorksheetLine20: "2279.99" }, { correctedWorksheetLine23: "2281" },
    { filedChildLine3: "" }, { filedChildLine6: "7279" },
    { filedSingleReturnConfirmed: null }, { correctedCarryforwardReconciled: null },
    { noPre2025CarryforwardConfirmed: false }, { noCurrentAdoptionCreditOrBenefitsConfirmed: false },
  ]) {
    const current = fixture({ ...filed, ...patch });
    expect.soft(validateSection(current, "credits").fieldErrors).toHaveProperty("adoptionMfsCarryforward");
    expect.soft(buildTaxInputFromGuidedData(current)).toBeNull();
  }
  expect(buildTaxInputFromGuidedData({ ...state, segmentation: { ...state.segmentation, filingStatus: "single" } })).toBeNull();
  const year = setInterviewTaxYear(state, 2025);
  const owner = updateSectionData(state, "personal-info", { ...completePersonalInfo, ssn: "444-55-6666" });
  const wages = updateSectionData(state, "income-w2", { entries: [{ ...actualW2, box12CodeT: "1" }] });
  const credits = state.sectionData.credits;
  const child = updateSectionData(state, "credits", { ...credits, adoption: { ...credits.adoption, children: [{ ...actualChild, childIdentifyingNumber: "555-66-7777" }] } });
  for (const edited of [year, owner, wages, child]) {
    expect(edited.sectionData.credits?.adoption?.mfsCarryforward2026).toMatchObject({
      priorReturnReference: filed.priorReturnReference, priorTaxpayerTin: filed.priorTaxpayerTin, filedForm8839Line18: "0.00",
    });
    expect(buildTaxInputFromGuidedData(edited)).toBeNull();
  }
  expect(year.sectionData.credits?.adoption?.mfsCarryforward2026?.filedSingleReturnConfirmed).toBeNull();
  expect(owner.sectionData.credits?.adoption?.mfsCarryforward2026?.filedSingleReturnConfirmed).toBeNull();
  expect(wages.sectionData.credits?.adoption?.mfsCarryforward2026?.noCurrentAdoptionCreditOrBenefitsConfirmed).toBeNull();
  expect(child.sectionData.credits?.adoption?.mfsCarryforward2026?.filedSingleReturnConfirmed).toBeNull();
});

it("uses the verified worksheet after the filer removes old generic carryforward rows", () => {
  const draft = fixture();
  const adoption = draft.sectionData.credits.adoption;
  adoption.carryforwards = [{ originTaxYear: "2025", amount: "2280" }];
  adoption.carryforwardReconciled2025 = false;
  const saved = parseGuidedFlowState(JSON.stringify(draft));
  if (!saved?.sectionData.credits?.adoption) throw new Error("Synthetic older draft did not reopen");
  expect(validateSection(saved, "credits").fieldErrors).toHaveProperty("adoptionMfsCarryforward");
  expect(buildTaxInputFromGuidedData(saved)).toBeNull();

  const cleared = updateSectionData(saved, "credits", {
    ...saved.sectionData.credits, adoption: { ...saved.sectionData.credits.adoption, carryforwards: [] },
  });
  const reopened = parseGuidedFlowState(JSON.stringify(cleared));
  if (!reopened) throw new Error("Synthetic updated draft did not reopen");
  expect(reopened.sectionData.credits?.adoption?.carryforwardReconciled2025).toBe(false);
  expect(reopened.sectionData.credits?.adoption?.mfsCarryforward2026).toEqual(filed);
  expect(validateSection(reopened, "credits").status).toBe("complete");

  const rebuilt = buildTaxInputFromGuidedData(reopened);
  expect(rebuilt?.form8839).not.toHaveProperty("carryforwardReconciled2025");
  const input = parseInput(rebuilt);
  expect(calculateFederalTax(input).schedule3?.adoptionCredit.toFixed()).toBe("2280");
  if (!input.form8839) throw new Error("Missing rebuilt adoption source");
  expect(() => calculateFederalTax({ ...input, form8839: { ...input.form8839, carryforwardReconciled2025: false } }))
    .toThrow(/eligible 2026 separate return/);
});
