// Spec: spec/federal/form-2441.yaml actual-care-source-records and guided-part-ii-return-year.
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDependentCareInput, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { careFactErrors } from "@/lib/guided-credit-facts";
import {
  emptyCreditsData, loadGuidedFlowState, saveGuidedFlowState, setInterviewTaxYear,
  startInterview, updateSectionData, validateSection, type GuidedFlowState,
} from "@/lib/guided-interview-flow";
import { computeGuidedPreviewEvaluation } from "@/lib/guided-preview-compute";
import { DependentCareSchema } from "@/models/inputs.js";
import { completeCareSource } from "./care-source-fixture";
import {
  completeDependent, completeInterestSource, completePersonalInfo, completeW2Entry, startCompleteInterview,
} from "./complete-facts";

function withCurrentInterestFacts(state: GuidedFlowState, year: number, dependent = completeDependent) {
  const personal = updateSectionData(state, "personal-info", {
    ...structuredClone(completePersonalInfo), dependentCount: "1", dependents: [{ ...dependent }],
  });
  return updateSectionData(personal, "income-investments", {
    interestEntries: [{ ...completeInterestSource, payer: `Bank for ${year}`, sourceTaxYear: String(year), interestIncome: "60000" }],
    dividendEntries: [], brokerageEntries: [],
  });
}

function reopen(state: GuidedFlowState) {
  const records = new Map<string, string>();
  const storage = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
  } as Storage;
  expect(saveGuidedFlowState(storage, "form-2441-return-year", state)).toBe(true);
  const restored = loadGuidedFlowState(storage, "form-2441-return-year");
  if (!restored) throw new Error("Expected the guided care draft to reopen");
  return restored;
}

function survivorCareDraft(choice?: boolean, spouseEarnedIncome?: string) {
  const draft = startInterview({ filingStatus: "mfj", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: null }, 2026);
  const personal = structuredClone(completePersonalInfo);
  personal.standardDeductionFacts = { ...personal.standardDeductionFacts, spouseDeceased: true, spouseDeathDate: "2026-05-30" };
  const household = updateSectionData(draft, "personal-info", personal);
  const payroll = updateSectionData(household, "income-w2", { entries: [{ ...completeW2Entry, sourceTaxYear: "2026",
    wages: "50000", socialSecurityWages: "50000", socialSecurityWithheld: "3100", medicareWages: "50000",
    medicareWithheld: "725", box12CodeQ: "0" }] });
  const care = { ...completeCareSource({ primaryEarnedIncome: "50000", spouseEarnedIncome }), useDeceasedSpouseEarnedIncome: choice };
  return updateSectionData(updateSectionData(payroll, "review", { qof2026Disclosure: false }), "credits", {
    ...emptyCreditsData, dependentCare: care,
  });
}

describe("guided surviving-spouse choice (spec/federal/guided-form-2441-surviving-spouse.yaml)", () => {
  afterEach(() => vi.useRealTimers());

  it("bridges an observed 2026 survivor's actual Part II choice after reopen", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 30, 12));

    const missing = reopen(survivorCareDraft(undefined, "0"));
    expect.soft(validateSection(missing, "credits").fieldErrors).toHaveProperty("careSurvivingSpouseChoice");
    expect.soft(buildTaxInputFromGuidedData(missing)).toBeNull();

    const omit = reopen(survivorCareDraft(false));
    expect.soft(validateSection(omit, "credits").status).toBe("complete");
    const omitInput = computeGuidedPreviewEvaluation(omit).input;
    expect.soft(omitInput?.dependentCare?.useDeceasedSpouseEarnedIncome).toBe(false);
    expect.soft(omitInput?.dependentCare?.spouseEarnedIncome).toBeUndefined();
    expect.soft(omitInput?.standardDeductionFacts?.spouseDeathDate).toBe("2026-05-30");

    const useWithoutWorksheet = reopen(survivorCareDraft(true));
    expect.soft(validateSection(useWithoutWorksheet, "credits").fieldErrors).toHaveProperty("care-spouseEarnedIncome");
    expect.soft(buildTaxInputFromGuidedData(useWithoutWorksheet)).toBeNull();
    const use = reopen(survivorCareDraft(true, "0"));
    expect.soft(buildTaxInputFromGuidedData(use)?.dependentCare).toMatchObject({ useDeceasedSpouseEarnedIncome: true, spouseEarnedIncome: "0" });

    const previous = use.sectionData.credits?.dependentCare;
    if (!previous) throw new Error("Expected the confirmed care worksheet");
    const priorOnly = reopen(updateSectionData(use, "credits", { ...emptyCreditsData, dependentCare: {
      ...previous, expenses: "0", priorYearExpenseCredit: "100", useDeceasedSpouseEarnedIncome: undefined,
      qualifyingPersons: previous.qualifyingPersons?.map(person => ({ ...person, qualifiedExpenses: "0" })),
    } }));
    expect.soft(buildTaxInputFromGuidedData(priorOnly)?.dependentCare?.priorYearExpenseCredit).toBe("100");

    vi.setSystemTime(new Date(2026, 4, 29, 12));
    expect.soft(validateSection(use, "personal-info").fieldErrors).toHaveProperty("standard-spouse-death");
    expect.soft(validateSection(use, "credits").fieldErrors).toHaveProperty("careSurvivingSpouseChoice");
    expect(buildTaxInputFromGuidedData(use)).toBeNull();
  });

  it("keeps hidden spouse worksheet draft text out of validated Part II input", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 30, 12));
    for (const rawText of ["-", "0"]) {
      const omitted = reopen(survivorCareDraft(false, rawText));
      expect.soft(omitted.sectionData.credits?.dependentCare.spouseEarnedIncome).toBe(rawText);
      expect.soft(validateSection(omitted, "credits").status).toBe("complete");
      const projected = computeGuidedPreviewEvaluation(omitted).input?.dependentCare;
      expect.soft(projected?.useDeceasedSpouseEarnedIncome).toBe(false);
      expect.soft(projected).not.toHaveProperty("spouseEarnedIncome");
    }

    const used = reopen(survivorCareDraft(true, "-"));
    expect.soft(validateSection(used, "credits").fieldErrors).toHaveProperty("care-spouseEarnedIncome");
    expect.soft(buildTaxInputFromGuidedData(used)).toBeNull();

    const priorOnly = survivorCareDraft(false, "-");
    const care = priorOnly.sectionData.credits?.dependentCare;
    if (!care) throw new Error("Expected care draft");
    care.expenses = "0";
    care.priorYearExpenseCredit = "100";
    care.qualifyingPersons = care.qualifyingPersons?.map(person => ({ ...person, qualifiedExpenses: "0" }));
    const restored = reopen(priorOnly);
    expect.soft(validateSection(restored, "credits").fieldErrors).toHaveProperty("care-spouseEarnedIncome");
    expect(buildTaxInputFromGuidedData(restored)).toBeNull();
  });

  it("requires Part III death status to match the actual household on a 2026 joint return", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 30, 12));

    function withBenefits(actualDeath: boolean, benefitDeath: boolean, partII = true, benefitSpouseIncome = "500") {
      const starter = survivorCareDraft();
      const personal = starter.sectionData["personal-info"];
      const wages = starter.sectionData["income-w2"];
      const care = starter.sectionData.credits?.dependentCare;
      if (!personal || !wages || !care?.providers || !care.qualifyingPersons) throw new Error("Expected care originals");
      const household = actualDeath ? starter : updateSectionData(starter, "personal-info", { ...personal,
        standardDeductionFacts: { ...personal.standardDeductionFacts, spouseDeceased: false, spouseDeathDate: undefined },
      });
      const withW2 = updateSectionData(household, "income-w2", { entries: wages.entries.map(entry => ({ ...entry, box10DependentCareBenefits: "1000" })) });
      return reopen(updateSectionData(withW2, "credits", { ...emptyCreditsData,
        ...(partII && { dependentCare: { ...care, receivedBenefits: true, excludedDependentCareBenefits: undefined,
          useDeceasedSpouseEarnedIncome: false, spouseEarnedIncome: "-", qualifyingPersons: care.qualifyingPersons.map((person, index) =>
            ({ ...person, qualifiedExpenses: index === 0 ? "4500.01" : "0" })) } }),
        dependentCareBenefits: {
          sourceFactsConfirmed: true, exclusionEligibilityConfirmed: true, providers: care.providers, usesDeemedIncome: false,
          employeeBenefits: [{ sourceId: "w2:0", owner: "primary", benefitsReported: "1000", alreadyIncludedInWages: "0",
            priorYearCarryoverUsed: "0", forfeited: "0", carriedForward: "0" }],
          selfEmployedBenefits: [], deductionAllocations: [], planExclusionLimit: "7500", qualifiedExpensesIncurred: "5000.01",
          primaryEarnedIncome: "50000", spouseEarnedIncome: benefitSpouseIncome, earnedIncomeWorksheetConfirmed: true,
          spouseDiedDuringYear: benefitDeath, useDeceasedSpouseEarnedIncome: benefitDeath ? true : undefined,
          qualifyingIndividuals: "2", qualifiedExpensesPaidForCredit: "4500.01", creditExpenseCoordinationConfirmed: true,
        },
      }));
    }

    const consistent = buildTaxInputFromGuidedData(withBenefits(true, true));
    expect.soft(consistent?.dependentCare).toMatchObject({ useDeceasedSpouseEarnedIncome: false });
    expect.soft(consistent?.dependentCare?.spouseEarnedIncome).toBeUndefined();
    expect.soft(consistent?.dependentCareBenefits).toMatchObject({ spouseDiedDuringYear: true,
      useDeceasedSpouseEarnedIncome: true, spouseEarnedIncome: "500" });
    const malformedBenefits = withBenefits(true, true, true, "-");
    expect.soft(validateSection(malformedBenefits, "credits").fieldErrors).toHaveProperty("careBenefitsFacts");
    expect.soft(buildTaxInputFromGuidedData(malformedBenefits)).toBeNull();

    for (const mismatch of [withBenefits(true, false), withBenefits(false, true, false)]) {
      expect.soft(validateSection(mismatch, "credits").fieldErrors).toHaveProperty("careBenefitsSpouseDeath");
      expect.soft(buildTaxInputFromGuidedData(mismatch)).toBeNull();
    }
  });

  it("clears a saved survivor choice when its household or worksheet facts change", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 31, 12));
    const original = reopen(survivorCareDraft(false, "0"));
    const personal = original.sectionData["personal-info"];
    const credits = original.sectionData.credits;
    const wages = original.sectionData["income-w2"];
    if (!personal?.spouse || !credits || !wages) throw new Error("Expected the actual household and care records");
    const same = updateSectionData(original, "personal-info", { ...personal, addressLine1: "84 Example Road" });
    expect.soft(same.sectionData.credits?.dependentCare.useDeceasedSpouseEarnedIncome).toBe(false);
    const worksheet = updateSectionData(original, "credits", { ...credits,
      dependentCare: { ...credits.dependentCare, primaryEarnedIncome: "49000" } });
    const payroll = updateSectionData(original, "income-w2", { ...wages, entries: wages.entries.map(entry => ({ ...entry, wages: "49000" })) });
    const deathDate = updateSectionData(original, "personal-info", { ...personal,
      standardDeductionFacts: { ...personal.standardDeductionFacts, spouseDeathDate: "2026-05-31" } });
    const spouse = updateSectionData(original, "personal-info", { ...personal, spouse: { ...personal.spouse, ssn: "222-33-4445" } });
    for (const state of [worksheet, payroll, deathDate, spouse, setInterviewTaxYear(original, 2025)]) {
      const care = reopen(state).sectionData.credits?.dependentCare;
      expect.soft(care?.useDeceasedSpouseEarnedIncome).toBeNull();
      expect.soft(care?.sourceFactsConfirmed).toBeNull();
      expect.soft(care?.spouseEarnedIncome).toBe("0");
    }
    expect(original.sectionData.credits?.dependentCare.useDeceasedSpouseEarnedIncome).toBe(false);
  });
});

describe("actual care source facts", () => {
  it("preserves actual care source records and prior-year credit", () => {
    const source = completeCareSource({ priorYearExpenseCredit: "17.25" });
    const result = buildDependentCareInput({ ...emptyCreditsData, dependentCare: source });
    expect(result).toMatchObject({ expenses: "5000.01", qualifyingIndividuals: 2, priorYearExpenseCredit: "17.25",
      sourceFactsConfirmed: true, receivedBenefits: false, usesDeemedIncome: false,
      providers: source.providers, qualifyingPersons: source.qualifyingPersons });
    expect(DependentCareSchema.parse(result)).toMatchObject({ providers: source.providers, qualifyingPersons: source.qualifyingPersons });
  });
  it("requires a new Part II confirmation after original earned-income sources change", () => {
    const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: null });
    const original = { ...completeW2Entry, sourceTaxYear: "2025", box12CodeQ: "500.12" };
    state.sectionData["income-w2"] = { entries: [original], combatPayElection: { primary: false } };
    const care = completeCareSource({ primaryEarnedIncome: "30500.12" });
    state.sectionData.credits = { ...emptyCreditsData, dependentCare: care };

    const eic = updateSectionData(state, "income-w2", { entries: [original], combatPayElection: { primary: true } });
    expect(eic.sectionData.credits?.dependentCare.sourceFactsConfirmed).toBe(true);

    for (const edit of [{ box12CodeQ: "500.13" }, { sourceTaxYear: "2026" }, { wages: "30001" }]) {
      const changed = updateSectionData(state, "income-w2", { entries: [{ ...original, ...edit }] });
      const updatedCare = changed.sectionData.credits?.dependentCare;
      expect(updatedCare).toEqual({ ...care, sourceFactsConfirmed: null });
      if (!updatedCare) throw new Error("The previously entered care worksheet was lost");
      expect(careFactErrors(updatedCare, "single")).toHaveProperty("careSourceFacts");
    }
    const business = updateSectionData(state, "income-self-employment", { grossReceipts: "240.01" });
    expect(business.sectionData.credits?.dependentCare).toEqual({ ...care, sourceFactsConfirmed: null });
    expect(state.sectionData.credits.dependentCare.sourceFactsConfirmed).toBe(true);
  });
  it("requires reconfirmation before a Worksheet A credit can reach a different return year", () => {
    const care = completeCareSource({
      expenses: "0", qualifyingIndividuals: "1", primaryEarnedIncome: "0", priorYearExpenseCredit: "200",
      providers: completeCareSource().providers?.map(provider => ({ ...provider, amountPaid: "1000" })),
      qualifyingPersons: [{
        firstName: completeDependent.firstName, lastName: completeDependent.lastName, identifierType: "tax_id",
        taxId: completeDependent.ssn, over12Disabled: false, qualifiedExpenses: "0", qualifyingPersonConfirmed: true,
      }],
    });
    const draft = startInterview({ filingStatus: "single", incomeTypes: ["investments"], lifeEvents: [], stateCode: null }, null);
    const withCare = updateSectionData(draft, "credits", { ...emptyCreditsData, dependentCare: care });
    const assigned = withCurrentInterestFacts(setInterviewTaxYear(withCare, 2026), 2026);
    const original = reopen(updateSectionData(assigned, "review", { qof2026Disclosure: false }));
    expect(setInterviewTaxYear(original, 2026)).toBe(original);
    expect(computeGuidedPreviewEvaluation(original).input?.dependentCare?.priorYearExpenseCredit).toBe("200");

    const switched = reopen(withCurrentInterestFacts(setInterviewTaxYear(original, 2025), 2025));
    expect(computeGuidedPreviewEvaluation(switched).input?.dependentCare?.priorYearExpenseCredit).toBeUndefined();
    expect(validateSection(switched, "credits").fieldErrors).toHaveProperty("careSourceFacts");
    expect(switched.sectionData.credits?.dependentCare).toEqual({ ...care, sourceFactsConfirmed: null });
    expect(setInterviewTaxYear(original, null).sectionData.credits?.dependentCare).toEqual({ ...care, sourceFactsConfirmed: null });

    const corrected = updateSectionData(switched, "credits", {
      ...emptyCreditsData, dependentCare: { ...care, priorYearExpenseCredit: "0", sourceFactsConfirmed: null },
    });
    expect(computeGuidedPreviewEvaluation(corrected).input).toBeNull();
    const confirmed = reopen(updateSectionData(corrected, "credits", {
      ...emptyCreditsData, dependentCare: { ...care, priorYearExpenseCredit: "0", sourceFactsConfirmed: true },
    }));
    const result = computeGuidedPreviewEvaluation(confirmed);
    expect(result.input?.dependentCare?.priorYearExpenseCredit).toBe("0");
    expect(result.preview.metrics?.totalTax).toBe("2875");

    const withVerified2025Credit = updateSectionData(switched, "credits", { ...emptyCreditsData, dependentCare: care });
    expect(computeGuidedPreviewEvaluation(withVerified2025Credit).preview.metrics?.totalTax).toBe("2675");
  });
  it("holds known over-age care claims after reopening without changing saved answers", () => {
    const year = 2026;
    function recordedCare(dateOfBirth: string) {
      const draft = startInterview({ filingStatus: "single", incomeTypes: ["investments", "w2-wages"], lifeEvents: [], stateCode: null }, year);
      const person = { ...completeDependent, dateOfBirth };
      const base = withCurrentInterestFacts(draft, year, person);
      const withWages = updateSectionData(base, "income-w2", { entries: [{ ...completeW2Entry,
        sourceTaxYear: "2026", wages: "1000", socialSecurityWages: "1000", socialSecurityWithheld: "62",
        medicareWages: "1000", medicareWithheld: "14.50", box12CodeQ: "0" }] });
      const reviewed = updateSectionData(withWages, "review", { qof2026Disclosure: false });
      const care = completeCareSource({ expenses: "1000", qualifyingIndividuals: "1", primaryEarnedIncome: "1000",
        providers: completeCareSource().providers?.map(provider => ({ ...provider, amountPaid: "1000" })),
        qualifyingPersons: [{ firstName: person.firstName, lastName: person.lastName, identifierType: "tax_id", taxId: person.ssn,
          over12Disabled: false, qualifyingPersonConfirmed: true, qualifiedExpenses: "1000" }] });
      return updateSectionData(reviewed, "credits", { ...emptyCreditsData, dependentCare: care });
    }

    const original = recordedCare("2013-01-01");
    const restored = reopen(original);
    expect(validateSection(restored, "personal-info").status).toBe("complete");
    expect(validateSection(restored, "credits").fieldErrors).toHaveProperty("care-person-0-age");
    expect(buildTaxInputFromGuidedData(restored)).toBeNull();
    expect(restored.sectionData.credits?.dependentCare).toEqual(original.sectionData.credits?.dependentCare);
    expect(restored.sectionData["personal-info"]?.dependents).toEqual(original.sectionData["personal-info"]?.dependents);

    const allowed = reopen(recordedCare("2013-02-01"));
    expect(validateSection(allowed, "credits").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(allowed)?.dependentCare?.expenses).toBe("1000");
  });
  it("holds a paid dependent provider after reopening the credits section", () => {
    const draft = startInterview({ filingStatus: "single", incomeTypes: ["investments", "w2-wages"], lifeEvents: [], stateCode: null }, 2026);
    const dependent = { ...completeDependent, firstName: "Morgan", dateOfBirth: "2004-04-01", qualifiesForCTC: false };
    const withWages = updateSectionData(withCurrentInterestFacts(draft, 2026, dependent), "income-w2", { entries: [{ ...completeW2Entry,
      sourceTaxYear: "2026", wages: "1000", socialSecurityWages: "1000", socialSecurityWithheld: "62",
      medicareWages: "1000", medicareWithheld: "14.50", box12CodeQ: "0" }] });
    const base = updateSectionData(withWages, "review", { qof2026Disclosure: false });
    const control = completeCareSource({ primaryEarnedIncome: "1000" });
    const [provider] = control.providers ?? [];
    if (!provider) throw new Error("Expected a fictional care provider");
    const recordedProvider = { ...provider, name: "Morgan Example", taxId: "333-445555" };
    const claim = { ...control, providers: [recordedProvider] };
    const recordCare = (dependentCare: typeof control) =>
      reopen(updateSectionData(base, "credits", { ...emptyCreditsData, dependentCare }));

    const allowed = recordCare(control);
    expect(validateSection(allowed, "credits").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(allowed)?.dependentCare?.providers).toEqual(control.providers);

    const held = recordCare(claim);
    expect(held.sectionData.credits?.dependentCare.providers).toEqual(claim.providers);
    expect.soft(validateSection(held, "credits").fieldErrors).toHaveProperty("care-provider-0-taxId");
    expect.soft(buildTaxInputFromGuidedData(held)).toBeNull();
  });
  it("requires source records and explicit zero answers without mutating old saved care facts", () => {
    const legacy = { expenses: "5000", qualifyingIndividuals: "2", primaryEarnedIncome: "30000", excludedDependentCareBenefits: "0", eligibilityConfirmed: true };
    const before = JSON.stringify(legacy);
    expect(Object.keys(careFactErrors(legacy, "single"))).toEqual(expect.arrayContaining(["careProviders", "carePersons", "care-priorYearExpenseCredit", "careSourceFacts"]));
    expect(() => buildDependentCareInput({ ...emptyCreditsData, dependentCare: legacy })).toThrow();
    expect(JSON.stringify(legacy)).toBe(before);
  });
  it("keeps a prior-only claim and negative earned income while preserving zero person expense", () => {
    const source = completeCareSource({ expenses: "0", priorYearExpenseCredit: "100.25", primaryEarnedIncome: "-0.75",
      qualifyingPersons: completeCareSource().qualifyingPersons?.map(person => ({ ...person, qualifiedExpenses: "0" })) });
    expect(careFactErrors(source, "mfj")).toEqual({});
    const result = buildDependentCareInput({ ...emptyCreditsData, dependentCare: source });
    expect(result).toMatchObject({ expenses: "0", priorYearExpenseCredit: "100.25", primaryEarnedIncome: "-0.75" });
    expect(result?.qualifyingPersons?.[1].qualifiedExpenses).toBe("0");
  });
  it("rejects unreconciled person expenses counts and impossible provider payment totals", () => {
    for (const source of [
      completeCareSource({ qualifyingIndividuals: "1" }),
      completeCareSource({ expenses: "5000.02" }),
      completeCareSource({ providers: completeCareSource().providers?.map(provider => ({ ...provider, amountPaid: "4999.99" })) }),
      completeCareSource({ receivedBenefits: false, excludedDependentCareBenefits: "1" }),
    ]) expect(Object.keys(careFactErrors(source, "mfj")).length).toBeGreaterThan(0);
  });
  it("requires actual provider identification and household status and person eligibility", () => {
    for (const source of [
      completeCareSource({ providers: [{ ...completeCareSource().providers![0], taxId: "", householdEmployee: undefined }] }),
      completeCareSource({ qualifyingPersons: [{ ...completeCareSource().qualifyingPersons![0], qualifyingPersonConfirmed: undefined }] }),
      completeCareSource({ providers: [{ ...completeCareSource().providers![0], identifierType: "withheld", dueDiligenceStatement: "" }] }),
    ]) expect(Object.keys(careFactErrors(source, "single")).length).toBeGreaterThan(0);
    expect(careFactErrors(completeCareSource({ providers: [{ ...completeCareSource().providers![0], identifierType: "tax_exempt", taxId: "" }] }), "mfj")).toEqual({});
  });
});
