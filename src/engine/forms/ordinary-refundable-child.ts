import { z } from "zod";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d } from "@/utils/decimal.js";
import { calculateDraftSchedule3A } from "../schedules/schedule-3-a-draft.js";
import { calculateEicQualifyingChildSources } from "./eic-qualifying-child-sources.js";
import { ChildlessEicPaperAnswers, ChildlessEicPaperSources } from "./ordinary-w2-childless-eic.js";
import { calculateEic } from "./schedule-eic.js";

export const RefundableChildAnswers = ChildlessEicPaperAnswers.omit({ noOtherItemsExceptEicConfirmed: true }).extend({
  spouseUsCitizenConfirmed: z.literal(true).optional(),
  residenceReference: z.string().trim().min(1), residenceMonths: z.string().regex(/^(?:[7-9]|1[0-2])$/),
  continuousUsStayFrom: z.string().refine(isActualDate), continuousUsStayThrough: z.string().refine(isActualDate),
  continuousOnlyUsStayConfirmed: z.literal(true), unmarriedLivingChildConfirmed: z.literal(true),
  childTimelySsnConfirmed: z.literal(true), onlyChildAndSoleClaimantConfirmed: z.literal(true),
});
export const RefundableChildSources = ChildlessEicPaperSources.extend({ answers: RefundableChildAnswers });

export function calculateRefundableChildEic(input: {
  year: 2025 | 2026; taxpayer: TaxYearInput["taxpayer"]; standardDeductionFacts: TaxYearInput["standardDeductionFacts"];
  sources: z.output<typeof RefundableChildSources>; wages: ReturnType<typeof d>; assessed: ReturnType<typeof d>;
  actc: ReturnType<typeof d>; observedThrough: string; allowZeroActc?: boolean;
}) {
  const { year, taxpayer, sources, wages, assessed, actc, observedThrough } = input;
  const { answers, claimantEligibility, disallowanceSources } = sources;
  const child = taxpayer.dependents[0];
  const start = new Date(answers.continuousUsStayFrom + "T00:00:00Z");
  const end = new Date(answers.continuousUsStayThrough + "T00:00:00Z");
  const months = end.getUTCMonth() - start.getUTCMonth() + 1;
  if (!child || child.dateOfBirth >= `${year}-01-01` || start.getUTCFullYear() !== year || end.getUTCFullYear() !== year ||
      start.getUTCDate() !== 1 || new Date(end.getTime() + 86400000).getUTCDate() !== 1 ||
      end < start || answers.continuousUsStayThrough > observedThrough ||
      months !== child.monthsLivedWithYou || months !== Number(answers.residenceMonths)) {
    throw new Error("Reconcile the child's actual complete months of continuous U.S. residence with the household record.");
  }
  const joint = taxpayer.filingStatus === "married_filing_jointly";
  if (!joint && taxpayer.filingStatus !== "head_of_household") throw new Error("Review the family filing status.");
  const histories = disallowanceSources.filers;
  const homes = [claimantEligibility.primaryChildless, claimantEligibility.spouseChildless];
  if (disallowanceSources.claimStatus !== "preparing" || disallowanceSources.preparationAsOfDate !== observedThrough ||
      disallowanceSources.reviewedThroughDate !== observedThrough || histories?.length !== (joint ? 2 : 1) ||
      histories.some(history => history.denials?.length !== 0 || history.laterAllowances?.length !== 0) ||
      homes.some(home => home && (home.mainHomeInUnitedStatesMoreThanHalfYear !== true || home.countedMilitaryDutyOutsideUnitedStates !== false))) {
    throw new Error("Reconcile each parent's complete IRS credit history through the preparation date.");
  }
  const qualification = calculateEicQualifyingChildSources({ taxpayer, allCandidateChildrenIncluded: true, children: [{
    sourceId: "dependent:0", sourceReference: answers.residenceReference, original: child,
    validSsnIssuedByDueDate: answers.childTimelySsnConfirmed, livedWithTaxpayerInUnitedStatesMoreThanHalfYear: true,
    homeDays: { sourceReference: answers.residenceReference, allDaysIncludedAndDistinctConfirmed: true,
      actualUnitedStatesDays: (end.getTime() - start.getTime()) / 86400000 + 1, temporaryAbsences: [], militaryOutsideUnitedStatesDays: 0 },
    specialResidencePeriodClaimed: false, marriedAtYearEnd: false, jointReturnFiled: false, deathDate: null,
    allOtherEligibleClaimantsIncluded: true, otherEligibleClaimants: [],
  }] });
  if (qualification.ssnCountedChildSourceIds.length !== 1) throw new Error("Review the qualifying child and timely SSN.");
  const eic = calculateEic({ filingStatus: taxpayer.filingStatus, qualifyingChildren: 1, qualifyingChildPresent: true,
    earnedIncome: wages, agi: wages, investmentIncome: d(0), mfsEicEligible: false,
    claimantInput: { taxpayer, standardDeductionFacts: input.standardDeductionFacts, eic: { claimantEligibility } },
    disallowanceInput: { taxpayer, sources: disallowanceSources, qualifyingChildPresent: true } },
    year === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS);
  const eicOnlyEstimate = year === 2026 && !joint && input.allowZeroActc && actc.isZero();
  if (!eic.credit.gt(0) || (!actc.gt(0) && !eicOnlyEstimate)) {
    throw new Error(eic.disqualificationReason ?? "Review eligibility for both refundable credits.");
  }
  if (year === 2025) {
    if (answers.spouseUsCitizenConfirmed || answers.originalReturnConfirmed || answers.receiveBenefitConfirmed || answers.usCitizenConfirmed) throw new Error("Review the annual benefit election.");
    return { credit: eic.credit, months };
  }
  if (Boolean(answers.spouseUsCitizenConfirmed) !== joint || !answers.originalReturnConfirmed || !answers.receiveBenefitConfirmed || !answers.usCitizenConfirmed) throw new Error("Confirm the original return, citizenship and 2026 benefit election.");
  const schedule3A = calculateDraftSchedule3A({ taxYear: year, returnForm: "1040", filingStatus: taxpayer.filingStatus,
    earnedIncomeCredit: eic.credit, additionalChildTaxCredit: actc, refundableAmericanOpportunityCredit: "0", refundableAdoptionCredit: "0",
    schedule3Payments: "0", totalTaxBeforeForm1062: assessed, schedule2Line20: "0", claimContext: "original", benefitElection: "receive", taxpayerEligibility: "yes", ...(joint ? {spouseEligibility:"yes" as const} : {}) });
  return { credit: eic.credit, months, schedule3A };
}
