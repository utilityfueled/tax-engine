import { hasGuidedQualifiedDividendPaperFacts } from "./guided-qualified-dividend-paper";
import { DomesticScheduleBAnswersSchema, OrdinaryBankInterestSchema, requiresOrdinaryBankScheduleB } from "@/models/ordinary-bank-interest";
import type { GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { enteredInterestSources, type buildInterestInputs } from "./guided-interest-originals";
import { interestSourceAmounts } from "./guided-investment-facts";
import { parseGuidedCurrency } from "./guided-currency";

export function hasGuidedBankInterestPaperFacts(state: GuidedFlowState) {
  const types = state.segmentation.incomeTypes;
  return types.length === 2 && types.includes("w2-wages") && types.includes("investments") && !hasGuidedQualifiedDividendPaperFacts(state);
}

export function hasGuidedCombinedInvestmentPaperFacts(state: GuidedFlowState) {
  return hasGuidedQualifiedDividendPaperFacts(state) &&
    enteredInterestSources(state.sectionData["income-investments"]?.interestEntries).length > 0;
}

export function readBankInterestPaperSource(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft,
  canonical: ReturnType<typeof buildInterestInputs> | undefined, year: 2025 | 2026) {
  const entries = enteredInterestSources(state.sectionData["income-investments"]?.interestEntries);
  const [entry] = entries;
  const foreign = state.sectionData.review?.scheduleBPartThreeByYear?.[year];
  if (!entry || entries.length !== 1 || canonical?.length !== 1 || state.segmentation.lifeEvents.length ||
      !draft.bankStatementReference?.trim() || draft.bankStatementReference.trim() === draft.sourceReference.trim() ||
      (hasGuidedCombinedInvestmentPaperFacts(state) ? draft.combinedInvestmentReturnConfirmed : draft.bankInterestReturnConfirmed) !== true || draft.noScheduleBTriggersConfirmed !== true ||
      foreign?.hasForeignAccounts || foreign?.hasForeignTrust || foreign?.fbarRequired || foreign?.foreignAccountCountries?.length ||
      entry.stateTaxReporting !== "none" || entry.foreignCountry?.trim() || entry.sourceTaxYear?.trim() !== String(year) ||
      interestSourceAmounts.some(([key]) => key !== "interestIncome" && (!entry[key]?.trim() || !parseGuidedCurrency(entry[key]).isZero()))) {
    throw new Error("Confirm one current domestic bank statement with interest only in Box 1 and no additional Schedule B triggers.");
  }
  const source = OrdinaryBankInterestSchema.parse(Object.fromEntries(Object.entries(canonical[0]).filter(([, value]) => value !== undefined)));
  if (requiresOrdinaryBankScheduleB(source.interestIncome) && !DomesticScheduleBAnswersSchema.safeParse(foreign).success) {
    throw new Error("Answer both annual foreign account and foreign trust questions under Foreign accounts and trusts (Schedule B).");
  }
  return source;
}
