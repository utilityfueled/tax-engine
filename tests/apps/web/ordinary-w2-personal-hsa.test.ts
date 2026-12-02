// Spec: spec/federal/ordinary-w2-employer-hsa.yaml
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedEmployerHsaReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { emptyAdjustmentData, parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { ensureWorkspace } from "@/lib/workspace-storage";
import { prepareSavedEmployerHsaPacket } from "@/lib/saved-employer-hsa-paper";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { completeHsaSources } from "../../guided-interview/complete-facts";
import { printedRows } from "../../pdf/printed-page-text";

it("transfers the verified personal deposit only and retains both HSA contribution sources", async () => {
  for (const year of [2025, 2026] as const) {
    const entered = ordinaryW2Interview(year);
    entered.segmentation.lifeEvents = ["hsa-contributions"];
    const w2 = entered.sectionData["income-w2"]!.entries[0];
    w2.box12CodeW = "900.35";
    const account = {...completeHsaSources, contributionTaxYear: String(year), priorYearSourceTaxYear: String(year-1),
      employerW2Contributions: "900.35", contributionsMade: "1,000.25"};
    entered.sectionData.adjustments = {...emptyAdjustmentData, hsaAccounts: [account]};
    const receipt = {reference:"Trustee receipt AC1", ssn:entered.sectionData["personal-info"]!.ssn, year:String(year),
      date:year+"-11-15", amount:"1000.25", afterTaxCashConfirmed:true as const};
    const draft = {...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,hsaReturnConfirmed:true,personalHsaDeposit:receipt};
    const confirm = () => confirmGuidedFederalOrdinaryPaperDraft(entered,draft);
    entered.federalOrdinaryPaperDraft = confirm();
    const state = parseGuidedFlowState(JSON.stringify(entered))!;
    const workspace = ensureWorkspace({getItem:()=>null,setItem(){},removeItem(){}} as unknown as Storage,"personal-hsa-"+year);
    workspace.returnSummary.targetTaxYear=year;workspace.documents=[];
    const [template,hsaTemplate,schedule1Template] = await Promise.all(["f1040","f8889","f1040s1"].map(form=>readFile(`forms/blank/${year}/${form}.pdf`)));
    const refundElection={taxYear:year,refundAmount:year===2025?"45":"97",routingNumber:"021000021",accountNumber:"123456",accountType:"checking" as const,confirmed:true as const};
    const input = {state,workspace,cacheWorkspaceId:null,template,hsaTemplate,schedule1Template,observedThrough:"2026-12-02",refundElection};
    const packet = await prepareSavedEmployerHsaPacket(input);
    expect(packet.lines).toMatchObject({"1a":"35000","10":"1000","11a":"34000","16":year===2025?"1955":"1903","25a":"2000","35a":year===2025?"45":"97"});
    const [[page],[blank]] = await Promise.all([printedRows(packet.schedule1!,[2]),printedRows(schedule1Template,[2])]);
    for (const line of ["13","26"]) {
      const label=blank.find(item=>item.str.trim()===line && item.transform[4]>460)!;
      expect(page.some(item=>item.str.trim()==="1000" && item.transform[4]>label.transform[4]+10 && Math.abs(item.transform[5]-label.transform[5])<5)).toBe(true);
    }
    expect(prepareGuidedEmployerHsaReturn(state)).toBeTruthy();
    for (const patch of [{amount:"1000.26"},{year:String(year-1)},{ssn:"123456789"},{reference:""},
      {date:year+"-02-30"},{date:(year+1)+"-04-16"},{afterTaxCashConfirmed:false}]) {
      expect(()=>confirmGuidedFederalOrdinaryPaperDraft(entered,{...draft,personalHsaDeposit:{...receipt,...patch}})).toThrow();
    }
    if (year === 2025) {
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(entered,{...draft,personalHsaDeposit:{...receipt,date:"2026-04-15"}})).not.toThrow();
    }
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(entered,{...draft,personalHsaDeposit:{...receipt,date:(year-1)+"-12-31"}})).toThrow();
    w2.box12CodeW="0";account.employerW2Contributions="0";
    expect(confirm).not.toThrow();
    w2.box12CodeW="900.35";account.employerW2Contributions="900.35";
    const excess=year===2025?"3399.66":"3499.66";
    account.contributionsMade=excess;
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft(entered,{...draft,personalHsaDeposit:{...receipt,amount:excess}})).toThrow();
  }
});
