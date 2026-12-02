import { household } from "./ordinary-head-household-child";

export function employeeDaycare(year: 2025 | 2026) {
  const {sources: family, work} = household(year);
  const w2 = {...family.w2s[0], box10DependentCareBenefits:"1200", socialSecurityWithheld:"4340", medicareWithheld:"1015"};
  const provider = {name:"Example Daycare", address:"100 Example St, Harrisburg, PA 17101", taxId:"23-4567890", identifierType:"tin" as const, householdEmployee:false, amountPaid:"3600"};
  const care = {expenses:"3600", qualifyingIndividuals:1, primaryEarnedIncome:"70000", excludedDependentCareBenefits:"1200",
    eligibilityConfirmed:true,sourceFactsConfirmed:true,receivedBenefits:true,usesDeemedIncome:false,priorYearExpenseCredit:"0",
    providers:[provider],qualifyingPersons:[{firstName:"Avery",lastName:"Example",taxId:"345-67-8910",identifierType:"tax_id" as const,
      over12Disabled:false, qualifyingPersonConfirmed:true,qualifiedExpenses:"2400"}]};
  const benefit = {sourceFactsConfirmed:true,exclusionEligibilityConfirmed:true,usesDeemedIncome:false,providers:[{...provider}],
    employeeBenefits:[{sourceId:"w2:0",owner:"primary" as const,benefitsReported:"1200",alreadyIncludedInWages:"0",priorYearCarryoverUsed:"0",forfeited:"0",carriedForward:"0"}],
    selfEmployedBenefits:[],deductionAllocations:[],planExclusionLimit:year===2025?"5000":"7500",qualifiedExpensesIncurred:"3600",primaryEarnedIncome:"70000",
    earnedIncomeWorksheetConfirmed:true,qualifyingIndividuals:1,qualifiedExpensesPaidForCredit:"2400",creditExpenseCoordinationConfirmed:true};
  const daycareReceipt = {reference:"Center invoice and settled payment", careFrom:year+"-06-01",careThrough:year+"-08-31",paidOn:year+"-09-01",
    street:"100 Example St",city:"Harrisburg",state:"PA",zip:"17101",eligibleCenterAndWorkConfirmed:true,onlyDaycareAndChildCreditConfirmed:true,
    employeePlanReference:"Annual employer FSA and reimbursement statement", reimbursedOn:year+"-09-20",reimbursedAmount:"1200",
    onlyEmployeePlanReimbursementConfirmed:true};
  const sources={...family,w2s:[w2],dependentCare:care,dependentCareBenefits:benefit};
  const {ordinaryWagesAndChildCreditOnly:_ordinary,...originals}=work;
  return {sources,workpaper:{...originals,daycareReceipt,originalW2s:[{...work.originalW2s[0],record:{...w2}}]}};
}
