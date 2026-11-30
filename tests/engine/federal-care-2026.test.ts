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
import { TaxYearInputSchema } from "@/models/inputs.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";
const make = (care:Record<string,unknown>, taxYear=2026) => TaxYearInputSchema.parse({...simpleW2Fixture,taxpayer:{...simpleW2Fixture.taxpayer,taxYear,filingStatus:"married_filing_jointly",spouse:{firstName:"Synthetic",lastName:"Spouse",ssn:"999-88-7777",dateOfBirth:"1990-01-01"}},w2s:[{...simpleW2Fixture.w2s[0],accountHolder:"primary",wages:"50000"}],dependentCare:{expenses:"6000",qualifyingIndividuals:2,...care}});
const known = {primaryEarnedIncome:"49000",spouseEarnedIncome:"1000",excludedDependentCareBenefits:"0",priorYearExpenseCredit:"0",eligibilityConfirmed:true};

const currentCarePerson = { firstName: "Casey", lastName: "Example", identifierType: "tax_id", taxId: "999887001",
  over12Disabled: false, qualifyingPersonConfirmed: true, qualifiedExpenses: "6000" };
const secondCarePerson = { ...currentCarePerson, firstName: "Jordan", taxId: "999-88-7002", qualifiedExpenses: "0" };

function replayCare(care: Record<string, unknown>, year: 2025 | 2026 = 2026) {
  const input = make({ ...known, spouseEarnedIncome: undefined, sourceFactsConfirmed: true, receivedBenefits: false,
    usesDeemedIncome: false, providers: [{ name: "Fictional Child Care", address: "123 Main St", identifierType: "tin",
      taxId: "129998888", householdEmployee: false, amountPaid: "6000" }], ...care }, year);
  input.taxpayer.filingStatus = "single";
  delete input.taxpayer.spouse;
  return calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))), { asOfDate: `${year}-11-28` });
}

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
