// Spec: spec/federal/guided-input.yaml, adoption-source-records
import { describe, expect, it } from "vitest";
import { adoptionFactErrors, buildAdoptionInput, type AdoptionCreditData } from "@/lib/guided-adoption-facts";
import { Form8839Schema } from "../../src/models/inputs";
import { emptyCreditsData, validateSection } from "@/lib/guided-interview-flow";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { completeW2Entry, startCompleteInterview } from "./complete-facts";
import { singleDomesticAttempt2026 } from "../fixtures/form-8839-single-domestic-attempt";

function actual(): AdoptionCreditData { return {
  eligibilityConfirmed: true, foreignEarnedIncomeExclusion: "0", foreignHousingExclusion: "0", possessionIncomeExclusion: "0", carryforwardHistoryConfirmed: true, carryforwards: [],
  children: [{ childFirstName: "Sam", childLastName: "Example", childBirthYear: "2020", childIdentifyingNumber: "123-45-6789", childPermanentlyDisabled: false, isSpecialNeeds: false, isForeignAdoption: false, adoptionFinalized: true, adoptionFinalizedYear: "2026", expensesConfirmed: true, expensesByYear: [{ year: "2025", amount: "9007199254740993.01" }, { year: "2026", amount: "0.20" }], employerBenefits: "0", employerPlanQualified: false, priorYearCreditsClaimed: "0", priorYearExclusionsClaimed: "0" }],
}; }
describe("guided actual adoption records", () => {
  it("requires actual adoption history and preserves exact source amounts", () => {
    const data = actual();
    expect(adoptionFactErrors(data, 2026, "single")).toEqual({});
    const result = Form8839Schema.parse(buildAdoptionInput(data, 2026, "single"));
    expect(result.children[0]).toMatchObject({ sourceFactsComplete: true, childName: "Sam Example", childFirstName: "Sam", childBirthYear: 2020, childPermanentlyDisabled: false, adoptionFinalizedYear: 2026, employerBenefits: "0", employerPlanQualified: false, expensesByYear: [{ year: 2025, amount: "9007199254740993.01" }, { year: 2026, amount: "0.20" }] });
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: "OH" });
    expect(buildTaxInputFromGuidedData({ ...state, taxYear: 2026, sectionData: { ...state.sectionData, credits: { ...emptyCreditsData, adoption: data } } })?.form8839?.children[0].childName).toBe("Sam Example");
    for (const key of ["childFirstName", "childBirthYear", "childIdentifyingNumber", "childPermanentlyDisabled", "isForeignAdoption", "isSpecialNeeds", "adoptionFinalized", "expensesConfirmed", "employerBenefits", "priorYearCreditsClaimed", "priorYearExclusionsClaimed"] as const) {
      const child = { ...data.children[0] }; delete child[key];
      expect(() => buildAdoptionInput({ ...data, children: [child] }, 2026, "single")).toThrow();
    }
    expect(() => buildAdoptionInput({ ...data, carryforwardHistoryConfirmed: undefined }, 2026, "single")).toThrow();
  });
  it("requires historical reconciliation and never infers foreign benefits or finality", () => {
    const data = actual();
    data.children[0] = { ...data.children[0], isForeignAdoption: true, adoptionFinalized: false, adoptionFinalizedYear: "", expensesByYear: [], priorYearForeignBenefits: "0" };
    expect(buildAdoptionInput(data, 2026, "single")?.children[0]).toMatchObject({ adoptionFinalizedYear: null, adoptionBecameFinal: false, expensesByYear: [], priorYearForeignBenefits: "0" });
    for (const priorYearForeignBenefits of [undefined, "1"]) expect(() => buildAdoptionInput({ ...data, children: [{ ...data.children[0], priorYearForeignBenefits }] }, 2026, "single")).toThrow();
    data.carryforwards = [{ originTaxYear: "2025", amount: "100.01" }];
    expect(() => buildAdoptionInput(data, 2026, "single")).toThrow();
    data.carryforwardReconciled2025 = true;
    expect(buildAdoptionInput(data, 2026, "single")?.carryforwards).toEqual([{ originTaxYear: 2025, amount: "100.01" }]);
  });
  it("holds impossible 2026 adoption chronology in Credits and at the bridge", () => {
    const data = actual();
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: "OH" });
    function interview(childBirthYear: string, adoptionFinalizedYear: string) {
      return { ...state, taxYear: 2026, sectionData: { ...state.sectionData, credits: {
        ...emptyCreditsData, adoption: { ...data, children: [{
          ...data.children[0], isSpecialNeeds: true, expensesByYear: [], childBirthYear, adoptionFinalizedYear,
        }] },
      } } };
    }

    const laterBirth = interview("2027", "2026");
    expect(validateSection(laterBirth, "credits").fieldErrors).toMatchObject({
      "adoption-0-birthYear": expect.stringMatching(/actual birth year/i),
    });
    expect(buildTaxInputFromGuidedData(laterBirth)).toBeNull();
    const beforeBirth = interview("2020", "2019");
    expect(validateSection(beforeBirth, "credits").fieldErrors).toMatchObject({
      "adoption-0-finality": expect.stringMatching(/on or after birth/i),
    });
    expect(buildTaxInputFromGuidedData(beforeBirth)).toBeNull();
    const sameYear = interview("2026", "2026");
    expect(validateSection(sameYear, "credits").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(sameYear)?.form8839?.children[0]).toMatchObject({
      childBirthYear: 2026, adoptionFinalizedYear: 2026,
    });
  });
  it("holds contradictory or ambiguous 2026 adoption expense years in Credits and at the bridge", () => {
    const data = actual();
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: "OH" });
    function interview(child: AdoptionCreditData["children"][number]) {
      return { ...state, taxYear: 2026, sectionData: { ...state.sectionData, credits: {
        ...emptyCreditsData, adoption: { ...data, children: [child] },
      } } };
    }

    const record = data.children[0];
    const paidIn2026 = [{ year: "2026", amount: "10000" }];
    for (const [birthYear, problem] of [["2000", /already 18.*2026/i], ["2008", /payment dates.*2026/i]] as const) {
      const candidate = interview({ ...record, childBirthYear: birthYear, expensesByYear: paidIn2026 });
      expect(validateSection(candidate, "credits")).toMatchObject({
        allowSkip: false, fieldErrors: { "adoption-0-expenses": expect.stringMatching(problem) },
      });
      expect(buildTaxInputFromGuidedData(candidate)).toBeNull();
    }

    const under18WhenPaid = interview({ ...record, childBirthYear: "2008", expensesByYear: [{ year: "2025", amount: "3000" }] });
    const generalAnswerOnly = { ...record, childBirthYear: "2000", childPermanentlyDisabled: true, expensesByYear: paidIn2026 };
    expect(buildTaxInputFromGuidedData(interview(generalAnswerOnly))).toBeNull();
    const confirmed2026 = { ...paidIn2026[0], incapableOfSelfCareWhenPaid: true };
    const incapableOfSelfCare = interview({ ...generalAnswerOnly, expensesByYear: [confirmed2026] });
    const foreignHistory = { ...generalAnswerOnly, isForeignAdoption: true, priorYearForeignBenefits: "0" };
    const foreignPrior = { year: "2024", amount: "3000" };
    const incompleteForeign = interview({ ...foreignHistory, expensesByYear: [confirmed2026, foreignPrior] });
    expect(validateSection(incompleteForeign, "credits").fieldErrors).toMatchObject({
      "adoption-0-expenses": expect.stringMatching(/already 18.*2024/i),
    });
    expect(buildTaxInputFromGuidedData(incompleteForeign)).toBeNull();
    for (const candidate of [under18WhenPaid, incapableOfSelfCare]) {
      expect(validateSection(candidate, "credits").status).toBe("complete");
      expect(buildTaxInputFromGuidedData(candidate)?.form8839?.children[0].expensesByYear).toHaveLength(1);
    }
    const projected = Form8839Schema.parse(buildTaxInputFromGuidedData(incapableOfSelfCare)?.form8839);
    expect(projected.children[0].expensesByYear?.[0]).toMatchObject({ year: 2026, amount: "10000", incapableOfSelfCareWhenPaid: true });
  });
  it("rejects conflicting years unknown MAGI and duplicate child identities", () => {
    const data = actual();
    for (const changes of [{ childBirthYear: "2027" }, { adoptionFinalizedYear: "2027" }, { expensesByYear: [{ year: "2026", amount: "-1" }] }, { expensesByYear: [{ year: "2026", amount: "1" }, { year: "2026", amount: "2" }] }, { employerBenefits: "1", employerPlanQualified: true }]) expect(() => buildAdoptionInput({ ...data, children: [{ ...data.children[0], ...changes }] }, 2026, "single")).toThrow();
    expect(() => buildAdoptionInput({ ...data, children: [data.children[0], data.children[0]] }, 2026, "single")).toThrow();
    expect(() => buildAdoptionInput({ ...data, possessionIncomeExclusion: "" }, 2026, "single")).toThrow();
    expect(() => buildAdoptionInput(data, 2026, "mfs")).toThrow();
    expect(buildAdoptionInput({ ...data, eligibilityConfirmed: false }, 2026, "mfs")?.eligibilityConfirmed).toBe(false);
    expect(buildAdoptionInput(undefined, 2026, "single")).toBeUndefined();
  });
  it("bridges only a complete isolated 2026 domestic attempt", () => {
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: "OH" });
    const data: AdoptionCreditData = { ...actual(), children: [], singleDomesticAttempt2026 };
    function interview(adoption = data, codeT?: string, taxYear = 2026) {
      return { ...state, taxYear, sectionData: { ...state.sectionData, credits: { ...emptyCreditsData, adoption },
        ...(codeT === undefined ? {} : { "income-w2": { entries: [{ ...completeW2Entry, box12CodeT: codeT }] } }),
      } };
    }
    expect(validateSection(interview(), "credits").status).toBe("complete");
    const valid = Form8839Schema.parse(buildTaxInputFromGuidedData(interview())?.form8839);
    expect(valid.children).toEqual([]);
    expect(valid.singleDomesticAttempt2026).toEqual(singleDomesticAttempt2026);
    for (const invalid of [
      interview({ ...data, children: actual().children }), interview(data, "100"),
      interview(data, undefined, 2025), interview({ ...data, carryforwards: [{ originTaxYear: "2025", amount: "10" }] }),
      interview({ ...data, singleDomesticAttempt2026: { ...singleDomesticAttempt2026, authorizedAgencyHomeStudyConfirmed: null } }),
    ]) {
      expect(validateSection(invalid, "credits")).toMatchObject({ allowSkip: false, status: "partial" });
      expect(buildTaxInputFromGuidedData(invalid)).toBeNull();
    }
  });
});
