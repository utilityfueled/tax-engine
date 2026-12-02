/** Spec: state/pa-oh-reciprocal-pairs.yaml paper-2b-2025. An Ohio resident whose PA employer withheld PA tax in error files
 * a private PA-40 refund claim (PA-40 IN 2025 page 11). Expected amounts were hand-derived before the packet ran. */
import { readFile } from "node:fs/promises";
import { bytesToHex } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { expect, it } from "vitest";
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAReciprocitySources } from "@/lib/guided-pa-reciprocity-facts";
import { confirmGuidedW2StateLocalSources } from "@/lib/guided-w2-state-local-facts";
import { W2_SOURCE_BOX12_FIELDS } from "@/lib/guided-w2-facts";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { inspectPennsylvaniaW2PaperOriginal, prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { paOhioResidentFromOriginals } from "../../fixtures/pa-oh-reciprocal-pairs";
import { printedRows } from "../../pdf/printed-page-text";

const ohioId = "07100412", paId = "00000001";
const needed = <T,>(value: T | null | undefined, what = "source"): T => {
  if (value == null) throw new Error(`Expected complete fictional ${what}`);
  return value;
};

/** Fictional Copy B on the archived IRS 2025 W-2: Box 15 row 1 OH, row 2 PA (or PA first when paFirst). */
async function reciprocalW2(ohioWithheld = "600.00", paFirst = false) {
  const official = await PDFDocument.load(await readFile(new URL("../../../sample-documents/downloads/irs-w2-2025.pdf", import.meta.url)));
  const doc = await PDFDocument.create();
  const [copyB] = await doc.copyPages(official, [3]);
  const page = doc.addPage(copyB);
  page.node.delete(PDFName.of("Annots"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [ohioY, paY] = paFirst ? [460, 484] : [484, 460];
  for (const [str, x, y] of [
    ["111-22-3333", 155, 735], ["12-3456789", 40, 711], ["Jordan A", 40, 592], ["Example", 176, 592],
    ["Synthetic Keystone Employer", 40, 684], ["100 Payroll Ave, Erie PA 16501", 40, 670],
    ["100 Example Avenue Apt 12B", 40, 570], ["Youngstown OH 44503", 40, 558],
    ["35000.00", 336, 711], ["2000.00", 458, 711], ["35000.00", 336, 688], ["2170.00", 458, 688],
    ["35000.00", 336, 664], ["507.50", 458, 664],
    ["OH", 40, ohioY], [ohioId, 68, ohioY], ["35000.00", 198, ohioY], [ohioWithheld, 284, ohioY],
    ["PA", 40, paY], [paId, 68, paY], ["35000.00", 198, paY], ["1074.50", 284, paY],
  ] as const) page.drawText(str, { x, y, font, size: 7 });
  const contents = await doc.save();
  return { contents, file: new File([Uint8Array.from(contents)], "Fictional-reciprocal-2025-W-2.pdf", { type: "application/pdf" }) };
}

async function preparedWorkspace(workspaceId: string, options: { printedOhioWithheld?: string; refundRequested?: boolean } = {}) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "PA";
  const person = needed(state.sectionData["personal-info"]);
  Object.assign(person, { addressLine1: "100 Example Avenue", addressLine2: "APT 12B", city: "Youngstown", state: "OH", zip: "44503" });
  const entry = needed(needed(state.sectionData["income-w2"]).entries[0]);
  Object.assign(entry, { wages: "35000", federalWithheld: "2000", socialSecurityWages: "35000", socialSecurityWithheld: "2170",
    medicareWages: "35000", allocatedTips: "0", state: "OH", stateTaxReporting: "single", stateWages: "35000", stateWithheld: "600",
    localWages: "0", localTaxWithheld: "0" });
  for (const key of W2_SOURCE_BOX12_FIELDS) entry[key] = "0";
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(needed(buildGuidedW2SourceContext(state), "W-2 source context"), 0, {
    sourceTaxYear: 2025, sourceReference: "Fictional physically reviewed OH and PA W-2", sourceFactsConfirmed: false,
    owner: { accountHolder: "primary" }, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: "multiple", localReporting: "none", legacyScalarProjection: "first_entered_rows", localRows: [],
    stateRows: [
      { printedRow: 1, sourceReference: "Fictional actual OH row", state: "OH", employerStateIDStatus: "reported", employerStateID: ohioId, wages: "35000", withheld: "600" },
      { printedRow: 2, sourceReference: "Fictional actual PA row", state: "PA", employerStateIDStatus: "reported", employerStateID: paId, wages: "35000", withheld: "1074.50" },
    ],
  });
  // Box 15 prints two state rows; the confirmed packet carries both and the first row is the scalar projection.
  entry.stateTaxReporting = "multiple";
  const base =TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state), "guided tax input"));
  const fixture = paOhioResidentFromOriginals(base, "522");
  const proof = needed(fixture.input.paReciprocitySources, "reciprocity proof");
  if (options.refundRequested === false) needed(proof.originals[0]).refundRequested = false;
  const { residencySources: paResidencySources, reciprocitySources: paReciprocitySources } = confirmGuidedPAReciprocitySources(base,
    { ...needed(fixture.input.paResidencySources), sourceFactsConfirmed: null }, { ...proof, sourceFactsConfirmed: null });
  const current = { ...base, paResidencySources, paReciprocitySources };
  const facts = structuredClone(fixture.facts);
  facts.timing.asOfDate = "2026-04-10";
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(current, facts, person);
  const sources = structuredClone(fixture.sources);
  for (const row of sources.otherStateTaxes.jurisdictions) row.completeThroughDate = "2026-04-10";
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(current, sources, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paResidencySources, paReciprocitySources,
    paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources };
  const { contents, file } = await reciprocalW2(options.printedOhioWithheld);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(workspaceId), await prepareUploadableFiles([file]));
  const { id: documentId } = needed(workspace.documents[0]);
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...ordinaryW2PaperFacts(2025), occupation: "Office clerk", copyBDelivery: "uploaded-original", copyBDocumentId: documentId,
  }, { documentId, sha256: bytesToHex(sha256(contents)) });
  const wires = new Map<string, string>();
  const storage = { getItem: (key: string) => wires.get(key) ?? null, setItem: (key: string, value: string) => wires.set(key, value),
    removeItem: (key: string) => wires.delete(key) } as Storage;
  expect(saveGuidedFlowState(storage, workspace.id, state)).toBe(true);
  return { workspace, state: needed(loadGuidedFlowState(storage, workspace.id)), contents, cacheWorkspaceId: workspace.id,
    template: await readFile(new URL("../../../forms/blank/2025/pa-40.pdf", import.meta.url)), observedThrough: "2026-04-10",
    paper: { daytimeTelephone: "3305550138", suffix: "", paperIdentityConfirmed: true, payment: "none" as const } };
}

it("reads the reciprocal home-state row only for that state's refund claim, in either printed order", async () => {
  const ohioFirst = (await reciprocalW2()).file, paFirst = (await reciprocalW2("600.00", true)).file;
  expect(await inspectPennsylvaniaW2PaperOriginal(ohioFirst)).toBeNull();
  expect(await inspectPennsylvaniaW2PaperOriginal(ohioFirst, { reciprocalState: "NJ" })).toBeNull();
  expect(await inspectPennsylvaniaW2PaperOriginal(ohioFirst, { reciprocalState: "OH" })).toMatchObject({ employerStateId: paId, stateWages: "35000.00",
    stateWithholding: "1074.50", pennsylvaniaPrintedRow: 2, otherStateRows: [{ state: "OH", employerStateId: ohioId, wages: "35000.00", withheld: "600.00" }] });
  // PA printed first is the PA lane's ordinary home-state-row read (263e1391), with or without a claim.
  const paFirstRead = await inspectPennsylvaniaW2PaperOriginal(paFirst, { reciprocalState: "OH" });
  expect(paFirstRead).toMatchObject({ stateWithholding: "1074.50", otherStateRows: [{ state: "OH", withheld: "600.00" }] });
  expect(paFirstRead).not.toHaveProperty("pennsylvaniaPrintedRow");
});

it("prints the Ohio resident's PA-40 refund claim: line 1a 0, line 13 the PA withholding, lines 29 and 30 the refund, the N oval", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-reciprocal-refund");
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    // Hand-derived (PA-40 IN 2025 page 11): 1a 0; 9/11/12 0; 13 = 1,074.50 -> 1,075; 24 1,075; 29 1,075; 30 1,075 refunded.
    expect(packet.lines).toEqual({ "1a": "0", "1c": "0", "9": "0", "11": "0", "12": "0", "13": "1075", "24": "1075", "25": "0",
      "28": "0", "29": "1075", "30": "1075" });
    expect(packet.residency).toEqual({ status: "nonresident", oval: "2" });
    expect(packet.wageStatements).toEqual([prepared.contents]);
    expect(packet.payment).toEqual({ kind: "none", amountDue: "0" });
    expect(packet.reciprocalRefund).toEqual({ state: "OH", source: "PA-40 IN 2025 page 11, Resident of a Reciprocal State Filing for a Refund", attachments: [
      { document: "Legible photocopy of Form W-2", provided: true },
      { document: "Copy of the 2025 Ohio resident income tax return you filed, without its supporting forms and schedules", provided: false },
      { document: "Statement explaining that you are a resident of Ohio, a reciprocal state", provided: false },
    ] });
    const saved = await PDFDocument.load(packet.pa40);
    expect(saved.getPageCount()).toBe(2);
    const [first, second] = await printedRows(packet.pa40, [1, 2]);
    const page = first.map(item => item.str).join(" ");
    expect(page).toMatch(/EXAMPLE/);
    expect(page).toContain("99999");
    // Lines 13, 24, 29 and 30 print 1075 on page two; no PA tax is printed on line 12.
    expect(second.filter(item => item.str.trim() === "1075")).toHaveLength(4);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.cacheWorkspaceId);
  }
});

it("rejects a printed Ohio row that differs from the confirmed Ohio row", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-reciprocal-ohio-row", { printedOhioWithheld: "610.00" });
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow("The printed W-2 state wages and withholding must match the confirmed Pennsylvania row exactly.");
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.cacheWorkspaceId);
  }
});

it("rejects a reciprocal original whose PA refund was not requested", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-reciprocal-no-request", { refundRequested: false });
  try {
    await expect(prepareSavedPennsylvaniaW2PaperPacket(prepared)).rejects.toThrow(/reciprocal-state resident's refund only for a full-year nonresident's single W-2/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.cacheWorkspaceId);
  }
});
