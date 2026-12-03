import { readFile } from "node:fs/promises";
import { AnnotationFlags, PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { expect, it } from "vitest";
import { inspectFederalBankPaperOriginal } from "../../../apps/web/src/lib/federal-bank-paper-original";
import { confirmTwoEmployerPaperDraft, inspectTwoEmployerBankOriginal, readSavedBankCopy } from "@/lib/guided-two-employer-paper";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { ohioPrivateTwoW2Guided } from "../../fixtures/oh-private-two-w2-guided";

const expected = {
  taxYear: 2025 as const, recipientName: "Jordan A Example", recipientSsn: "111-22-3333",
  bank: { payer: "Fictional Domestic Bank", payerTin: "12-3814267", accountReference: "2187", interestIncome: "1500.01" },
};
const prefix = "topmostSubform[0].CopyB[0].";

it("reopens the matched bank original and requires the same bytes before printing", async () => {
  const state = ohioPrivateTwoW2Guided({ interest: "1500.01" });
  const interest = state.sectionData["income-investments"]?.interestEntries[0];
  if (!interest || !state.federalOrdinaryPaperDraft) throw new Error("Missing the bank and two employer originals");
  Object.assign(interest, expected.bank);
  const workspace = createWorkspaceRecord("official-bank-original");
  workspace.returnSummary.targetTaxYear = 2025;
  workspace.documents = [{ id: "bank-copy", taxYear: 2025, kind: "1099-int", name: "annual-statement.pdf", size: 1024,
    coverage: "supported", label: "Interest", uploadedAt: "2026-01-31", notes: "", matchedFixtureId: null, seededFactIds: [] }];
  const documentId = workspace.documents[0].id;
  const draft = { ...state.federalOrdinaryPaperDraft, bankCopyDocumentId: documentId };
  try {
    await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file: await original("native") }]);
    const bankAttachment = await inspectTwoEmployerBankOriginal(state, workspace, workspace.id, draft);
    expect(bankAttachment?.sha256).toMatch(/^[a-f0-9]{64}$/u);
    state.federalOrdinaryPaperDraft = confirmTwoEmployerPaperDraft(state, { ...draft, bankAttachment }, workspace);
    const restored = parseGuidedFlowState(JSON.stringify(state));
    if (!restored) throw new Error("The confirmed return did not reopen");
    await expect(readSavedBankCopy(restored, workspace.id)).resolves.toBeUndefined();
    await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file: await original("printed") }]);
    await expect(readSavedBankCopy(restored, workspace.id)).rejects.toThrow("has changed");
    await deleteCachedWorkspaceDocumentFiles(workspace.id);
    await expect(readSavedBankCopy(restored, workspace.id)).rejects.toThrow("Restore the original bank Form 1099-INT");
  } finally { await deleteCachedWorkspaceDocumentFiles(workspace.id); }
});
const values = [
  ["CopyBHeader[0].CalendarYear2_1[0]", "2025", 433, 689],
  ["LeftColumn[0].f2_1[0]", "Fictional Domestic Bank", 54, 705],
  ["LeftColumn[0].f2_2[0]", "12-3814267", 54, 627],
  ["LeftColumn[0].f2_3[0]", "111-22-3333", 176, 627],
  ["LeftColumn[0].f2_4[0]", "Jordan A Example", 54, 590],
  ["LeftColumn[0].f2_7[0]", "2187", 54, 444],
  ["RghtColumn[0].Box1[0].f2_9[0]", "1,500.01", 305, 688],
] as const;
type Variant = "native" | "address" | "ambiguous-payer" | "printed" | "packet" | "hidden" | "wrong-copy" | "conflict" | "ink" | "fatca" | "corrected" | "box5" | "state" | "unexpected" | "blank";
async function original(variant: Variant) {
  const pdf = await PDFDocument.load(await readFile("sample-documents/downloads/irs-1099-int-2024.pdf"));
  const form = pdf.getForm();
  for (const [field, value] of values) form.getTextField(prefix + field).setText(value);
  if (variant === "address" || variant === "ambiguous-payer") {
    const institution = variant === "address" ? "Fictional Domestic Bank" : "Fictional Domestic Bank\nSecond Financial Institution";
    form.getTextField(prefix + values[1][0]).setText(institution + "\n123 Example Street\nExample City, PA 17101");
  }
  if (variant === "hidden") form.getTextField(prefix + values[6][0]).acroField.getWidgets()[0].setFlag(AnnotationFlags.Hidden);
  if (variant === "fatca" || variant === "corrected") {
    const field = variant === "fatca" ? "LeftColumn[0].c2_2[0]" : "CopyBHeader[0].c2_1[0]";
    form.getCheckBox(prefix + field).check();
  }
  if (variant === "state") form.getTextField(prefix + "RghtColumn[0].Boxes15_16_17[0].f2_23[0]").setText("PA");
  if (variant === "box5") form.getTextField(prefix + "RghtColumn[0].Box5[0].f2_13[0]").setText("0.01");
  form.updateFieldAppearances(await pdf.embedFont(StandardFonts.Helvetica));
  const out = await PDFDocument.create();
  const [page] = await out.copyPages(pdf, [variant === "wrong-copy" ? 2 : 3]);
  out.addPage(page);
  if (variant === "packet") out.addPage();
  if (variant === "printed" || variant === "blank") {
    page.node.delete(PDFName.of("Annots"));
    if (variant === "printed") {
      const font = await out.embedFont(StandardFonts.Helvetica);
      for (const [, value, x, y] of values) page.drawText(value, { x, y, size: 8, font });
    }
  }
  if (variant === "conflict") page.drawText("1,500.00", { x: 306, y: 687, size: 8 });
  if (variant === "ink") page.drawRectangle({ x: 406, y: 595, width: 5, height: 4 });
  if (variant === "unexpected") page.drawText("Separate interest statement", { x: 50, y: 290, size: 9 });
  return new File([new Uint8Array(await out.save())], "unlabeled-file.pdf", { type: "application/pdf" });
}

// Spec: spec/federal/ordinary-bank-paper-original.yaml
it("matches a filled official recipient Copy B under an arbitrary filename", async () => {
  await expect(inspectFederalBankPaperOriginal(await original("native"), expected)).resolves.toBeUndefined();
});
it("matches the institution followed by its domestic mailing address", async () => {
  await expect(inspectFederalBankPaperOriginal(await original("address"), expected)).resolves.toBeUndefined();
});
it("matches visibly printed interest cents on the actual official single sheet", async () => {
  await expect(inspectFederalBankPaperOriginal(await original("printed"), expected)).resolves.toBeUndefined();
});
it.each(["packet", "ambiguous-payer", "hidden", "wrong-copy", "conflict", "ink", "fatca", "corrected", "box5", "state", "unexpected", "blank"] as const)(
  "holds an inconsistent or unsupported physical original (%s)", async variant => {
    await expect(inspectFederalBankPaperOriginal(await original(variant), expected)).rejects.toThrow();
  });
it.each([
  { taxYear: 2026 as const }, { recipientName: "Jordan B Example" }, { recipientSsn: "111-22-3334" },
  { bank: { ...expected.bank, payer: "Different Bank" } }, { bank: { ...expected.bank, payerTin: "12-3814268" } },
  { bank: { ...expected.bank, payerTin: undefined } }, { bank: { ...expected.bank, accountReference: "2197" } },
  { bank: { ...expected.bank, interestIncome: "1500.00" } },
])("requires a complete identity and exact unrounded cents (%j)", async change => {
  await expect(inspectFederalBankPaperOriginal(await original("native"), { ...expected, ...change })).rejects.toThrow();
});
