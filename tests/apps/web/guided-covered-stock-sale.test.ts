/** Spec: spec/federal/ordinary-covered-stock-sale.yaml. */
import { expect, it } from "vitest";
import { ordinaryCoveredStockSale } from "../../fixtures/ordinary-covered-stock-sale";
import { ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedCoveredStockSaleReturn, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { rehearsalBlankFile } from "@/lib/private-paper-rehearsal";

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
