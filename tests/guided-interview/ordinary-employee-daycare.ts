import { emptyCreditsData } from "@/lib/guided-interview-flow";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "./ordinary-w2-paper";
import { employeeDaycare } from "../fixtures/ordinary-daycare-employee-benefits";

export function employeeDaycareInterview(year:2025|2026) {
  const base=employeeDaycare(year);
  const state=ordinaryW2Interview(year);
  const {dependentCare,dependentCareBenefits}=base.sources;
  state.segmentation.filingStatus="hoh";
  const person=state.sectionData["personal-info"]!;
  person.dependentCount="1";
  person.employmentValidSsnIssuedByDueDate=true;
  person.childTaxCredit={bonaFidePuertoRicoResident:false,puertoRicoExcludedIncome:"0",form4563ExcludedIncome:"0"};
  person.dependents=[{firstName:"Avery",lastName:"Example",ssn:"345-67-8910",dateOfBirth:"2017-04-07",monthsLivedWithYou:"12",
    relationship:"child",qualifiesForCTC:true,ctcSsnEligible:true,qualifiesForEIC:true,qualifiesForODC:false}];
  Object.assign(state.sectionData["income-w2"]!.entries[0], {wages:"70000",federalWithheld:"4000",socialSecurityWages:"70000",
    socialSecurityWithheld:"4340",medicareWages:"70000",medicareWithheld:"1015",box10DependentCareBenefits:"1200"});
  state.sectionData.credits={...structuredClone(emptyCreditsData),dependentCare:{...dependentCare,qualifyingIndividuals:"1"},
    dependentCareBenefits:{...dependentCareBenefits,qualifyingIndividuals:"1"}};
  const facts={...ordinaryW2PaperFacts(year), household:{sourceReference:"Annual household cost ledger",totalCost:"30000",paidByTaxpayer:"22000",unmarriedAtYearEnd:true,
    child:{sourceReference:"Family records",relationship:"Daughter" as const,sharedUsHomeConfirmed:true,dependencyTestsConfirmed:true,
      noForm8862Required:true,fullTimeStudent:true,permanentlyDisabled:false},daycare:base.workpaper.daycareReceipt}};
  return {state,facts};
}
