import { hasGuidedCoveredStockSale } from "./guided-covered-stock-sale";
import { hasGuidedQualifiedDividendPaperFacts } from "./guided-qualified-dividend-paper";
import { BankInterestCopyBSchema, BankCdPenaltyReportingSchema, JointOrdinaryBankInterestSchema, DomesticScheduleBAnswersSchema, OrdinaryBankInterestSchema, SingleFilerBankInterestSchema, TreasuryInterestReportingSchema, requiresOrdinaryBankScheduleB } from "@/models/ordinary-bank-interest";
import type { GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { enteredInterestSources, type buildInterestInputs } from "./guided-interest-originals";
import { interestSourceAmounts } from "./guided-investment-facts";
import { parseGuidedCurrency } from "./guided-currency";

function hasBankIncomeTypes(state: GuidedFlowState) {
  const types = state.segmentation.incomeTypes;
  return types.length === 2 && types.includes("w2-wages") && types.includes("investments") && !hasGuidedQualifiedDividendPaperFacts(state) && !hasGuidedCoveredStockSale(state);
}

export function hasGuidedBankInterestPaperFacts(state: GuidedFlowState) {
  return state.segmentation.filingStatus === "single" && hasBankIncomeTypes(state);
}

export function hasJointBankInterestPaperFacts(state: GuidedFlowState) {
  return state.segmentation.filingStatus === "mfj" && !state.segmentation.lifeEvents.length && hasBankIncomeTypes(state);
}

export function hasGuidedCombinedInvestmentPaperFacts(state: GuidedFlowState) {
  return hasGuidedQualifiedDividendPaperFacts(state) &&
    enteredInterestSources(state.sectionData["income-investments"]?.interestEntries).length > 0;
}

function checkedBankFields(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft,
  canonical: ReturnType<typeof buildInterestInputs> | undefined, year: 2025 | 2026, index: 0 | 1 = 0) {
  const entries = enteredInterestSources(state.sectionData["income-investments"]?.interestEntries);
  const entry = entries[index];
  const foreign = state.sectionData.review?.scheduleBPartThreeByYear?.[year];
  const joint = hasJointBankInterestPaperFacts(state);
  const singleWorker = hasGuidedBankInterestPaperFacts(state);
  const combined = hasGuidedCombinedInvestmentPaperFacts(state);
  const twoBanks = singleWorker && entries.length === 2;
  if (twoBanks && (draft.twoBankStatementsConfirmed !== true || !draft.secondBankStatementReference?.trim() ||
      draft.secondBankStatementReference.trim() === draft.bankStatementReference?.trim())) {
    throw new Error("Confirm the two different original Forms 1099-INT and identify each bank statement.");
  }
  if (!twoBanks && (draft.twoBankStatementsConfirmed || draft.secondBankStatementReference?.trim())) {
    throw new Error("Reconcile the two bank statements against the current interest entries.");
  }
  const sourceReference = index === 1 ? draft.secondBankStatementReference : joint ? draft.jointWages?.bankStatementReference : draft.bankStatementReference;
  const confirmed = joint ? (state.sectionData["personal-info"]?.dependents?.length ? draft.jointWages?.jointWagesInterestAndChildCreditConfirmed : draft.jointWages?.jointWagesAndInterestOnlyConfirmed) :
    hasGuidedCombinedInvestmentPaperFacts(state) ? draft.combinedInvestmentReturnConfirmed : draft.bankInterestReturnConfirmed;
  const noOtherTriggers = joint ? draft.jointWages?.noOtherScheduleBTriggersConfirmed : draft.noScheduleBTriggersConfirmed;
  if (!entry || (!twoBanks && entries.length !== 1) || !canonical || canonical.length !== entries.length || state.segmentation.lifeEvents.length ||
      !sourceReference?.trim() || sourceReference.trim() === draft.sourceReference.trim() ||
      (!twoBanks && confirmed !== true) || noOtherTriggers !== true ||
      foreign?.hasForeignAccounts || foreign?.hasForeignTrust || foreign?.fbarRequired || foreign?.foreignAccountCountries?.length ||
      entry.stateTaxReporting !== "none" || entry.foreignCountry?.trim() || entry.sourceTaxYear?.trim() !== String(year) ||
      !entry.federalWithheld?.trim() ||
      interestSourceAmounts.some(([key]) => key !== "interestIncome" && !(combined && key === "federalWithheld") && !(singleWorker && !twoBanks && (key === "usSavingsBondInterest" || key === "earlyWithdrawalPenalty" || key === "federalWithheld"))
        && (!entry[key]?.trim() || !parseGuidedCurrency(entry[key]).isZero()))) {
    throw new Error("Confirm the taxable interest and other boxes on each current domestic statement and review the Schedule B questions.");
  }
  const recipientEnding = combined ? draft.combinedFundBankRecipientLastFour : draft.bankWithholdingRecipientLastFour;
  if (parseGuidedCurrency(entry.federalWithheld).gt(0) && (!/^\d{4}$/u.test(recipientEnding ?? "") ||
      recipientEnding !== state.sectionData["personal-info"]?.ssn?.slice(-4))) {
    throw new Error("Match the recipient on the Form 1099-INT showing Box 4 withholding.");
  }
  if (parseGuidedCurrency(entry.earlyWithdrawalPenalty).gt(0)) {
    const reporting = BankCdPenaltyReportingSchema.safeParse(draft.cdPenalty);
    if (!reporting.success || reporting.data.recipientTinLastFour !== state.sectionData["personal-info"]?.ssn?.slice(-4)) {
      throw new Error("Match the Box 2 recipient on the original Form 1099-INT and confirm the penalty was for early withdrawal of a bank time deposit.");
    }
  }
  const box3 = parseGuidedCurrency(entry.usSavingsBondInterest);
  if (box3.gt(0)) {
    if (draft.treasuryInterest?.noPreviouslyReportedInterest === false) {
      throw new Error("Review the Box 3 interest you reported on an earlier return before preparing this year's filing copy.");
    }
    if (draft.treasuryInterest?.entireBox3TaxableThisYear === false) {
      throw new Error("Review the taxable part of Box 3, including any education savings bond exclusion, before preparing this filing copy.");
    }
    const reporting = TreasuryInterestReportingSchema.safeParse(draft.treasuryInterest);
    if (!reporting.success) throw new Error("Enter the Box 3 recipient's last four TIN digits and reporting-history reference, then confirm both tax questions.");
    if (reporting.data.recipientTinLastFour !== state.sectionData["personal-info"]?.ssn?.slice(-4)) {
      throw new Error("Match the recipient on the original Box 3 statement.");
    }
  }
  const taxable = twoBanks
    ? parseGuidedCurrency(entries[0].interestIncome).plus(parseGuidedCurrency(entries[1].interestIncome))
    : parseGuidedCurrency(entry.interestIncome).plus(box3);
  if (requiresOrdinaryBankScheduleB(taxable.toFixed()) && !DomesticScheduleBAnswersSchema.safeParse(foreign).success) {
    throw new Error("Answer both annual foreign account and foreign trust questions under Foreign accounts and trusts (Schedule B).");
  }
  return Object.fromEntries(Object.entries(canonical[index]).filter(([, value]) => value !== undefined));
}

export function readBankInterestPaperSource(...args: Parameters<typeof checkedBankFields>) {
  const schema = hasGuidedBankInterestPaperFacts(args[0]) ? SingleFilerBankInterestSchema
    : hasGuidedCombinedInvestmentPaperFacts(args[0]) ? BankInterestCopyBSchema : OrdinaryBankInterestSchema;
  return schema.parse(checkedBankFields(...args));
}

export function readJointBankInterestPaperSource(...args: Parameters<typeof checkedBankFields>) {
  return JointOrdinaryBankInterestSchema.parse(checkedBankFields(...args));
}
