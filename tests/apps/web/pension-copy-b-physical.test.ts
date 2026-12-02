import { createHash } from "node:crypto";
import { enablePdfCanvas, payerCopy } from "../../fixtures/retirement-copy-b/payer-copy";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inspectEmployerPensionCopyB, readConfirmedPensionCopyB } from "@/lib/ordinary-pension-copy-b";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { completeRetirementSource } from "../../guided-interview/complete-facts";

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
