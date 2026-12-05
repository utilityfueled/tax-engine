// @vitest-environment node
// Spec: spec/federal/ordinary-joint-student-aotc.yaml
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {expect,it} from "vitest";
import {calculateOrdinaryEducationReturn} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {OrdinaryW2FilingSummary} from "@/components/ordinary-w2-filing-summary";
import {jointWageInterview} from "../../fixtures/ordinary-joint-wages";
import {emptyCreditsData,parseGuidedFlowState} from "@/lib/guided-interview-flow";
import {calculateGuidedJointReturn,confirmJointWagePaperDraft,prepareGuidedJointWageReturn} from "@/lib/guided-joint-wage-paper";
import {prepareSavedJointWagePacket} from "@/lib/saved-joint-wage-paper";
import {createWorkspaceRecord} from "@/lib/workspace-storage";
import {printed1040Amount,printedRows} from "../../pdf/printed-page-text";

function couple(year:2025|2026) {
  const {state,draft}=jointWageInterview(year);
  state.sectionData["income-w2"]!.entries.splice(1);
  const person=state.sectionData["personal-info"], w2=state.sectionData["income-w2"]?.entries[0]; assert.ok(person && w2);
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
it.each([2025,2026] as const)("matches the joint filers and the actual student spouse on the filing copies for %i",async year=>{
  const {state,draft}=couple(year);state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,draft);
  const saved=parseGuidedFlowState(JSON.stringify(state));assert.ok(saved);
  const workspace=createWorkspaceRecord("joint-student");workspace.returnSummary.targetTaxYear=year;
  const [template,schedule3Template,form8863Template]=await Promise.all(["f1040","f1040s3","f8863"].map(id=>readFile("forms/blank/"+year+"/"+id+".pdf")));
  const refundAmount=year===2025?"2354":"2457";
  for(const current of [state,saved]) {
    assert.ok(prepareGuidedJointWageReturn(current));
    const result=await prepareSavedJointWagePacket({state:current,workspace,cacheWorkspaceId:null,template,schedule3Template,form8863Template,
      schedule3ATemplate:year===2026?await readFile("forms/blank/2026/f1040s3a-draft.pdf"):undefined,observedThrough:"2026-12-03",
      refundElection:{taxYear:year,refundAmount,accountType:"checking",routingNumber:"021000021",accountNumber:"1234500",confirmed:true}});
    assert.ok("form8863" in result && result.form8863);
    const [front,back]=await printedRows(result.form1040,[1,2]);expect(printed1040Amount(front,"1a")).toBe("70000");
    expect(printed1040Amount(back,"20")).toBe("1500");expect(printed1040Amount(back,"35a")).toBe(refundAmount);
    const [part1,part3]=await printedRows(result.form8863,[1,2]);
    expect(part1.some(r=>r.str==="180000")).toBe(true);expect(part1.some(r=>r.str==="1000")).toBe(true);
    expect(part3.some(r=>r.str==="Casey J River")).toBe(true);
    expect(part3.some(r=>r.str==="Jordan A Example & Casey J River")).toBe(true);
    expect(part3.some(r=>r.str==="7888")).toBe(true);
  }
});

it("uses either spouse's verified 2026 SSN and holds a household with neither",()=>{
  const {state,draft}=couple(2026);
  const person=state.sectionData["personal-info"], education=state.sectionData.credits?.education;
  assert.ok(person?.spouse && education);
  Object.assign(person.spouse,{employmentValidSsnIssuedByDueDate:false,tinIssuedByDueDate:true});
  education.spouseSsnEligible=false;education.aocStudents[0].studentSsnEligible=false;
  expect(()=>confirmJointWagePaperDraft(state,draft)).not.toThrow();
  person.employmentValidSsnIssuedByDueDate=false;education.primarySsnEligible=false;
  expect(()=>confirmJointWagePaperDraft(state,draft)).toThrow();
});

it("requires the named student's original, the wage owner and an agreed joint return",()=>{
  for(const field of ["name","lastFour","school","noIncome","agree","spousePin","mixedCredit","qualifiedChild","tuitionPaid"]){
    const {state,draft}=couple(2025);
    const student=state.sectionData.credits?.education.aocStudents[0];assert.ok(student);
    if(field==="name")student.name="Different Student";
    if(field==="lastFour")draft.tuition.studentLastFour="3333";
    if(field==="school")draft.tuition.statementSchoolEin="00-7777999";
    if(field==="noIncome")Object.assign(draft.jointWages,{noIncomeSpouse:"primary"});
    if(field==="agree")draft.jointWages.bothAgreeToFile=false;
    if(field==="spousePin")draft.jointWages.spouseIpPin=true;
    if(field==="mixedCredit")Object.assign(draft.jointWages,{onlyWagesConfirmed:true});
    if(field==="qualifiedChild")Object.assign(draft.tuition,{noEicQualifyingChild:true});
    if(field==="tuitionPaid")draft.tuition.ledgerPayments="4500.01";
    expect(()=>confirmJointWagePaperDraft(state,draft),field).toThrow();
  }
});

it("uses the actual joint benefit election when the refundable amount exceeds tax",()=>{
  const {state,draft}=couple(2026);
  const wage=state.sectionData["income-w2"]?.entries[0];assert.ok(wage);
  Object.assign(wage,{wages:"35000",federalWithheld:"2000",socialSecurityWages:"35000",socialSecurityWithheld:"2170",medicareWages:"35000",medicareWithheld:"507.50"});
  expect(()=>confirmJointWagePaperDraft(state,draft)).toThrow(/public benefit|election|citizenship/i);
  Object.assign(draft.tuition,{originalReturn:true,receiveBenefit:true,usCitizen:false,spouseUsCitizen:true});
  state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,draft);
  const packet=prepareGuidedJointWageReturn(state);assert.ok(packet);
  const result=calculateOrdinaryEducationReturn(packet.sources,packet.workpaper,"2026-12-03");
  expect(result.form1040.lines).toMatchObject({"22":"0","29":"1000","32b":"0","34":"3000"});
  expect(result.schedule3A?.lines.find(row=>row.line==="6")?.value.toFixed()).toBe("1000");
});

it("matches wages paid to the spouse and tuition paid for the primary filer",()=>{
  const {state,draft}=couple(2026);
  const wage=state.sectionData["income-w2"]?.entries[0], student=state.sectionData.credits?.education.aocStudents[0];
  assert.ok(wage && student);
  wage.accountHolder="spouse";
  Object.assign(draft,{employeeFirstName:"Casey",employeeMiddleInitial:"J",employeeLastName:"River",employeeSsn:"234-56-7888"});
  Object.assign(draft.jointWages,{noIncomeSpouse:"primary"});
  Object.assign(student,{studentRole:"primary",name:"Jordan A Example",studentTaxId:"111-22-3333"});
  draft.tuition.studentLastFour="3333";
  state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,draft);
  const packet=prepareGuidedJointWageReturn(state);assert.ok(packet);
  const result=calculateOrdinaryEducationReturn(packet.sources,packet.workpaper,"2026-12-03");
  expect(result.tuition.name).toBe("Jordan A Example");
  expect(result.form1040.lines).toMatchObject({"1a":"70000","29":"1000","34":"2457"});
});

function twoWageCouple(year: 2025 | 2026) {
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

it("reopens a 2026 estimate for two wage earners and one spouse student", () => {
  const {state, draft} = twoWageCouple(2026);
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft, undefined, "estimate");
  const saved = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(saved);
  const packet = prepareGuidedJointWageReturn(saved);
  assert.ok(packet);
  expect(packet.paper.originalW2s.map(wage => wage.employeeFirstName)).toEqual(["Jordan", "Casey"]);
  const result = calculateGuidedJointReturn(packet.sources, packet.workpaper, "2026-12-03", "estimate");
  expect(result.lines).toMatchObject({
    "1a":"70000", "15":"37800", "16":"4043", "20":"1500", "24a":"2543",
    "25a":"4000", "29":"1000", "33":"5000", "34":"2457",
  });
  const workspace = createWorkspaceRecord("joint-education-estimate");
  workspace.returnSummary.targetTaxYear = 2026;
  const estimate = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state:saved, workspace}));
  expect(estimate).toMatch(/Income tax(?:<!-- -->)? · line 16/u);
  expect(estimate).toContain("Total tax · line 24a");
  expect(estimate).toContain("$2543");
  expect(estimate).toContain("Refundable American Opportunity Credit");
  expect(estimate).toContain("does not provide a filing copy");
  const education = saved.sectionData.credits?.education;
  assert.ok(education);
  education.aocStudents[0].qualifiedExpenses = "3900";
  expect(prepareGuidedJointWageReturn(saved)).toBeNull();
});

it("holds a two-wage education estimate when original sources or scope conflict", () => {
  for (const problem of ["missing", "wage owner", "original identity", "school statement", "ledger", "prior no income"] as const) {
    const {state, draft} = twoWageCouple(2026);
    const secondWage = state.sectionData["income-w2"]?.entries[1];
    assert.ok(secondWage);
    if (problem === "missing") draft.secondW2.copyBConfirmed = false;
    if (problem === "wage owner") secondWage.accountHolder = "primary";
    if (problem === "original identity") draft.secondW2.employeeSsn = draft.employeeSsn;
    if (problem === "school statement") draft.tuition.schoolStatementReference = draft.secondW2.sourceReference;
    if (problem === "ledger") draft.tuition.paymentLedgerReference = draft.secondW2.sourceReference;
    if (problem === "prior no income") Object.assign(draft.jointWages, {noIncomeSpouse:"spouse"});
    expect(() => confirmJointWagePaperDraft(state, draft, undefined, "estimate"), problem).toThrow();
  }
  const current = twoWageCouple(2026);
  expect(() => confirmJointWagePaperDraft(current.state, current.draft)).toThrow();
  const historical = twoWageCouple(2025);
  expect(() => confirmJointWagePaperDraft(historical.state, historical.draft, undefined, "estimate")).toThrow();
});
