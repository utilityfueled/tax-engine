/** Spec: spec/federal/ordinary-w2-social-security.yaml */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {expect,it} from "vitest";
import {ordinaryW2Interview,ordinaryW2PaperFacts} from "../../guided-interview/ordinary-w2-paper";
import {emptySchedule1AData} from "@/lib/guided-schedule-1-a-facts";
import {confirmGuidedFederalOrdinaryPaperDraft,prepareGuidedFederalSocialSecurityReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {calculateOrdinaryW2WithRetirementBenefits} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {prepareSavedSocialSecurityPacket} from "@/lib/saved-social-security-paper";
import {createWorkspaceRecord} from "@/lib/workspace-storage";
import {parseGuidedFlowState} from "@/lib/guided-interview-flow";
import {printed1040Amount,printedRows} from "../../pdf/printed-page-text";

function benefitReturn(year:2025|2026, senior=true, zeroTaxable=false) {
  const state = ordinaryW2Interview(year);
  const dateOfBirth = senior?"1958-01-15":"1963-01-15";
  state.segmentation.incomeTypes.push("social-security");
  const personal=state.sectionData["personal-info"];
  const source=state.sectionData["income-w2"]?.entries[0];
  assert.ok(personal && source);
  Object.assign(personal,{dateOfBirth,employmentValidSsnIssuedByDueDate:true});
  Object.assign(source,zeroTaxable?{wages:"20000",federalWithheld:"150",socialSecurityWages:"20000",socialSecurityWithheld:"1240",medicareWages:"20000",medicareWithheld:"290"}:
    {wages:"35000",federalWithheld:"2000",socialSecurityWages:"35000",socialSecurityWithheld:"2170",medicareWages:"35000",medicareWithheld:"507.50"});
  if(senior){
    state.segmentation.lifeEvents=["additional-deductions"];
    state.sectionData["additional-deductions"]={schedule1A:{...emptySchedule1AData,sourceTaxYear:String(year),sourceReference:"Annual MAGI worksheet",sourceFactsConfirmed:true,allSourcesIncluded:true,
      excludedPuertoRicoIncome:"0",form4563Exclusion:"0",seniorOwners:["primary"]}};
  }
  const net=zeroTaxable?"10000":"20000";
  state.sectionData["income-social-security"]={netBenefits:"",federalWithheld:"",entries:[{sourceType:"ssa-1099",sourceTaxYear:String(year),accountReference:"SSA retirement annual statement",
    beneficiaryRole:"primary",recipient:"Jordan A Example",beneficiaryTaxIdLast4:"3333",benefitsPaid:net,benefitsRepaid:"0",netBenefits:net,federalWithheld:zeroTaxable?"0":"500",priorYearBenefits:false,sourceFactsConfirmed:true}],
    residentTreatmentConfirmed:true,puertoRicoIncomeExclusion:"0",americanSamoaIncomeExclusion:"0",sourceFactsConfirmed:true};
  const draft={...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,
    socialSecurity:{retirementOnlyConfirmed:true,recipientSsn:"111-22-3333",medicarePremiums:senior?"2100":"0",noOtherItemsConfirmed:true},
    ...(senior?{seniorEvidence:{sourceTaxYear:String(year),dateOfBirth,ssn:"111-22-3333",identityReference:"Original Social Security card and DOB record",noForeignExclusionsConfirmed:true,noOtherItemsExceptSeniorConfirmed:true}}:{})};
  return {state,draft};
}
it("retains original retirement benefit boxes and reconciles the worksheet and senior deductions",async()=>{
  for(const year of [2025,2026] as const){
    for(const zero of [false,true]){
      const {state,draft}=benefitReturn(year,!zero,zero);
      state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
      const restored=parseGuidedFlowState(JSON.stringify(state));
      assert.ok(restored);
      const confirmed=prepareGuidedFederalSocialSecurityReturn(restored);
      assert.ok(confirmed);
      const result=calculateOrdinaryW2WithRetirementBenefits(confirmed.sources,confirmed.workpaper,"2026-12-02");
      expect(result.form1040.lines).toMatchObject({"6a":zero?"10000":"20000","6b":zero?"0":"13850","11b":zero?"20000":"48850","25a":zero?"150":"2000","25b":zero?"0":"500","25d":zero?"150":"2500"});
      if(!zero)expect(result.form1040.lines).toMatchObject({"12e":year===2025?"17750":"18150",[year===2025?"13b":"13a"]:"6000","16":year===2025?"2777":"2719","37":year===2025?"277":"219"});
      const workspace=createWorkspaceRecord("retirement");workspace.returnSummary.targetTaxYear=year;
      const packet=await prepareSavedSocialSecurityPacket({state:restored,workspace,cacheWorkspaceId:null,
        template:await readFile(`forms/blank/${year}/f1040.pdf`),schedule1ATemplate:!zero?await readFile(`forms/blank/${year}/f1040s1a.pdf`):undefined,observedThrough:"2026-12-02"});
      expect(Boolean(packet.schedule1A)).toBe(!zero);
      const [page]=await printedRows(packet.form1040,[1]);
      for(const [x,val] of [[252,zero?"10000":"20000"],[504,zero?"0":"13850"]] as const)
        expect(page.some(i=>i.str.trim()===val && i.transform[4]>=x && i.transform[4]<x+72 && i.transform[5]>=126 && i.transform[5]<138)).toBe(true);
      const [sheet]=await printedRows(packet.benefitsWorksheet,[1]);
      expect(sheet.some(i=>i.str.includes("Keep for your records"))).toBe(true);
      expect(sheet.some(i=>i.str.includes("Stop."))).toBe(zero);
      expect(sheet.some(i=>i.str === "18")).toBe(!zero);
    }
  }
});

it("holds changed or ineligible originals and uses taxable benefits in the senior phaseout", () => {
  const {state,draft}=benefitReturn(2025);
  for(const patch of [{recipientSsn:"111229999"},{medicarePremiums:""},{medicarePremiums:"21000"},{retirementOnlyConfirmed:false},{noOtherItemsConfirmed:false}]){
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,socialSecurity:{...draft.socialSecurity,...patch}})).toThrow();
  }
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  for(const patch of [{recipient:"Different Taxpayer"},{beneficiaryRole:"other"},{sourceTaxYear:"2024"},{priorYearBenefits:true},
    {sourceFactsConfirmed:false},{benefitsPaid:"15000"},{federalWithheld:""},{sourceType:"rrb-1099"},{benefitsRepaid:"21000",netBenefits:"-1000"}]) {
    const changed=structuredClone(state);
    const source=changed.sectionData["income-social-security"]?.entries?.[0];
    assert.ok(source);
    Object.assign(source,patch);
    expect(prepareGuidedFederalSocialSecurityReturn(changed)).toBeNull();
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft(changed,draft)).toThrow();
  }
  const w2=state.sectionData["income-w2"]?.entries[0];
  assert.ok(w2);
  Object.assign(w2,{wages:"70000",socialSecurityWages:"70000",medicareWages:"70000",socialSecurityWithheld:"4340",medicareWithheld:"1015",federalWithheld:"6000"});
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  const confirmed=prepareGuidedFederalSocialSecurityReturn(state);
  assert.ok(confirmed);
  const result=calculateOrdinaryW2WithRetirementBenefits(confirmed.sources,confirmed.workpaper,"2026-12-02");
  expect(result.form1040.lines).toMatchObject({"6b":"17000","11b":"87000","13b":"5280"});
});

it.each([2025,2026] as const)("uses the reported whole-dollar amounts on the saved %s benefits worksheet and return", async (year) => {
  const {state,draft}=benefitReturn(year,false,true);
  const w2=state.sectionData["income-w2"]?.entries[0],ssa=state.sectionData["income-social-security"]?.entries?.[0];
  assert.ok(w2 && ssa);
  Object.assign(w2,{wages:"20000.49",socialSecurityWages:"20000.49",medicareWages:"20000.49",socialSecurityWithheld:"1240.03",medicareWithheld:"290.01"});
  Object.assign(ssa,{benefitsPaid:"10001.49",netBenefits:"10001.49"});
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  const restored=parseGuidedFlowState(JSON.stringify(state));
  assert.ok(restored);
  const input=prepareGuidedFederalSocialSecurityReturn(restored);
  assert.ok(input);
  expect(input.sources.w2.wages).toBe("20000.49");
  expect(input.sources.retirementStatement.netBenefits).toBe("10001.49");
  const result=calculateOrdinaryW2WithRetirementBenefits(input.sources,input.workpaper,"2026-12-02");
  expect(result.worksheet.line1.toFixed()).toBe("10001");
  expect(result.worksheet.line3.toFixed()).toBe("20000");
  expect(result.worksheet.taxableBenefits.toFixed()).toBe("0.25");
  expect(result.form1040.lines).toMatchObject({"1z":"20000","6a":"10001","6b":"0","11b":"20000"});
  expect(result.form1040.authority.annualInstructions).toBe(year===2025?"final":"awaiting-final");

  const workspace=createWorkspaceRecord("retirement");
  workspace.returnSummary.targetTaxYear=year;
  const packet=await prepareSavedSocialSecurityPacket({state:restored,workspace,cacheWorkspaceId:null,
    template:await readFile(`forms/blank/${year}/f1040.pdf`),observedThrough:"2026-12-02"});
  const [front,back]=await printedRows(packet.form1040,[1,2]);
  expect(printed1040Amount(front,"1z")).toBe("20000");
  expect(front.some(item=>item.str.trim()==="10001" && item.transform[4]>=252 && item.transform[4]<324 &&
    item.transform[5]>=126 && item.transform[5]<138)).toBe(true);
  expect(printed1040Amount(front,"6b")).toBe("0");
  expect(printed1040Amount(back,"11b")).toBe("20000");
  const [worksheet]=await printedRows(packet.benefitsWorksheet,[1]);
  for(const [number,amount] of [["1","10001"],["3","20000"],["18","0.25"]]){
    const row=worksheet.find(item=>item.str===number && item.transform[4]===40);
    assert.ok(row);
    expect(worksheet.find(item=>item.transform[4]>500 && item.transform[5]===row.transform[5])?.str).toBe(amount);
  }

  const changed=restored.sectionData["income-social-security"]?.entries?.[0];
  assert.ok(changed);
  Object.assign(changed,{benefitsPaid:"10001.40",netBenefits:"10001.40"});
  expect(prepareGuidedFederalSocialSecurityReturn(restored)).toBeNull();
});

it("checks the optional uploaded SSA statement against the saved return on reopening", async () => {
  const {state,draft}=benefitReturn(2025);
  const workspace=createWorkspaceRecord("retirement");
  workspace.returnSummary.targetTaxYear=2025;
  const { stateOriginalsReviewWorkspace }=await import("../../fixtures/guided-state-originals");
  const sample=stateOriginalsReviewWorkspace().documents[0];
  const doc={...sample,id:"ssa-selected",kind:"ssa-1099" as const,taxYear:2025,matchedFixtureId:undefined};
  workspace.documents=[doc];
  const ssaAttachment={documentId:doc.id,sha256:"a".repeat(64)};
  const facts={...draft,ssaCopyDocumentId:doc.id,ssaAttachment};
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,facts,undefined,workspace);
  const reopened=parseGuidedFlowState(JSON.stringify(state));assert.ok(reopened);
  const held=prepareGuidedFederalSocialSecurityReturn(reopened);
  expect(held?.paper.originalSsa).toEqual(ssaAttachment);
  const args={state:reopened,workspace,cacheWorkspaceId:null,template:new Uint8Array(),observedThrough:"2026-12-03"};
  await expect(prepareSavedSocialSecurityPacket(args)).rejects.toThrow(/restore.*SSA-1099/i);
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,facts,undefined,{...workspace,documents:[doc,{...doc,id:"unrelated"}]})).toThrow(/match.*original/i);
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...facts,ssaCopyDocumentId:"different"},undefined,workspace)).toThrow(/select.*SSA-1099/i);
});
