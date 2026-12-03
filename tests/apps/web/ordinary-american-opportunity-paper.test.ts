// @vitest-environment node
// Spec: spec/federal/ordinary-w2-american-opportunity-paper.yaml
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { expect,it } from "vitest";
import { ordinaryW2Interview,ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { emptyCreditsData,parseGuidedFlowState } from "@/lib/guided-interview-flow";
import {confirmGuidedFederalOrdinaryPaperDraft,prepareGuidedEducationReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {prepareSavedEducationPacket} from "@/lib/saved-llc-paper-packet";
import {createWorkspaceRecord} from "@/lib/workspace-storage";
import {printed1040Amount,printedRows} from "../../pdf/printed-page-text";

import {calculateOrdinaryEducationReturn} from "@/engine/forms/form-1040-ordinary-w2-candidate";

function worker(year:2025|2026, totalSupport="70000") {
  const state=ordinaryW2Interview(year);
  const person=state.sectionData["personal-info"], w2=state.sectionData["income-w2"]?.entries[0]; assert.ok(person && w2);
  person.dateOfBirth=(year-22)+"-05-04";
  Object.assign(w2,{wages:"35000",federalWithheld:"2000",socialSecurityWages:"35000",socialSecurityWithheld:"2170",medicareWages:"35000",medicareWithheld:"507.50"});
  state.sectionData.credits={...emptyCreditsData,education:{
    llcExpenses:"",llcStudents:[],claimedAsDependent:false,canBeClaimedAsDependent:false,nonresidentAlien:false,primaryTinEligible:true,
    primarySsnEligible:true,possessionIncomeExclusion:"0",aocBanInEffect:false,form8862Required:false,aotcClaimantFactsTaxYear:year,
    refundableAocFacts:{fullTimeStudent:true,parentAlive:true,earnedIncome:"35000",totalSupport},aocStudents:[{
      name:"Jordan A Example",studentRole:"primary",studentTaxId:"111-22-3333",studentSsnEligible:true,studentTinEligible:true,
      qualifiedExpenses:"4000",priorYearsClaimed:"1",completedFirstFourYearsBeforeYear:false,enrolledAtLeastHalfTime:true,pursuingDegreeOrCredential:true,
      felonyDrugConviction:false,institutionEligible:true,expensesEligibilityConfirmed:true,form1098TRequirementMet:true,institutionEin:"12-3456789",
      institutions:[{name:"Example College",address:"10 College St, Austin TX 78701",ein:"12-3456789",receivedCurrentYear1098T:true,receivedPriorYear1098TWithBox7:false}]}]}};
  const tuition={kind:"american-opportunity" as const,schoolStatementReference:"My school 1098-T",paymentLedgerReference:"Fall tuition ledger",statementYear:String(year),
    studentLastFour:"3333",statementSchoolEin:"12-3456789",ledgerPayments:"4500",annualPayments:"4500",scholarships:"500",otherAssistance:"0",refunds:"0",
    otherBenefitExpenses:"0",paymentDate:year+"-09-02",termStart:year+"-09-10",priorAotcFourYears:false,halfTimeCredentialProgram:true,recordsConfirmed:true,
    ...(year===2026 && totalSupport==="70000" ? {originalReturn:true,receiveBenefit:true,usCitizen:true}: {})};
  return {state,draft:{...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,tuition}};
}
it.each([2025,2026] as const)("prints the earned refundable and limited nonrefundable AOTC for %i",async year=>{
  const {state,draft}=worker(year);
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  const reopened=parseGuidedFlowState(JSON.stringify(state));assert.ok(reopened);
  const workspace=createWorkspaceRecord("degree-worker");workspace.returnSummary.targetTaxYear=year;
  const [template,schedule3Template,form8863Template]=await Promise.all(["f1040","f1040s3","f8863"].map(f=>readFile("forms/blank/"+year+"/"+f+".pdf")));
  const schedule3ATemplate=year===2026?await readFile("forms/blank/2026/f1040s3a-draft.pdf"):undefined;
  for(const saved of [state,reopened]){
    assert.ok(prepareGuidedEducationReturn(saved));const refundAmount=year===2025?"2425":"2477";
    const result=await prepareSavedEducationPacket({state:saved,workspace,cacheWorkspaceId:null,template,schedule3Template,form8863Template,schedule3ATemplate,observedThrough:"2026-12-03",
      refundElection:{taxYear:year,refundAmount,accountType:"checking",routingNumber:"021000021",accountNumber:"1234500",confirmed:true}});
    const [back]=await printedRows(result.form1040,[2]);
    for(const [line,value] of Object.entries({"20":"1500","33":"3000","35a":refundAmount}))expect(printed1040Amount(back,line)).toBe(value);
    const label29=back.find(item=>item.str==="29" && item.transform[4]>387 && item.transform[4]<410); assert.ok(label29);
    expect(back.filter(item=>item.str==="1000" && item.transform[4]>410 && item.transform[4]<482 && Math.abs(item.transform[5]-label29.transform[5])<4)).toHaveLength(1);
    const [page1,page2]=await printedRows(result.form8863,[1,2]);expect(page1.some(row=>row.str==="1000")).toBe(true);
    expect(page2.some(row=>row.str==="2500")).toBe(true);expect(page2.some(row=>row.str==="Example College")).toBe(true);
    expect(Boolean(result.schedule3A)).toBe(year===2026);
    if (result.schedule3A) {
      const [rows]=await printedRows(result.schedule3A,[1]);
      expect(rows.filter(row=>row.str==="477" && row.transform[4]===506 && row.transform[5]===405)).toHaveLength(1);
    }
  }
});


it.each([2025,2026] as const)("applies the under-24 support restriction one cent above twice actual earned income in %i",async year=>{
  const {state,draft}=worker(year,"70000.01");
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  const inputs=prepareGuidedEducationReturn(state);assert.ok(inputs);
  const result=calculateOrdinaryEducationReturn(inputs.sources,inputs.workpaper,"2026-12-03");
  expect(result.form8863.refundableAocEligible).toBe(false);
  expect(result.form1040.lines).toMatchObject({"20":year===2025?"2075":"2023","29":"0","22":"0","34":"2000"});
  expect(result.schedule3A).toBeUndefined();
  const [template,schedule3Template,form8863Template]=await Promise.all(["f1040","f1040s3","f8863"].map(f=>readFile("forms/blank/"+year+"/"+f+".pdf")));
  const workspace=createWorkspaceRecord("restricted-education");workspace.returnSummary.targetTaxYear=year;
  const packet=await prepareSavedEducationPacket({state,workspace,cacheWorkspaceId:null,template,schedule3Template,form8863Template,observedThrough:"2026-12-03",
    refundElection:{taxYear:year,refundAmount:"2000",accountType:"checking",routingNumber:"021000021",accountNumber:"1234500",confirmed:true}});
  const [back]=await printedRows(packet.form1040,[2]);
  expect(printed1040Amount(back,"20")).toBe(year===2025?"2075":"2023");
  const label29=back.find(row=>row.str==="29" && row.transform[4]>387 && row.transform[4]<410); assert.ok(label29);
  expect(back.filter(row=>row.str.trim() && row.transform[4]>410 && row.transform[4]<482 && Math.abs(row.transform[5]-label29.transform[5])<4)).toEqual([]);
  const [front]=await printedRows(packet.form8863,[1]);
  const line8Bottom=year===2025?408:372;
  const cell=(bottom:number) => front.filter(row=>row.str.trim() && row.transform[4]>=504 && row.transform[4]<576 &&
    row.transform[5]>=bottom && row.transform[5]<bottom+12).map(row=>row.str).join("");
  expect(cell(line8Bottom)).toBe("");
  expect(cell(line8Bottom-24)).toBe("2500");

  // Both 8863 editions put the refundable restriction checkbox at x=464 on page one.
  const web = createRequire(new URL("../../../apps/web/package.json",import.meta.url));
  const {getDocument} = await import(/* @vite-ignore */ pathToFileURL(web.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);
  const task=getDocument({data:Uint8Array.from(packet.form8863),useWorkerFetch:false});
  try {
    const pdf=await task.promise, page=await pdf.getPage(1), viewport=page.getViewport({scale:3});
    const surface=pdf.canvasFactory.create(viewport.width,viewport.height);
    try {
      await page.render({canvas:surface.canvas,viewport}).promise;
      const [x,y]=viewport.convertToViewportPoint(465.5,year===2025?440.5:404.5);
      const pixels:Uint8ClampedArray = surface.context.getImageData(Math.ceil(x),Math.ceil(y),15,15).data;
      expect(pixels.some((v,i)=>i%4===0 && v<100 && pixels[i+1]<100 && pixels[i+2]<100)).toBe(true);
    } finally {pdf.canvasFactory.destroy(surface);}
  } finally {await task.destroy();}
});
it("holds prior disallowance, missing aid, school or enrollment proof and conflicting support",()=>{
  for(const edit of ["ban","prior","school","half","support","aid","annual","earnings","f8862","degree","four","felony","ssn","override"]){
    const {state,draft}=worker(2026);
    const education=state.sectionData.credits?.education;assert.ok(education);
    const student=education.aocStudents[0];
    if(edit==="override") education.refundableAocEligible=false;
    if(edit==="ban") education.aocBanInEffect=true;
    if(edit==="prior") student.priorYearsClaimed="4";
    if(edit==="school") student.institutions![0].ein="44-2222222";
    if(edit==="half") student.enrolledAtLeastHalfTime=false;
    if(edit==="support") education.refundableAocFacts=undefined;
    if(edit==="aid") draft.tuition.scholarships="500.01";
    if(edit==="annual") education.aotcClaimantFactsTaxYear=2025;
    if(edit==="earnings") education.refundableAocFacts!.earnedIncome="35000.01";
    if(edit==="f8862") education.form8862Required=true;
    if(edit==="degree") student.pursuingDegreeOrCredential=false;
    if(edit==="four") student.completedFirstFourYearsBeforeYear=true;
    if(edit==="felony") student.felonyDrugConviction=true;
    if(edit==="ssn") education.primarySsnEligible=false;
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft),edit).toThrow();
  }
});

it("reconciles an older saved refundability answer against the actual support facts",()=>{
  const {state,draft}=worker(2025);
  state.sectionData.credits!.education.refundableAocEligible=true;
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).not.toThrow();
});
