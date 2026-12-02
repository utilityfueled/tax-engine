import { isActualDate } from "@/utils/civil-date.js";
import { z } from "zod";
import type { Taxpayer, W2 } from "@/models/inputs.js";
import { Form8889Schema } from "@/models/inputs.js";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { calculateForm8889, mergeW2Box12CodeWIntoForm8889Input } from "./form-8889.js";

const amount = z.string().regex(/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/)
  .transform(value => value.replaceAll(",", ""));
const zero = amount.refine(value => d(value).isZero());
export const PersonalHsaDeposit = z.strictObject({
  reference: z.string().trim().min(1), ssn: z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/).transform(value => value.replaceAll("-", "")),
  year: z.enum(["2025", "2026"]), date: z.string().refine(isActualDate), amount,
  afterTaxCashConfirmed: z.literal(true),
});
export interface PersonalHsaDepositDraft {
  reference?: string;
  ssn?: string;
  year?: string;
  date?: string;
  amount?: string;
  afterTaxCashConfirmed?: boolean | null;
}
export const EmployerHsaFacts = z.object({
  accountOwner: z.literal("primary"), contributionTaxYear: z.enum(["2025", "2026"]),
  coverageByMonth: z.array(z.literal("self_only")).length(12),
  medicareByMonth: z.array(z.literal(false)).length(12), otherDisqualifyingCoverageByMonth: z.array(z.literal(false)).length(12),
  canBeClaimedAsDependent: z.literal(false), monthlyEligibilityConfirmed: z.literal(true),
  contributionsMade: amount, personalDeposit: PersonalHsaDeposit.optional(), contributionTimingConfirmed: z.literal(true),
  employerW2Contributions: amount, employerPriorYearContributions: zero, employerFollowingYearContributions: zero,
  employerWorksheetConfirmed: z.literal(true), bothSpousesHaveHsas: z.literal(false), useLastMonthRule: z.literal(false),
  excessEmployerContributionsAlreadyInWages: zero, archerMsaContributions: zero, qualifiedFundingDistribution: zero,
  priorYearExcessContributions: zero, priorYearSourceTaxYear: z.string(), priorYearAdditionalTax: zero, yearEndFairMarketValue: amount,
  annualExcessSourcesConfirmed: z.literal(true).optional(), hasDistributions: z.literal(false), correctionsRequired: z.literal(false),
  testingPeriodFailure: z.literal(false), sourceFactsConfirmed: z.literal(true),
  distributions: z.array(z.never()).max(0).optional(), followingYearCorrection: z.undefined().optional(), testingPeriod: z.undefined().optional(),
});
export function calculateEmployerHsa(taxpayer:Taxpayer, w2:W2, facts:z.output<typeof EmployerHsaFacts>, observedThrough: string) {
  const year=taxpayer.taxYear, codeW=d(w2.box12CodeW);
  const personal = d(facts.contributionsMade);
  const deposit = facts.personalDeposit;
  if (personal.gt(0) !== Boolean(deposit) || (deposit && (
    deposit.ssn !== taxpayer.primary.ssn.replaceAll("-", "") || deposit.year !== facts.contributionTaxYear ||
    !personal.eq(deposit.amount) || !isActualDate(observedThrough) || deposit.date > observedThrough ||
    deposit.date < year + "-01-01" || deposit.date > (year + 1) + "-04-15"
  ))) throw new Error("Reconcile the beneficiary, designated year, date and after-tax amount on the original personal HSA deposit.");
  if (year!==Number(facts.contributionTaxYear) || year-1!==Number(facts.priorYearSourceTaxYear) || taxpayer.filingStatus!=="single" ||
      year-Number(taxpayer.primary.dateOfBirth.slice(0,4))>=55 || (!codeW.gt(0) && !personal.gt(0)) || w2.box12CodeW === undefined || !codeW.eq(facts.employerW2Contributions)) {
    throw new Error("Reconcile the primary HSA owner's full-year eligibility and original W-2 Code W.");
  }
  const account=Form8889Schema.parse({accountOwner:facts.accountOwner,coverageByMonth:facts.coverageByMonth,medicareMonths:[],
    isDependent:facts.canBeClaimedAsDependent,useLastMonthRule:false,contributionsMade:facts.contributionsMade,
    employerContributions:facts.employerW2Contributions,archerMSAContributions:facts.archerMsaContributions,
    qualifiedFundingDistribution:facts.qualifiedFundingDistribution,bothSpousesHaveHsas:false});
  const sourced=mergeW2Box12CodeWIntoForm8889Input(account,[w2],taxpayer.filingStatus);
  if (!sourced || !d(sourced.supportedW2EmployerContributions).eq(codeW)) throw new Error("The primary W-2 must support line 9.");
  const result=calculateForm8889(taxpayer,sourced,year===2026?FEDERAL_2026_CONSTANTS:getConstants(year));
  if (codeW.plus(personal).gt(result.line8) || !result.line9.eq(codeW) || !result.line13.eq(personal) ||
      !roundDollar(result.line12).eq(roundDollar(result.line8).minus(roundDollar(result.line11)))) {
    throw new Error("The HSA contribution exceeds the supported limit or requires separate whole-dollar reconciliation.");
  }
  return result;
}
