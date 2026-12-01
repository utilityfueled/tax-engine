// Spec: spec/federal/form-2441.yaml
// Draft constants injected solely for law integration; production 2026 remains unavailable.
import { describe, it, expect, vi } from "vitest";
vi.mock("@/models/constants.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return {...original,getConstants:(year:number)=>year===2026?FEDERAL_2026_CONSTANTS:original.getConstants(year)};
});
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateFederalTax as calculatePublicFederalTax, parseInput } from "@/index.js";
import { TaxYearInputSchema, type DependentCareBenefits } from "@/models/inputs.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";
const make = (care:Record<string,unknown>, taxYear=2026) => TaxYearInputSchema.parse({...simpleW2Fixture,taxpayer:{...simpleW2Fixture.taxpayer,taxYear,filingStatus:"married_filing_jointly",spouse:{firstName:"Synthetic",lastName:"Spouse",ssn:"999-88-7777",dateOfBirth:"1990-01-01"}},w2s:[{...simpleW2Fixture.w2s[0],accountHolder:"primary",wages:"50000"}],dependentCare:{expenses:"6000",qualifyingIndividuals:2,...care}});
const known = {primaryEarnedIncome:"49000",spouseEarnedIncome:"1000",excludedDependentCareBenefits:"0",priorYearExpenseCredit:"0",eligibilityConfirmed:true};

const currentCarePerson = { firstName: "Casey", lastName: "Example", identifierType: "tax_id", taxId: "999887001",
  over12Disabled: false, qualifyingPersonConfirmed: true, qualifiedExpenses: "6000" };
const secondCarePerson = { ...currentCarePerson, firstName: "Jordan", taxId: "999-88-7002", qualifiedExpenses: "0" };

function replayCare(care: Record<string, unknown>, year: 2025 | 2026 = 2026, benefits?: DependentCareBenefits,
  dependents: typeof simpleW2Fixture.taxpayer.dependents = []) {
  const input = make({ ...known, spouseEarnedIncome: undefined, sourceFactsConfirmed: true, receivedBenefits: false,
    usesDeemedIncome: false, providers: [{ name: "Fictional Child Care", address: "123 Main St", identifierType: "tin",
      taxId: "129998888", householdEmployee: false, amountPaid: "6000" }], ...care }, year);
  input.taxpayer.filingStatus = "single";
  input.taxpayer.dependents = dependents;
  delete input.taxpayer.spouse;
  if (benefits) {
    input.w2s[0].box10DependentCareBenefits = "2000";
    input.dependentCareBenefits = benefits;
  }
  return calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))), { asOfDate: `${year}-11-28` });
}

const careProviderDependent = { firstName: "Morgan", lastName: "Example", ssn: "999-88-7020",
  relationship: "child", dateOfBirth: "2004-04-01", monthsLivedWithYou: 12,
  qualifiesForCTC: false, qualifiesForEIC: false, qualifiesForODC: false };
const paidDependentProvider = { name: "Morgan Example", address: "20 Main St", identifierType: "tin" as const,
  taxId: "999887020", householdEmployee: true, amountPaid: "3000" };
const unrelatedCareProvider = { ...paidDependentProvider, name: "Fictional Child Care",
  taxId: "12-9998888", householdEmployee: false };

function currentCareWithDependent(dateOfBirth: string, over12Disabled: boolean, expenses = "6000", priorYearExpenseCredit = "0") {
  const input = make({ ...known, expenses, priorYearExpenseCredit, qualifyingPersons: [
    { firstName: "Casey", lastName: "Example", identifierType: "tax_id", taxId: "999887001",
      over12Disabled: false, qualifyingPersonConfirmed: true, qualifiedExpenses: expenses },
    { firstName: "Jordan", lastName: "Example", identifierType: "tax_id", taxId: "999-88-7002",
      over12Disabled, qualifyingPersonConfirmed: true, qualifiedExpenses: "0" },
  ] });
  input.taxpayer.dependents = [{ firstName: "Jordan", lastName: "Example", ssn: "999887002", relationship: "child", dateOfBirth,
    monthsLivedWithYou: 12, qualifiesForCTC: false, qualifiesForEIC: false, qualifiesForODC: false }];
  return input;
}

describe("2026 dependent-care facts integration",()=>{
  it("uses actual spouse income and the 2026 rate",()=>{
    const r=calculateFederalTax(make(known));
    expect(r.form2441?.earnedIncomeLimit.toString()).toBe("1000");
    expect(r.form2441?.credit.toString()).toBe("350");
  });
  it("preserves an explicitly zero spouse income",()=>{
    expect(calculateFederalTax(make({...known,spouseEarnedIncome:"0"})).form2441?.credit.toString()).toBe("0");
  });
  it("replays the 2026 surviving-spouse choice against the observed household death", () => {
    const replay = (choice?: boolean, spouseDeathDate: string | null = "2026-05-30", asOfDate = "2026-05-30") => {
      const input = make({ ...known, expenses: "3000", qualifyingIndividuals: 1, primaryEarnedIncome: "50000",
        spouseEarnedIncome: "0", receivedBenefits: false, useDeceasedSpouseEarnedIncome: choice });
      input.standardDeductionFacts = { ...input.standardDeductionFacts, spouseDeathDate };
      return calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))), { asOfDate });
    };
    const omission = replay(false);
    expect.soft(omission.form2441?.lines.find(line => line.line === "5")?.value.toFixed()).toBe("50000");
    expect.soft(omission.schedule3?.childDependentCareCredit.toFixed()).toBe("1050");
    expect.soft(replay(false, "2026-05-30", "2026-05-31").form2441?.credit.toFixed()).toBe("1050");
    expect.soft(replay(true).form2441?.credit.toFixed()).toBe("0");
    expect.soft(replay(undefined, null).form2441?.credit.toFixed()).toBe("0");
    expect.soft(() => replay()).toThrow(/surviving spouse.*choice/i);
    expect.soft(() => replay(false, null)).toThrow(/surviving spouse.*joint return/i);
    const separate = make({ ...known, useDeceasedSpouseEarnedIncome: false });
    separate.taxpayer.filingStatus = "married_filing_separately";
    separate.standardDeductionFacts = { ...separate.standardDeductionFacts, spouseItemizes: false,
      claimSpouseAdditionalDeduction: false, spouseDeathDate: "2026-05-30" };
    expect.soft(() => calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(separate))), { asOfDate: "2026-05-30" }))
      .toThrow(/surviving spouse.*joint return/i);
    expect(() => replay(false, "2026-05-30", "2026-05-29")).toThrow(/death date.*as-of/i);
  });
  it("holds conflicting Part III death while preserving independent surviving spouse choices", () => {
    const replay = (partII: boolean | undefined, died: boolean, partIII?: boolean, spouseDeathDate: string | null = "2026-05-30") => {
      const input = make({ ...known, expenses: "3000", qualifyingIndividuals: 1, primaryEarnedIncome: "50000",
        spouseEarnedIncome: "500", receivedBenefits: true, excludedDependentCareBenefits: undefined,
        useDeceasedSpouseEarnedIncome: partII });
      input.standardDeductionFacts = { ...input.standardDeductionFacts, spouseDeathDate };
      input.w2s[0].box10DependentCareBenefits = "1000";
      input.dependentCareBenefits = {
        sourceFactsConfirmed: true, exclusionEligibilityConfirmed: true,
        employeeBenefits: [{ sourceId: "w2:0", owner: "primary", benefitsReported: "1000", alreadyIncludedInWages: "0",
          priorYearCarryoverUsed: "0", forfeited: "0", carriedForward: "0" }],
        selfEmployedBenefits: [], deductionAllocations: [], planExclusionLimit: "7500", qualifiedExpensesIncurred: "3000",
        primaryEarnedIncome: "50000", spouseEarnedIncome: "500", earnedIncomeWorksheetConfirmed: true,
        qualifyingIndividuals: 1, qualifiedExpensesPaidForCredit: "2000", creditExpenseCoordinationConfirmed: true,
        spouseDiedDuringYear: died, useDeceasedSpouseEarnedIncome: partIII,
      };
      return calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))), { asOfDate: "2026-11-28" });
    };
    expect.soft(() => replay(false, false)).toThrow(/Part III.*spouse death/i);
    expect.soft(() => replay(undefined, true, false, null)).toThrow(/Part III.*spouse death/i);
    const usesPartIIIOnly = replay(false, true, true);
    expect(usesPartIIIOnly.form2441Benefits?.taxableBenefits.toFixed()).toBe("500");
    expect(usesPartIIIOnly.form2441?.lines.find(line => line.line === "5")?.value.toFixed()).toBe("50000");
    const usesPartIIOnly = replay(true, true, false);
    expect(usesPartIIOnly.form2441Benefits?.taxableBenefits.toFixed()).toBe("0");
    expect(usesPartIIOnly.form2441?.lines.find(line => line.line === "5")?.value.toFixed()).toBe("500");
  });
  it("requires actual taxpayer income rather than a combined wage inference",()=>{
    const {primaryEarnedIncome,...rest}=known;
    expect(()=>calculateFederalTax(make(rest))).toThrow(/primary.*earned income/i);
  });
  it("does not turn unknown excluded benefits into zero",()=>{
    const {excludedDependentCareBenefits,...rest}=known;
    expect(()=>calculateFederalTax(make(rest))).toThrow(/excluded benefits/i);
  });
  it("preserves legacy 2025 calculation when new fields are absent",()=>{
    expect(calculateFederalTax(make({},2025)).form2441?.credit.toString()).toBe("1200");
  });
  it("holds current care paid to a dependent on the same return", () => {
    const claim = { expenses: "3000", qualifyingIndividuals: 1,
      qualifyingPersons: [{ ...currentCarePerson, qualifiedExpenses: "3000" }] };
    const dependents = [careProviderDependent];
    const replay = (providers: unknown, year: 2025 | 2026 = 2026, care = {}) =>
      replayCare({ ...claim, ...care, providers }, year, undefined, dependents);

    expect(replay([unrelatedCareProvider]).schedule3?.childDependentCareCredit.toFixed()).toBe("1050");
    expect(replay([unrelatedCareProvider, { ...paidDependentProvider, amountPaid: "0" }]).form2441?.credit.toFixed()).toBe("1050");
    expect(replay([{ ...paidDependentProvider, taxId: "99-9887020" }]).form2441?.credit.toFixed()).toBe("1050");
    expect(replay(undefined, 2025).form2441?.credit.toFixed()).toBe("600");
    expect(replay([paidDependentProvider], 2026, { expenses: "0", priorYearExpenseCredit: "200" }).form2441?.credit.toFixed()).toBe("200");
    expect(replay([paidDependentProvider], 2026, { eligibilityConfirmed: false }).form2441?.credit.toFixed()).toBe("0");

    for (const year of [2025, 2026] as const) {
      for (const taxId of ["999887020", "999-88-7020", "99988-7020", "999-887020"]) {
        expect.soft(() => replay([{ ...paidDependentProvider, taxId }], year)).toThrow(/care provider.*dependent/i);
      }
    }
    expect.soft(() => replay([unrelatedCareProvider, { ...paidDependentProvider, amountPaid: "0.01" }]))
      .toThrow(/care provider.*dependent/i);
  });
  it("holds a benefit exclusion supported by positive care paid to a dependent", () => {
    const benefits: DependentCareBenefits = {
      sourceFactsConfirmed: true, exclusionEligibilityConfirmed: true, providers: [unrelatedCareProvider],
      employeeBenefits: [{ sourceId: "w2:0", owner: "primary", benefitsReported: "2000", alreadyIncludedInWages: "0",
        priorYearCarryoverUsed: "0", forfeited: "0", carriedForward: "0" }],
      selfEmployedBenefits: [], deductionAllocations: [], planExclusionLimit: "7500", qualifiedExpensesIncurred: "3000",
      primaryEarnedIncome: "49000", earnedIncomeWorksheetConfirmed: true, qualifyingIndividuals: 1,
      qualifiedExpensesPaidForCredit: "0", creditExpenseCoordinationConfirmed: true,
    };
    const replay = (source: DependentCareBenefits, careProviders?: DependentCareBenefits["providers"]) => {
      const input = make({ expenses: "0", priorYearExpenseCredit: "0", providers: careProviders }, 2026);
      input.taxpayer.filingStatus = "single";
      delete input.taxpayer.spouse;
      input.taxpayer.dependents = [careProviderDependent];
      input.w2s[0].box10DependentCareBenefits = "2000";
      delete input.dependentCare;
      if (careProviders) input.dependentCare = { expenses: "0", qualifyingIndividuals: 1, eligibilityConfirmed: false,
        receivedBenefits: true, primaryEarnedIncome: "49000", priorYearExpenseCredit: "0", providers: careProviders };
      input.dependentCareBenefits = source;
      return calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))));
    };
    expect(replay(benefits).form2441Benefits?.excludedBenefits.toFixed()).toBe("2000");
    expect(replay({ ...benefits, exclusionEligibilityConfirmed: false, providers: [paidDependentProvider] })
      .form2441Benefits?.taxableBenefits.toFixed()).toBe("2000");
    expect.soft(() => replay({ ...benefits, providers: [{ ...paidDependentProvider, taxId: "99988-7020" }] }))
      .toThrow(/care provider.*dependent/i);
    expect.soft(() => replay({ ...benefits, providers: undefined }, [paidDependentProvider])).toThrow(/care provider.*dependent/i);
  });
  it("holds a 2026 public current care count that exceeds the confirmed roster", () => {
    const qualifyingPersons = [currentCarePerson];
    expect(replayCare({ qualifyingIndividuals: 1, qualifyingPersons }).form2441?.credit.toFixed()).toBe("1050");
    expect(replayCare({ qualifyingPersons: [currentCarePerson, secondCarePerson] }).form2441?.credit.toFixed()).toBe("2100");
    expect(replayCare({}).form2441?.credit.toFixed()).toBe("2100");
    expect(replayCare({ qualifyingPersons }, 2025).form2441?.credit.toFixed()).toBe("1200");
    expect(replayCare({ qualifyingPersons, expenses: "0", priorYearExpenseCredit: "200" }).form2441?.credit.toFixed()).toBe("200");

    expect(() => replayCare({ qualifyingPersons })).toThrow(/qualifying-person count.*confirmed records/i);
    expect(() => replayCare({ qualifyingPersons: [currentCarePerson, { ...secondCarePerson, qualifyingPersonConfirmed: false }] }))
      .toThrow(/qualifying-person count.*confirmed records/i);
  });
  it("holds a repeated care person TIN in the 2026 public return", () => {
    const qualifyingPersons = [currentCarePerson, { ...secondCarePerson, taxId: "999-88-7001" }];
    expect(replayCare({ qualifyingPersons, eligibilityConfirmed: false }).form2441?.credit.toFixed()).toBe("0");
    expect(() => replayCare({ qualifyingPersons })).toThrow(/duplicate.*qualifying person/i);
  });
  it("holds a 2026 public current care expense total that disagrees with the confirmed roster", () => {
    const qualifyingPersons = [{ ...currentCarePerson, qualifiedExpenses: "3000.11" },
      { ...secondCarePerson, qualifiedExpenses: "0.19" }];
    const roster = { qualifyingPersons };
    expect(replayCare({ ...roster, expenses: "3000.30" }).form2441?.qualifyingExpenses.toFixed(2)).toBe("3000.30");
    expect(replayCare({ ...roster, expenses: "3000.31" }, 2025).form2441?.credit.toFixed()).toBe("600");
    expect(replayCare({ ...roster, expenses: "0", priorYearExpenseCredit: "200" }).form2441?.credit.toFixed()).toBe("200");
    expect(() => replayCare({ ...roster, expenses: "3000.31" })).toThrow(/per-person qualified expenses.*net/i);
    expect(() => replayCare({ qualifyingPersons: [{ ...currentCarePerson, qualifiedExpenses: "0" }, secondCarePerson] }))
      .toThrow(/per-person qualified expenses.*net/i);
  });
  it("reconciles the roster to actual net Part III expenses before the credit caps", () => {
    const benefits: DependentCareBenefits = {
      sourceFactsConfirmed: true, exclusionEligibilityConfirmed: true,
      employeeBenefits: [{ sourceId: "w2:0", owner: "primary", benefitsReported: "2000", alreadyIncludedInWages: "0",
        priorYearCarryoverUsed: "0", forfeited: "0", carriedForward: "0" }],
      selfEmployedBenefits: [], deductionAllocations: [], planExclusionLimit: "5000", qualifiedExpensesIncurred: "6000",
      primaryEarnedIncome: "49000", earnedIncomeWorksheetConfirmed: true, qualifyingIndividuals: 2,
      qualifiedExpensesPaidForCredit: "2500", creditExpenseCoordinationConfirmed: true,
    };
    const care = { receivedBenefits: true, excludedDependentCareBenefits: undefined };
    const withAllocation = (qualifiedExpenses: string) => ({ ...care,
      qualifyingPersons: [{ ...currentCarePerson, qualifiedExpenses }, secondCarePerson] });
    expect(replayCare(withAllocation("2500"), 2026, benefits).form2441?.credit.toFixed()).toBe("875");
    expect(replayCare(withAllocation("4000"), 2026, { ...benefits, qualifiedExpensesPaidForCredit: "4000" })
      .form2441?.credit.toFixed()).toBe("1400");
    expect(() => replayCare(withAllocation("4000"), 2026, benefits)).toThrow(/per-person qualified expenses.*net/i);
  });
  it("holds a negative current care person amount even when the 2026 roster total reconciles", () => {
    const expenses = "7000";
    const fullAmount = { ...currentCarePerson, qualifiedExpenses: expenses };
    const offset = { ...secondCarePerson, qualifiedExpenses: "-1000" };
    expect(replayCare({ expenses, qualifyingPersons: [fullAmount, secondCarePerson] }).form2441?.credit.toFixed()).toBe("2100");
    expect(replayCare({ qualifyingPersons: [fullAmount, offset] }, 2025).form2441?.credit.toFixed()).toBe("1200");
    expect(() => replayCare({ qualifyingPersons: [fullAmount, offset] })).toThrow(/per-person qualified expenses.*nonnegative/i);
  });
  it("checks pre-cap care expenses beyond shared Decimal precision", () => {
    const expenses = "12345678901234567890.02";
    const providers = [{ name: "Fictional Child Care", address: "123 Main St", identifierType: "tin",
      taxId: "129998888", householdEmployee: false, amountPaid: expenses }];
    const replay = (cents: string) => replayCare({ expenses, providers, qualifyingPersons: [
      { ...currentCarePerson, qualifiedExpenses: "12345678901234567890" },
      { ...secondCarePerson, qualifiedExpenses: cents },
    ] });
    expect(replay("0.02").form2441?.credit.toFixed()).toBe("2100");
    expect(() => replay("0.01")).toThrow(/per-person qualified expenses.*net/i);
  });
  it("holds an over-age non-incapacitated dependent counted for current care", () => {
    expect(() => calculateFederalTax(currentCareWithDependent("2013-01-01", false))).toThrow(/qualifying care.*birth date/i);
    expect(calculateFederalTax(currentCareWithDependent("2013-02-01", false)).form2441?.credit.toString()).toBe("350");
    expect(calculateFederalTax(currentCareWithDependent("2013-01-01", true)).form2441?.credit.toString()).toBe("350");
    expect(calculateFederalTax(currentCareWithDependent("2013-01-01", false, "0", "200")).form2441?.credit.toString()).toBe("200");

    const differentPerson = currentCareWithDependent("2013-01-01", false);
    differentPerson.taxpayer.dependents = differentPerson.taxpayer.dependents.map(person => ({ ...person, ssn: "999887003" }));
    expect(calculateFederalTax(differentPerson).form2441?.credit.toString()).toBe("350");
  });
});
