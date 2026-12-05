/** Spec: spec/federal/ordinary-w2-dependent-student.yaml. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import { d } from "@/utils/decimal";
import { execFileSync } from "../../helpers/file-stdin-exec";
import { readFile } from "node:fs/promises";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { prepareSavedOrdinaryW2PaperSpecimen } from "@/lib/saved-ordinary-w2-paper-packet";
import { printedRows } from "../../pdf/printed-page-text";
import assert from "node:assert/strict";
import { afterEach, describe, expect, it, vi } from "vitest";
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

async function reopenedWageCase(state: ReturnType<typeof ordinaryW2Interview>, draft: ReturnType<typeof ordinaryW2PaperFacts>, year: 2025 | 2026) {
  const observedThrough = "2026-12-02";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${observedThrough}T12:00:00Z`));
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const workspace = createWorkspaceRecord("student-checkboxes");
  workspace.returnSummary.targetTaxYear = year;
  return { state: reopened, workspace, observedThrough, template: await readFile(`forms/blank/${year}/f1040.pdf`) };
}

function printedEligibilityMarks(bytes: Uint8Array, year: 2025 | 2026): { dependent: boolean; excludeEic: boolean } {
  const printed = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", ["-c", `
import json, sys
from io import BytesIO
from pypdf import PdfReader

pdf = PdfReader(BytesIO(sys.stdin.buffer.read()))
assert not pdf.get_fields(), "expected flattened printed Form 1040"
marks = {"dependent": False, "excludeEic": False}
positions = {"dependent": (203.6, 734), "excludeEic": (467.2, 398) if sys.argv[1] == "2025" else (373.6, 368.001)}
def visit(text, cm, tm, font, size):
    if "✔" in text:
        for name, (x, y) in positions.items():
            if abs(cm[4] - x) < 0.02 and abs(cm[5] - y) < 0.02:
                marks[name] = True
pdf.pages[1].extract_text(visitor_text=visit)
print(json.dumps(marks))
`, String(year)], { input: bytes, encoding: "utf8", timeout: 5_000, killSignal: "SIGKILL" });
  return JSON.parse(printed);
}

describe.each([2025, 2026] as const)("printed wage eligibility checkboxes for %i", year => {
  it("prints the student's own dependent checkbox and withholding refund", async () => {
    const { state, draft } = student(year);
    const input = await reopenedWageCase(state, draft, year);
    const packet = await prepareSavedOrdinaryW2PaperSpecimen({ ...input, refundElection: { taxYear: year, refundAmount: "300",
      routingNumber: "021000021", accountNumber: "00012345", confirmed: true, accountType: "checking" } });
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    function cell(page: typeof back, x: number, y: number, width: number) {
      return page.filter(({ transform: [, , , , px, py] }) => px >= x && px < x + width && py >= y && py < y + 12)
        .map(row => row.str).join("").trim();
    }
    expect(cell(front, 504, 330, 72)).toBe("4000");
    expect(cell(back, 504, 684, 72)).toBe("4450");
    expect(cell(back, 504, year === 2025 ? 624 : 612, 72)).toBe("0");
    expect(cell(back, 410, year === 2025 ? 504 : 468, 72)).toBe("300");
    expect(cell(back, 410, year === 2025 ? 420 : 390, 72)).toBe("");
    expect(cell(back, 504, year === 2025 ? 288 : 246, 72)).toBe("300");
    expect(packet.authority.annualInstructions).toBe(year === 2025 ? "final" : "awaiting-final");
    expect(printedEligibilityMarks(packet.form1040, year)).toEqual({ dependent: true, excludeEic: true });
  });

  it("leaves the dependent and EIC exclusion boxes blank on an ordinary adult wage return", async () => {
    const input = await reopenedWageCase(ordinaryW2Interview(year), ordinaryW2PaperFacts(year), year);
    const packet = await prepareSavedOrdinaryW2PaperSpecimen(input);
    expect(printedEligibilityMarks(packet.form1040, year)).toEqual({ dependent: false, excludeEic: false });
  });
});
