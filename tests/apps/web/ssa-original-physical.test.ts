// @vitest-environment node
// Spec: spec/federal/ordinary-w2-social-security.yaml
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { expect, it } from "vitest";
import { inspectSsaOriginal, readSsaOriginal } from "@/lib/ordinary-ssa-original";

const expected = {
  taxYear: 2025,
  recipient: "Jordan A Example",
  ssn: "111-22-3333",
  benefitsPaid: "20000",
  benefitsRepaid: "0",
  netBenefits: "20000",
  federalWithheld: "500",
  medicarePremiums: "2100",
};

async function statement(
  year: number,
  changes: {
    hiddenWithholding?: boolean;
    partialWithholding?: boolean;
    repeat?: boolean;
    unknown?: boolean;
  } = {},
) {
  const pdf = await PDFDocument.create(),
    page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const put = (x: number, y: number, text: string, size = 8) => page.drawText(text, { x, y, font, size });
  put(
    52,
    706,
    changes.unknown ? "Annual savings statement" : "FORM SSA-1099 - SOCIAL SECURITY BENEFIT STATEMENT",
  );
  put(51, 652, "Box 1. Name");
  put(383, 652, "Box 2. Beneficiary's Social Security Number");
  put(51, 617, "Box 3. Benefits Paid in " + year);
  put(219, 617, "Box 4. Benefits Repaid to SSA in " + year);
  put(383, 617, "Box 5. Net Benefits for " + year);
  put(305, 452, "Box 6. Voluntary Federal Income Tax Withheld");
  put(305, 400, "Box 7. Address");
  put(305, 298, "Box 8. Claim Number");
  put(55, 630, "Jordan A Example");
  put(390, 630, "***-**-3333");
  put(55, 595, "20,000.00");
  put(223, 595, "0.00");
  put(388, 595, "20,000.00");
  put(307, 430, "500.00");
  if (changes.repeat) put(310, 415, "500.00");
  if (changes.partialWithholding)
    page.drawRectangle({ x: 316, y: 427, width: 80, height: 15, color: rgb(1, 1, 1) });
  if (changes.hiddenWithholding)
    page.drawRectangle({ x: 302, y: 427, width: 115, height: 15, color: rgb(1, 1, 1) });
  put(53, 530, "Medicare Part B premiums");
  put(223, 530, "2,100.00");
  return new File([Uint8Array.from(await pdf.save())], "fictional-SSA-1099.pdf", { type: "application/pdf" });
}

it.each([2025, 2026])("matches the visible beneficiary and benefit boxes for %i", async (year) => {
  const source = await statement(year);
  const facts = { ...expected, taxYear: year };
  await expect(inspectSsaOriginal(source, facts)).resolves.toBeUndefined();
  for (const changed of [
    { taxYear: year - 1 },
    { recipient: "Jordan B Example" },
    { ssn: "111-22-3334" },
    { benefitsPaid: "20000.01" },
    { benefitsRepaid: "0.01" },
    { netBenefits: "19999.99" },
    { federalWithheld: "500.01" },
    { medicarePremiums: "2099.99" },
  ]) {
    await expect(inspectSsaOriginal(source, { ...facts, ...changed })).rejects.toThrow(/original SSA-1099/i);
  }
});
it.each([{ hiddenWithholding: true }, { partialWithholding: true }, { repeat: true }, { unknown: true }])(
  "holds a concealed, ambiguous or unrelated statement",
  async (changes) => {
    await expect(inspectSsaOriginal(await statement(2025, changes), expected)).rejects.toThrow(
      /original SSA-1099/i,
    );
  },
);

it("recognizes a beneficiary statement named SSA-1099 without seeding a historical sample", async () => {
  const { prepareUploadableFiles } = await import("@/lib/uploaded-document-detection");
  const { createWorkspaceRecord, ingestFilesIntoWorkspace, confirmWorkspaceDocumentTaxYear } =
    await import("@/lib/workspace-storage");
  const file = new File([await statement(2026)], "SSA-1099.pdf", { type: "application/pdf" });
  const files = await prepareUploadableFiles([file]);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("ssa-retirement"), files);
  expect(workspace.documents[0]).toMatchObject({
    kind: "ssa-1099",
    matchedFixtureId: null,
    taxYear: null,
    detectedFacts: [],
    seededFactIds: [],
  });
  const confirmed = confirmWorkspaceDocumentTaxYear(workspace, workspace.documents[0].id, 2026);
  expect(confirmed.documents[0].taxYear).toBe(2026);
});

it("rereads only the bound SSA statement from its original workspace", async () => {
  const { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } =
    await import("@/lib/workspace-document-file-cache");
  const scope = "ssa-retirement-fixture";
  const documentId = "original-ssa";
  const file = await statement(2025);
  await cacheWorkspaceDocumentFiles(scope, [{ file, documentId }]);
  try {
    const original = await readSsaOriginal(scope, documentId, expected);
    const restored = await readSsaOriginal(scope, documentId, expected, original.attachment.sha256);
    expect(restored.bytes).toEqual(new Uint8Array(await file.arrayBuffer()));
    await expect(
      readSsaOriginal(scope + "-other", documentId, expected, original.attachment.sha256),
    ).rejects.toThrow(/restore/i);
    await cacheWorkspaceDocumentFiles(scope, [{ file: await statement(2026), documentId }]);
    await expect(readSsaOriginal(scope, documentId, expected, original.attachment.sha256)).rejects.toThrow(
      /changed/i,
    );
  } finally {
    await deleteCachedWorkspaceDocumentFiles(scope, [documentId]);
  }
});
