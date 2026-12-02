import assert from "node:assert/strict";
import { emptyCreditsData } from "@/lib/guided-interview-flow";
import { jointWageInterview } from "./ordinary-joint-wages";

export function jointDaycareInterview(year: 2025 | 2026) {
  const {state, draft: wagesDraft} = jointWageInterview(year);
  const personal = state.sectionData["personal-info"];
  const wages = state.sectionData["income-w2"];
  assert.ok(personal && wages);
  personal.dependentCount = "1";
  personal.dependentCountConfirmedForYear = undefined;
  personal.employmentValidSsnIssuedByDueDate = true;
  personal.childTaxCredit = {bonaFidePuertoRicoResident:false, puertoRicoExcludedIncome:"0", form4563ExcludedIncome:"0"};
  personal.dependents = [{firstName:"Avery", lastName:"River", ssn:"345-67-8910", dateOfBirth:"2022-04-07", monthsLivedWithYou:"12",
    relationship:"child", qualifiesForCTC:true, ctcSsnEligible:true, qualifiesForEIC:true, qualifiesForODC:false}];
  const [primary, spouse] = wages.entries;
  Object.assign(primary, {wages:"78000", federalWithheld:"2100", socialSecurityWages:"78000", socialSecurityWithheld:"4836", medicareWages:"78000", medicareWithheld:"1131"});
  Object.assign(spouse, {wages:"2000", federalWithheld:"100", socialSecurityWages:"2000", socialSecurityWithheld:"124", medicareWages:"2000", medicareWithheld:"29"});
  state.sectionData.credits = {...structuredClone(emptyCreditsData), dependentCare:{
    expenses:"3600", qualifyingIndividuals:"1", primaryEarnedIncome:"78000", spouseEarnedIncome:"2000", excludedDependentCareBenefits:"0", priorYearExpenseCredit:"0",
    eligibilityConfirmed:true, sourceFactsConfirmed:true, receivedBenefits:false, usesDeemedIncome:false,
    providers:[{name:"Example Daycare", address:"100 Example St, Harrisburg, PA 17101", taxId:"23-4567890", identifierType:"tin", householdEmployee:false, amountPaid:"3600"}],
    qualifyingPersons:[{firstName:"Avery", lastName:"River", taxId:"345-67-8910", identifierType:"tax_id", over12Disabled:false, qualifyingPersonConfirmed:true, qualifiedExpenses:"3600"}],
  }};
  const draft = {...wagesDraft, jointWages:{...wagesDraft.jointWages, onlyWagesConfirmed:undefined,
    child:{sourceReference:"Family records", relationship:"Daughter" as const, sharedUsHomeConfirmed:true, dependencyTestsConfirmed:true, noForm8862Required:true,
      fullTimeStudent:false, permanentlyDisabled:false},
    daycare:{reference:"Center invoice and settled payment", careFrom:year+"-06-01", careThrough:year+"-08-31", paidOn:year+"-09-01",
      street:"100 Example St", city:"Harrisburg", state:"PA", zip:"17101", taxpayerPaidEligibleExpensesConfirmed:true,
      eligibleCenterAndWorkConfirmed:true, onlyDaycareAndChildCreditConfirmed:true}}};
  return {state, draft};
}
