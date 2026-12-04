/** Spec: spec/federal/guided-ordinary-educator-paper.yaml. */
import React from "react";
import { PrivateFederalPaperCopy } from "@/components/private-federal-paper-copy";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import { FederalOrdinaryPaperSourceDetails } from "@/components/guided-interview/federal-ordinary-paper-source-details";
import { EducatorSourceDetails } from "@/components/guided-interview/educator-source-details";
import { confirmGuidedFederalOrdinaryPaperDraft, inspectGuidedFederalOrdinaryW2Attachment, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { emptyAdjustmentData, loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOrdinaryEducatorPaperPacket } from "@/lib/saved-ordinary-educator-paper-packet";
import { prepareSavedOrdinaryW2PaperSpecimen } from "@/lib/saved-ordinary-w2-paper-packet";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { ensureWorkspace } from "@/lib/workspace-storage";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { ordinaryClassroomSupplies } from "../../fixtures/ordinary-classroom-supplies";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

function required<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("Expected the synthetic teacher fixture");
  return value;
}

function educatorInterview(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  state.segmentation.lifeEvents = ["educator-expenses"];
  const facts = ordinaryClassroomSupplies(year);
  state.sectionData.adjustments = { ...emptyAdjustmentData, educatorExpenseSources: [{
    ...facts, accountHolder: "primary", taxYear: String(year),
    schools: facts.schools.map(school => ({ ...school, role: "teacher", level: "k12" })),
    expenses: facts.expenses.map(expense => ({ ...expense, category: "classroom", athleticSupplies: null })),
  }] };
  required(state.sectionData["income-w2"]).entries[0].federalWithheld = "1900.49";
  const saved = new Map<string, string>();
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  } as Storage;
  const workspace = ensureWorkspace(storage, "teacher-" + year);
  workspace.returnSummary.targetTaxYear = year;
  workspace.documents = [];
  const draft = { ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null,
    educatorWorksheetReference: "School employment log and supply receipts", educatorReturnConfirmed: true };
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  expect(saveGuidedFlowState(storage, workspace.id, state)).toBe(true);
  const reopened = loadGuidedFlowState(storage, workspace.id);
  if (!reopened) throw new Error("Expected a saved teacher return");
  return { state: reopened, workspace, draft, storage };
}

it("reopens the teacher's original sources and displays the resulting Schedule 1 transfer", () => {
  for (const year of [2025, 2026] as const) {
    const { state, workspace, draft } = educatorInterview(year);
    const controls = renderToStaticMarkup(<FederalOrdinaryPaperSourceDetails state={state} workspace={workspace} onStateChange={() => {}} />);
    expect(controls).toContain("Reference for your educator worksheet");
    expect(controls).toContain(year === 2026 ? "Federal estimate details confirmed" : "Federal paper sources confirmed");
    const expenses = renderToStaticMarkup(<EducatorSourceDetails taxYear={year} sources={required(state.sectionData.adjustments).educatorExpenseSources} onChange={() => {}} />);
    expect(expenses).toMatch(/Reimbursements for this receipt/);
    const summary = renderToStaticMarkup(<OrdinaryW2FilingSummary state={state} workspace={workspace} />);
    expect(summary).toContain("Educator expenses · Schedule 1 line 11 and Form 1040 line 10");
    for (const amount of (year === 2025 ? ["300", "2039", "139"] : ["350", "1981", "81"])) expect(summary).toContain(`<dd>$${amount}</dd>`);
    expect(summary).toContain(`final ${year} IRS tax table`);
    expect(summary).not.toContain("111223333");
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, educatorReturnConfirmed: false })).toThrow();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, educatorWorksheetReference: draft.sourceReference })).toThrow();
    expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  }
});

it("prepares both private forms and rejects changed originals and wage-only exports", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, workspace } = educatorInterview(year);
    const [template, schedule1Template] = await Promise.all(["f1040.pdf", "f1040s1.pdf"].map(file => readFile(`forms/blank/${year}/${file}`)));
    const input = { state, workspace, template, schedule1Template, observedThrough: "2026-12-01", cacheWorkspaceId: workspace.id };
    const packet = await prepareSavedOrdinaryEducatorPaperPacket(input);
    expect(packet.copyBDelivery).toBe("separate-paper");
    expect(packet.employeeCopyB).toBeUndefined();
    expect((await PDFDocument.load(packet.form1040)).getPageCount()).toBe(2);
    expect((await PDFDocument.load(packet.schedule1)).getPageCount()).toBe(2);
    expect(packet.lines).toMatchObject({ "1a": "35000", "25a": "1900", "10": year === 2025 ? "300" : "350" });
    await expect(prepareSavedOrdinaryW2PaperSpecimen(input)).rejects.toThrow();
    const changed = structuredClone(state);
    required(changed.sectionData.adjustments?.educatorExpenseSources)[0].expenses[0].sourceId += " corrected";
    await expect(prepareSavedOrdinaryEducatorPaperPacket({ ...input, state: changed })).rejects.toThrow();
    required(state.sectionData["income-w2"]).entries[0].employerName += " revised";
    await expect(prepareSavedOrdinaryEducatorPaperPacket(input)).rejects.toThrow();
  }
});

it("returns only the original confirmed Copy B with the teacher packet", async () => {
  const { state, workspace, draft, storage } = educatorInterview(2025);
  const contents = await ordinaryW2CopyB(2025, { federalWithheld: "1900.49" });
  const documentId = "teacher-copy-b";
  const file = new File([contents], "employee.pdf", { type: "application/pdf" });
  workspace.documents = [{ id: documentId, taxYear: 2025, kind: "w2", name: file.name, size: file.size, uploadedAt: "2026-01-01",
    coverage: "supported", label: "W-2", notes: "", matchedFixtureId: null, seededFactIds: [] }];
  try {
    await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
    const attachment = await inspectGuidedFederalOrdinaryW2Attachment(state, workspace, workspace.id, documentId);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, copyBDelivery: "uploaded-original",
      copyBDocumentId: documentId, sourceReference: "workspace-copy-b:" + documentId }, attachment);
    expect(saveGuidedFlowState(storage, workspace.id, state)).toBe(true);
    const reopened = required(loadGuidedFlowState(storage, workspace.id));
    const [template, schedule1Template] = await Promise.all(["f1040.pdf", "f1040s1.pdf"].map(name => readFile("forms/blank/2025/" + name)));
    const input = { state: reopened, workspace, template, schedule1Template, observedThrough: "2026-12-01", cacheWorkspaceId: workspace.id };
    expect((await prepareSavedOrdinaryEducatorPaperPacket(input)).employeeCopyB).toEqual(contents);
    await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file: new File([template], file.name, { type: file.type }) }]);
    await expect(prepareSavedOrdinaryEducatorPaperPacket(input)).rejects.toThrow(/changed/);
    const revised = await PDFDocument.load(contents);
    revised.setSubject("Reissued synthetic original with the same payroll and employee");
    const reissued = new File([Uint8Array.from(await revised.save())], file.name, {type: file.type});
    await cacheWorkspaceDocumentFiles(workspace.id, [{documentId, file: reissued}]);
    await expect(prepareSavedOrdinaryEducatorPaperPacket(input)).rejects.toThrow(/changed/);
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
    await expect(prepareSavedOrdinaryEducatorPaperPacket(input)).rejects.toThrow(/Restore/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
});

it("uses the educator adjustment for the private refund election and printed settlement", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, workspace, draft, storage } = educatorInterview(year);
    required(state.sectionData["income-w2"]).entries[0].federalWithheld = "2500";
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    expect(saveGuidedFlowState(storage, workspace.id, state)).toBe(true);
    const reopened = required(loadGuidedFlowState(storage, workspace.id));
    const refund = year === 2025 ? "461" : "519";
    const copy = renderToStaticMarkup(<PrivateFederalPaperCopy state={reopened} workspace={workspace} cacheWorkspaceId={workspace.id} />);
    if (year === 2026) expect(copy).toContain("The 2026 IRS tax table is final. Final Form 1040 instructions are pending.");
    expect(copy).toContain(`Direct deposit of your full $${refund} refund`);
    const [template, schedule1Template] = await Promise.all(["f1040.pdf", "f1040s1.pdf"].map(file => readFile(`forms/blank/${year}/${file}`)));
    const input = { state: reopened, workspace, template, schedule1Template, observedThrough: "2026-12-02", cacheWorkspaceId: workspace.id };
    const election = { taxYear: year, refundAmount: refund, routingNumber: "021000021", accountNumber: "001234567",
      accountType: "checking" as const, confirmed: true as const };
    await expect(prepareSavedOrdinaryEducatorPaperPacket(input)).rejects.toThrow(/refund|deposit/i);
    await expect(prepareSavedOrdinaryEducatorPaperPacket({ ...input, refundElection: { ...election, refundAmount: "1" } })).rejects.toThrow(/refund/i);
    const packet = await prepareSavedOrdinaryEducatorPaperPacket({ ...input, refundElection: election });
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(front, "10")).toBe(year === 2025 ? "300" : "350");
    expect(printed1040Amount(back, "16")).toBe(year === 2025 ? "2039" : "1981");
    expect(printed1040Amount(back, "35a")).toBe(refund);
    expect(printed1040Amount(back, "37")).toBe("");
    expect(JSON.stringify(reopened)).not.toContain(election.accountNumber);
  }
});
