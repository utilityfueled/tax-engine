/** Spec: spec/federal/guided-ordinary-w2-traditional-401k.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, guidedFlowForReviewPdfRequest, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOrdinaryW2PaperSpecimen } from "@/lib/saved-ordinary-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printedRows } from "../../pdf/printed-page-text";

function employee(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  const entry = state.sectionData["income-w2"]?.entries[0];
  assert.ok(entry);
  Object.assign(entry, { box12CodeD: "3000.00", wages: "55000", federalWithheld: "4400", socialSecurityWages: "58000",
    socialSecurityWithheld: "3596", medicareWages: "58000", medicareWithheld: "841" });
  const traditional401k = { plan: "traditional-non-simple-401k" as const, planSourceReference: "Example annual employer payroll statement",
    totalElectiveDeferrals: "3,000.00", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
  const draft = { ...ordinaryW2PaperFacts(year), traditional401k };
  return { state, draft, entry };
}

it("reopens the one-plan W-2 and prints its taxable wages without a second deduction", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = employee(year);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    expect(guidedFlowForReviewPdfRequest(state)).not.toHaveProperty("federalOrdinaryPaperDraft");
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const inputs = prepareGuidedFederalOrdinaryPaperReturn(reopened);
    expect(inputs?.workpaper).toMatchObject({ traditional401k: { plan: "traditional-non-simple-401k", totalElectiveDeferrals: "3000.00" } });
    const workspace = createWorkspaceRecord("ordinary-traditional-401k");
    workspace.returnSummary.targetTaxYear = year;
    const result = await prepareSavedOrdinaryW2PaperSpecimen({ state: reopened, workspace, observedThrough: "2026-12-02",
      template: await readFile(`forms/blank/${year}/f1040.pdf`) });
    const [front, back] = await printedRows(result.form1040, [1, 2]);
    const final = year === 2025;
    for (const [page, value, left, bottom] of [[front, "55000", 504, 330], [front, "55000", 504, 30],
      [back, final ? "39250" : "38900", 504, final ? 636 : 624], [back, final ? "4475" : "4423", 504, final ? 624 : 612],
      [back, "4400", 410, final ? 504 : 468], [back, final ? "75" : "23", 504, final ? 228 : 198]] as const) {
      expect(page.filter(({ str, transform: [,,,, x, y] }) => str === value && x >= left && x < left + 72 && y >= bottom && y < bottom + 12)).toHaveLength(1);
    }
  }
});

it("holds incomplete plan records and taxpayers who need a different retirement worksheet", () => {
  const { state, draft, entry } = employee(2025);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  for (const change of [{ onlyPlanConfirmed: false }, { plan: "" as const }, { totalElectiveDeferrals: "2999.99" },
    { totalElectiveDeferrals: "3000.001" }, { noExcessOrCorrectiveDistributionsConfirmed: false }, { planSourceReference: "" }]) {
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: { ...draft.traditional401k, ...change } })).toThrow();
  }
  entry.box12CodeAA = "50";
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
  entry.box12CodeAA = "0";
  Object.assign(entry, { wages: "39500", socialSecurityWages: "42500", socialSecurityWithheld: "2635", medicareWages: "42500", medicareWithheld: "616.25" });
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
});
