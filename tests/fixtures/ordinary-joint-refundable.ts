import assert from "node:assert/strict";
import { jointWageInterview as jointCase } from "./ordinary-joint-wages";
import { fictionalGuidedEmptyEicHistory } from "./guided-eic-history";
import { currentLocalCivilDate } from "@/utils/civil-date";
export function refundableJointInterview(year:2025|2026,earner:"primary"|"spouse") {
    const {state,draft}=jointCase(year);
    const personal=state.sectionData["personal-info"]; const wages=state.sectionData["income-w2"]; assert.ok(personal && wages);
    wages.entries.splice(earner==="primary"?1:0,1);
    const joint={...draft.jointWages, onlyWagesConfirmed:false, noIncomeSpouse:earner==="primary"?"spouse" as const:"primary" as const,
      child:{sourceReference:"Custody and birth record",relationship:"Daughter" as const, sharedUsHomeConfirmed:true,
        dependencyTestsConfirmed:true,noForm8862Required:true,fullTimeStudent:false,permanentlyDisabled:false},
      refundableChild:{incomeSourceReference:"Wages, bank and family financial records",residenceReference:"School attendance and lease",residenceMonths:"9",
        continuousUsStayFrom:`${year}-01-01`,continuousUsStayThrough:`${year}-09-30`,continuousOnlyUsStayConfirmed:true,unmarriedLivingChildConfirmed:true,
        childTimelySsnConfirmed:true,onlyChildAndSoleClaimantConfirmed:true,noInvestmentIncomeConfirmed:true,noForeignIncomeOrForm2555Confirmed:true,
        ordinaryEligibleWagesOnlyConfirmed:true,onlyWagesAndRefundableFamilyCreditsConfirmed:true,
        ...(year===2026?{originalReturnConfirmed:true,receiveBenefitConfirmed:true,usCitizenConfirmed:true,spouseUsCitizenConfirmed:true}:{})}};
    const family={...draft,...(earner==="spouse"?draft.secondW2:{}),secondW2:undefined,jointWages:joint};
    personal.dependentCount="1"; personal.dependentCountConfirmedForYear=undefined; personal.employmentValidSsnIssuedByDueDate=true;
    personal.childTaxCredit={bonaFidePuertoRicoResident:false,puertoRicoExcludedIncome:"0",form4563ExcludedIncome:"0"};
    personal.dependents=[{firstName:"Avery",lastName:"River",ssn:"345-67-8910",dateOfBirth:"2017-04-07",relationship:"child",monthsLivedWithYou:"9",
      qualifiesForCTC:true,ctcSsnEligible:true,qualifiesForEIC:true,qualifiesForODC:false}];
    personal.eicClaimantEligibility={sourceTaxYear:String(year),sourceReference:"Both parents' employment and residency records",sourceFactsConfirmed:true,
      primaryNonresidentAlienDuringYear:false,primaryQualifyingChildOfAnotherTaxpayer:false,spouseNonresidentAlienDuringYear:false,spouseQualifyingChildOfAnotherTaxpayer:false};
    const history=fictionalGuidedEmptyEicHistory(personal,"mfj",year);const today=currentLocalCivilDate();
    history.reviewedThroughDate=history.preparationAsOfDate=today;personal.eicDisallowanceHistory=history;
  return {state, family, personal, joint, history, today};
}
