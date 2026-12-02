/** Spec: spec/federal/ordinary-w2-alternative-minimum-tax-check.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, guidedFlowForReviewPdfRequest, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOrdinaryW2PaperSpecimen } from "@/lib/saved-ordinary-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printedRows } from "../../pdf/printed-page-text";

it("reconciles higher ordinary wages on the reopened identified Form 1040", async () => {
  for (const year of [2025, 2026] as const) {
    const state = ordinaryW2Interview(year);
    const entry = state.sectionData["income-w2"]?.entries[0];
    assert.ok(entry);
    Object.assign(entry, { wages: "130,000", federalWithheld: "24,000", socialSecurityWages: "130,000",
      socialSecurityWithheld: "8,060", medicareWages: "130,000", medicareWithheld: "1,885" });
    const draft = ordinaryW2PaperFacts(year);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow(/minimum tax/);
    const minimumTax = { sourceReference: "Example payroll and prior-return review",
      noOptionExerciseConfirmed: true, noOtherAmtAdjustmentsOrPreferencesConfirmed: true,
      noSeparateForm6251CreditRequirementsConfirmed: true };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, minimumTax });
    expect(guidedFlowForReviewPdfRequest(state)).not.toHaveProperty("federalOrdinaryPaperDraft");
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    expect(prepareGuidedFederalOrdinaryPaperReturn(reopened)?.workpaper).toMatchObject({minimumTax});
    const refundAmount = year === 2025 ? "3733" : "4066";
    const workspace = createWorkspaceRecord("ordinary-salary-minimum-tax");
    workspace.returnSummary.targetTaxYear = year;
    const result = await prepareSavedOrdinaryW2PaperSpecimen({
      workspace, state: reopened, observedThrough: "2026-12-02",
      template: await readFile(`forms/blank/${year}/f1040.pdf`), refundElection: {
        taxYear: year, refundAmount, accountType: "checking", routingNumber: "021000021", accountNumber: "0001234500", confirmed: true,
      },
    });
    expect(result.lines).toMatchObject({ "1a": "130000", "25a": "24000", "34": refundAmount, "35a": refundAmount });
    const pages = await printedRows(result.form1040, [1, 2]);
    const final = year === 2025;
    for (const [field, left, bottom] of [[final ? "114250" : "113900", 504, final ? 636 : 624],
      [final ? "20267" : "19934", 504, final ? 624 : 612], ["24000", 410, final ? 504 : 468]] as const) {
      expect(pages[1].filter(({str,transform:[,,,,x,y]})=>str===field && x>=left && x<left+72 && y>=bottom && y<bottom+12)).toHaveLength(1);
    }
  }
});
