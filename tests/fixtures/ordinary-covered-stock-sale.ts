import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../guided-interview/ordinary-w2-paper";

export function ordinaryCoveredStockSale(year: 2025 | 2026, withholding = "3000") {
  const state = ordinaryW2Interview(year);
  const wage = state.sectionData["income-w2"]?.entries[0];
  if (!wage) throw new Error("Expected one synthetic W-2");
  wage.federalWithheld = withholding;
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(year));
  const base = prepareGuidedFederalOrdinaryPaperReturn(state);
  if (!base) throw new Error("Expected one confirmed wage statement");
  const stockSale = {
    taxYear: year, accountHolder: "primary", broker: "Example Brokerage", payerTin: "12-3456789",
    accountReference: "Private account 42", statementReference: "Annual covered securities statement",
    recipientLastFour: "3333", description: "Example common stock", acquired: "2023-11-03",
    sold: year + "-06-15", proceeds: "50000.42", costBasis: "10000.42", basisReportedToIRS: true,
    holdingPeriod: "long", ordinaryBoxChecked: false, qofBoxChecked: false, marketDiscount: "0",
    washSaleDisallowed: "0", federalWithheld: "0", stateWithheld: "0", adjustmentsRequired: false,
  } as const;
  const { onlyOrdinaryWagesAndWithholdingConfirmed: _, ...wages } = base.workpaper;
  const sources = { ...base.sources, stockSale };
  const workpaper = { ...wages, originalStockSale: { ...stockSale }, onlyWagesAndCoveredSaleConfirmed: true,
    noCapitalLossCarryoverConfirmed: true, noQofElectionConfirmed: true };
  return { state, sources, workpaper, paper: base.paper };
}
