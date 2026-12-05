// @vitest-environment node
// Spec: spec/federal/guided-covered-stock-sale-paper-original.yaml
import { expect, it } from "vitest";
import { inspectFederalCoveredStockSaleOriginal, readCoveredStockSaleOriginal,
  type CoveredStockSaleOriginalExpectation } from "@/lib/federal-covered-stock-sale-paper-original";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { coveredStockSaleOriginalFixture as statement } from "../../fixtures/covered-stock-sale-original";

const expected = {
  taxYear: 2026, recipientName: "Jordan Example", recipientNameWithMiddle: "Jordan A Example", recipientSsn: "111-22-3333",
  stockSale: {
    taxYear: 2026, accountHolder: "primary", broker: "Independent Example Brokerage", payerTin: "12-3456789",
    accountReference: "65178", statementReference: "source-brokerage-reviewed", recipientLastFour: "3333",
    description: "100 sh Example Common", acquired: "2023-01-02", sold: "2026-06-15", proceeds: "58500", costBasis: "18500",
    basisReportedToIRS: true, holdingPeriod: "long", ordinaryBoxChecked: false, qofBoxChecked: false, marketDiscount: "0",
    washSaleDisallowed: "0", federalWithheld: "0", stateWithheld: "0", adjustmentsRequired: false,
  },
} as const satisfies CoveredStockSaleOriginalExpectation;

it("matches one printed 2026 covered sale to the reviewed source", async () => {
  await expect(inspectFederalCoveredStockSaleOriginal(await statement(), expected)).resolves.toBeUndefined();
  await expect(inspectFederalCoveredStockSaleOriginal(await statement({
    marketDiscount: "", washSale: "", federalWithheld: "",
  }), expected)).resolves.toBeUndefined();
  for (const change of [
    { broker: "Other Brokerage" }, { brokerTin: "12-3456790" }, { recipient: "Other Taxpayer" }, { recipientTin: "111-22-4444" },
    { account: "" }, { account: "11111" }, { description: "Other common stock" }, { acquired: "01/01/2023" },
    { sold: "06/16/2026" }, { proceeds: "58500.01" }, { proceeds: "" }, { basis: "18499.99" }, { basis: "" },
  ] as Record<string, string>[]) {
    await expect(inspectFederalCoveredStockSaleOriginal(await statement(change), expected)).rejects.toThrow(/1099-B/);
  }
});

it("rejects altered, editable, or composite recipient copies", async () => {
  for (const change of [
    { corrected: "X" }, { long: "" }, { short: "X" }, { basisReported: "" }, { form8949Code: "E" }, { gross: "", net: "X" },
    { ordinary: "X" }, { collectibles: "X" }, { qof: "X" }, { noncovered: "X" }, { lossDisallowed: "X" }, { fatca: "X" },
    { marketDiscount: "0.01" }, { washSale: "0.01" }, { federalWithheld: "0.01" },
    { contracts: "1.00" }, { barter: "1.00" }, { brokerCountry: "CA" }, { state: "PA" }, { stateWithheld: "0.01" },
  ] as Record<string, string>[]) {
    await expect(inspectFederalCoveredStockSaleOriginal(await statement(change), expected)).rejects.toThrow(/1099-B/);
  }
  await expect(inspectFederalCoveredStockSaleOriginal(await statement({}, "editable"), expected))
    .rejects.toThrow(/without editable fields/i);
  for (const layout of ["composite", "extra-text", "repeated-lot", "altered-unit"] as const) {
    await expect(inspectFederalCoveredStockSaleOriginal(await statement({}, layout), expected)).rejects.toThrow(/1099-B/);
  }
});

it("holds missing, changed, and cross-workspace originals", async () => {
  const cache = "covered-sale-original-test";
  const documentId = "covered-brokerage-document";
  const file = await statement();
  await cacheWorkspaceDocumentFiles(cache, [{ file, documentId }]);
  try {
    const confirmed = await readCoveredStockSaleOriginal(cache, documentId, expected);
    expect(confirmed.attachment).toEqual({ documentId, sha256: expect.stringMatching(/^[a-f0-9]{64}$/u) });
    expect((await readCoveredStockSaleOriginal(cache, documentId, expected, confirmed.attachment.sha256)).bytes)
      .toEqual(new Uint8Array(await file.arrayBuffer()));
    await expect(readCoveredStockSaleOriginal("other-workspace", documentId, expected, confirmed.attachment.sha256)).rejects.toThrow(/restore/i);
    await cacheWorkspaceDocumentFiles(cache, [{ file: await statement({ acquired: "1/2/2023" }), documentId }]);
    await expect(readCoveredStockSaleOriginal(cache, documentId, expected, confirmed.attachment.sha256)).rejects.toThrow(/changed/i);
    await deleteCachedWorkspaceDocumentFiles(cache, [documentId]);
    await expect(readCoveredStockSaleOriginal(cache, documentId, expected, confirmed.attachment.sha256)).rejects.toThrow(/restore/i);
  } finally {
    await deleteCachedWorkspaceDocumentFiles(cache, [documentId]);
  }
});
