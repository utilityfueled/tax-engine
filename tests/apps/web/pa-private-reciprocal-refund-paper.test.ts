/** Spec: state/pa-oh-reciprocal-pairs.yaml paper-2b-2025. An Ohio resident whose PA employer withheld PA tax in error files
 * a private PA-40 refund claim (PA-40 IN 2025 page 11). Expected amounts were hand-derived before the packet ran. */
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { inspectPennsylvaniaW2PaperOriginal } from "@/lib/uploaded-document-detection";
import { printedRows } from "../../pdf/printed-page-text";
import { ohioId, paId, preparedWorkspace, reciprocalW2 } from "../../fixtures/pa-oh-reciprocal-paper";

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
