import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { PDFDocument } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inspectEmployerPensionCopyB, readConfirmedPensionCopyB } from "@/lib/ordinary-pension-copy-b";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { completeRetirementSource } from "../../guided-interview/complete-facts";

// Unfilled Copy B, page 4 of each official IRS Form 1099-R, with empty widgets
// removed to model the printed statement that a payer sends to its recipient.
async function payerCopy(year: 2025 | 2026, ira: boolean) {
  const blank = await readFile(new URL(`../../fixtures/retirement-copy-b/blank-${year}.pdf`, import.meta.url));
  const doc = await PDFDocument.load(blank);
  const page = doc.getPage(0);
  const draw = (text: string, x: number, y: number) => page.drawText(text, { x, y, size: 9 });
  draw("Example Retirement Plan", 54, 727);
  draw("12-3456789", 53, 617);
  draw("***-**-3333", 175, 617);
  draw("Jordan A Example", 54, 584);
  draw("Test-4490", 54, 437);
  draw("10,000.00", 310, 725);
  draw("10,000.00", 310, year === 2025 ? 689 : 695);
  draw("1,000.00", 410, year === 2025 ? 617 : 635);
  draw("7", 300, year === 2025 ? 533 : 557);
  if (ira) draw("X", year === 2025 ? 379 : 366, year === 2025 ? 531 : 558);
  return new File([Uint8Array.from(await doc.save())], `fictional-1099-r-${year}.pdf`, { type: "application/pdf" });
}

function enablePdfCanvas() {
  const webRequire = createRequire(new URL("../../../apps/web/package.json", import.meta.url));
  const pdfRequire = createRequire(webRequire.resolve("pdfjs-dist/package.json"));
  const { createCanvas } = pdfRequire("@napi-rs/canvas");
  vi.stubGlobal("document", { createElement: (tag: string) => {
    if (tag !== "canvas") throw new Error("Expected the retirement statement raster canvas");
    return createCanvas(1, 1);
  } });
}

afterEach(() => vi.unstubAllGlobals());

describe.each([2025, 2026] as const)("Form 1099-R for %i", year => {
  it("reopens the verified payer Copy B and distinguishes pension from IRA", async () => {
    enablePdfCanvas();
    const state = ordinaryW2Interview(year);
    const row = { ...completeRetirementSource, sourceTaxYear: String(year), payer: "Example Retirement Plan",
      accountReference: "Test-4490", grossDistribution: "10000", taxableAmount: "10000", federalWithheld: "1000" };
    state.sectionData["income-retirement"] = { entries: [row] };
    const proof = { recipientName: "Jordan A Example", recipientTinLast4: "3333", copyBDelivery: "local-copy-b" as const };
    for (const ira of [false, true]) {
      const file = await payerCopy(year, ira);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const hash = createHash("sha256").update(bytes).digest("hex");
      row.isIraSepSimple = !ira;
      await expect(inspectEmployerPensionCopyB(file, state, proof)).rejects.toThrow(/payer Copy B/);
      row.isIraSepSimple = ira;
      expect(await inspectEmployerPensionCopyB(file, state, proof)).toBe(hash);
      const workspace = `fictional-retirement-${year}-${ira}`;
      const documentId = "pension-copy-b:" + hash;
      await cacheWorkspaceDocumentFiles(workspace, [{ file, documentId }]);
      try {
        const saved = { ...proof, copyBSha256: hash };
        expect(await readConfirmedPensionCopyB(state, saved, workspace)).toEqual(bytes);
        row.federalWithheld = "1000.01";
        await expect(readConfirmedPensionCopyB(state, saved, workspace)).rejects.toThrow(/payer Copy B/);
        row.federalWithheld = "1000";
      } finally {
        await deleteCachedWorkspaceDocumentFiles(workspace, [documentId]);
      }
    }
  });
});
