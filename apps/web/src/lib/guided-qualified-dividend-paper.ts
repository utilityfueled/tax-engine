import { OrdinaryQualifiedDividendSchema } from "@/models/ordinary-qualified-dividend";
import type { GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { buildDividendInputs } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { dividendSourceAmounts, isStartedInvestment } from "./guided-investment-facts";
import { parseGuidedCurrency } from "./guided-currency";

export function hasGuidedQualifiedDividendPaperFacts(state: GuidedFlowState) {
  const types = state.segmentation.incomeTypes;
  return types.length === 2 && types.includes("w2-wages") && types.includes("investments") &&
    Boolean(state.sectionData["income-investments"]?.dividendEntries?.some(isStartedInvestment));
}

export function readQualifiedDividendPaperSource(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft,
  canonical: ReturnType<typeof buildDividendInputs> | undefined, year: 2025 | 2026, combined = false) {
  const entries = state.sectionData["income-investments"]?.dividendEntries.filter(isStartedInvestment);
  const entry = entries?.[0];
  const foreign = state.sectionData.review?.scheduleBPartThreeByYear?.[year];
  const reference = draft.dividendStatementReference?.trim();
  const statedReference = entry?.originalStatementReference?.trim();
  const hasQualifiedAmount = parseGuidedCurrency(canonical?.[0]?.qualifiedDividends).gt(0);
  const actualGain = entry?.capitalGainDistributions?.trim();
  if (!entry || !entry.federalWithheld?.trim() || !actualGain || entries?.length !== 1 || canonical?.length !== 1 || state.segmentation.lifeEvents.length ||
      !reference || reference === draft.sourceReference.trim() || (statedReference && reference !== statedReference) ||
      (year === 2026 && hasQualifiedAmount && reference !== canonical[0].originalStatementReference) ||
      (hasQualifiedAmount && draft.dividendHoldingConfirmed !== true) || (combined ? draft.combinedInvestmentReturnConfirmed : draft.dividendReturnConfirmed) !== true ||
      (!hasQualifiedAmount && entry.directQualifiedDividendFacts2026?.sourceFactsConfirmed === true) ||
      foreign?.hasForeignAccounts || foreign?.hasForeignTrust || foreign?.fbarRequired || foreign?.foreignAccountCountries?.length ||
      entry.stateTaxReporting !== "none" || entry.foreignCountry?.trim() || entry.sourceTaxYear?.trim() !== String(year) ||
      dividendSourceAmounts.some(([key]) => key !== "ordinaryDividends" && key !== "qualifiedDividends" && key !== "capitalGainDistributions" && key !== "federalWithheld" &&
        (!entry[key]?.trim() || !parseGuidedCurrency(entry[key]).isZero()))) {
    throw new Error("Check the original domestic Form 1099-DIV, any qualified dividend records and the other income answers.");
  }
  if (parseGuidedCurrency(entry.federalWithheld).gt(0) && (!/^\d{4}$/u.test(draft.dividendWithholdingRecipientLastFour ?? "") ||
      draft.dividendWithholdingRecipientLastFour !== state.sectionData["personal-info"]?.ssn?.slice(-4))) {
    throw new Error("Match the recipient on the original Form 1099-DIV showing Box 4 withholding.");
  }
  const fields = Object.fromEntries(Object.entries(canonical[0]).filter(([,value]) => value !== undefined));
  return OrdinaryQualifiedDividendSchema.parse({...fields, originalStatementReference: reference});
}
