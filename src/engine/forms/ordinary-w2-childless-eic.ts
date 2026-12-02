/** Restricted original-source path in spec/federal/ordinary-w2-childless-eic.yaml. */
import { z } from "zod";
import type { TaxYearInput } from "@/models/inputs.js";
import { EicConfigSchema } from "@/models/inputs.js";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { d } from "@/utils/decimal.js";
import { calculateEic } from "./schedule-eic.js";
import { calculateDraftSchedule3A } from "../schedules/schedule-3-a-draft.js";

export const ChildlessEicPaperAnswers = z.strictObject({
  incomeSourceReference: z.string().trim().min(1), noInvestmentIncomeConfirmed: z.literal(true), noForeignIncomeOrForm2555Confirmed: z.literal(true),
  ordinaryEligibleWagesOnlyConfirmed: z.literal(true), noOtherItemsExceptEicConfirmed: z.literal(true),
  originalReturnConfirmed: z.literal(true).optional(), receiveBenefitConfirmed: z.literal(true).optional(), usCitizenConfirmed: z.literal(true).optional(),
});
export const ChildlessEicPaperSources = z.strictObject({
  claimantEligibility: EicConfigSchema.shape.claimantEligibility.unwrap(), disallowanceSources: EicConfigSchema.shape.disallowanceSources.unwrap(),
  answers: ChildlessEicPaperAnswers,
});

export function calculateOrdinaryChildlessEic(input: {
  taxYear: 2025 | 2026; taxpayer: TaxYearInput["taxpayer"]; standardDeductionFacts: TaxYearInput["standardDeductionFacts"];
  evidence: z.output<typeof ChildlessEicPaperSources>; wages: string; assessedTax: string; observedThrough: string;
}) {
  const { taxYear, taxpayer, standardDeductionFacts, evidence, wages, assessedTax, observedThrough } = input;
  const { claimantEligibility, disallowanceSources, answers } = evidence;
  const [history] = disallowanceSources.filers ?? [];
  if (taxpayer.primary.employmentValidSsnIssuedByDueDate !== true || claimantEligibility.primaryChildless?.mainHomeInUnitedStatesMoreThanHalfYear !== true
    || claimantEligibility.primaryChildless.countedMilitaryDutyOutsideUnitedStates !== false || disallowanceSources.claimStatus !== "preparing"
    || disallowanceSources.preparationAsOfDate !== observedThrough || history?.denials?.length !== 0 || history?.laterAllowances?.length !== 0) {
    throw new Error("Confirm the timely employment-valid SSN, U.S. home and complete IRS history through this preparation date.");
  }
  const earned = d(wages);
  const credit = calculateEic({ filingStatus: "single", qualifyingChildren: 0, qualifyingChildPresent: false, earnedIncome: earned, agi: earned,
    investmentIncome: d(0), mfsEicEligible: false, claimantInput: { taxpayer, standardDeductionFacts, eic: { claimantEligibility } },
    disallowanceInput: { taxpayer, sources: disallowanceSources, qualifyingChildPresent: false } }, taxYear === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS);
  if (!credit.credit.gt(0)) throw new Error(credit.disqualificationReason ?? "The original records do not establish a positive childless earned income credit.");
  if (taxYear === 2025) {
    if (answers.originalReturnConfirmed || answers.receiveBenefitConfirmed || answers.usCitizenConfirmed) throw new Error("Review the annual earned income credit questions.");
    return { credit: credit.credit };
  }
  if (!answers.originalReturnConfirmed || !answers.receiveBenefitConfirmed || !answers.usCitizenConfirmed) {
    throw new Error("Confirm the original 2026 return, election and U.S. citizenship for draft Schedule 3-A.");
  }
  const schedule3A = calculateDraftSchedule3A({ taxYear, returnForm: "1040", filingStatus: "single", earnedIncomeCredit: credit.credit, additionalChildTaxCredit: "0",
    refundableAmericanOpportunityCredit: "0", refundableAdoptionCredit: "0", schedule3Payments: "0", totalTaxBeforeForm1062: assessedTax, schedule2Line20: "0",
    claimContext: "original", benefitElection: "receive", taxpayerEligibility: "yes" });
  return { credit: credit.credit, schedule3A };
}
