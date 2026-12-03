import { meetsEicChildlessAgeTest } from "@/utils/eic-age";
import { hasGuidedAotc } from "./guided-llc-paper";
import { ordinaryPlanPayrollFields } from "@/engine/forms/ordinary-w2-traditional-401k";
import { hasGuidedDependentStudentFacts } from "./guided-dependent-student";
import { calculateEicCreditTable } from "@/engine/forms/eic-credit-table";
import { ChildlessEicPaperSources } from "@/engine/forms/ordinary-w2-childless-eic";
import { getConstants } from "@/models/constants";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed";
import type { TaxYearInput } from "@/models/inputs";
import { parseGuidedCurrency } from "./guided-currency";
import type { GuidedFlowState } from "./guided-interview-flow";
import { isSingleWagePlanReturn } from "./guided-traditional-401k-paper";
import { isStartedW2 } from "./guided-w2-facts";

export interface GuidedChildlessEicPaperDraft {
  incomeSourceReference?: string;
  noInvestmentIncomeConfirmed?: boolean | null;
  noForeignIncomeOrForm2555Confirmed?: boolean | null;
  ordinaryEligibleWagesOnlyConfirmed?: boolean | null;
  noOtherItemsExceptEicConfirmed?: boolean | null;
  originalReturnConfirmed?: boolean | null;
  receiveBenefitConfirmed?: boolean | null;
  usCitizenConfirmed?: boolean | null;
}

export function hasGuidedChildlessEicPaperFacts(state: GuidedFlowState) {
  const wages = state.sectionData["income-w2"]?.entries.filter(isStartedW2) ?? [];
  const year = state.taxYear;
  if (hasGuidedDependentStudentFacts(state) || !isSingleWagePlanReturn(state,wages.length) || (year !== 2025 && year !== 2026)) return false;
  try {
    const person = state.sectionData["personal-info"];
    if (hasGuidedAotc(state) && person?.dateOfBirth && person.standardDeductionFacts?.primaryDeceased === false &&
        !meetsEicChildlessAgeTest(person.dateOfBirth, null, year, true, "student")) return false;
    return ordinaryPlanPayrollFields.every(field => parseGuidedCurrency(wages[0][field]).isZero()) && calculateEicCreditTable({
      income: parseGuidedCurrency(wages[0].wages), filingStatus: "single", qualifyingChildren: 0, lookup: "earned",
    },year === 2025 ? getConstants(year) : FEDERAL_2026_CONSTANTS).credit.gt(0);
  } catch { return false; }
}

export function readGuidedChildlessEicPaperSources(eic: Pick<NonNullable<TaxYearInput["eic"]>, "claimantEligibility" | "disallowanceSources"> | undefined, answers?: GuidedChildlessEicPaperDraft) {
  const evidence = ChildlessEicPaperSources.safeParse({ claimantEligibility: eic?.claimantEligibility, disallowanceSources: eic?.disallowanceSources, answers });
  if (!evidence.success) throw new Error("Complete the earned income credit claimant and IRS history in About You and confirm the remaining wage and credit questions.");
  return evidence.data;
}
