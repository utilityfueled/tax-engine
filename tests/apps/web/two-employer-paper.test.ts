/** Spec: spec/federal/form-1040-two-ordinary-w2-paper.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { confirmTwoEmployerPaperDraft, prepareGuidedTwoEmployerPaperReturn } from "@/lib/guided-two-employer-paper";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { prepareSavedTwoEmployerPaperPacket } from "@/lib/saved-two-employer-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";

function twoEmployers(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  const wages = state.sectionData["income-w2"];
  assert.ok(wages);
  const source = wages.entries[0];
  wages.entries = [
    { ...source, employerName: "Cedar Bakery", employerEin: "12-3456789", wages: "15000.25", federalWithheld: "899.25",
      socialSecurityWages: "15000.25", medicareWages: "15000.25", socialSecurityWithheld: "930.02", medicareWithheld: "217.50" },
    { ...source, employerName: "Oak Storage", employerEin: "23-4567890", wages: "20000.25", federalWithheld: "1100.25",
      socialSecurityWages: "20000.25", medicareWages: "20000.25", socialSecurityWithheld: "1240.02", medicareWithheld: "290.00" },
  ];
  const base = ordinaryW2PaperFacts(year);
  const secondW2 = {
    paperStatutoryEmployee: false, copyBDelivery: "separate-paper" as const, copyBDocumentId: "", sourceReference: "Oak W-2", employeeFirstName: base.employeeFirstName,
    employeeMiddleInitial: base.employeeMiddleInitial, employeeLastName: base.employeeLastName, employeeSsn: base.employeeSsn, copyBConfirmed: true,
  };
  return { state, draft: { ...base, sourceReference: "Cedar W-2", secondW2, twoEmployersConfirmed: true } };
}

it("reconciles the sole workplace plan against its employer after changing jobs", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = twoEmployers(year);
    const payroll = state.sectionData["income-w2"];
    assert.ok(payroll);
    const planIndex = year === 2025 ? 0 : 1;
    const contributing = payroll.entries[planIndex];
    const other = payroll.entries[1 - planIndex];
    Object.assign(contributing, { wages: "35000", federalWithheld: "2900", socialSecurityWages: "38000",
      socialSecurityWithheld: "2356", medicareWages: "38000", medicareWithheld: "551", box12CodeD: "3000" });
    Object.assign(other, { wages: "20000", federalWithheld: "1500", socialSecurityWages: "20000",
      socialSecurityWithheld: "1240", medicareWages: "20000", medicareWithheld: "290" });
    const plan = { plan: "traditional-non-simple-401k" as const, planSourceReference: "Annual workplace plan statement",
      totalElectiveDeferrals: "3000", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
    const withPlan = { ...draft, traditional401k: plan };
    state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, withPlan);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("two-jobs-one-plan");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedTwoEmployerPaperPacket({ state: reopened, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-03" });
    expect(packet.lines).toMatchObject({ "1a": "55000", "16": year === 2025 ? "4475" : "4423",
      "25a": "4400", "37": year === 2025 ? "75" : "23" });
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(front, "1a")).toBe("55000");
    expect(printed1040Amount(back, "37")).toBe(year === 2025 ? "75" : "23");
    for (const ref of [draft.sourceReference, draft.secondW2.sourceReference]) {
      expect(() => confirmTwoEmployerPaperDraft(state, { ...draft, traditional401k: { ...plan, planSourceReference: ref } })).toThrow();
    }
    other.box12CodeD = "100";
    expect(() => confirmTwoEmployerPaperDraft(state, withPlan)).toThrow();
    other.box12CodeD = "0";
    contributing.wages = "15000";
    expect(() => confirmTwoEmployerPaperDraft(state, withPlan)).toThrow(/Form 8880/);
  }
});

it("requires two individually identified originals for the single taxpayer", () => {
  const { state, draft } = twoEmployers(2025);
  const { paperStatutoryEmployee: _priorAnswer, ...legacySecond } = draft.secondW2;
  expect(() => confirmTwoEmployerPaperDraft(state, { ...draft, secondW2: legacySecond })).toThrow(/statutory employee/);
  for (const patch of [{ employeeSsn: "999000001" }, { employeeFirstName: "Other" }, { sourceReference: "" },
    { sourceReference: draft.sourceReference }, { copyBConfirmed: null }, { paperStatutoryEmployee: true }]) {
    expect(() => confirmTwoEmployerPaperDraft(state, { ...draft, secondW2: { ...draft.secondW2, ...patch } })).toThrow();
  }
  state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, draft);
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(prepareGuidedTwoEmployerPaperReturn(state)?.paper.originalW2s).toHaveLength(2);
  const wages = state.sectionData["income-w2"];
  assert.ok(wages);
  wages.entries[1].federalWithheld = "1100.20";
  expect(prepareGuidedTwoEmployerPaperReturn(state)).toBeNull();
  wages.entries[1].employerEin = wages.entries[0].employerEin;
  expect(() => confirmTwoEmployerPaperDraft(state, draft)).toThrow();
});

it.each([2025, 2026] as const)("retains both employers on reopen and prints their combined wages and withholding for %i", async year => {
  const { state, draft } = twoEmployers(year);
  state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, draft);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const workspace = createWorkspaceRecord("two-employer-example");
  workspace.returnSummary.targetTaxYear = year;
  const packet = await prepareSavedTwoEmployerPaperPacket({ state: reopened, workspace, cacheWorkspaceId: null,
    observedThrough: "2026-12-01", template: await readFile(`forms/blank/${year}/f1040.pdf`) });
  expect(packet.employeeCopyBs).toEqual([undefined, undefined]);
  const [front, back] = await printedRows(packet.form1040, [1, 2]);
  const hasAmount = (rows: typeof front, text: string, x: number, y: number) => rows.some(item =>
    item.str.trim() === text && item.transform[4] >= x && item.transform[4] < x + 71 && item.transform[5] >= y && item.transform[5] < y + 12);
  expect(hasAmount(front, "35001", 504, 330)).toBe(true);
  expect(hasAmount(back, "2000", 410, year === 2025 ? 504 : 468)).toBe(true);
  expect(hasAmount(back, year === 2025 ? "2075" : "2023", 504, year === 2025 ? 624 : 612)).toBe(true);
  expect(hasAmount(back, year === 2025 ? "75" : "23", 504, year === 2025 ? 228 : 198)).toBe(true);
});

it("checks the original employee and employer even when two statements have the same wage and withholding amounts", async () => {
  const { PDFDocument, PDFName, StandardFonts } = await import("pdf-lib");
  const { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } = await import("@/lib/workspace-document-file-cache");
  const { ingestFilesIntoWorkspace } = await import("@/lib/workspace-storage");
  const { prepareUploadableFiles } = await import("@/lib/uploaded-document-detection");
  const { inspectTwoEmployerOriginal } = await import("@/lib/guided-two-employer-paper");
  const official = await PDFDocument.load(await readFile("sample-documents/downloads/irs-w2-2025.pdf"));
  const doc = await PDFDocument.create();
  const [original] = await doc.copyPages(official, [3]);
  const page = doc.addPage(original);
  page.node.delete(PDFName.of("Annots"));
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const [value, x, y] of [
    ["111-22-3333", 155, 735], ["12-3456789", 40, 711], ["Jordan A", 40, 592], ["Example", 176, 592],
    ["15000.25", 336, 711], ["899.25", 458, 711],
    ["15000.25", 336, 687], ["930.02", 458, 687], ["15000.25", 336, 663], ["217.50", 458, 663],
  ] as const) page.drawText(value, { x, y, font, size: 7 });
  const file = new File([Uint8Array.from(await doc.save())], "Cedar-original-W2-2025.pdf", { type: "application/pdf" });
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("two-employer-identity"), await prepareUploadableFiles([file]));
  const documentId = workspace.documents[0].id;
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
  try {
    const { state, draft } = twoEmployers(2025);
    const wages = state.sectionData["income-w2"];
    assert.ok(wages);
    Object.assign(wages.entries[1], { wages: "15000.25", federalWithheld: "899.25" });
    const chosen = { ...draft, copyBDelivery: "uploaded-original" as const, copyBDocumentId: documentId };
    expect((await inspectTwoEmployerOriginal(state, workspace, workspace.id, chosen, 0)).attachment?.sha256).toMatch(/^[a-f0-9]{64}$/);
    await expect(inspectTwoEmployerOriginal(state, workspace, workspace.id, chosen, 1)).rejects.toThrow(/employer EIN/);
    await expect(inspectTwoEmployerOriginal(state, workspace, workspace.id, { ...chosen, employeeSsn: "111-22-3334" }, 0)).rejects.toThrow(/employee name and SSN/);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
  }
});

it("prints the full refund from both employers after reopening", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = twoEmployers(year);
    state.sectionData["income-w2"]!.entries[1].federalWithheld = "1600.25";
    state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("two-employer-refund-example");
    workspace.returnSummary.targetTaxYear = year;
    const input = { state: reopened, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-02",
      template: await readFile(`forms/blank/${year}/f1040.pdf`) };
    const refund = year === 2025 ? "425" : "477";
    const election = { taxYear: year, routingNumber: "021000021", accountNumber: "00012345",
      accountType: "checking" as const, confirmed: true as const, refundAmount: refund };
    await expect(prepareSavedTwoEmployerPaperPacket({ ...input, refundElection: { ...election, refundAmount: "424" } })).rejects.toThrow(/refund/i);
    const packet = await prepareSavedTwoEmployerPaperPacket({ ...input, refundElection: election });
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(front, "1a")).toBe("35001");
    expect(printed1040Amount(back, "16")).toBe(year === 2025 ? "2075" : "2023");
    expect(printed1040Amount(back, "25d")).toBe("2500");
    for (const line of ["34", "35a"]) expect(printed1040Amount(back, line)).toBe(refund);
    expect(printed1040Amount(back, "37")).toBe("");
  }
});
