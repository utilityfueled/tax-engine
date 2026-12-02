// Spec: spec/federal/ordinary-w2-employer-hsa.yaml
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { emptyAdjustmentData, parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedEmployerHsaPacket } from "@/lib/saved-employer-hsa-paper";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { completeHsaSources } from "../../guided-interview/complete-facts";
import { printedRows } from "../../pdf/printed-page-text";
import { ensureWorkspace } from "@/lib/workspace-storage";

it("prepares both annual returns from the reopened employer HSA facts", async () => {
  for (const year of [2025, 2026] as const) {
    const entered = ordinaryW2Interview(year);
    entered.segmentation.lifeEvents = ["hsa-contributions"];
    entered.sectionData["income-w2"]!.entries[0].box12CodeW = "900.35";
    const hsa = {...completeHsaSources, contributionTaxYear:String(year), priorYearSourceTaxYear:String(year-1),
      employerW2Contributions:"900.35", contributionsMade:"0", yearEndFairMarketValue:"5,000.01"};
    entered.sectionData.adjustments = {...emptyAdjustmentData, hsaAccounts:[hsa]};
    const draft = {...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,hsaReturnConfirmed:true};
    entered.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(entered,draft);
    const state = parseGuidedFlowState(JSON.stringify(entered))!;
    const workspace = ensureWorkspace({getItem:()=>null,setItem(){},removeItem(){}} as unknown as Storage,"hsa-"+year);
    workspace.returnSummary.targetTaxYear=year;workspace.documents=[];
    const [template,hsaTemplate] = await Promise.all(["f1040.pdf","f8889.pdf"].map(file=>readFile(`forms/blank/${year}/${file}`)));
    const packet = await prepareSavedEmployerHsaPacket({state,workspace,cacheWorkspaceId:null,template,hsaTemplate,observedThrough:"2026-12-02"});
    expect(packet.lines).toMatchObject({"1a":"35000","11a":"35000","16":year===2025?"2075":"2023","25a":"2000","37":year===2025?"75":"23"});
    const [[blank], [printed]] = await Promise.all([printedRows(hsaTemplate,[1]),printedRows(packet.form8889,[1])]);
    const limit = year === 2025 ? 4300 : 4400;
    for (const [line, amount] of Object.entries({2:0,3:limit,4:0,5:limit,6:limit,7:0,8:limit,9:900,10:0,11:900,12:limit-900,13:0})) {
      const labelColumn = line === "9" || line === "10" ? 390 : 480;
      const labels = blank.filter(item => item.str.trim()===line && item.transform[4] >= labelColumn && item.transform[4] < labelColumn+20);
      expect(labels, "printed 8889 line "+line).toHaveLength(1);
      const sameRow = printed.filter(item => item.transform[4] > labels[0].transform[4]+10 &&
        Math.abs(item.transform[5]-labels[0].transform[5]) < 5 && /^\d+$/.test(item.str.trim()));
      expect(sameRow.map(item=>item.str.trim()), "actual Form 8889 line "+line).toEqual([String(amount)]);
    }
    const identity=state.sectionData["personal-info"]!;
    expect(printed.some(item=>item.str.replaceAll("-","").trim()===identity.ssn.replaceAll("-",""))).toBe(true);
    for (const change of [{annualExcessSourcesConfirmed:null},{hasDistributions:null},{hasDistributions:true},{employerW2Contributions:"900.34"},{contributionsMade:"0.01"},{coverageByMonth:Array(12).fill("none")}]) {
      state.sectionData.adjustments!.hsaAccounts=[{...hsa,...change}];
      await expect(prepareSavedEmployerHsaPacket({state,workspace,cacheWorkspaceId:null,template,hsaTemplate,observedThrough:"2026-12-02"})).rejects.toThrow();
      expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
    }
  }
});
