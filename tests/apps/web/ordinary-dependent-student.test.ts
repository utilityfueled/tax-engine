/** Spec: spec/federal/ordinary-w2-dependent-student.yaml. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import { d } from "@/utils/decimal";
import { readFile } from "node:fs/promises";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { prepareSavedOrdinaryW2PaperSpecimen } from "@/lib/saved-ordinary-w2-paper-packet";
import { printedRows } from "../../pdf/printed-page-text";
import assert from "node:assert/strict";
import { afterEach, expect, it, vi } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, guidedFlowForReviewPdfRequest, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { calculateOrdinaryW2Form1040 } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

function student(year: 2025 | 2026, wages = "4000") {
  const state = ordinaryW2Interview(year);
  const personal = state.sectionData["personal-info"]!;
  personal.dateOfBirth = "2005-08-20";
  personal.standardDeductionFacts = { ...personal.standardDeductionFacts, primaryCanBeClaimedAsDependent: true, dependentEarnedIncome: wages };
  const entry = state.sectionData["income-w2"]!.entries[0];
  Object.assign(entry, { wages, federalWithheld: "300", socialSecurityWages: wages, socialSecurityWithheld: d(wages).mul("0.062").toFixed(2), medicareWages: wages, medicareWithheld: d(wages).mul("0.0145").toFixed(2) });
  const dependentStudent = { sourceTaxYear:String(year), parentClaimedStudentConfirmed:year===2025,
    ...(year===2025 ? {parentClaimReference:"Parent's filed tax return", studentSsn:"111-22-3333", studentDateOfBirth:personal.dateOfBirth}
      : {noQualifiedEducationExpensesConfirmed:true}), qualifyingChildConfirmed:true, fullTimeFiveMonthsConfirmed:true, noOtherIncomeOrEducationCreditConfirmed:true };
  return { state, entry, personal, draft: { ...ordinaryW2PaperFacts(year), dependentStudent } };
}
afterEach(() => vi.useRealTimers());

it("reopens the claimed student wage return and reconciles original earnings", () => {
  for (const year of [2025,2026] as const) {
    const asOf = "2026-12-02";
    vi.useFakeTimers({toFake:["Date"]}); vi.setSystemTime(new Date(asOf+"T12:00:00Z"));
    for (const [wages,expected] of [["4000","4450"],["800","1350"],["900","1350"],["900.50","1351"],["20000",year===2025?"15750":"16100"]]) {
      const {state,draft} = student(year,wages);
      state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
      const restored=parseGuidedFlowState(JSON.stringify(state));assert.ok(restored);
      expect(guidedFlowForReviewPdfRequest(restored)).not.toHaveProperty("federalOrdinaryPaperDraft");
      const ws = createWorkspaceRecord("dependent-review");
      ws.returnSummary.targetTaxYear = year;
      const review = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, { state: restored, workspace: ws }));
      expect(review.match(/line 12e<\/dt>/g)).toHaveLength(1);
      expect(review).toContain(`<dt>Dependent standard deduction · line 12e</dt><dd>$${expected}</dd>`);
      if (wages === "4000") expect(review).toContain("<dt>Taxable income · line 15</dt><dd>$0</dd>");
      const prepared=prepareGuidedFederalOrdinaryPaperReturn(restored);assert.ok(prepared);
      const result=calculateOrdinaryW2Form1040(prepared.sources,prepared.workpaper,asOf);
      expect(result.lines["12e"]).toBe(expected);
      if(wages==="4000") expect(result.lines).toMatchObject({"1a":"4000","15":"0","16":"0","27a":"0","25a":"300","34":"300"});
    }
    const {state,personal,draft}=student(year);
    for(const patch of [{studentSsn:"333224444"},{studentDateOfBirth:"2004-06-06"},{parentClaimedStudentConfirmed:false,noQualifiedEducationExpensesConfirmed:false},{noOtherIncomeOrEducationCreditConfirmed:false}]) {
      expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,dependentStudent:{...draft.dependentStudent,...patch}})).toThrow();
    }
    personal.standardDeductionFacts!.dependentEarnedIncome="4000.01";
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
});

it("prints the student's own dependent checkbox and withholding refund", async () => {
  for (const year of [2025,2026] as const) {
    const asOf = "2026-12-02";
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date(asOf+"T12:00:00Z"));
    const {state,draft}=student(year);
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const restored=parseGuidedFlowState(JSON.stringify(state)); assert.ok(restored);
    const workspace=createWorkspaceRecord("dependent-student");
    workspace.returnSummary.targetTaxYear=year;
    const packet=await prepareSavedOrdinaryW2PaperSpecimen({state:restored,workspace,observedThrough:asOf,
      template:await readFile(`forms/blank/${year}/f1040.pdf`),refundElection:{taxYear:year,refundAmount:"300",routingNumber:"021000021",
        accountNumber:"00012345",confirmed:true,accountType:"checking"}});
    const [front,back]=await printedRows(packet.form1040,[1,2]);
    function cell(page:typeof back,x:number,y:number,width:number) {
      return page.filter(({transform:[,,,,px,py]})=>px>=x&&px<x+width&&py>=y&&py<y+12).map(row=>row.str).join("").trim();
    }
    expect(cell(front,504,330,72)).toBe("4000");
    expect(cell(back,504,684,72)).toBe("4450");
    expect(cell(back,504,year===2025?624:612,72)).toBe("0");
    expect(cell(back,410,year===2025?504:468,72)).toBe("300");
    expect(cell(back,504,year===2025?288:246,72)).toBe("300");
    expect(packet.authority.annualInstructions).toBe(year===2025?"final":"awaiting-final");
  }
});
