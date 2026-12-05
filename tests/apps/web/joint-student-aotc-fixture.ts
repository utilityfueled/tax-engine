import assert from "node:assert/strict";
import { emptyCreditsData } from "@/lib/guided-interview-flow";
import { jointWageInterview } from "../../fixtures/ordinary-joint-wages";

export function couple(year:2025|2026) {
  const {state,draft}=jointWageInterview(year);
  const wages = state.sectionData["income-w2"]?.entries;
  const person = state.sectionData["personal-info"], w2 = wages?.[0];
  assert.ok(wages && person && w2);
  wages.splice(1);
  assert.ok(person.spouse); person.spouse.dateOfBirth=(year-22)+"-05-04";person.spouse.tinIssuedByDueDate=true;
  Object.assign(w2,{wages:"70000",federalWithheld:"4000",socialSecurityWages:"70000",socialSecurityWithheld:"4340",medicareWages:"70000",medicareWithheld:"1015"});
  state.sectionData.credits={...emptyCreditsData,education:{
    llcExpenses:"",llcStudents:[],claimedAsDependent:false,canBeClaimedAsDependent:false,nonresidentAlien:false,primaryTinEligible:true,
    spouseSsnEligible:true,primarySsnEligible:true,possessionIncomeExclusion:"0",aocBanInEffect:false,form8862Required:false,aotcClaimantFactsTaxYear:year,
    aocStudents:[{
      name:"Casey River",studentRole:"spouse",studentTaxId:"234-56-7888",studentSsnEligible:true,studentTinEligible:true,
      qualifiedExpenses:"4000",priorYearsClaimed:"1",completedFirstFourYearsBeforeYear:false,enrolledAtLeastHalfTime:true,pursuingDegreeOrCredential:true,
      felonyDrugConviction:false,institutionEligible:true,expensesEligibilityConfirmed:true,form1098TRequirementMet:true,institutionEin:"12-3456789",
      institutions:[{name:"Example College",address:"10 College St, Austin TX 78701",ein:"12-3456789",receivedCurrentYear1098T:true,receivedPriorYear1098TWithBox7:false}]}]}};
  const tuition={kind:"american-opportunity" as const,schoolStatementReference:"My school 1098-T",paymentLedgerReference:"Fall tuition ledger",statementYear:String(year),
    studentLastFour:"7888",statementSchoolEin:"12-3456789",ledgerPayments:"4500",annualPayments:"4500",scholarships:"500",otherAssistance:"0",refunds:"0",
    otherBenefitExpenses:"0",paymentDate:year+"-09-02",termStart:year+"-09-10",priorAotcFourYears:false,halfTimeCredentialProgram:true,recordsConfirmed:true,
    };
  return {state,draft:{...draft,secondW2:undefined,ordinaryReturnConfirmed:null,tuition,jointWages:{...draft.jointWages,noIncomeSpouse:"spouse" as const,onlyWagesConfirmed:null,onlyWagesAndAotcConfirmed:true}}};
}
export function twoWageCouple(year: 2025 | 2026) {
  const {state, draft} = couple(year);
  const joint = jointWageInterview(year);
  const wages = state.sectionData["income-w2"]?.entries;
  const spouseWages = joint.state.sectionData["income-w2"]?.entries[1];
  assert.ok(wages?.[0] && spouseWages);
  Object.assign(wages[0], {wages:"50000", federalWithheld:"3000", socialSecurityWages:"50000",
    socialSecurityWithheld:"3100", medicareWages:"50000", medicareWithheld:"725"});
  wages.push({...spouseWages, wages:"20000", federalWithheld:"1000", socialSecurityWages:"20000",
    socialSecurityWithheld:"1240", medicareWages:"20000", medicareWithheld:"290"});
  return {state, draft:{...draft, secondW2:joint.draft.secondW2, jointWages:{...draft.jointWages, noIncomeSpouse:undefined}}};
}
