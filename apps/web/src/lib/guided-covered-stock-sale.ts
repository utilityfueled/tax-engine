import type { GuidedFlowState } from "./guided-interview-flow";
import { isStartedInvestment } from "./guided-investment-facts";
import { parseGuidedCurrency, parseGuidedDisplayAmount } from "./guided-currency";

export interface CoveredStockSaleDraft {
  recipientLastFour?: string;
  marketDiscount?: string;
  ordinaryBoxChecked?: boolean | null;
  qofBoxChecked?: boolean | null;
  adjustmentsRequired?: boolean | null;
  onlyWagesAndCoveredSaleConfirmed?: boolean | null;
  noCapitalLossCarryoverConfirmed?: boolean | null;
  noQofElectionConfirmed?: boolean | null;
  deductibleLossConfirmed?: boolean | null;
}

function brokerageOriginals(state: GuidedFlowState) {
  return state.sectionData["income-investments"]?.brokerageEntries.filter(entry =>
    isStartedInvestment(entry) || entry.transactions.some(isStartedInvestment) || entry.withholdingOnlyOpenShortSale) ?? [];
}

export function hasGuidedCoveredStockSale(state: GuidedFlowState) {
  const { filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  return filingStatus === "single" && !lifeEvents.length && incomeTypes.length === 2 &&
    incomeTypes.includes("w2-wages") && incomeTypes.includes("investments") && brokerageOriginals(state).length > 0;
}

export function hasGuidedStockLoss(state: GuidedFlowState) {
  const sale = brokerageOriginals(state)[0]?.transactions.find(isStartedInvestment);
  return Boolean(sale?.proceeds.trim() && sale.costBasis.trim() &&
    parseGuidedDisplayAmount(sale.proceeds).lt(parseGuidedDisplayAmount(sale.costBasis)));
}

function sourceAmount(value: string | undefined, label: string) {
  if (!value?.trim()) throw new Error(`Check ${label} on the brokerage statement and enter the amount, including zero.`);
  return parseGuidedCurrency(value).toFixed();
}

export function readCoveredStockSale(state: GuidedFlowState, proof: CoveredStockSaleDraft | undefined, year: 2025 | 2026, wageReference: string) {
  const entries = brokerageOriginals(state);
  const entry = entries[0];
  const sales = entry?.transactions.filter(isStartedInvestment) ?? [];
  const sale = sales[0];
  const foreign = state.sectionData.review?.scheduleBPartThreeByYear?.[year];
  if (!entry || entries.length !== 1 || !sale || sales.length !== 1 || entry.withholdingOnlyOpenShortSale ||
      entry.sourceTaxYear?.trim() !== String(year) || !entry.sourceId?.trim() || entry.sourceId.trim() === wageReference.trim() ||
      !entry.broker.trim() || !entry.payerTin?.trim() || !entry.accountReference?.trim() || entry.accountHolder !== "primary" ||
      entry.stateTaxReporting !== "none" || entry.state?.trim() || foreign?.hasForeignAccounts || foreign?.hasForeignTrust ||
      foreign?.fbarRequired || foreign?.foreignAccountCountries?.length ||
      (year === 2026 && state.sectionData.review?.qof2026Disclosure !== false)) {
    throw new Error("Check one domestic brokerage statement for this year, your own account and the foreign account and QOF answers.");
  }
  if (sale.sourceClassificationConfirmed !== true || sale.digitalAsset !== false || sale.washSale !== false ||
      sale.basisReportedToIRS !== true || sale.specialGainCharacter !== "ordinary" || sale.holdingPeriod !== "long" ||
      sourceAmount(sale.adjustments, "other Form 8949 adjustments") !== "0" || proof?.ordinaryBoxChecked !== false ||
      proof.qofBoxChecked !== false || proof.adjustmentsRequired !== false || proof.onlyWagesAndCoveredSaleConfirmed !== true ||
      proof.noCapitalLossCarryoverConfirmed !== true || proof.noQofElectionConfirmed !== true) {
    throw new Error("Check the covered long-term sale, the Ordinary and QOF boxes, adjustments, carryovers and other income before reporting the sale directly on Schedule D.");
  }
  if (!proof.recipientLastFour || !/^\d{4}$/.test(proof.recipientLastFour) || proof.recipientLastFour !== state.sectionData["personal-info"]?.ssn?.slice(-4)) {
    throw new Error("Match the last four recipient TIN digits on Form 1099-B to the taxpayer.");
  }
  const marketDiscount = sourceAmount(proof.marketDiscount, "Box 1f accrued market discount");
  const washSaleDisallowed = sourceAmount(sale.washSaleDisallowed, "Box 1g wash-sale loss disallowed");
  const federalWithheld = sourceAmount(entry.federalWithheld, "Box 4 federal withholding");
  const stateWithheld = sourceAmount(entry.stateWithheld, "state withholding");
  if ([marketDiscount, washSaleDisallowed, federalWithheld, stateWithheld].some(value => value !== "0")) {
    throw new Error("Review the brokerage statement. This direct-report sale requires zero market discount, wash-sale loss and withholding.");
  }
  return { taxYear: year, accountHolder: entry.accountHolder, broker: entry.broker.trim(), payerTin: entry.payerTin.trim(),
    accountReference: entry.accountReference.trim(), statementReference: entry.sourceId.trim(), recipientLastFour: proof.recipientLastFour,
    description: sale.description.trim(), acquired: sale.dateAcquired, sold: sale.dateSold, proceeds: sourceAmount(sale.proceeds, "proceeds"),
    costBasis: sourceAmount(sale.costBasis, "cost basis"), basisReportedToIRS: sale.basisReportedToIRS, holdingPeriod: sale.holdingPeriod,
    ordinaryBoxChecked: proof.ordinaryBoxChecked, qofBoxChecked: proof.qofBoxChecked, marketDiscount, washSaleDisallowed,
    federalWithheld, stateWithheld, adjustmentsRequired: proof.adjustmentsRequired } as const;
}
