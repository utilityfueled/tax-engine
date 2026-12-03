// Spec: spec/federal/ordinary-social-security-only-refund.yaml#private-saved-ssa-1099-and-first-original-return.
import { readFile } from "node:fs/promises";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { expect, it } from "vitest";
import { emptyGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { confirmSocialSecurityOnlyPaper, prepareSavedSocialSecurityOnlyPaper, readConfirmedSocialSecurityOnlyPaper } from "@/lib/saved-social-security-only-paper";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { completeSocialSecuritySource, completeSocialSecurityTreatment } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
import { saveAndReopen } from "./pa-private-paper-sources";

async function ssaFile(withholding = "1,388.49") {
  const pdf = await PDFDocument.create(), page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [x, y, text] of [
    [52, 706, "FORM SSA-1099 - SOCIAL SECURITY BENEFIT STATEMENT"], [51, 652, "Box 1. Name"],
    [383, 652, "Box 2. Beneficiary's Social Security Number"], [51, 617, "Box 3. Benefits Paid in 2025"],
    [219, 617, "Box 4. Benefits Repaid to SSA in 2025"], [383, 617, "Box 5. Net Benefits for 2025"],
    [305, 452, "Box 6. Voluntary Federal Income Tax Withheld"], [305, 400, "Box 7. Address"], [305, 298, "Box 8. Claim Number"],
    [55, 630, "Jordan A Example"], [390, 630, "***-**-3333"], [55, 595, "19,620.60"], [223, 595, "0.00"],
    [388, 595, "19,620.60"], [307, 430, withholding], [53, 530, "Medicare Part B premiums"], [223, 530, "2,100.00"],
  ] as const) page.drawText(text, { x, y, font, size: 8 });
  return new File([Uint8Array.from(await pdf.save())], "SSA-1099.pdf", { type: "application/pdf" });
}

async function saved(id: string, senior = true) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.incomeTypes = ["social-security"];
  delete state.sectionData["income-w2"];
  const person = state.sectionData["personal-info"];
  if (!person) throw new Error("Expected applicant");
  person.dateOfBirth = senior ? "1959-04-12" : "1961-01-02";
  state.sectionData["income-social-security"] = { ...completeSocialSecurityTreatment, netBenefits: "", federalWithheld: "",
    entries: [{ ...completeSocialSecuritySource, recipient: "Jordan A Example", benefitsPaid: "19620.60", netBenefits: "19620.60", federalWithheld: "1388.49" }] };
  const original = await ssaFile(), workspace = createWorkspaceRecord(id);
  workspace.returnSummary.targetTaxYear = 2025;
  workspace.documents = [{ id: "ssa-original", name: original.name, size: original.size, kind: "ssa-1099", taxYear: 2025,
    uploadedAt: "2026-12-03T12:00:00Z", coverage: "supported", label: "SSA-1099", notes: "", matchedFixtureId: null, seededFactIds: [] }];
  await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId: "ssa-original", file: original }]);
  const draft = { ssaDocumentId: "ssa-original", checkedAllSourcesThrough: "2025-12-31", firstOriginalConfirmed: true,
    occupation: "Retired", paperConfirmed: true, homeConfirmed: true, electionFund: false, retirement: { recipientSsn: "111-22-3333", medicarePremiums: "2100",
      retirementOnlyConfirmed: true, noOtherItemsConfirmed: true } };
  const confirmation = await confirmSocialSecurityOnlyPaper(state, draft, workspace, workspace.id);
  state.federalOrdinaryPaperDraft = { ...emptyGuidedFederalOrdinaryPaperDraft(), socialSecurityOnly: confirmation };
  return { state: saveAndReopen(workspace.id, state), workspace, original, draft, cacheWorkspaceId: workspace.id,
    firstOriginalReview: { workspaceId: workspace.id, sourceConfirmation: confirmation.confirmation, firstOriginalConfirmed: true as const },
    template: await readFile("forms/blank/2025/f1040.pdf"), schedule1ATemplate: await readFile("forms/blank/2025/f1040s1a.pdf"),
    refundWithoutBank: { taxYear: 2025 as const, refundAmount: "1388", confirmed: true as const } };
}

it("reopens the saved SSA-only refund and prints the identified 1040 with the unchanged original", async () => {
  const args = await saved("ssa-only-senior");
  try {
    const { form1040, schedule1A, benefitsWorksheet, ssaOriginal } = await prepareSavedSocialSecurityOnlyPaper(args);
    expect(ssaOriginal).toEqual(new Uint8Array(await args.original.arrayBuffer()));
    const [front, back] = await printedRows(form1040, [1, 2]);
    expect(front.some(row => row.str.trim() === "Jordan A")).toBe(true);
    expect(front.filter(row => row.str.trim() === "19621" && row.transform[4] >= 252 && row.transform[4] < 324 &&
      row.transform[5] >= 126 && row.transform[5] < 138)).toHaveLength(1);
    expect(printed1040Amount(front, "6b")).toBe("0");
    expect(printed1040Amount(front, "1z")).toBe("");
    expect(printed1040Amount(front, "5b")).toBe("");
    expect(printed1040Amount(back, "24")).toBe("0");
    const line25b = back.find(row => row.str.trim() === "25b");
    expect(back.find(row => line25b && row.transform[4] > 407 && row.transform[4] < 480 &&
      Math.abs(row.transform[5] - line25b.transform[5]) < 3)?.str.trim()).toBe("1388");
    expect(printed1040Amount(back, "35a")).toBe("1388");
    expect(printed1040Amount(back, "37")).toBe("");
    expect(schedule1A?.length).toBeGreaterThan(0);
    expect(benefitsWorksheet.length).toBeGreaterThan(0);
  } finally { await deleteCachedWorkspaceDocumentFiles(args.cacheWorkspaceId); }
});

it("holds conflicting originals, stale facts and an unreviewed original filing", async () => {
  const args = await saved("ssa-only-standard", false);
  try {
    const { workspace, state, draft, cacheWorkspaceId } = args;
    const originalDoc = workspace.documents[0];
    const ignored = { ...workspace, documents: [originalDoc, { ...originalDoc, id: "history", taxYear: 2024 },
      { ...originalDoc, id: "training", kind: "training-scenario" as const }, { ...originalDoc, id: "guided:current", kind: "w2" as const }] };
    expect(readConfirmedSocialSecurityOnlyPaper(state, ignored)?.result.schedule1A).toBeUndefined();
    const packet = await prepareSavedSocialSecurityOnlyPaper({ ...args, workspace: ignored, schedule1ATemplate: undefined });
    expect(packet.schedule1A).toBeUndefined();
    for (const extra of [{ ...originalDoc, taxYear: null }, { ...originalDoc, kind: "w2" as const }, originalDoc]) {
      const conflict = { ...workspace, documents: [originalDoc, { ...extra, id: "extra" }] };
      expect(readConfirmedSocialSecurityOnlyPaper(state, conflict)).toBeNull();
    }
    await expect(confirmSocialSecurityOnlyPaper(state, { ...draft, firstOriginalConfirmed: false }, workspace, cacheWorkspaceId)).rejects.toThrow(/first original/i);
    await expect(confirmSocialSecurityOnlyPaper(state, { ...draft, checkedAllSourcesThrough: "2025-12-30" }, workspace, cacheWorkspaceId)).rejects.toThrow(/december 31/i);
    expect(readConfirmedSocialSecurityOnlyPaper({ ...state, taxYear: 2026 }, workspace)).toBeNull();
    const changed = structuredClone(state);
    const statement = changed.sectionData["income-social-security"]?.entries?.[0];
    if (!statement) throw new Error("Expected benefit original");
    statement.federalWithheld = "1388.48";
    expect(readConfirmedSocialSecurityOnlyPaper(changed, workspace)).toBeNull();
    await cacheWorkspaceDocumentFiles(cacheWorkspaceId, [{ documentId: originalDoc.id, file: await ssaFile("1,388.48") }]);
    await expect(prepareSavedSocialSecurityOnlyPaper(args)).rejects.toThrow(/original SSA-1099 has changed/i);
  } finally { await deleteCachedWorkspaceDocumentFiles(args.cacheWorkspaceId); }
});

it("requires a fresh no-prior-filing affirmation for the current saved return and source", async () => {
  const args = await saved("ssa-only-first-original");
  try {
    const { state, workspace } = args;
    const savedConfirmation = state.federalOrdinaryPaperDraft?.socialSecurityOnly;
    expect(savedConfirmation?.firstOriginalConfirmed).toBe(true);
    expect(readConfirmedSocialSecurityOnlyPaper(state, workspace)).not.toBeNull();
    await expect(prepareSavedSocialSecurityOnlyPaper({ ...args, firstOriginalReview: undefined }))
      .rejects.toThrow(/confirm again that you have not filed/i);
    if (!savedConfirmation?.confirmation) throw new Error("Expected saved source proof");
    const firstOriginalReview = { workspaceId: workspace.id, sourceConfirmation: savedConfirmation.confirmation, firstOriginalConfirmed: true as const };
    await expect(prepareSavedSocialSecurityOnlyPaper({ ...args, firstOriginalReview: { ...firstOriginalReview, workspaceId: "other-return" } }))
      .rejects.toThrow(/confirm again that you have not filed/i);
    await expect(prepareSavedSocialSecurityOnlyPaper({ ...args, firstOriginalReview: { ...firstOriginalReview, sourceConfirmation: "old-source" } }))
      .rejects.toThrow(/confirm again that you have not filed/i);
    expect((await prepareSavedSocialSecurityOnlyPaper({ ...args, firstOriginalReview })).form1040).toBeTruthy();
  } finally { await deleteCachedWorkspaceDocumentFiles(args.cacheWorkspaceId); }
});
