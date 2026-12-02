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
  canonical: ReturnType<typeof buildDividendInputs> | undefined, year: 2025 | 2026) {
  const entries = state.sectionData["income-investments"]?.dividendEntries.filter(isStartedInvestment);
  const entry = entries?.[0];
  const foreign = state.sectionData.review?.scheduleBPartThreeByYear?.[year];
  const reference = draft.dividendStatementReference?.trim();
  if (!entry || entries?.length !== 1 || canonical?.length !== 1 || state.segmentation.lifeEvents.length ||
      !reference || reference === draft.sourceReference.trim() || (year === 2026 && reference !== canonical[0].originalStatementReference) ||
      draft.dividendHoldingConfirmed !== true || draft.dividendReturnConfirmed !== true ||
      foreign?.hasForeignAccounts || foreign?.hasForeignTrust || foreign?.fbarRequired || foreign?.foreignAccountCountries?.length ||
      entry.stateTaxReporting !== "none" || entry.foreignCountry?.trim() || entry.sourceTaxYear?.trim() !== String(year) ||
      dividendSourceAmounts.some(([key]) => key !== "ordinaryDividends" && key !== "qualifiedDividends" &&
        (!entry[key]?.trim() || !parseGuidedCurrency(entry[key]).isZero()))) {
    throw new Error("Confirm the original domestic Form 1099-DIV, the qualified holding period and the other income answers.");
  }
  const fields = Object.fromEntries(Object.entries(canonical[0]).filter(([,value]) => value !== undefined));
  return OrdinaryQualifiedDividendSchema.parse({...fields, originalStatementReference: reference});
}
