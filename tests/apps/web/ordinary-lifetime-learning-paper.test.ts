// @vitest-environment node
// Spec: spec/federal/ordinary-w2-lifetime-learning-paper.yaml
import {expect,it} from "vitest";
import {reconcileLlcTuition} from "@/models/ordinary-lifetime-learning";
const documents = {schoolStatementReference:"University 1098-T",paymentLedgerReference:"School account receipt",
  statementYear:"2025",studentLastFour:"6789",statementSchoolEin:"12-3456789",ledgerPayments:"2500",annualPayments:"2500",scholarships:"500",otherAssistance:"0",refunds:"0",otherBenefitExpenses:"0",
  paymentDate:"2025-09-02",termStart:"2025-09-10",priorAotcFourYears:false,halfTimeCredentialProgram:false,recordsConfirmed:true};
it("reconciles dates and source cents before allowing the education credit",()=>{
  expect(reconcileLlcTuition(documents,2025,"2000").qualifiedExpenses).toBe("2000");
  expect(()=>reconcileLlcTuition({...documents,scholarships:"500.01"},2025,"2000")).toThrow();
  expect(()=>reconcileLlcTuition({...documents,paymentDate:"2026-01-01"},2025,"2000")).toThrow();
  expect(()=>reconcileLlcTuition({...documents,termStart:"2026-04-01"},2025,"2000")).toThrow();
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalOrdinaryPaperReturn, prepareGuidedLlcReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState, emptyCreditsData } from "@/lib/guided-interview-flow";
import { prepareSavedLlcPacket } from "@/lib/saved-llc-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { calculateOrdinaryLlcReturn } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printedRows, printed1040Amount } from "../../pdf/printed-page-text";

function worker(year:2025|2026) {
  const state = ordinaryW2Interview(year);
  Object.assign(state.sectionData["income-w2"]!.entries[0], {wages:"35000",federalWithheld:"2000",socialSecurityWages:"35000",
    socialSecurityWithheld:"2170",medicareWages:"35000",medicareWithheld:"507.50"});
  state.factsVersion = 3;
  state.sectionData.credits = { ...emptyCreditsData, education: {
    aocStudents:[],llcExpenses:"2000",primaryTinEligible:true,primarySsnEligible:true,nonresidentAlien:false,claimedAsDependent:false,
    canBeClaimedAsDependent:false,possessionIncomeExclusion:"0",llcStudents:[{name:"Jordan A Example",qualifiedExpenses:"2000",
      studentTaxId:"111-22-3333",studentRole:"primary",institutionEligible:true,expensesEligibilityConfirmed:true,
      form1098TRequirementMet:true,studentSsnEligible:true,studentTinEligible:true,courseEligibilityConfirmed:true,
      institutions:[{name:"Example College",address:"10 College St, Austin TX 78701",ein:"12-3456789",
        receivedCurrentYear1098T:true,receivedPriorYear1098TWithBox7:false}]}],
  }};
  const tuition = {...documents,statementYear:String(year),studentLastFour:"3333",paymentDate:year+"-09-02",termStart:year+"-09-10"};
  return {state,draft:{...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,tuition}};
}

it.each([2025,2026] as const)("reopens a single worker's tuition, school, credit limit and identified forms for %i",async year=>{
  const {state,draft}=worker(year);
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  const reopened=parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const workspace=createWorkspaceRecord("education-paper"); workspace.returnSummary.targetTaxYear=year;
  const [template,schedule3Template,form8863Template]=await Promise.all(["f1040","f1040s3","f8863"].map(f=>readFile("forms/blank/"+year+"/"+f+".pdf")));
  const refundAmount=year===2025 ? "325" : "377";
  for (const saved of [state,reopened]) {
    expect(prepareGuidedFederalOrdinaryPaperReturn(saved)).toBeNull();
    const confirmed=prepareGuidedLlcReturn(saved); assert.ok(confirmed);
    const packet=await prepareSavedLlcPacket({state:saved,workspace,cacheWorkspaceId:null,observedThrough:"2026-12-03",template,
      schedule3Template,form8863Template,refundElection:{taxYear:year,refundAmount,accountType:"checking",routingNumber:"021000021",accountNumber:"1234500",confirmed:true}});
    const [front,back]=await printedRows(packet.form1040,[1,2]);
    for (const [line,expected] of Object.entries({"16":year===2025?"2075":"2023","20":"400","21":"400","22":year===2025?"1675":"1623",
      "33":"2000","34":refundAmount,"35a":refundAmount})) expect(printed1040Amount(back,line)).toBe(expected);
    expect(front.some(row=>row.str==="35000")).toBe(true);
    const [schedule]=await printedRows(packet.schedule3,[1]);
    expect(schedule.filter(row=>row.str==="400")).toHaveLength(2);
    const [part2,part3]=await printedRows(packet.form8863,[1,2]);
    expect(part2.filter(row=>row.str==="400")).toHaveLength(3);
    for (const value of ["Example College","10 College St, Austin TX 78701","Jordan A Example","2000"]) {
      expect(part3.some(row=>row.str===value)).toBe(true);
    }
    const [worksheet]=await printedRows(packet.creditLimitWorksheet,[1]);
    expect(worksheet.some(row=>row.str==="400")).toBe(true);
  }
  reopened.sectionData.credits!.education.llcStudents![0].institutions![0].name="Different School";
  expect(prepareGuidedLlcReturn(reopened)).toBeNull();
});

it("holds mismatched school records, stale years, a second credit and half-time AOTC questions",()=>{
  const {state,draft}=worker(2026);
  for (const change of [{studentLastFour:"3334"},{statementSchoolEin:"12-3456780"},{statementYear:"2025"},{ledgerPayments:"2500.01"},
    {halfTimeCredentialProgram:true},{recordsConfirmed:false}]) {
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,tuition:{...draft.tuition,...change}})).toThrow();
  }
  state.sectionData.credits!.education.aocStudents=[{name:"Another Student",qualifiedExpenses:"100",priorYearsClaimed:"0"}];
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
});

it("uses the filing year's remaining tax and phaseout on Form 8863",()=>{
  for(const [wages,expected] of [["20000","428"],["85000","200"]]) {
    const {state,draft}=worker(2025);
    const w2=state.sectionData["income-w2"]!.entries[0];
    Object.assign(w2,{wages,socialSecurityWages:wages,medicareWages:wages,socialSecurityWithheld:wages==="20000"?"1240":"5270",
      medicareWithheld:wages==="20000"?"290":"1232.50", federalWithheld:wages==="20000"?"200":"13000"});
    if (wages === "20000") {
      state.sectionData.credits!.education.llcExpenses="10000";
      state.sectionData.credits!.education.llcStudents![0].qualifiedExpenses="10000";
      Object.assign(draft.tuition,{annualPayments:"10500",ledgerPayments:"10500"});
    }
    state.sectionData["personal-info"]!.dateOfBirth="2003-05-12";
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const confirmed=prepareGuidedLlcReturn(state); assert.ok(confirmed);
    const {form8863}=calculateOrdinaryLlcReturn(confirmed.sources,confirmed.workpaper,"2026-12-03");
    expect(form8863.totalNonrefundable.toFixed()).toBe(expected);
  }
});

it.each([["2500.52","2000.49","2000"],["2500.53","2000.50","2001"]])(
  "keeps the tuition ledger at cents and prints the whole-dollar net and four-decimal phaseout on Form 8863 (%s)", async (payment,net,reported) => {
    const year=2025;
    const {state,draft}=worker(year);
    Object.assign(state.sectionData["income-w2"]!.entries[0],{wages:"85341",federalWithheld:"11000",
      socialSecurityWages:"85341",socialSecurityWithheld:"5291.14",medicareWages:"85341",medicareWithheld:"1237.44"});
    state.sectionData.credits!.education.llcExpenses=net;
    state.sectionData.credits!.education.llcStudents![0].qualifiedExpenses=net;
    Object.assign(draft.tuition,{annualPayments:payment,ledgerPayments:payment,scholarships:"500.03"});
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const reopened=parseGuidedFlowState(JSON.stringify(state)); assert.ok(reopened);
    const confirmed=prepareGuidedLlcReturn(reopened); assert.ok(confirmed);
    expect(confirmed.sources.tuition).toMatchObject({qualifiedExpenses:net, records:{annualPayments:payment,ledgerPayments:payment,scholarships:"500.03"}});
    const workspace=createWorkspaceRecord("tuition-cents");workspace.returnSummary.targetTaxYear=year;
    const [template,schedule3Template,form8863Template]=await Promise.all(["f1040","f1040s3","f8863"].map(f=>readFile("forms/blank/"+year+"/"+f+".pdf")));
    const result=calculateOrdinaryLlcReturn(confirmed.sources,confirmed.workpaper,"2026-12-03");
    const refund=result.form1040.lines["34"];
    const packet=await prepareSavedLlcPacket({state:reopened,workspace,cacheWorkspaceId:null,observedThrough:"2026-12-03",template,schedule3Template,form8863Template,
      refundElection:refund?{taxYear:year,refundAmount:refund,accountType:"checking",routingNumber:"021000021",accountNumber:"1234500",confirmed:true}:undefined});
    const [part2,part3]=await printedRows(packet.form8863,[1,2]);
    expect(part3.filter(item=>item.str===reported)).toHaveLength(1);
    expect(part2.filter(item=>item.str===reported)).toHaveLength(2);
    expect(part2.some(item=>item.str==="4659" && item.transform[4]>=540)).toBe(true);
    expect(part2.filter(item=>item.str==="186")).toHaveLength(2);
    expect([...part2,...part3].some(item=>item.str===net)).toBe(false);
  });
