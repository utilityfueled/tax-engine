import { OrdinaryBankInterestSchema } from "@/models/ordinary-bank-interest";
import type { GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { enteredInterestSources, type buildInterestInputs } from "./guided-interest-originals";
import { interestSourceAmounts } from "./guided-investment-facts";
import { parseGuidedCurrency } from "./guided-currency";

export function hasGuidedBankInterestPaperFacts(state: GuidedFlowState) {
  const types = state.segmentation.incomeTypes;
  return types.length === 2 && types.includes("w2-wages") && types.includes("investments");
}

export function readBankInterestPaperSource(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft,
  canonical: ReturnType<typeof buildInterestInputs> | undefined, year: 2025 | 2026) {
  const entries = enteredInterestSources(state.sectionData["income-investments"]?.interestEntries);
  const [entry] = entries;
  const foreign = state.sectionData.review?.scheduleBPartThreeByYear?.[year];
  if (!entry || entries.length !== 1 || canonical?.length !== 1 || state.segmentation.lifeEvents.length ||
      !draft.bankStatementReference?.trim() || draft.bankStatementReference.trim() === draft.sourceReference.trim() ||
      draft.bankInterestReturnConfirmed !== true || draft.noScheduleBTriggersConfirmed !== true ||
      foreign?.hasForeignAccounts || foreign?.hasForeignTrust || foreign?.fbarRequired || foreign?.foreignAccountCountries?.length ||
      entry.stateTaxReporting !== "none" || entry.foreignCountry?.trim() || entry.sourceTaxYear?.trim() !== String(year) ||
      interestSourceAmounts.some(([key]) => key !== "interestIncome" && (!entry[key]?.trim() || !parseGuidedCurrency(entry[key]).isZero()))) {
    throw new Error("Confirm one current domestic bank statement with interest only in Box 1 and no requirement to file Schedule B.");
  }
  return OrdinaryBankInterestSchema.parse(Object.fromEntries(Object.entries(canonical[0]).filter(([, value]) => value !== undefined)));
}
