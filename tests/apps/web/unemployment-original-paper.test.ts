// @vitest-environment node
// Spec: spec/federal/guided-ordinary-unemployment-paper.yaml
import { readFile } from "node:fs/promises";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { it, expect } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, inspectSelectedGovernmentOriginal, prepareGuidedFederalUnemploymentReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedUnemploymentPaperPacket } from "@/lib/saved-unemployment-paper-packet";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace, confirmWorkspaceDocumentTaxYear } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { unemploymentSource } from "../../fixtures/guided-government-uc-original";
import { detectUploadedDocumentFromFile, prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { inspectGovernmentOriginal } from "@/lib/federal-government-paper-original";

const facts = { payer: "Fictional State Agency", payerTin: "40-1234567", recipientName: "Jordan A Example",
  recipientSsn: "111-22-3333", accountReference: "BEN-2187", benefit: "2500.49", withholding: "249.50" };

async function statement(year: 2025 | 2026, changes: Record<string, string> = {}, instructions = false) {
  const source = await PDFDocument.load(await readFile(`tests/fixtures/government-copy-b/copy-b-${year}.pdf`));
  const pdf = await PDFDocument.create();
  const [front, back] = await pdf.copyPages(source, [0, 1]);
  pdf.addPage(front);
  if (instructions) pdf.addPage(back);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fields: [string, string, number, number][] = [
    ["year", String(year), 422, 689], ["corrected", "", 246,759],
    ["payer", facts.payer, 54, year === 2025 ? 701 : 734],
    ["payerTin", facts.payerTin, 53,year === 2025 ? 664 : 651],["recipientTin","XXX-XX-3333",176,year === 2025 ? 664 : 651],
    ["recipient",facts.recipientName,54,626],["account",facts.accountReference,53,555],
    ["benefit","2,500.49",305,723],["withholding","249.50",405,663],
    ["refund","",305,687],["business","",481,616],["state","",298,567],["familyLeave","",407,590],
  ];
  for (const [key, initial, x, y] of fields) {
    const text = changes[key] ?? initial;
    if (text) front.drawText(text,{x,y,size:7,font});
  }
  return new File([Uint8Array.from(await pdf.save())], "actual-1099-g.pdf", { type: "application/pdf" });
}

it("matches each original revision and accepts only the worker's ordinary unemployment and withholding", async () => {
  for (const year of [2025, 2026] as const) {
    const expected = { ...facts, taxYear: year };
    for (const withInstructions of [true,false]) await inspectGovernmentOriginal(await statement(year,{},withInstructions),expected);
    for (const [field, value] of [["year","2024"],["payer","Other Agency"],["payerTin","40-1234568"],["recipient","Different Worker"],
      ["recipientTin","222-33-3333"],["account","BEN-2178"],["benefit","2500.48"],["withholding","249.51"],["corrected","X"],
      ["refund","0.01"],["business","X"],["state","PA"],["familyLeave","0.01"]]) {
      await expect(inspectGovernmentOriginal(await statement(year,{[field]:value}),expected)).rejects.toThrow();
    }
    await expect(inspectGovernmentOriginal(await statement(year===2025?2026:2025,{year:String(year)}),expected)).rejects.toThrow();
  }
});

it("keeps a personal government statement in source review until the printed year and boxes are confirmed", async () => {
  for (const year of [2025, 2026] as const) {
    const file = await statement(year, {}, true);
    const aliasFile = new File([await file.arrayBuffer()], "irs-1099-g-2025.pdf", { type: "application/pdf" });
    const uploaded = ingestFilesIntoWorkspace(createWorkspaceRecord("government-under-sample-name"), await prepareUploadableFiles([aliasFile]));
    expect(uploaded.documents[0]).toMatchObject({ kind: "1099-g", matchedFixtureId: null, taxYear: null, seededFactIds: [], detectedFacts: [] });
    expect(await detectUploadedDocumentFromFile(file)).toMatchObject({
      kind: "1099-g", coverage: "needs-review", taxYear: null, seededFactIds: [], detectedFacts: [],
    });
  }
});

it("reopens the identified packet with the same recipient original and holds missing, replaced or unconfirmed sources", async () => {
  const year = 2025;
  const state = ordinaryW2Interview(year);
  state.segmentation.incomeTypes.push("unemployment");
  const record = { ...unemploymentSource, payer: facts.payer, payerTin: facts.payerTin, accountReference: facts.accountReference,
    compensation: facts.benefit, federalWithheld: facts.withholding };
  state.sectionData["income-unemployment"] = { compensation: facts.benefit, federalWithheld: facts.withholding, entries: [record] };
  const file = await statement(year, {}, true);
  let workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("government-recipient"), await prepareUploadableFiles([file]));
  const id = workspace.documents[0].id;
  workspace = confirmWorkspaceDocumentTaxYear(workspace, id, year);
  workspace.returnSummary.targetTaxYear = year;
  const draft = { ...ordinaryW2PaperFacts(year), governmentReturnConfirmed: true, governmentCopyDocumentId: id };
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: id, file }]);
  try {
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft, undefined, workspace)).toThrow(/verify/);
    const governmentAttachment = await inspectSelectedGovernmentOriginal(state, workspace, workspace.id, draft);
    expect(governmentAttachment?.sha256).toMatch(/^[a-f0-9]{64}$/u);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, governmentAttachment }, undefined, workspace);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    expect(reopened).toBeTruthy();
    if (!reopened) throw new Error("Expected saved government original");
    const [template, schedule1Template] = await Promise.all(["f1040", "f1040s1"].map(form => readFile(`forms/blank/${year}/${form}.pdf`)));
    const input = { state: reopened, workspace, cacheWorkspaceId: workspace.id, template, schedule1Template, observedThrough: "2026-12-03" };
    const packet = await prepareSavedUnemploymentPaperPacket(input);
    expect(packet.governmentCopy).toEqual(new Uint8Array(await file.arrayBuffer()));
    expect(packet.lines).toMatchObject({ "1a": "35000", "8": "2500", "25b": "250", "37": "125" });
    await expect(prepareSavedUnemploymentPaperPacket({ ...input, cacheWorkspaceId: "another-workspace" })).rejects.toThrow(/restore/i);
    await expect(prepareSavedUnemploymentPaperPacket({ ...input, workspace: { ...workspace, documents: [] } })).rejects.toThrow(/confirm/i);
    const changed = structuredClone(reopened);
    if (!changed.federalOrdinaryPaperDraft || !governmentAttachment) throw new Error("Expected attachment");
    changed.federalOrdinaryPaperDraft.governmentAttachment = { ...governmentAttachment, sha256: "a".repeat(64) };
    expect(prepareGuidedFederalUnemploymentReturn(changed)).toBeNull();
    await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: id, file: await statement(year, { withholding: "249.51" }) }]);
    await expect(prepareSavedUnemploymentPaperPacket(input)).rejects.toThrow(/original Form 1099-G has changed/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id, [id]);
  }
});
