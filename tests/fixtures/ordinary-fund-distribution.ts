import {confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalOrdinaryPaperReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {digestQualifiedDividendSources} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {ordinaryW2Interview, ordinaryW2PaperFacts} from "../guided-interview/ordinary-w2-paper";
import {confirmedQualifiedDividend2026} from "./qualified-dividend-2026";

export function ordinaryFundDistribution(year: 2025 | 2026, {
  gain = "2000.50", ordinary = "0", qualified = "0",
}: {gain?: string; ordinary?: string; qualified?: string} = {}) {
  const state = ordinaryW2Interview(year);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, ordinaryW2PaperFacts(year));
  const base = prepareGuidedFederalOrdinaryPaperReturn(state);
  if (!base) throw new Error("Missing ordinary wage control");
  const lot = confirmedQualifiedDividend2026(qualified);
  const dividend = {
    taxYear: year, accountHolder: "primary" as const, payer: "Synthetic domestic fund", payerTin: "72-1111111",
    accountReference: lot.accountReference, originalStatementReference: lot.originalStatementReference,
    ordinaryDividends: ordinary, qualifiedDividends: qualified, totalCapitalGainDistributions: gain,
    ...(year === 2026 && qualified !== "0" ? {directQualifiedDividendFacts2026: {...lot.directQualifiedDividendFacts2026, positionEnded: false}} : {}),
    federalWithheld: "0", section1250Gain: "0", section1202Gain: "0", collectiblesGain: "0",
    nondividendDistributions: "0", section199ADividends: "0", foreignTaxPaid: "0", exemptInterestDividends: "0",
    specifiedPrivateActivityBondInterest: "0", stateWithheld: "0",
  };
  const sources = {...base.sources, dividend};
  const {onlyOrdinaryWagesAndWithholdingConfirmed: _, ...originals} = base.workpaper;
  const workpaper = {...originals, canonicalInputSha256: digestQualifiedDividendSources(sources),
    onlyDomesticDividendsAndWagesConfirmed: true, ...(qualified !== "0" ? {holdingPeriodAndNoRelatedPaymentsConfirmed:true} : {}),
    originalDividend: {sourceReference: dividend.originalStatementReference, taxpayerSsn: base.paper.ssn, record: structuredClone(dividend)},
    capitalDistributionException: {
      statementRecipientLastFour: "3333",
      capitalRecordsReference: "Annual fund and capital gain/loss records",
      onlyGainFromThisDomesticFundConfirmed: true, noCapitalLossOrCarryoverConfirmed: true, noQofDeferralConfirmed: true,
    },
  };
  return {paper: base.paper, sources, workpaper};
}
