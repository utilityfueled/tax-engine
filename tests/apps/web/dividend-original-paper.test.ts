// @vitest-environment node
// Spec: spec/federal/ordinary-w2-qualified-dividend-paper.yaml
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { inspectFederalDividendOriginal } from "@/lib/federal-dividend-paper-original";

import { originalDividendStatement as statement } from "../../fixtures/ordinary-dividend-original";

const facts = {
  taxYear: 2026 as const,
  recipientName: "Jordan A Example",
  recipientSsn: "111-22-3333",
  dividend: {
    payer: "Domestic Corporation",
    payerTin: "12-3456789",
    accountReference: "2187",
    ordinaryDividends: "1000",
    qualifiedDividends: "600",
    totalCapitalGainDistributions: "0",
    federalWithheld: "120.50",
  },
};

it("matches the printed annual recipient and Box 4 against the saved facts", async () => {
  await expect(inspectFederalDividendOriginal(await statement(), facts)).resolves.toBeUndefined();
  for (const change of [
    { year: "2025" },
    { payer: "Other Company" },
    { ein: "12-3456788" },
    { ssn: "XXX-XX-3339" },
    { ssn: "1112-2-3333" },
    { name: "Other Person" },
    { account: "3377" },
    { "1a": "999.99" },
    { "1b": "599.99" },
    { "4": "120.51" },
    { "5": "30" },
  ]) {
    await expect(
      inspectFederalDividendOriginal(await statement(change as Record<string, string>), facts),
    ).rejects.toThrow(/1099-DIV/);
  }
});

it("keeps the original in the correct workspace and detects a replacement on reopening", async () => {
  const { readDividendOriginal } = await import("@/lib/federal-dividend-paper-original");
  const { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } =
    await import("@/lib/workspace-document-file-cache");
  const { prepareUploadableFiles } = await import("@/lib/uploaded-document-detection");
  const { createWorkspaceRecord, ingestFilesIntoWorkspace, confirmWorkspaceDocumentTaxYear } =
    await import("@/lib/workspace-storage");
  const file = await statement();
  const workspace = ingestFilesIntoWorkspace(
    createWorkspaceRecord("dividend-holder"),
    await prepareUploadableFiles([file]),
  );
  const doc = workspace.documents[0];
  expect(doc).toMatchObject({ kind: "1099-div", matchedFixtureId: null, taxYear: null, detectedFacts: [] });
  expect(confirmWorkspaceDocumentTaxYear(workspace, doc.id, 2026).documents[0].taxYear).toBe(2026);
  await cacheWorkspaceDocumentFiles(workspace.id, [{ file, documentId: doc.id }]);
  try {
    const confirmed = await readDividendOriginal(workspace.id, doc.id, facts);
    expect(
      (await readDividendOriginal(workspace.id, doc.id, facts, confirmed.attachment.sha256)).bytes,
    ).toEqual(new Uint8Array(await file.arrayBuffer()));
    await expect(
      readDividendOriginal("other-holder", doc.id, facts, confirmed.attachment.sha256),
    ).rejects.toThrow(/restore/i);
    await cacheWorkspaceDocumentFiles(workspace.id, [
      { file: await statement({ "4": "120.51" }), documentId: doc.id },
    ]);
    await expect(
      readDividendOriginal(workspace.id, doc.id, facts, confirmed.attachment.sha256),
    ).rejects.toThrow(/changed/i);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(workspace.id, [doc.id]);
  }
});

it("checks a 2025 current-year recipient copy and an explicit zero qualified dividend", async () => {
  const file = await statement({ year: "2025", "1b": "", "4": "", account: "", ssn: "111-22-3333" });
  await expect(
    inspectFederalDividendOriginal(file, {
      ...facts,
      taxYear: 2025,
      dividend: { ...facts.dividend, qualifiedDividends: "0", federalWithheld: "0" },
    }),
  ).resolves.toBeUndefined();
});

it("reads the editable official recipient copy and holds another copy or a marked election", async () => {
  const source = await PDFDocument.load(await readFile("sample-documents/downloads/irs-1099-div-2024.pdf"));
  const form = source.getForm(),
    prefix = "topmostSubform[0].CopyB[0].";
  for (const [key, value] of Object.entries({
    "CopyHeader[0].CalendarYear[0].f2_1[0]": "2026",
    "LeftCol[0].f2_2[0]": "Domestic Corporation",
    "LeftCol[0].f2_3[0]": "12-3456789",
    "LeftCol[0].f2_4[0]": "XXX-XX-3333",
    "LeftCol[0].f2_5[0]": "Jordan A Example",
    "LeftCol[0].f2_8[0]": "2187",
    "RghtCol[0].f2_9[0]": "1000.00",
    "RghtCol[0].f2_10[0]": "600.00",
    "RghtCol[0].f2_18[0]": "120.50",
  }))
    form.getTextField(prefix + key).setText(value);
  async function copy(index: number) {
    form.updateFieldAppearances();
    const out = await PDFDocument.create();
    const [page] = await out.copyPages(source, [index]);
    out.addPage(page);
    return new File([Uint8Array.from(await out.save())], "DIV.pdf", { type: "application/pdf" });
  }
  await expect(inspectFederalDividendOriginal(await copy(3), facts)).resolves.toBeUndefined();
  await expect(inspectFederalDividendOriginal(await copy(4), facts)).rejects.toThrow(/1099-DIV/);
  form.getCheckBox(prefix + "CopyHeader[0].c2_1[0]").check();
  await expect(inspectFederalDividendOriginal(await copy(3), facts)).rejects.toThrow(/1099-DIV/);
});

it("accepts the optional official recipient instructions and holds unrelated appended pages", async () => {
  const source = await PDFDocument.load(await readFile("sample-documents/downloads/irs-1099-div-2024.pdf"));
  for (const index of [4, 2]) {
    const doc = await PDFDocument.load(await (await statement()).arrayBuffer());
    const [page] = await doc.copyPages(source, [index]);
    doc.addPage(page);
    const file = new File([Uint8Array.from(await doc.save())], "dividend-and-instructions.pdf", {
      type: "application/pdf",
    });
    if (index === 4) await expect(inspectFederalDividendOriginal(file, facts)).resolves.toBeUndefined();
    else await expect(inspectFederalDividendOriginal(file, facts)).rejects.toThrow(/1099-DIV/);
  }
});

it.each(["corrected", "fatca"])(
  "holds a flattened dividend statement with its %s box marked",
  async (flag) => {
    await expect(inspectFederalDividendOriginal(await statement({ [flag]: "X" }), facts)).rejects.toThrow(
      /1099-DIV/,
    );
  },
);
