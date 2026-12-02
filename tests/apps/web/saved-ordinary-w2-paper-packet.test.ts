// @vitest-environment jsdom
/** Spec: spec/federal/ordinary-w2-paper-1040.yaml. */
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOrdinaryW2PaperPacket, prepareSavedOrdinaryW2PaperSpecimen } from "@/lib/saved-ordinary-w2-paper-packet";
import { ensureWorkspace } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

it("binds the private specimen to the exact reopened manual return", async () => {
  const year = 2025;
  const state = ordinaryW2Interview(year);
  const workspace = ensureWorkspace(localStorage, "manual-paper-specimen");
  workspace.returnSummary.targetTaxYear = year;
  workspace.documents = [];
  const paper = ordinaryW2PaperFacts(year);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, paper);
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  const reopened = loadGuidedFlowState(localStorage, workspace.id);
  if (!reopened) throw new Error("Expected persisted paper confirmation");
  const template = await readFile("forms/blank/2025/f1040.pdf");
  const input = { state: reopened, workspace, template, observedThrough: "2026-12-01" };
  const result = await prepareSavedOrdinaryW2PaperSpecimen(input);
  expect(result).toMatchObject({
    copyBDelivery: "separate-paper", lines: { "1a": "35000", "16": "2075", "25a": "2000", "37": "75" },
    authority: { annualInstructions: "final" },
  });
  expect(result).not.toHaveProperty("employeeCopyB");
  expect((await PDFDocument.load(result.form1040)).getPageCount()).toBe(2);
  expect(prepareGuidedFederalOrdinaryPaperReturn(reopened)?.workpaper.originalW2).toMatchObject({
    sourceReference: paper.sourceReference, sourceTaxYear: 2025,
    originalEmployee: { firstName: "Jordan A", ssn: "111223333" },
    record: { wages: "35000.22", federalWithheld: "2000.19" },
  });
  await expect(prepareSavedOrdinaryW2PaperPacket({ ...input, cacheWorkspaceId: workspace.id })).rejects.toThrow("confirmed employee Copy B");

  const edited = ordinaryW2Interview(year);
  edited.federalOrdinaryPaperDraft = reopened.federalOrdinaryPaperDraft;
  const w2 = edited.sectionData["income-w2"]?.entries[0];
  if (!w2) throw new Error("Expected entered W-2 original");
  w2.wages = "35000.23";
  expect(saveGuidedFlowState(localStorage, workspace.id, edited)).toBe(true);
  const changed = loadGuidedFlowState(localStorage, workspace.id);
  if (!changed) throw new Error("Expected reopened edit");
  await expect(prepareSavedOrdinaryW2PaperSpecimen({ ...input, state: changed })).rejects.toThrow("Confirm the current return");

  workspace.returnSummary.targetTaxYear = 2026;
  await expect(prepareSavedOrdinaryW2PaperSpecimen(input)).rejects.toThrow("Confirm the current return");
  workspace.returnSummary.targetTaxYear = year;
  workspace.documents = [{ id: "unreconciled", taxYear: year, name: "other-w2.pdf", size: 1, uploadedAt: "2026-01-01",
    kind: "w2", coverage: "supported", label: "W-2", notes: "", matchedFixtureId: null, seededFactIds: [] }];
  await expect(prepareSavedOrdinaryW2PaperSpecimen(input)).rejects.toThrow("Reconcile");
});
