/** Spec: state/pa-oh-reciprocal-pairs.yaml paper-2b-2025. An Ohio resident whose PA employer withheld PA tax in error files
 * a private PA-40 refund claim (PA-40 IN 2025 page 11). Expected amounts were hand-derived before the packet ran. */
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { inspectPennsylvaniaW2PaperOriginal } from "@/lib/uploaded-document-detection";
import { printedRows } from "../../pdf/printed-page-text";
import { ohioId, paId, preparedWorkspace, reciprocalW2 } from "../../fixtures/pa-oh-reciprocal-paper";
import { atOneInstant, withUnfinishedLocalEITDraft } from "./pa-private-paper-sources";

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
      { document: "Statement explaining that you are a resident of Ohio, a reciprocal state", provided: true },
    ] });
    // PA-40 pages 1-2, then the residency statement (paper-2b-residency-statement).
    const saved = await PDFDocument.load(packet.pa40);
    expect(saved.getPageCount()).toBe(3);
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

// Spec: state/pa-ordinary-w2-private-paper.yaml#paper-ignores-local-eit-draft. An unfinished local EIT draft leaves the packet unchanged.
it("prints the identical Ohio resident refund packet with an unfinished local EIT draft", async () => {
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-reciprocal-local-draft");
  try {
    const [none, unfinished] = await atOneInstant(async () => [await prepareSavedPennsylvaniaW2PaperPacket(prepared),
      await prepareSavedPennsylvaniaW2PaperPacket(withUnfinishedLocalEITDraft(prepared))]);
    expect(none.lines).toMatchObject({ "13": "1075", "30": "1075" });
    expect(unfinished).toEqual(none);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.workspace.id);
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

it("prints the statement that the Ohio resident is a resident of a reciprocal state after the PA-40 pages", async () => {
  // Spec: state/pa-oh-reciprocal-pairs.yaml paper-2b-residency-statement. PA-40 IN 2025 page 11 requires "a statement
  // explaining that you are a resident of a reciprocal state"; every fact in it is confirmed, so the packet prints it.
  const { prepareSavedPennsylvaniaW2PaperPacket } = await import("@/lib/saved-pennsylvania-w2-paper-packet");
  const prepared = await preparedWorkspace("private-pa-reciprocal-statement");
  try {
    const packet = await prepareSavedPennsylvaniaW2PaperPacket(prepared);
    const person = prepared.state.sectionData["personal-info"];
    const entry = prepared.state.sectionData["income-w2"]?.entries[0];
    if (!person || !entry) throw new Error("Fictional taxpayer and W-2 required");
    expect(packet.reciprocalRefund?.attachments).toEqual([
      { document: "Legible photocopy of Form W-2", provided: true },
      { document: "Copy of the 2025 Ohio resident income tax return you filed, without its supporting forms and schedules", provided: false },
      { document: "Statement explaining that you are a resident of Ohio, a reciprocal state", provided: true },
    ]);
    expect((await PDFDocument.load(packet.pa40)).getPageCount()).toBe(3);
    const [statement] = await printedRows(packet.pa40, [3]);
    const page = (statement ?? []).map(item => item.str).join(" ").replace(/\s+/gu, " ");
    for (const value of [
      "2025 PA-40 STATEMENT: RESIDENT OF A RECIPROCAL STATE FILING FOR A REFUND",
      `NAME: ${person.lastName.toUpperCase()}, ${person.firstName.toUpperCase()}`, `SSN: ${person.ssn}`, "TAX YEAR: 2025",
      "ADDRESS: 100 EXAMPLE AVENUE APT 12B, YOUNGSTOWN, OH 44503",
      "I was a resident of Ohio, a reciprocal state, for all of 2025 (01/01/2025 through 12/31/2025). I was not a resident of Pennsylvania at any time in 2025.",
      `EMPLOYER: ${entry.employerName.toUpperCase()}`, `EIN ${entry.employerEin}`,
      "PA-40 Line 1a: $0", "PA income tax withheld (W-2 Box 17): $1,074.50", "PA-40 Line 13: $1,075",
    ]) expect(page).toContain(value);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(prepared.cacheWorkspaceId);
  }
});

it("refuses the reciprocal residency statement when the Ohio domicile period does not cover all of 2025", async () => {
  // Spec: state/pa-oh-reciprocal-pairs.yaml paper-2b-residency-statement (rejection). The confirmed PA reciprocity sources
  // already refuse a claim whose domicile is not the reciprocal state while earning ("complete reciprocal positive-service
  // segment coverage required"); the statement checks the period again before it states a full-year Ohio residence.
  const { prepareReciprocalResidencyStatement, reciprocalResidencyStatementFullYearOnly } = await import("../../../src/pdf/reciprocal-residency-statement-paper");
  const { default: Decimal } = await import("decimal.js");
  const base = { name: "EXAMPLE, JORDAN", ssn: "999000522", address: "100 EXAMPLE AVENUE APT 12B, YOUNGSTOWN, OH 44503", homeStateName: "Ohio", homeState: "OH",
    employer: { name: "SYNTHETIC EMPLOYER", ein: "123456789" }, paWithheld: new Decimal("1074.50"), line13: new Decimal("1075") };
  for (const domicilePeriods of [
    [{ from: "2025-03-01", through: "2025-12-31", state: "OH" }],
    [{ from: "2025-01-01", through: "2025-02-28", state: "NY" }, { from: "2025-03-01", through: "2025-12-31", state: "OH" }],
    [{ from: "2025-01-01", through: "2025-12-31", state: "NY" }],
  ]) await expect(prepareReciprocalResidencyStatement({ ...base, domicilePeriods })).rejects.toThrow(reciprocalResidencyStatementFullYearOnly);
  await expect(prepareReciprocalResidencyStatement({ ...base, domicilePeriods: [{ from: "2025-01-01", through: "2025-12-31", state: "OH" }] })).resolves.toBeDefined();
});
