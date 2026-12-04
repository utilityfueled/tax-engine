import { createHash } from "node:crypto";
import { enablePdfCanvas, payerCopy } from "../../fixtures/retirement-copy-b/payer-copy";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inspectEmployerPensionCopyB, readConfirmedPensionCopyB } from "@/lib/ordinary-pension-copy-b";
import { readGuidedEmployerPension } from "@/lib/guided-employer-pension";
import { buildRetirementInputs } from "@/lib/guided-interview-bridge";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { completeRetirementSource } from "../../guided-interview/complete-facts";

afterEach(() => vi.unstubAllGlobals());

it("matches the one Pennsylvania withholding row on a 2025 retiree pension original", async () => {
  enablePdfCanvas();
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "PA";
  state.segmentation.incomeTypes = ["retirement", "social-security"];
  delete state.sectionData["income-w2"];
  const row = { ...completeRetirementSource, payer: "Example Retirement Plan", accountReference: "Test-4490",
    grossDistribution: "10000", taxableAmount: "10000", federalWithheld: "1000", stateTaxReporting: "single" as const,
    state: "PA", stateWithheld: "100.23", stateDistribution: "10000" };
  state.sectionData["income-retirement"] = { entries: [row] };
  const proof = { recipientName: "Jordan A Example", recipientTinLast4: "3333", paStatePayerId: "12345678",
    sourceReference: "Confirmed annual pension original", firstPaymentDate: "2025-01-15", lastPaymentDate: "2025-12-15",
    ownPeriodicEmployerPensionConfirmed: true, noAfterTaxInvestmentOrRolloverConfirmed: true, otherBoxesAndItemsConfirmed: true,
    copyBDelivery: "local-copy-b" as const };
  const file = await payerCopy(2025, false, { withholding: "100.23", payer: "PA 12345678", distribution: "10,000.00" });
  const hash = createHash("sha256").update(new Uint8Array(await file.arrayBuffer())).digest("hex");
  expect(await inspectEmployerPensionCopyB(file, state, proof)).toBe(hash);
  const originals = buildRetirementInputs([row], "single", 2025);
  expect(readGuidedEmployerPension(state, proof, originals).statement.federalWithheld).toBe("1000");
  await expect(inspectEmployerPensionCopyB(await payerCopy(2025, false), state, { ...proof, paStatePayerId: "" })).rejects.toThrow(/payer Copy B/);
  await expect(inspectEmployerPensionCopyB(file, state, { ...proof, paStatePayerId: "12345679" })).rejects.toThrow(/payer Copy B/);
  row.stateWithheld = "100.24";
  await expect(inspectEmployerPensionCopyB(file, state, proof)).rejects.toThrow(/payer Copy B/);
  expect(() => readGuidedEmployerPension(state, proof, originals)).toThrow(/Reconcile the Pennsylvania boxes/);
  row.stateWithheld = "100.23";
  state.segmentation.incomeTypes = ["w2-wages", "retirement"];
  await expect(inspectEmployerPensionCopyB(file, state, proof)).rejects.toThrow(/payer Copy B/);
});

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

it('matches the physical 2026 Ohio pension withholding and rejects a changed Box 14 or Box 15', async () => {
  enablePdfCanvas();
  const state = ordinaryW2Interview(2026);
  state.segmentation.stateCode = 'OH';
  state.segmentation.incomeTypes = ['retirement', 'social-security'];
  delete state.sectionData['income-w2'];
  state.sectionData['income-retirement'] = { entries: [{ ...completeRetirementSource, sourceTaxYear: '2026',
    payer: 'Example Retirement Plan', accountReference: 'Test-4490', grossDistribution: '10000', taxableAmount: '10000',
    federalWithheld: '1000', state: 'OH', stateTaxReporting: 'single', stateWithheld: '100.23', stateDistribution: '10000' }] };
  const file = await payerCopy(2026, false, { withholding: '100.23', payer: 'OH 12345678', distribution: '10,000.00' });
  const owner = { recipientName: 'Jordan A Example', recipientTinLast4: '3333' };
  const expectedRow = { withheld: '100.23', jurisdictionAndPayer: 'OH 12345678', distribution: '10000' };
  const digest = createHash('sha256').update(new Uint8Array(await file.arrayBuffer())).digest('hex');
  await expect(inspectEmployerPensionCopyB(file, state, owner, expectedRow)).resolves.toEqual(digest);
  await expect(inspectEmployerPensionCopyB(file, state, owner, { ...expectedRow, withheld: '100.24' })).rejects.toThrow(/payer Copy B/);
  await expect(inspectEmployerPensionCopyB(file, state, owner, { ...expectedRow, jurisdictionAndPayer: 'OH 12345679' })).rejects.toThrow(/payer Copy B/);
  await expect(inspectEmployerPensionCopyB(file, state, owner)).rejects.toThrow(/payer Copy B/);
});
