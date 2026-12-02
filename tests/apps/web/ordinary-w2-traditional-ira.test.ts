/** Spec: spec/federal/ordinary-w2-traditional-ira.yaml */
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { completeRetirementSource } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";

function ira(year: 2025 | 2026) {
  const state=ordinaryW2Interview(year);
  state.segmentation.incomeTypes=["w2-wages","retirement"];
  state.sectionData["personal-info"]!.dateOfBirth="1963-01-14";
  Object.assign(state.sectionData["income-w2"]!.entries[0],{wages:"35000",federalWithheld:"2200",socialSecurityWages:"35000",socialSecurityWithheld:"2170",medicareWages:"35000",medicareWithheld:"507.50"});
  state.sectionData["income-retirement"]={entries:[{...completeRetirementSource,sourceTaxYear:String(year),payer:"Sample Pension Plan",payerTin:"12-3456789",
    accountReference:"PEN-4490",isIraSepSimple:true,iraBasisConfirmedZero:true,taxableAmountNotDetermined:true,grossDistribution:"10000",taxableAmount:"10000",federalWithheld:"1000"}]};
  const draft={...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,pension:{recipientName:"Jordan A Example",recipientTinLast4:"3333",
    sourceReference:"Sample Pension Plan statement 4490",distributionDate:year+"-10-31",
    ownTraditionalIraConfirmed:true,zeroBasisAndNoOtherTransactionsConfirmed:true,otherBoxesAndItemsConfirmed:true,copyBDelivery:"separate-paper" as const}};
  return {state,draft};
}
it("places a single fully taxable traditional IRA on its actual 1040 row", async()=>{
  for(const year of [2025,2026] as const) {
    const {state,draft}=ira(year);
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const {prepareSavedEmployerPensionPacket}=await import("@/lib/saved-employer-pension-paper");
    const workspace=createWorkspaceRecord("ordinary-pension");workspace.returnSummary.targetTaxYear=year;
    const packet=await prepareSavedEmployerPensionPacket({state:parseGuidedFlowState(JSON.stringify(state))!,workspace,cacheWorkspaceId:null,
      template:await readFile("forms/blank/"+year+"/f1040.pdf"),observedThrough:"2026-12-02"});
    const [front,back]=await printedRows(packet.form1040,[1,2]);
    expect(printed1040Amount(front,"4b")).toBe("10000");
    const leftLabel=front.find(item=>item.str.trim()==="4a" && item.transform[4]>200)!;
    expect(front.filter(item=>item.transform[4]>=252 && item.transform[4]<330 && Math.abs(item.transform[5]-leftLabel.transform[5])<4).map(item=>item.str.trim()).join("")).toBe("");
    for(const [line,value] of [["9","45000"],["11a","45000"]]) expect(printed1040Amount(front,line)).toBe(value);
    for(const [line,value] of [["15",year===2025?"29250":"28900"],["16",year===2025?"3275":"3223"],["25d","3200"],["37",year===2025?"75":"23"]]) expect(printed1040Amount(back,line)).toBe(value);
    expect(printed1040Amount(front,"5b")).toBe("");
    expect(packet.pensionCopyBDelivery).toBe("separate-paper");
  }
});


it("holds unresolved IRA basis and distribution classifications", () => {
  for (const changes of [{iraBasisConfirmedZero:false},{iraBasisConfirmedZero:null},{isIraSepSimple:false},
      {taxableAmount:"9999"},{distributionCode:"4"},{directRolloverConfirmed:true},{taxableAmountNotDetermined:false}]) {
    const {state,draft}=ira(2025);
    Object.assign(state.sectionData["income-retirement"]!.entries[0],changes);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
  for (const changes of [{ownTraditionalIraConfirmed:false},{zeroBasisAndNoOtherTransactionsConfirmed:false},
      {distributionDate:"2024-12-31"},{copyBDelivery:"not-required"}]) {
    const {state,draft}=ira(2025);
    Object.assign(draft.pension,changes);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
  const {state,draft}=ira(2025);
  state.sectionData["personal-info"]!.dateOfBirth="1966-05-01";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  state.sectionData["personal-info"]!.dateOfBirth="1966-04-30";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).not.toThrow();
});
