// @vitest-environment jsdom
/** Spec: spec/federal/ordinary-covered-stock-sale.yaml. */
import { createHash } from "node:crypto";
import { createElement } from "react";
import { expect, it, vi } from "vitest";
import { ordinaryCoveredStockSale } from "../../fixtures/ordinary-covered-stock-sale";
import { ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedCoveredStockSaleReturn, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { rehearsalBlankFile } from "@/lib/private-paper-rehearsal";
import { workspaceMatchesOrdinaryW2Original } from "@/lib/ordinary-w2-workspace-original";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import { getCachedWorkspaceDocumentFile } from "@/lib/workspace-document-file-cache";
import { mountGuidedPanel } from "./guided-panel-dom";

vi.mock("@/lib/workspace-document-file-cache", async load => ({
  ...await load<typeof import("@/lib/workspace-document-file-cache")>(),
  getCachedWorkspaceDocumentFile: vi.fn(),
}));

function guidedSale(year: 2025 | 2026, proceeds = "50000.42") {
  const base = ordinaryCoveredStockSale(year);
  const { stockSale } = base.sources;
  const state = base.state;
  state.segmentation.incomeTypes.push("investments");
  state.sectionData.review = { ...state.sectionData.review, qof2026Disclosure: false };
  const broker = { broker: stockSale.broker, payerTin: stockSale.payerTin, accountReference: stockSale.accountReference,
    accountHolder: "primary" as const, sourceTaxYear: String(year), sourceId: stockSale.statementReference,
    stateTaxReporting: "none" as const, stateWithheld: "0", federalWithheld: "0",
    transactions: [{ description: stockSale.description, dateAcquired: stockSale.acquired, dateSold: stockSale.sold,
      proceeds, costBasis: stockSale.costBasis, holdingPeriod: "long" as const, specialGainCharacter: "ordinary" as const,
      sourceClassificationConfirmed: true, basisReportedToIRS: true, digitalAsset: false, washSale: false, washSaleDisallowed: "0", adjustments: "0" }] };
  const investment = { interestEntries: [], dividendEntries: [], brokerageEntries: [broker] };
  state.sectionData["income-investments"] = investment;
  const proof = { recipientLastFour: stockSale.recipientLastFour, marketDiscount: "0", ordinaryBoxChecked: false,
    qofBoxChecked: false, adjustmentsRequired: false, onlyWagesAndCoveredSaleConfirmed: true, noCapitalLossCarryoverConfirmed: true, noQofElectionConfirmed: true };
  const draft = { ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null, coveredStockSale: proof };
  return { state, draft, broker, investment, stockSale };
}

it.each([2025, 2026] as const)("binds the original Form 1099-B after reopening the %s filing copy", year => {
  const { state, draft, stockSale } = guidedSale(year);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  expect(reopened).toBeTruthy();
  const prepared = prepareGuidedCoveredStockSaleReturn(reopened!);
  expect(prepared?.sources.stockSale).toEqual(stockSale);
  expect(prepared?.workpaper.originalStockSale).toEqual(stockSale);
  expect(prepareGuidedFederalOrdinaryPaperReturn(reopened!)).toBeNull();
  const [broker] = reopened!.sectionData["income-investments"]!.brokerageEntries;
  broker.transactions[0].costBasis = "10001.42";
  expect(prepareGuidedCoveredStockSaleReturn(reopened!)).toBeNull();
});

function brokerageDocument(): WorkspaceDocumentRecord {
  return {
    id: "broker-original", taxYear: 2026, name: "broker-2026.pdf", size: 1, uploadedAt: "2026-12-01",
    kind: "1099-b", coverage: "partially-supported", label: "1099-B", notes: "", matchedFixtureId: null, seededFactIds: [],
  };
}

/** Spec: spec/federal/guided-covered-stock-sale-paper-original.yaml#verified-copy-binding. */
it("binds only one checked 2026 Form 1099-B document to the reopened estimate", () => {
  const { state, draft } = guidedSale(2026);
  const document = brokerageDocument();
  const selection = { ...draft, coveredStockSaleCopyDocumentId: document.id };
  const attachment = { documentId: document.id, sha256: "b".repeat(64) };
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, selection)).toThrow(/original Form 1099-B/);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...selection, coveredStockSaleAttachment: attachment,
  });
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  const prepared = reopened && prepareGuidedCoveredStockSaleReturn(reopened);
  expect(prepared?.paper.originalCoveredStockSaleCopy).toEqual(attachment);
  if (!prepared) throw new Error("Expected saved covered sale estimate");
  const workspace = createWorkspaceRecord("fictional-wage-and-brokerage");
  workspace.returnSummary.targetTaxYear = 2026;
  workspace.documents = [document];
  expect(workspaceMatchesOrdinaryW2Original(workspace, prepared.paper)).toBe(true);
  workspace.documents.push({ ...document, id: "other-broker-original" });
  expect(workspaceMatchesOrdinaryW2Original(workspace, prepared.paper)).toBe(false);
  workspace.documents = [];
  expect(workspaceMatchesOrdinaryW2Original(workspace, prepared.paper)).toBe(false);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const separate = prepareGuidedCoveredStockSaleReturn(state);
  expect(separate?.paper.originalCoveredStockSaleCopy).toBeUndefined();
  if (!separate) throw new Error("Expected separate-paper covered sale estimate");
  expect(workspaceMatchesOrdinaryW2Original(workspace, separate.paper)).toBe(true);
  workspace.documents = [document];
  expect(workspaceMatchesOrdinaryW2Original(workspace, separate.paper)).toBe(false);
});

/** Spec: spec/federal/guided-covered-stock-sale-paper-original.yaml#verified-copy-binding. */
it("withdraws the stock estimate if the confirmed brokerage file changes in this browser", async () => {
  const { state, draft } = guidedSale(2026);
  const document = brokerageDocument();
  const bytes = new TextEncoder().encode("previously checked broker original");
  const makeFile = (content: typeof bytes) => ({ arrayBuffer: async () => content.buffer }) as File;
  const workspace = createWorkspaceRecord("fictional-covered-sale-replay");
  workspace.returnSummary.targetTaxYear = 2026;
  workspace.documents = [document];
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...draft, coveredStockSaleCopyDocumentId: document.id,
    coveredStockSaleAttachment: { documentId: document.id, sha256: createHash("sha256").update(bytes).digest("hex") },
  }, undefined, workspace);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  if (!reopened) throw new Error("Expected saved covered stock sale");
  const cache = vi.mocked(getCachedWorkspaceDocumentFile);
  const content = async () => {
    const panel = await mountGuidedPanel(createElement(OrdinaryW2FilingSummary, {
      state: reopened, workspace, cacheWorkspaceId: workspace.id,
    }));
    try { return panel.container.textContent ?? ""; }
    finally { await panel.dispose(); }
  };
  try {
    cache.mockResolvedValue(makeFile(bytes));
    expect(await content()).toContain("Long-term capital gain · Schedule D and Form 1040 line 7a$40000");
    for (const unavailable of [null, makeFile(new TextEncoder().encode("different broker original"))]) {
      cache.mockResolvedValue(unavailable);
      const held = await content();
      expect(held).not.toContain("Long-term capital gain");
      expect(held).toContain("Restore the confirmed original Form 1099-B");
    }
    expect(cache).toHaveBeenCalledWith(workspace.id, document.id);
  } finally {
    cache.mockReset();
  }
});

it("rejects other income, an extra sale and inconsistent direct reporting statements", () => {
  for (const key of ["ordinaryBoxChecked", "qofBoxChecked", "adjustmentsRequired", "noCapitalLossCarryoverConfirmed", "noQofElectionConfirmed"] as const) {
    const { state, draft } = guidedSale(2025);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, coveredStockSale: { ...draft.coveredStockSale, [key]: !draft.coveredStockSale[key] } })).toThrow(/Schedule D/);
  }
  const { state, draft, broker } = guidedSale(2025);
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, coveredStockSale: { ...draft.coveredStockSale, recipientLastFour: "4444" } })).toThrow(/recipient TIN/);
  broker.transactions.push({ ...broker.transactions[0] });
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
  broker.transactions.pop();
  state.segmentation.incomeTypes.push("self-employment");
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
});

it("exposes only the Schedule D template matching the return year", () => {
  expect(rehearsalBlankFile("2025", "f1040sd")).toEqual(["2025", "f1040sd.pdf"]);
  expect(rehearsalBlankFile("2026", "f1040sd-draft")).toEqual(["2026", "f1040sd-draft.pdf"]);
  expect(rehearsalBlankFile("2025", "f1040sd-draft")).toBeNull();
  expect(rehearsalBlankFile("2026", "f1040sd")).toBeNull();
});

it.each([2025, 2026] as const)("requires the loss checks and keeps them bound to the reopened %s return", year => {
  const { state, draft, broker } = guidedSale(year, "9900.42");
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow(/related-party sales and wash sales/);
  const checked = { ...draft, coveredStockSale: { ...draft.coveredStockSale, deductibleLossConfirmed: true } };
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, checked);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  expect(prepareGuidedCoveredStockSaleReturn(reopened!)?.workpaper.deductibleLossConfirmed).toBe(true);
  expect(prepareGuidedCoveredStockSaleReturn(reopened!)?.sources.stockSale.proceeds).toBe("9900.42");
  broker.transactions[0].proceeds = "6999.42";
  expect(prepareGuidedCoveredStockSaleReturn(state)).toBeNull();
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, checked)).toThrow(/requires a capital loss carryover/);
});
