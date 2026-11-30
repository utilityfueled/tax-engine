// Spec: spec/federal/guided-qualifying-surviving-spouse.yaml
import { afterEach, describe, expect, it, vi } from "vitest";
import Decimal from "decimal.js";
import { calculateFederalTax } from "@/engine/federal";
import { calculateStandardDeduction } from "@/engine/forms/standard-deduction";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed";
import { TaxYearInputSchema } from "@/models/inputs";
import { calculateTaxFromBrackets } from "@/utils/tax-math";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { setInterviewTaxYear, updateSectionData, validateSection, type PersonalInfoData, type QualifyingSurvivingSpouseData } from "@/lib/guided-interview-flow";
import { completePersonalInfo, completeW2Entry, startCompleteInterview, survivingSpouseChild, survivingSpouseFacts } from "./complete-facts";

const eligiblePersonal = {
  ...completePersonalInfo, dependentCount: "1", dependents: [survivingSpouseChild],
  qualifyingSurvivingSpouse: survivingSpouseFacts,
};

function interview(personal: PersonalInfoData, taxYear = 2026) {
  const state = startCompleteInterview({ filingStatus: "qss", incomeTypes: [], lifeEvents: [], stateCode: null });
  return updateSectionData({ ...state, taxYear }, "personal-info", personal);
}

describe("guided 2026 qualifying surviving spouse", () => {
  afterEach(() => vi.useRealTimers());

  it("requires the death-year, marriage, qualifying child, and exact upkeep facts", () => {
    for (const [patch, field] of [
      [{ qualifyingSurvivingSpouse: undefined }, "survivingSpouseYear"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, taxYear: 2025 } }, "survivingSpouseYear"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, spouseDeathDate: "2023-12-31" } }, "survivingSpouseDeath"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, spouseDeathDate: "2026-01-01" } }, "survivingSpouseDeath"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, spouseDeathDate: "2025-02-29" } }, "survivingSpouseDeath"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, jointReturnEligibleInDeathYear: false } }, "survivingSpousePriorJoint"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, remarriedByYearEnd: true } }, "survivingSpouseRemarriage"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, remarriedByYearEnd: undefined } }, "survivingSpouseRemarriage"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, homeCostsPaidByTaxpayer: "10000.01" } }, "survivingSpouseCosts"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, homeCostsPaidByTaxpayer: "20000.03" } }, "survivingSpouseCosts"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, totalHomeCosts: "" } }, "survivingSpouseCosts"],
      [{ qualifyingSurvivingSpouse: { ...survivingSpouseFacts, totalHomeCosts: "1,00" } }, "survivingSpouseCosts"],
      [{ dependents: [{ ...survivingSpouseChild, relationship: "foster-child" }] }, "survivingSpouseChild"],
      [{ dependents: [{ ...survivingSpouseChild, monthsLivedWithYou: "11" }] }, "survivingSpouseChild"],
      [{ dependents: [{ ...survivingSpouseChild, dateOfBirth: "2026-01-01" }] }, "survivingSpouseChild"],
      [{ dependents: [{ ...survivingSpouseChild, confirmedSurvivingSpouseChild: undefined }] }, "survivingSpouseChild"],
      [{ dependents: [], dependentCount: "0" }, "survivingSpouseChild"],
      [{ standardDeductionFacts: { primaryCanBeClaimedAsDependent: true } }, "survivingSpouseChild"],
    ] satisfies [Partial<PersonalInfoData>, string][]) {
      const state = interview({ ...eligiblePersonal, ...patch });
      expect(validateSection(state, "personal-info").fieldErrors?.[field]).toBeTruthy();
      expect(buildTaxInputFromGuidedData(state)).toBeNull();
    }
    const eligible = interview(eligiblePersonal);
    expect(validateSection(eligible, "personal-info").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(eligible)?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
    const secondYear = interview({
      ...eligiblePersonal, dependents: [{ ...survivingSpouseChild, relationship: "stepchild" }],
      qualifyingSurvivingSpouse: { ...survivingSpouseFacts, spouseDeathDate: "2025-12-31" },
    });
    expect(buildTaxInputFromGuidedData(secondYear)?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
  });

  it("revalidates annual evidence and edited child sources while preserving legacy behavior", () => {
    const eligible = interview(eligiblePersonal);
    const editedDeathYear = updateSectionData(eligible, "personal-info", {
      ...eligiblePersonal, qualifyingSurvivingSpouse: { ...survivingSpouseFacts, spouseDeathDate: "2025-12-31" },
    });
    expect(validateSection(editedDeathYear, "personal-info").fieldErrors?.survivingSpousePriorJoint).toBeTruthy();
    expect(buildTaxInputFromGuidedData(editedDeathYear)).toBeNull();
    for (const patch of [{ firstName: "Morgan" }, { relationship: "stepchild" }, { monthsLivedWithYou: "11" }] as const) {
      const edited = updateSectionData(eligible, "personal-info", {
        ...eligiblePersonal, dependents: [{ ...survivingSpouseChild, ...patch }],
      });
      expect(edited.sectionData["personal-info"]?.dependents?.[0]?.confirmedSurvivingSpouseChild).toBeFalsy();
      expect(buildTaxInputFromGuidedData(edited)).toBeNull();
    }
    const restoredYear = setInterviewTaxYear(setInterviewTaxYear(eligible, 2025), 2026);
    expect(validateSection(restoredYear, "personal-info").fieldErrors?.survivingSpouseYear).toBeTruthy();
    expect(buildTaxInputFromGuidedData(restoredYear)).toBeNull();
    expect(buildTaxInputFromGuidedData(interview(completePersonalInfo, 2025))?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
  });

  it("keeps qualifying surviving spouse evidence out of the federal request", () => {
    const dependent = {
      ...survivingSpouseChild,
      survivingSpouseAdoption: { eventDate: "2026-02-28", confirmed: true },
      survivingSpouseLifetime: { confirmed: false },
    };
    const state = interview({ ...eligiblePersonal, dependents: [dependent] });
    const input = buildTaxInputFromGuidedData(state);
    expect(input?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
    const dependentInput = input?.taxpayer.dependents[0];
    expect(dependentInput).toMatchObject({ relationship: "child", monthsLivedWithYou: 12 });
    expect(dependentInput).not.toHaveProperty("confirmedSurvivingSpouseChild");
    expect(dependentInput).not.toHaveProperty("survivingSpouseAdoption");
    expect(dependentInput).not.toHaveProperty("survivingSpouseLifetime");
  });

  it("accepts separately confirmed joint-return evidence for an unlisted child", () => {
    const child = {
      firstName: "Shay", lastName: "Example", relationship: "stepchild" as const,
      principalHomeAllYear: true, otherwiseClaimable: true, filedJointly: true, refundOnly: false,
    };
    const personal: PersonalInfoData = {
      ...eligiblePersonal, dependentCount: "0", dependents: [],
      qualifyingSurvivingSpouse: { ...eligiblePersonal.qualifyingSurvivingSpouse!, unlistedJointReturnChild: child },
    };
    const state = interview(personal);
    expect(validateSection(state, "personal-info").status).toBe("complete");
    const input = buildTaxInputFromGuidedData(state);
    expect(input?.taxpayer).toMatchObject({ filingStatus: "qualifying_surviving_spouse", dependents: [] });
    expect(JSON.stringify(input)).not.toContain("Shay");
    expect(JSON.stringify(input)).not.toContain("unlistedJointReturnChild");

    for (const change of [
      { firstName: " " }, { lastName: " " }, { relationship: undefined },
      { principalHomeAllYear: false }, { otherwiseClaimable: false },
      { filedJointly: false }, { refundOnly: true }, { refundOnly: null },
    ]) {
      const incomplete = interview({ ...personal, qualifyingSurvivingSpouse: {
        ...personal.qualifyingSurvivingSpouse!, unlistedJointReturnChild: { ...child, ...change },
      } });
      expect(validateSection(incomplete, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(incomplete)).toBeNull();
    }
    const duplicate = interview({ ...personal, dependentCount: "1", dependents: [{
      ...survivingSpouseChild, firstName: "  SHAY", lastName: "example ",
    }] });
    expect(validateSection(duplicate, "personal-info").fieldErrors?.survivingSpouseChild).toContain("appears in Dependents");
    expect(buildTaxInputFromGuidedData(duplicate)).toBeNull();

    for (const change of [{ firstName: "Sage" }, { relationship: "child" as const }]) {
      const edited = updateSectionData(state, "personal-info", { ...personal, qualifyingSurvivingSpouse: {
        ...personal.qualifyingSurvivingSpouse!, unlistedJointReturnChild: { ...child, ...change },
      } });
      expect(edited.sectionData["personal-info"]?.qualifyingSurvivingSpouse?.unlistedJointReturnChild).toMatchObject({
        ...change, principalHomeAllYear: null, otherwiseClaimable: null, filedJointly: null, refundOnly: null,
      });
      expect(buildTaxInputFromGuidedData(edited)).toBeNull();
    }
    const correctedFiling = updateSectionData(state, "personal-info", { ...personal, qualifyingSurvivingSpouse: {
      ...personal.qualifyingSurvivingSpouse!, unlistedJointReturnChild: { ...child, filedJointly: false },
    } });
    expect(correctedFiling.sectionData["personal-info"]?.qualifyingSurvivingSpouse?.unlistedJointReturnChild?.refundOnly).toBeNull();
    expect(buildTaxInputFromGuidedData(correctedFiling)).toBeNull();
    expect(buildTaxInputFromGuidedData(setInterviewTaxYear(setInterviewTaxYear(state, 2025), 2026))).toBeNull();
  });

  it("uses the exact qualifying-relative gross-income threshold for an unlisted child", () => {
    const child = {
      firstName: "Lee", lastName: "Example", relationship: "stepchild" as const,
      principalHomeAllYear: true, meetsOtherQualifyingRelativeTests: true, grossIncome: "5,300.00",
    };
    const personal: PersonalInfoData = {
      ...eligiblePersonal, dependentCount: "0", dependents: [],
      qualifyingSurvivingSpouse: { ...survivingSpouseFacts, unlistedGrossIncomeChild: child },
    };
    const state = interview(personal);
    expect(validateSection(state, "personal-info").status).toBe("complete");
    const input = buildTaxInputFromGuidedData(state);
    expect(input?.taxpayer).toMatchObject({ filingStatus: "qualifying_surviving_spouse", dependents: [] });
    expect(JSON.stringify(input)).not.toContain("Lee");
    expect(JSON.stringify(input)).not.toContain("unlistedGrossIncomeChild");
    expect(JSON.stringify(input)).not.toContain("5,300.00");

    const above = interview({ ...personal, qualifyingSurvivingSpouse: {
      ...survivingSpouseFacts, unlistedGrossIncomeChild: { ...child, grossIncome: "5300.01" },
    } });
    expect(buildTaxInputFromGuidedData(above)?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");

    for (const change of [
      { grossIncome: "5299.99" }, { grossIncome: "5299.999" }, { grossIncome: "" }, { grossIncome: "5,30" },
      { relationship: "" as const }, { lastName: " " }, { principalHomeAllYear: false }, { meetsOtherQualifyingRelativeTests: null },
    ]) {
      const incomplete = interview({ ...personal, qualifyingSurvivingSpouse: {
        ...survivingSpouseFacts, unlistedGrossIncomeChild: { ...child, ...change },
      } });
      expect(validateSection(incomplete, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(incomplete)).toBeNull();
    }
    const duplicate = interview({ ...personal, dependentCount: "1", dependents: [{
      ...survivingSpouseChild, firstName: " LEE ", lastName: "example",
    }] });
    expect(validateSection(duplicate, "personal-info").fieldErrors?.survivingSpouseChild).toContain("appears in Dependents");
    for (const change of [{ firstName: "Ash" }, { relationship: "child" as const }, { grossIncome: "5300.01" }]) {
      const edited = updateSectionData(state, "personal-info", { ...personal, qualifyingSurvivingSpouse: {
        ...survivingSpouseFacts, unlistedGrossIncomeChild: { ...child, ...change },
      } });
      expect(edited.sectionData["personal-info"]?.qualifyingSurvivingSpouse?.unlistedGrossIncomeChild).toMatchObject({
        ...change, principalHomeAllYear: null, meetsOtherQualifyingRelativeTests: null,
      });
      expect(buildTaxInputFromGuidedData(edited)).toBeNull();
    }
    expect(buildTaxInputFromGuidedData(setInterviewTaxYear(setInterviewTaxYear(state, 2025), 2026))).toBeNull();
  });

  it("allows an otherwise claimable unlisted child when the surviving spouse is a dependent", () => {
    const child = {
      firstName: "Bea", lastName: "Example", relationship: "child" as const,
      principalHomeAllYear: true, otherwiseClaimable: true,
    };
    const facts = {
      primaryBlind: false, primaryCanBeClaimedAsDependent: true, primaryDeceased: false,
      dualStatusAlien: false, nonresidentAlien: false, shortTaxYear: false, dependentEarnedIncome: "4900",
    };
    const personal: PersonalInfoData = {
      ...eligiblePersonal, dependentCount: "0", dependents: [], standardDeductionFacts: facts,
      qualifyingSurvivingSpouse: { ...survivingSpouseFacts, unlistedTaxpayerDependentChild: child },
    };
    const state = interview(personal);
    expect(validateSection(state, "personal-info").status).toBe("complete");
    const raw = buildTaxInputFromGuidedData(state);
    const input = TaxYearInputSchema.parse(raw);
    expect(input.taxpayer).toMatchObject({ filingStatus: "qualifying_surviving_spouse", dependents: [] });
    expect(input.standardDeductionFacts?.primaryCanBeClaimedAsDependent).toBe(true);
    expect(JSON.stringify(raw)).not.toContain("Bea");
    expect(JSON.stringify(raw)).not.toContain("unlistedTaxpayerDependentChild");
    const deduction = calculateStandardDeduction({ taxpayer: input.taxpayer, facts: input.standardDeductionFacts, constants: FEDERAL_2026_CONSTANTS });
    expect(deduction.dependentLimited).toBe(true);
    expect(deduction.standardDeduction.toFixed()).toBe("5350");

    for (const change of [
      { firstName: " " }, { relationship: "" as const }, { principalHomeAllYear: null }, { otherwiseClaimable: false },
    ]) {
      const invalid = interview({ ...personal, qualifyingSurvivingSpouse: {
        ...survivingSpouseFacts, unlistedTaxpayerDependentChild: { ...child, ...change },
      } });
      expect(validateSection(invalid, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(invalid)).toBeNull();
    }
    const claimedChild = interview({ ...personal, dependentCount: "1", dependents: [survivingSpouseChild] });
    expect(validateSection(claimedChild, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
    expect(buildTaxInputFromGuidedData(claimedChild)).toBeNull();
    expect(buildTaxInputFromGuidedData(interview({ ...personal, standardDeductionFacts: { ...facts, dependentEarnedIncome: "" } }))).toBeNull();

    const changedChild = updateSectionData(state, "personal-info", { ...personal, qualifyingSurvivingSpouse: {
      ...survivingSpouseFacts, unlistedTaxpayerDependentChild: { ...child, relationship: "stepchild" },
    } });
    expect(changedChild.sectionData["personal-info"]?.qualifyingSurvivingSpouse?.unlistedTaxpayerDependentChild).toMatchObject({
      principalHomeAllYear: null, otherwiseClaimable: null,
    });
    const notClaimable = updateSectionData(state, "personal-info", { ...personal, standardDeductionFacts: { ...facts, primaryCanBeClaimedAsDependent: false } });
    expect(notClaimable.sectionData["personal-info"]?.qualifyingSurvivingSpouse?.unlistedTaxpayerDependentChild).toBeUndefined();
    expect(buildTaxInputFromGuidedData(notClaimable)).toBeNull();
    expect(buildTaxInputFromGuidedData(setInterviewTaxYear(setInterviewTaxYear(state, 2025), 2026))).toBeNull();
  });

  it("requires complete facts when one child meets both child-specific exceptions", () => {
    const child = { firstName: "Bea", lastName: "Example", relationship: "child" as const,
      principalHomeAllYear: true, filedJointly: true, refundOnly: false,
      grossIncome: "5300.00", meetsOtherQualifyingRelativeTests: true };
    const personal = { ...eligiblePersonal, dependents: [], dependentCount: "0",
      qualifyingSurvivingSpouse: { ...survivingSpouseFacts, unlistedCombinedExceptionChild: child } };
    const state = interview(personal);
    const input = buildTaxInputFromGuidedData(state);
    expect(input?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
    expect(input?.taxpayer.dependents).toEqual([]);
    expect(JSON.stringify(input)).not.toContain("5300.00");
    expect(JSON.stringify(input)).not.toContain("unlistedCombinedExceptionChild");
    expect(JSON.stringify(input)).not.toContain("Bea");

    const dependentSpouse = interview({ ...personal, standardDeductionFacts: {
      primaryBlind: false, primaryDeceased: false, dualStatusAlien: false, nonresidentAlien: false, shortTaxYear: false,
      primaryCanBeClaimedAsDependent: true, dependentEarnedIncome: "4900",
    } });
    const dependentInput = buildTaxInputFromGuidedData(dependentSpouse);
    expect(dependentInput?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
    expect(dependentInput?.taxpayer.dependents).toEqual([]);
    const parsedDependentInput = TaxYearInputSchema.parse(dependentInput);
    const deduction = calculateStandardDeduction({
      taxpayer: parsedDependentInput.taxpayer, facts: parsedDependentInput.standardDeductionFacts, constants: FEDERAL_2026_CONSTANTS,
    });
    expect(deduction.dependentLimited).toBe(true);
    expect(deduction.standardDeduction.toFixed()).toBe("5350");

    for (const change of [
      { grossIncome: "5299.99" }, { grossIncome: "1,00" }, { firstName: " " },
      { principalHomeAllYear: false }, { filedJointly: false }, { refundOnly: null },
      { refundOnly: true }, { meetsOtherQualifyingRelativeTests: false },
    ]) {
      const incomplete = interview({ ...personal, qualifyingSurvivingSpouse: {
        ...survivingSpouseFacts, unlistedCombinedExceptionChild: { ...child, ...change },
      } });
      expect(validateSection(incomplete, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(incomplete)).toBeNull();
    }
    const duplicated = interview({ ...personal, dependentCount: "1",
      dependents: [{ ...survivingSpouseChild, firstName: " Bea ", lastName: "example" }],
    });
    expect(buildTaxInputFromGuidedData(duplicated)).toBeNull();
    const edited = updateSectionData(state, "personal-info", { ...personal, qualifyingSurvivingSpouse: {
      ...survivingSpouseFacts, unlistedCombinedExceptionChild: { ...child, grossIncome: "5400" },
    } });
    expect(buildTaxInputFromGuidedData(edited)).toBeNull();
    expect(buildTaxInputFromGuidedData(setInterviewTaxYear(setInterviewTaxYear(state, 2025), 2026))).toBeNull();
  });

  it("requires fresh combined confirmation when the survivor is claimable and has one child exception", () => {
    const identity = { firstName: "Bea", lastName: "Example", relationship: "stepchild" as const, principalHomeAllYear: true };
    const standardDeductionFacts = { primaryBlind: false, primaryDeceased: false, dualStatusAlien: false,
      nonresidentAlien: false, shortTaxYear: false, primaryCanBeClaimedAsDependent: true, dependentEarnedIncome: "4900" };
    for (const [key, child, incompatibleEdit] of [
      ["unlistedJointReturnChild", { ...identity, otherwiseClaimable: true, filedJointly: true, refundOnly: false }, { refundOnly: true }],
      ["unlistedGrossIncomeChild", { ...identity, meetsOtherQualifyingRelativeTests: true, grossIncome: "5300" }, { grossIncome: "5299.99" }],
    ] as const) {
      type Candidate = NonNullable<QualifyingSurvivingSpouseData["unlistedJointReturnChild" | "unlistedGrossIncomeChild"]>;
      const setChild = (exception: Candidate & { confirmedForDependentTaxpayer?: boolean }) => ({
        ...eligiblePersonal, dependentCount: "0", dependents: [], standardDeductionFacts,
        qualifyingSurvivingSpouse: { ...survivingSpouseFacts, [key]: exception },
      });
      const personal = setChild({ ...child, confirmedForDependentTaxpayer: true });
      const state = interview(personal);
      const input = buildTaxInputFromGuidedData(state);
      expect(input?.taxpayer).toMatchObject({ filingStatus: "qualifying_surviving_spouse", dependents: [] });
      expect(input?.standardDeductionFacts?.dependentEarnedIncome).toBe("4900");
      expect(JSON.stringify(input)).not.toContain("Bea");
      expect(buildTaxInputFromGuidedData(interview(setChild(child)))).toBeNull();
      expect(buildTaxInputFromGuidedData(interview(setChild({ ...child, ...incompatibleEdit, confirmedForDependentTaxpayer: true })))).toBeNull();

      const edited = updateSectionData(state, "personal-info", setChild({ ...child, lastName: "Changed", confirmedForDependentTaxpayer: true }));
      expect(edited.sectionData["personal-info"]?.qualifyingSurvivingSpouse?.[key]?.confirmedForDependentTaxpayer).toBeNull();
      expect(buildTaxInputFromGuidedData(edited)).toBeNull();
      const unclaimable = updateSectionData(state, "personal-info", { ...personal,
        standardDeductionFacts: { ...standardDeductionFacts, primaryCanBeClaimedAsDependent: false },
      });
      expect(unclaimable.sectionData["personal-info"]?.qualifyingSurvivingSpouse?.[key]?.confirmedForDependentTaxpayer).toBeNull();
      expect(buildTaxInputFromGuidedData(updateSectionData(unclaimable, "personal-info", personal))).toBeNull();
    }
  });

  it("uses dated legal adoption or placement evidence for a listed child", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 30, 12));
    const placement = { eventDate: "2026-02-28", confirmed: true };
    const dependent = {
      ...survivingSpouseChild, monthsLivedWithYou: "10", confirmedSurvivingSpouseChild: undefined,
      survivingSpouseAdoption: placement,
    };
    const personal: PersonalInfoData = { ...eligiblePersonal, dependents: [dependent] };
    const eligible = interview(personal);
    expect(buildTaxInputFromGuidedData(eligible)?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
    const inconsistentResidence = interview({ ...personal, dependents: [{ ...dependent, monthsLivedWithYou: "9" }] });
    expect(buildTaxInputFromGuidedData(inconsistentResidence)).toBeNull();
    for (const changes of [
      { eventDate: "2026-02-29" }, { eventDate: "2025-12-31" }, { eventDate: "2026-12-31" }, { eventDate: "2027-01-01" }, { confirmed: false },
    ]) {
      const state = interview({
        ...personal, dependents: [{ ...dependent, survivingSpouseAdoption: { ...placement, ...changes } }],
      });
      expect(validateSection(state, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(state)).toBeNull();
    }
    const edit = updateSectionData(eligible, "personal-info", {
      ...personal, dependents: [{ ...dependent, survivingSpouseAdoption: { ...placement, eventDate: "2026-04-01" } }],
    });
    expect(edit.sectionData["personal-info"]?.dependents?.[0]?.survivingSpouseAdoption?.confirmed).toBeNull();
    expect(buildTaxInputFromGuidedData(edit)).toBeNull();
    const changedIdentity = updateSectionData(eligible, "personal-info", {
      ...personal, dependents: [{ ...dependent, lastName: "Other" }],
    });
    expect(changedIdentity.sectionData["personal-info"]?.dependents?.[0]?.survivingSpouseAdoption?.confirmed).toBeNull();
  });

  it("allows documented placement of a child born during the return year", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12));
    const placement = { eventDate: "2026-08-15", confirmed: true };
    const dependent = { ...survivingSpouseChild, dateOfBirth: "2026-06-20", monthsLivedWithYou: "4",
      confirmedSurvivingSpouseChild: undefined, survivingSpouseAdoption: placement };
    const state = interview({ ...eligiblePersonal, dependents: [dependent] });
    expect(validateSection(state, "personal-info").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(state)?.taxpayer.dependents[0]).toMatchObject({ monthsLivedWithYou: 4 });

    for (const change of [
      { survivingSpouseAdoption: { ...placement, eventDate: "2026-05-31" } },
      { survivingSpouseAdoption: { ...placement, eventDate: "2026-08-01" } },
      { survivingSpouseAdoption: { ...placement, confirmed: false } },
      { survivingSpouseAdoption: { ...placement, eventDate: "2026-12-15" } },
      { survivingSpouseLifetime: { deathDate: "2026-10-31" } },
      { monthsLivedWithYou: "3" }, { monthsLivedWithYou: "8" },
    ]) {
      const unsupported = interview({ ...eligiblePersonal, dependents: [{ ...dependent, ...change }] });
      expect(validateSection(unsupported, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(unsupported)).toBeNull();
    }
  });

  it("accepts observed lifetime residence for a listed child born or deceased during the return year", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12));
    const newborn = { ...survivingSpouseChild, dateOfBirth: "2026-06-20", monthsLivedWithYou: "6",
      survivingSpouseLifetime: { confirmed: true } };
    const deceased = { ...survivingSpouseChild, relationship: "stepchild" as const, monthsLivedWithYou: "2",
      survivingSpouseLifetime: { deathDate: "2026-02-28", confirmed: true } };
    const newbornDeceased = { ...newborn, monthsLivedWithYou: "0",
      survivingSpouseLifetime: { deathDate: "2026-06-26", confirmed: true } };
    for (const dependent of [newborn, deceased, newbornDeceased]) {
      const state = interview({ ...eligiblePersonal, dependents: [dependent] });
      expect(validateSection(state, "personal-info").status).toBe("complete");
      const input = buildTaxInputFromGuidedData(state);
      expect(input?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
      expect(input?.taxpayer.dependents[0]).toMatchObject({ monthsLivedWithYou: Number(dependent.monthsLivedWithYou) });
      expect(input?.taxpayer.dependents[0]).not.toHaveProperty("survivingSpouseLifetime");
    }
    for (const dependent of [
      { ...newborn, survivingSpouseLifetime: { confirmed: false } },
      { ...newborn, dateOfBirth: "2026-12-01" },
      { ...newbornDeceased, survivingSpouseLifetime: { deathDate: "2026-06-19", confirmed: true } },
      { ...deceased, survivingSpouseLifetime: { deathDate: "2026-02-29", confirmed: true } },
      { ...deceased, survivingSpouseLifetime: { deathDate: "2026-12-01", confirmed: true } },
      { ...deceased, survivingSpouseLifetime: { deathDate: "2025-12-31", confirmed: true } },
      { ...deceased, monthsLivedWithYou: "1" },
      { ...deceased, monthsLivedWithYou: "12" },
      { ...newborn, monthsLivedWithYou: "8" },
      { ...newbornDeceased, ssn: "" },
    ]) {
      const state = interview({ ...eligiblePersonal, dependents: [dependent] });
      expect(validateSection(state, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(state)).toBeNull();
    }
  });

  it("requires a live-birth record for the listed child without an assigned SSN", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12));
    const record = { recordType: "hospital_record" as const, showsLiveBirth: true, copyAvailableForReturnAttachment: true,
      noSsnAssignedConfirmed: true };
    const lifetime = { deathDate: "2026-10-06", confirmed: true, liveBirthRecord: record };
    const child = { ...survivingSpouseChild, ssn: "", dateOfBirth: "2026-10-01", monthsLivedWithYou: "1",
      qualifiesForCTC: false, qualifiesForODC: false, qualifiesForEIC: false, ctcSsnEligible: null,
      survivingSpouseLifetime: lifetime };
    const personal = { ...eligiblePersonal, dependents: [child] };
    const state = interview(personal);
    const raw = buildTaxInputFromGuidedData(state);
    expect(raw?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
    expect(raw?.taxpayer.dependents[0]).toMatchObject({ ssn: "", monthsLivedWithYou: 1 });
    expect(JSON.stringify(raw)).not.toContain("liveBirthRecord");
    expect(JSON.stringify(raw)).not.toContain("deathDate");
    const childCredit = interview({ ...personal, dependents: [{ ...child, qualifiesForCTC: true, ctcSsnEligible: true }] });
    expect(buildTaxInputFromGuidedData(childCredit)?.taxpayer.dependents[0]?.ctcSsnEligible).toBe(true);
    const unconfirmedChildCredit = interview({ ...personal, dependents: [{ ...child, qualifiesForCTC: true }] });
    expect(buildTaxInputFromGuidedData(unconfirmedChildCredit)).toBeNull();

    for (const edited of [
      { ...child, ssn: "Died" }, { ...child, dateOfBirth: "2025-12-31" }, { ...child, qualifiesForODC: true },
      { ...child, qualifiesForEIC: true }, { ...child, survivingSpouseLifetime: { ...lifetime, confirmed: false } },
      { ...child, survivingSpouseLifetime: { ...lifetime, deathDate: "2026-12-02" } },
      { ...child, survivingSpouseLifetime: { ...lifetime, deathDate: "2025-12-31" } },
      { ...child, survivingSpouseLifetime: { ...lifetime, liveBirthRecord: undefined } },
      { ...child, survivingSpouseLifetime: { ...lifetime, liveBirthRecord: { ...record, showsLiveBirth: false } } },
      { ...child, survivingSpouseLifetime: { ...lifetime, liveBirthRecord: { ...record, copyAvailableForReturnAttachment: false } } },
      { ...child, survivingSpouseLifetime: { ...lifetime, liveBirthRecord: { ...record, noSsnAssignedConfirmed: false } } },
    ]) {
      expect(buildTaxInputFromGuidedData(interview({ ...personal, dependents: [edited] }))).toBeNull();
    }
    const editedRecord = updateSectionData(state, "personal-info", { ...personal, dependents: [{
      ...child, survivingSpouseLifetime: { ...lifetime, liveBirthRecord: { ...record, recordType: "birth_certificate" } },
    }] });
    expect(buildTaxInputFromGuidedData(editedRecord)).toBeNull();
    const changedBirth = updateSectionData(state, "personal-info", { ...personal, dependents: [{
      ...child, dateOfBirth: "2026-10-02",
    }] });
    expect(buildTaxInputFromGuidedData(changedBirth)).toBeNull();
    expect(buildTaxInputFromGuidedData(setInterviewTaxYear(setInterviewTaxYear(state, 2025), 2026))).toBeNull();
  });

  it("invalidates partially answered live-birth evidence after identity and death-date edits", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12));
    const record = { recordType: "hospital_record" as const, showsLiveBirth: true, noSsnAssignedConfirmed: true };
    const lifetime = { deathDate: "2026-10-06", confirmed: true, liveBirthRecord: record };
    const child = { ...survivingSpouseChild, ssn: "", dateOfBirth: "2026-10-01", monthsLivedWithYou: "1",
      qualifiesForCTC: false, qualifiesForODC: false, qualifiesForEIC: false, survivingSpouseLifetime: lifetime };
    const personal = { ...eligiblePersonal, dependents: [child] };

    const original = interview(personal);
    expect(buildTaxInputFromGuidedData(original)).toBeNull();
    for (const editedChild of [
      { ...child, survivingSpouseLifetime: { ...lifetime, deathDate: "2026-10-07" } },
      { ...child, firstName: "Revised" },
    ]) {
      const edited = updateSectionData(original, "personal-info", { ...personal, dependents: [editedChild] });
      expect(edited.sectionData["personal-info"]?.dependents?.[0]?.survivingSpouseLifetime).toMatchObject({
        confirmed: null, liveBirthRecord: undefined,
      });
    }
    const noRecordYet = { ...personal, dependents: [{ ...child, survivingSpouseLifetime: {
      ...lifetime, liveBirthRecord: undefined,
    } }] };
    const edited = updateSectionData(interview(noRecordYet), "personal-info", { ...noRecordYet, dependents: [{
      ...child, survivingSpouseLifetime: { deathDate: "2026-10-11", confirmed: true },
    }] });
    expect(edited.sectionData["personal-info"]?.dependents?.[0]?.survivingSpouseLifetime?.confirmed).toBeNull();
  });

  it("holds live-birth evidence when a row changes to another dependent's identity", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12));
    const first = { ...survivingSpouseChild, firstName: "First", ssn: "", dateOfBirth: "2026-10-01", monthsLivedWithYou: "1",
      qualifiesForCTC: false, qualifiesForODC: false, qualifiesForEIC: false,
      survivingSpouseLifetime: { deathDate: "2026-10-06", confirmed: true, liveBirthRecord: {
        recordType: "hospital_record" as const, showsLiveBirth: true,
        noSsnAssignedConfirmed: true, copyAvailableForReturnAttachment: true,
      } },
    };
    const second = { ...first, firstName: "Second", survivingSpouseLifetime: undefined };
    const personal = { ...eligiblePersonal, dependentCount: "2", dependents: [first, second] };
    const state = interview(personal);
    const renamed = updateSectionData(state, "personal-info", { ...personal, dependents: [
      { ...first, firstName: "Second" }, second,
    ] });
    const edited = renamed.sectionData["personal-info"];
    expect(edited?.dependents?.[0]?.survivingSpouseLifetime).toMatchObject({ confirmed: null, liveBirthRecord: undefined });
    expect(buildTaxInputFromGuidedData(updateSectionData(renamed, "personal-info", {
      ...edited, dependentCount: "1", dependents: edited?.dependents?.slice(0, 1),
    }))).toBeNull();

    const moved = updateSectionData(state, "personal-info", { ...personal, dependents: [second, { ...first }] });
    expect(moved.sectionData["personal-info"]?.dependents?.[1]?.survivingSpouseLifetime?.confirmed).toBe(true);
    const retained = updateSectionData(moved, "personal-info", { ...personal, dependentCount: "1", dependents: [{ ...first }] });
    expect(buildTaxInputFromGuidedData(retained)?.taxpayer.dependents[0]?.firstName).toBe("First");

    const duplicate = { ...first, survivingSpouseLifetime: undefined };
    const three = { ...personal, dependentCount: "3", dependents: [first, second, duplicate] };
    const renamedWithDuplicate = updateSectionData(interview(three), "personal-info", { ...three, dependents: [
      { ...first, firstName: "Second" }, second, duplicate,
    ] });
    const withRepeatedEvidence = { ...three, dependents: [first, second, { ...first }] };
    const renamedWithRepeatedEvidence = updateSectionData(interview(withRepeatedEvidence), "personal-info", {
      ...withRepeatedEvidence, dependents: [{ ...first, firstName: "Second" }, second, { ...first }],
    });
    expect(renamedWithRepeatedEvidence.sectionData["personal-info"]?.dependents?.[0]?.survivingSpouseLifetime)
      .toMatchObject({ confirmed: null, liveBirthRecord: undefined });
    const confirmedSecond = { ...first, firstName: "Second" };
    const twoConfirmed = { ...personal, dependents: [first, confirmedSecond] };
    const renamedOntoConfirmed = updateSectionData(interview(twoConfirmed), "personal-info", {
      ...twoConfirmed, dependents: [{ ...confirmedSecond }, confirmedSecond],
    }).sectionData["personal-info"]?.dependents;
    expect(renamedOntoConfirmed?.[0]?.survivingSpouseLifetime).toMatchObject({ confirmed: null, liveBirthRecord: undefined });
    expect(renamedOntoConfirmed?.[1]?.survivingSpouseLifetime?.confirmed).toBe(true);
    const withDuplicate = renamedWithDuplicate.sectionData["personal-info"];
    const onlyRenamed = updateSectionData(renamedWithDuplicate, "personal-info", {
      ...withDuplicate, dependentCount: "1", dependents: withDuplicate?.dependents?.slice(0, 1),
    });
    expect(buildTaxInputFromGuidedData(onlyRenamed)).toBeNull();
  });

  it("clears lifetime confirmation when its source or return year changes", () => {
    const dependent = { ...survivingSpouseChild, dateOfBirth: "2026-01-04", monthsLivedWithYou: "1",
      survivingSpouseLifetime: { deathDate: "2026-01-10", confirmed: true } };
    const personal = { ...eligiblePersonal, dependents: [dependent] };
    const state = interview(personal);
    for (const patch of [
      { survivingSpouseLifetime: { deathDate: "2026-01-20", confirmed: true } },
      { dateOfBirth: "2026-01-03" }, { relationship: "stepchild" as const }, { monthsLivedWithYou: "0" },
    ]) {
      const edited = updateSectionData(state, "personal-info", { ...personal, dependents: [{ ...dependent, ...patch }] });
      expect(edited.sectionData["personal-info"]?.dependents?.[0]?.survivingSpouseLifetime?.confirmed).toBeNull();
      expect(buildTaxInputFromGuidedData(edited)).toBeNull();
    }
    const nextYear = setInterviewTaxYear(state, 2025);
    expect(nextYear.sectionData["personal-info"]?.dependents?.[0]?.survivingSpouseLifetime?.confirmed).toBeNull();
  });

  it("validates a listed child still missing at year end after a kidnapping", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 15, 12));
    const source = {
      kidnappedOn: "2019-06-21", nonfamilyPresumptionConfirmed: true, priorMajorityResidenceConfirmed: true,
      missingAtYearEndConfirmed: true, otherwiseEligibleConfirmed: true,
    };
    const child = {
      ...survivingSpouseChild, dateOfBirth: "2008-01-01", monthsLivedWithYou: "0", qualifiesForCTC: false,
      confirmedSurvivingSpouseChild: undefined, survivingSpouseKidnapping: source,
    };
    const personal = { ...eligiblePersonal, dependents: [child] };
    const state = interview(personal);
    const input = buildTaxInputFromGuidedData(state);
    expect(input?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
    expect(input?.taxpayer.dependents[0]?.monthsLivedWithYou).toBe(0);
    expect(JSON.stringify(input)).not.toContain("2019-06-21");

    for (const change of [
      { kidnappedOn: "2019-01-01" }, { kidnappedOn: "2007-03-01" }, { kidnappedOn: "2019-02-29" },
      { kidnappedOn: "2027-01-01" }, { nonfamilyPresumptionConfirmed: false }, { priorMajorityResidenceConfirmed: null },
      { missingAtYearEndConfirmed: false }, { otherwiseEligibleConfirmed: false },
    ]) {
      const rejected = interview({ ...personal, dependents: [{ ...child, survivingSpouseKidnapping: { ...source, ...change } }] });
      expect(validateSection(rejected, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(rejected)).toBeNull();
    }
    expect(buildTaxInputFromGuidedData(interview({ ...personal, dependents: [{ ...child, dateOfBirth: "2007-12-31" }] }))).toBeNull();
    expect(buildTaxInputFromGuidedData(interview({ ...personal, dependents: [{ ...child, monthsLivedWithYou: "1" }] }))).toBeNull();
    const currentYear = { ...child, monthsLivedWithYou: "5", survivingSpouseKidnapping: { ...source, kidnappedOn: "2026-06-01" } };
    expect(buildTaxInputFromGuidedData(interview({ ...personal, dependents: [currentYear] }))?.taxpayer.dependents[0]?.monthsLivedWithYou).toBe(5);
    expect(buildTaxInputFromGuidedData(interview({ ...personal, dependents: [{ ...currentYear, monthsLivedWithYou: "6" }] }))).toBeNull();
    for (const editedChild of [
      { ...child, firstName: "Revised" },
      { ...child, survivingSpouseKidnapping: { ...source, kidnappedOn: "2019-07-02" } },
    ]) {
      const edited = updateSectionData(state, "personal-info", { ...personal, dependents: [editedChild] });
      expect(edited.sectionData["personal-info"]?.dependents?.[0]?.survivingSpouseKidnapping?.otherwiseEligibleConfirmed).toBeNull();
      expect(buildTaxInputFromGuidedData(edited)).toBeNull();
    }
    expect(buildTaxInputFromGuidedData(setInterviewTaxYear(setInterviewTaxYear(state, 2025), 2026))).toBeNull();
    vi.setSystemTime(new Date(2026, 11, 31, 23));
    expect(buildTaxInputFromGuidedData(state)).toBeNull();
  });

  it("requires post-return majority residence for a listed child returned after a kidnapping", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 15, 12));
    const source = {
      kidnappedOn: "2019-06-21", returnedOn: "2026-07-01", nonfamilyPresumptionConfirmed: true,
      priorMajorityResidenceConfirmed: true, postReturnMajorityResidenceConfirmed: true, otherwiseEligibleConfirmed: true,
    };
    const child = {
      ...survivingSpouseChild, monthsLivedWithYou: "6", confirmedSurvivingSpouseChild: undefined, survivingSpouseKidnapping: source,
    };
    const personal = { ...eligiblePersonal, dependents: [child] };
    const state = interview(personal);
    const input = buildTaxInputFromGuidedData(state);
    expect(input?.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
    expect(input?.taxpayer.dependents[0]?.monthsLivedWithYou).toBe(6);
    expect(JSON.stringify(input)).not.toContain("2026-07-01");

    for (const change of [
      { returnedOn: "" }, { returnedOn: "2019-06-21" }, { returnedOn: "2026-12-31" }, { returnedOn: "2027-01-01" },
      { returnedOn: "2026-02-29" }, { missingAtYearEndConfirmed: true }, { postReturnMajorityResidenceConfirmed: null },
    ]) {
      const rejected = interview({ ...personal, dependents: [{ ...child, survivingSpouseKidnapping: { ...source, ...change } }] });
      expect(validateSection(rejected, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(rejected)).toBeNull();
    }
    const sameYear = { ...child, survivingSpouseKidnapping: { ...source, kidnappedOn: "2026-04-01", returnedOn: "2026-09-30" } };
    expect(buildTaxInputFromGuidedData(interview({ ...personal, dependents: [sameYear] }))?.taxpayer.dependents[0]?.monthsLivedWithYou).toBe(6);
    expect(buildTaxInputFromGuidedData(interview({ ...personal, dependents: [{ ...sameYear, monthsLivedWithYou: "7" }] }))).toBeNull();

    const edited = updateSectionData(state, "personal-info", { ...personal, dependents: [{
      ...child, survivingSpouseKidnapping: { ...source, returnedOn: "2026-07-02" },
    }] });
    expect(edited.sectionData["personal-info"]?.dependents?.[0]?.survivingSpouseKidnapping?.postReturnMajorityResidenceConfirmed).toBeNull();
    expect(buildTaxInputFromGuidedData(edited)).toBeNull();
  });

  it("bounds actual kidnapping residence months by the child's birth and counts each month once", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 15, 12));
    const source = {
      nonfamilyPresumptionConfirmed: true, priorMajorityResidenceConfirmed: true, otherwiseEligibleConfirmed: true,
    };
    const cases = [
      { facts: { kidnappedOn: "2026-09-01", missingAtYearEndConfirmed: true }, maximum: 6 },
      { facts: { kidnappedOn: "2026-09-01", returnedOn: "2026-10-01", postReturnMajorityResidenceConfirmed: true }, maximum: 9 },
      { facts: { kidnappedOn: "2026-09-10", returnedOn: "2026-09-20", postReturnMajorityResidenceConfirmed: true }, maximum: 10 },
    ];
    for (const { facts, maximum } of cases) {
      const draft = (months: number) => interview({
        ...eligiblePersonal,
        dependents: [{
          ...survivingSpouseChild, dateOfBirth: "2026-03-01", monthsLivedWithYou: String(months),
          confirmedSurvivingSpouseChild: undefined, survivingSpouseKidnapping: { ...source, ...facts },
        }],
      });
      expect(buildTaxInputFromGuidedData(draft(maximum))?.taxpayer.dependents[0]?.monthsLivedWithYou).toBe(maximum);
      const invalid = draft(maximum + 1);
      expect(validateSection(invalid, "personal-info").fieldErrors?.survivingSpouseChild).toBeTruthy();
      expect(buildTaxInputFromGuidedData(invalid)).toBeNull();
    }
  });

  it("uses the confirmed status in the indexed wage worksheet and preserves the public hold", () => {
    const state = startCompleteInterview({ filingStatus: "qss", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: null });
    const personal = updateSectionData({ ...state, taxYear: 2026 }, "personal-info", {
      ...eligiblePersonal,
      standardDeductionFacts: {
        primaryBlind: false, primaryCanBeClaimedAsDependent: false, primaryDeceased: false,
        dualStatusAlien: false, nonresidentAlien: false, shortTaxYear: false,
      },
    });
    const prepared = updateSectionData(personal, "income-w2", { entries: [{
      ...completeW2Entry, wages: "160000", socialSecurityWages: "160000", socialSecurityWithheld: "9920",
      medicareWages: "160000", medicareWithheld: "2320", federalWithheld: "15000",
    }] });
    const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(prepared));
    expect(input.taxpayer.filingStatus).toBe("qualifying_surviving_spouse");
    const { standardDeduction } = calculateStandardDeduction({
      taxpayer: input.taxpayer, facts: input.standardDeductionFacts, constants: FEDERAL_2026_CONSTANTS,
    });
    const taxableIncome = new Decimal(input.w2s[0].wages).minus(standardDeduction);
    expect(standardDeduction.toFixed()).toBe("32200");
    expect(taxableIncome.toFixed()).toBe("127800");
    expect(calculateTaxFromBrackets(taxableIncome, FEDERAL_2026_CONSTANTS.taxBrackets[input.taxpayer.filingStatus]).toFixed()).toBe("17540");
    expect(() => calculateFederalTax(input)).toThrow(/2026 rule pack .* incomplete/);
  });
});
