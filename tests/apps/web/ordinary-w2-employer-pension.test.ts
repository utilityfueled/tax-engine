/** Spec: spec/federal/ordinary-w2-employer-pension.yaml */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { completeRetirementSource } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";

function pension(year: 2025 | 2026) {
  const state=ordinaryW2Interview(year);
  state.segmentation.incomeTypes=["w2-wages","retirement"];
  state.sectionData["personal-info"]!.dateOfBirth="1963-01-14";
  Object.assign(state.sectionData["income-w2"]!.entries[0],{wages:"35000",federalWithheld:"2200",socialSecurityWages:"35000",socialSecurityWithheld:"2170",medicareWages:"35000",medicareWithheld:"507.50"});
  state.sectionData["income-retirement"]={entries:[{...completeRetirementSource,sourceTaxYear:String(year),payer:"Sample Pension Plan",payerTin:"12-3456789",
    accountReference:"PEN-4490",grossDistribution:"10000",taxableAmount:"10000",federalWithheld:"1000"}]};
  const draft={...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,pension:{recipientName:"Jordan A Example",recipientTinLast4:"3333",
    sourceReference:"Sample Pension Plan statement 4490",firstPaymentDate:year+"-01-31",lastPaymentDate:year+"-10-31",
    ownPeriodicEmployerPensionConfirmed:true,noAfterTaxInvestmentOrRolloverConfirmed:true,otherBoxesAndItemsConfirmed:true,copyBDelivery:"separate-paper" as const}};
  return {state,draft};
}
it("reports a checked fully taxable employer pension once on the filing copy", async()=>{
  for(const year of [2025,2026] as const) {
    const {state,draft}=pension(year);
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const {prepareSavedEmployerPensionPacket}=await import("@/lib/saved-employer-pension-paper");
    const workspace=createWorkspaceRecord("ordinary-pension");workspace.returnSummary.targetTaxYear=year;
    const packet=await prepareSavedEmployerPensionPacket({state:parseGuidedFlowState(JSON.stringify(state))!,workspace,cacheWorkspaceId:null,
      template:await readFile("forms/blank/"+year+"/f1040.pdf"),observedThrough:"2026-12-02"});
    const [front,back]=await printedRows(packet.form1040,[1,2]);
    expect(printed1040Amount(front,"5b")).toBe("10000");
    const leftLabel=front.find(item=>item.str.trim()==="5a" && item.transform[4]>200)!;
    expect(front.filter(item=>item.transform[4]>=252 && item.transform[4]<330 && Math.abs(item.transform[5]-leftLabel.transform[5])<4).map(item=>item.str.trim()).join("")).toBe("");
    for(const [line,value] of [["9","45000"],["11a","45000"]]) expect(printed1040Amount(front,line)).toBe(value);
    for(const [line,value] of [["15",year===2025?"29250":"28900"],["16",year===2025?"3275":"3223"],["25d","3200"],["37",year===2025?"75":"23"]]) expect(printed1040Amount(back,line)).toBe(value);
    expect(packet.pensionCopyBDelivery).toBe("separate-paper");
  }
});

it("shows both withholding sources, their total and the pension attachment after reopening", () => {
  const {state, draft} = pension(2025);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const reopened = parseGuidedFlowState(JSON.stringify(state))!;
  const workspace = createWorkspaceRecord("reopened-pension");
  workspace.returnSummary.targetTaxYear = 2025;
  const html = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state: reopened, workspace}));
  expect(html).toContain("W-2 withholding · line 25a</dt><dd>$2200");
  expect(html).toContain("Pension withholding · line 25b</dt><dd>$1000");
  expect(html).toContain("Total withholding · line 25d</dt><dd>$3200");
  expect(html).toContain("Form 1099-R Copy B");
});

it.each([
  ["0", "not-required", false],
  ["0.20", "separate-paper", true],
] as const)("uses actual withholding of %s to determine the attachment", (withheld, delivery, attach) => {
  const {state, draft} = pension(2025);
  state.sectionData["income-retirement"]!.entries[0].federalWithheld = withheld;
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...draft, pension: {...draft.pension, copyBDelivery: delivery},
  });
  const workspace = createWorkspaceRecord("small-withholding");
  workspace.returnSummary.targetTaxYear = 2025;
  const html = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state, workspace}));
  expect(html).toContain("Pension withholding · line 25b</dt><dd>$0");
  expect(html.includes("Form 1099-R Copy B")).toBe(attach);
});

it("requires matched recipient, dated pension, fully taxable records and the required original", () => {
  for (const changes of [
    { taxableAmount: "9999" }, { taxableAmountNotDetermined: true }, { isIraSepSimple: true },
    { employeeContributions: "1" }, { distributionCode: "1" }, { otherRetirementWorksheetRequired: true },
    { militaryPensionOrSurvivorBenefit: true }, { stateWithheld: "100" },
  ]) {
    const {state,draft} = pension(2025);
    Object.assign(state.sectionData["income-retirement"]!.entries[0],changes);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
  for (const changes of [{ recipientName: "Another recipient" }, { recipientTinLast4: "4444" },
    { firstPaymentDate: "2024-01-31" }, { copyBDelivery:"not-required" }, {copyBDelivery:"local-copy-b"},
    { noAfterTaxInvestmentOrRolloverConfirmed: false }]) {
    const {state,draft} = pension(2025);
    Object.assign(draft.pension,changes);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
  const {state,draft} = pension(2025);
  state.sectionData["income-retirement"]!.entries[0].federalWithheld="0";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,pension:{...draft.pension,copyBDelivery:"not-required"}})).not.toThrow();
});
