// @vitest-environment node
// Spec: spec/federal/ordinary-w2-homeowner.yaml
import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { inspectHomeownerOriginal2026, verifyHomeownerOriginal2026 } from "@/lib/federal-homeowner-original";
import { getCachedWorkspaceDocumentFile } from "@/lib/workspace-document-file-cache";
import { create2026HomeownerCopyB as statement, homeownerCopyB2026Facts as expected } from "../../fixtures/homeowner-copy-b-2026";

vi.mock("@/lib/workspace-document-file-cache", () => ({ getCachedWorkspaceDocumentFile: vi.fn() }));
afterEach(() => vi.mocked(getCachedWorkspaceDocumentFile).mockReset());

it("matches the visible 2026 recipient statement and independently keyed loan facts", async () => {
  await expect(inspectHomeownerOriginal2026(await statement(), expected)).resolves.toBeUndefined();
  const explicitProperty = await statement({ borrowerTin: expected.borrowerTin, box8: expected.propertyAddress,
    box3: expected.box3, box4: "0.00", box5: "0", box6: "0.00", box9: "1", box10: "Escrow: $6,100.00" });
  await expect(inspectHomeownerOriginal2026(explicitProperty, expected)).resolves.toBeUndefined();
  const bytes = await statement({ borrowerTin: expected.borrowerTin });
  for (const mismatch of [
    { lenderName: "Different Mortgage Company" }, { borrowerName: "Jordan P Example" }, { borrowerTin: "221-22-3333" },
    { loanAccountReference: "Loan 0175" }, { propertyAddress: "101 Example Avenue, Harrisburg PA 17101" },
    { box1: "15000.01" }, { box2: "249999.99" }, { box3: "2020-01-16" },
  ]) await expect(inspectHomeownerOriginal2026(bytes, { ...expected, ...mismatch })).rejects.toThrow(/original 2026 Form 1098/i);
});

it("holds other years, unsupported loan controls, and incomplete or ambiguous physical statements", async () => {
  for (const change of [
    { year: "" }, { year: "2025" }, { year: "26" }, { copy: "Copy A" as const }, { corrected: true }, { missingCorrectionBox: true },
    { borrowerTin: "XXX-XX-9999" }, { borrowerTin: "111-22-9999" }, { lenderTin: "" }, { lenderTin: "XX-XXX6789" },
    { account: "" }, { box1: "" }, { box1: "15,00.00" }, { box2: "250000.000" }, { box3: "02/30/2020" },
    { box4: "0.01" }, { box5: "1.00" }, { box6: "0.01" }, { box7: false }, { box7: true, box8: expected.propertyAddress },
    { box9: "2" }, { box11: "01/15/2026" }, { ambiguous: true }, { hidden: true },
    { obscured: true }, { vectorAmount: true }, { extraPage: true },
  ]) await expect(inspectHomeownerOriginal2026(await statement(change), expected)).rejects.toThrow(/original 2026 Form 1098/i);
});

it("binds only the chosen local document ID and exact bytes across confirmation", async () => {
  const cache = vi.mocked(getCachedWorkspaceDocumentFile);
  const original = await statement();
  const documentId = "owned-mortgage-copy-b";
  const sha256 = createHash("sha256").update(original).digest("hex");
  cache.mockResolvedValue(new File([original], "fictional-mortgage-copy-b.pdf"));
  await expect(verifyHomeownerOriginal2026("return-1", documentId, expected)).resolves.toEqual({ documentId, sha256 });
  expect(cache).toHaveBeenCalledWith("return-1", documentId);
  await expect(verifyHomeownerOriginal2026("return-1", documentId, expected, sha256)).resolves.toEqual({ documentId, sha256 });
  await expect(verifyHomeownerOriginal2026("return-1", documentId, { ...expected, box2: "250000.01" }, sha256)).rejects.toThrow();
  cache.mockResolvedValue(new File([await statement({ box10: "different escrow note" })], "fictional-mortgage-copy-b.pdf"));
  await expect(verifyHomeownerOriginal2026("return-1", documentId, expected, sha256)).rejects.toThrow(/changed/i);
  cache.mockResolvedValue(null);
  await expect(verifyHomeownerOriginal2026("return-1", documentId, expected, sha256)).rejects.toThrow(/restore/i);
});
