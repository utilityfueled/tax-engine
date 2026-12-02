/** Spec: spec/federal/ordinary-w2-withholding-safe-harbor.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { prepareSavedOrdinaryW2PaperSpecimen } from "@/lib/saved-ordinary-w2-paper-packet";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { calculateOrdinaryW2Form1040 } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { ordinaryWithholdingCoversInstallments } from "@/engine/forms/ordinary-w2-withholding-safe-harbor";
import { createWorkspaceRecord } from "@/lib/workspace-storage";

const evidence = { priorReturnReference: "Prior federal filing record", priorReturnWasJoint: false, regularMethodConfirmed: true, farmerOrFisher: false };

function confirmedPayroll(year: 2025 | 2026, withholding: string, facts: Partial<typeof evidence> | undefined) {
  const state = ordinaryW2Interview(year);
  const w2 = state.sectionData["income-w2"]?.entries[0];
  assert.ok(w2);
  Object.assign(w2, { wages: "87500", federalWithheld: withholding,
    socialSecurityWages: "87500", socialSecurityWithheld: "5425", medicareWages: "87500", medicareWithheld: "1268.75" });
  const draft = { ...ordinaryW2PaperFacts(year), withholdingReview: facts };
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  return state;
}

async function prepare(year: 2025 | 2026, withholding: string, facts: Partial<typeof evidence> | undefined) {
  const state = confirmedPayroll(year, withholding, facts);
  const workspace = createWorkspaceRecord("wage-withholding");
  workspace.returnSummary.targetTaxYear = year;
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  return prepareSavedOrdinaryW2PaperSpecimen({ state: reopened, workspace,
    observedThrough: "2026-12-02", template: await readFile(`forms/blank/${year}/f1040.pdf`) });
}

it("uses exact original cents and declines missing or changed Part II evidence", async () => {
  for (const facts of [undefined, {...evidence, priorReturnReference:""}, {...evidence, priorReturnWasJoint:true},
    {...evidence, regularMethodConfirmed:false}, {...evidence, farmerOrFisher:true}]) {
    await expect(prepare(2025,"9650.25", facts)).rejects.toThrow(/estimated|withholding|prior/i);
  }
  // $10,705 × 90% = $9,634.50; the following cent must not be rounded into the exception.
  await expect(prepare(2025,"9634.49", evidence)).rejects.toThrow(/estimated|withholding/i);
  await expect(prepare(2025,"9634.50", evidence)).resolves.toBeDefined();
  const state = confirmedPayroll(2025,"9650.25",evidence);
  const candidate = prepareGuidedFederalOrdinaryPaperReturn(state);
  assert.ok(candidate?.withholdingReview);
  const result = calculateOrdinaryW2Form1040(candidate.sources,candidate.workpaper,"2026-12-02");
  const digest = candidate.workpaper.canonicalInputSha256;
  expect(ordinaryWithholdingCoversInstallments(result,"9650.25",digest,{...candidate.withholdingReview,taxYear:2026})).toBe(false);
  expect(ordinaryWithholdingCoversInstallments(result,"9650.25","a".repeat(64),candidate.withholdingReview)).toBe(false);
  const w2 = state.sectionData["income-w2"]?.entries[0];
  assert.ok(w2);
  w2.federalWithheld = "9705.00";
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  const boundary = await prepare(2025,"9705.00",evidence);
  expect(boundary.lines["37"]).toBe("1000");
});

it("prepares the single wage balance with the verified original and both annual returns", async () => {
  for (const [year, withholding, tax, due] of [[2025,"9650.25","10705","1055"],[2026,"9410.25","10426","1016"]] as const) {
    const packet = await prepare(year,withholding,evidence);
    const [,page] = await printedRows(packet.form1040, [1,2]);
    expect(printed1040Amount(page,"16")).toBe(tax);
    expect(printed1040Amount(page,"37")).toBe(due);
    const penaltyLabel = page.find(item => item.str.trim() === "38" && item.transform[4] > 350);
    assert.ok(penaltyLabel);
    expect(page.filter(item => item.transform[4] > penaltyLabel.transform[4] + 15 && item.str.trim()
      && Math.abs(item.transform[5] - penaltyLabel.transform[5]) < 5)).toEqual([]);
    expect(packet.copyBDelivery).toBe("separate-paper");
    expect(packet.authority.annualInstructions).toBe(year===2025?"final":"awaiting-final");
  }
});
