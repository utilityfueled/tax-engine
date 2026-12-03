/** Spec: spec/federal/ordinary-social-security-only-2026-preview.yaml */
import { z } from "zod";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { StandardDeductionFactsSchema, TaxpayerSchema } from "@/models/inputs.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar, zeroFloor } from "@/utils/decimal.js";
import { calculateRegularIncomeTax } from "@/utils/tax-math.js";
import { calculateSchedule1A } from "../schedules/schedule-1-a.js";
import { calculateSocialSecurityBenefitsWorksheet } from "./social-security-benefits-worksheet.js";
import { calculateStandardDeduction } from "./standard-deduction.js";

const owner = z.enum(["primary", "spouse"]);
type Owner = z.infer<typeof owner>;
const money = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u);
const actualDate = z.string().refine(isActualDate, "Enter a valid civil date.");
const source = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("no-benefits"), owner, confirmed: z.literal(true) }),
  z.strictObject({
    kind: z.literal("ssa-1099"), owner, sourceTaxYear: z.literal(2026),
    accountReference: z.string().trim().min(1), recipient: z.string().trim().min(1),
    beneficiaryTaxIdLast4: z.string().regex(/^\d{4}$/u), benefitsPaid: money,
    benefitsRepaid: money, netBenefits: money, federalWithheld: money,
    earlierYearBenefits: z.literal(false), sourceFactsConfirmed: z.literal(true),
  }),
]);

const estimateInput = z.strictObject({
  taxpayer: TaxpayerSchema,
  standardDeductionFacts: StandardDeductionFactsSchema,
  onlySocialSecurityAndStandardDeductionConfirmed: z.literal(true),
  sources: z.array(source).min(1).max(2),
  scope: z.enum(["observed-to-date", "complete-year"]),
  observedThrough: actualDate,
  asOfDate: actualDate,
});

export type OrdinarySocialSecurityOnly2026Input = z.input<typeof estimateInput>;
export type SocialSecurityOnly2026FilingReview = "incomplete-year" | "review-income-threshold" |
  "review-withholding-refund" | "below-general-income-threshold";

function normalize(value: string): string {
  return value.trim().replace(/\s+/gu, " ").toLowerCase();
}

export function calculateOrdinarySocialSecurityOnly2026Preview(input: unknown) {
  const { taxpayer, standardDeductionFacts: facts, sources, asOfDate, observedThrough, scope } = estimateInput.parse(input);
  const { taxYear, filingStatus, primary, spouse, dependents } = taxpayer;
  const joint = filingStatus === "married_filing_jointly";
  if (taxYear !== 2026 || (!joint && filingStatus !== "single") || joint !== Boolean(spouse) || dependents.length ||
      facts.nonresidentAlien !== false || facts.dualStatusAlien !== false || facts.shortTaxYear !== false ||
      facts.residentJointElection === true || facts.primaryCanBeClaimedAsDependent !== false || facts.primaryDeathDate !== null ||
      (joint && (facts.spouseCanBeClaimedAsDependent !== false || facts.spouseDeathDate !== null))) {
    throw new Error("Confirm the ordinary single or joint resident household, standard deduction and living taxpayer facts.");
  }
  if (!observedThrough.startsWith("2026-") || observedThrough > asOfDate ||
      (scope === "complete-year" && observedThrough !== "2026-12-31")) {
    throw new Error("Use a 2026 date through which all reported benefits were checked. Complete-year amounts must cover December 31.");
  }

  const people = new Map<Owner, typeof primary>([["primary", primary]]);
  if (spouse) people.set("spouse", spouse);
  if (sources.length !== people.size || new Set(sources.map(entry => entry.owner)).size !== sources.length) {
    throw new Error("Provide one verified source or explicit no-benefits answer for each taxpayer.");
  }
  const seniorOwners: Owner[] = [];
  for (const [taxpayerOwner, person] of people) {
    if (!isActualDate(person.dateOfBirth) || person.dateOfBirth > observedThrough ||
        !/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u.test(person.ssn) ||
        !person.firstName.trim() || !person.lastName.trim()) {
      throw new Error("Review the actual birth date, name and Social Security number for each taxpayer.");
    }
    // Age is attained the day before the birthday for the age-65 annual deduction.
    if (person.dateOfBirth <= "1962-01-01") {
      if (person.employmentValidSsnIssuedByDueDate === undefined) throw new Error("Confirm the senior's Social Security number eligibility.");
      seniorOwners.push(taxpayerOwner);
    }
  }

  const references = new Set<string>();
  let exactBenefits = d(0);
  let exactWithholding = d(0);
  for (const entry of sources) {
    const person = people.get(entry.owner);
    if (!person) throw new Error("Reconcile the actual beneficiary with a taxpayer on this return.");
    if (entry.kind === "no-benefits") continue;
    const reference = normalize(entry.accountReference);
    const net = d(entry.netBenefits);
    const withheld = d(entry.federalWithheld);
    if (references.has(reference) || !person.ssn.endsWith(entry.beneficiaryTaxIdLast4) ||
        normalize(entry.recipient) !== normalize(`${person.firstName} ${person.lastName}`) ||
        !net.gt(0) || !d(entry.benefitsRepaid).isZero() || !d(entry.benefitsPaid).minus(entry.benefitsRepaid).eq(net) || withheld.gt(net)) {
      throw new Error("Reconcile the original beneficiary and Boxes 3 through 6. This estimate requires no repayments.");
    }
    references.add(reference);
    exactBenefits = exactBenefits.plus(net);
    exactWithholding = exactWithholding.plus(withheld);
  }
  if (references.size === 0) throw new Error("Confirm at least one actual Social Security statement.");

  const constants = FEDERAL_2026_CONSTANTS;
  const netBenefits = roundDollar(exactBenefits);
  const worksheet = calculateSocialSecurityBenefitsWorksheet({ taxYear, filingStatus, benefitsReceived: netBenefits,
    otherIncome: d(0), taxExemptInterest: d(0) });
  const taxableBenefits = roundDollar(worksheet.taxableBenefits);
  if (taxableBenefits.gte(constants.amt.exemption[filingStatus])) throw new Error("Review Form 6251 before estimating federal tax.");

  const standard = calculateStandardDeduction({ taxpayer, facts, constants, asOfDate });
  const senior = calculateSchedule1A({ taxpayer, agi: taxableBenefits, foreignExcludedIncome: d(0), standardDeductionFacts: facts,
    facts: { primarySsnEligible: primary.employmentValidSsnIssuedByDueDate === true, spouseSsnEligible: spouse?.employmentValidSsnIssuedByDueDate ?? false,
      excludedPuertoRicoIncome: "0", form4563Exclusion: "0", employeeTips: [], businessTips: [], overtime: [], vehicleLoans: [], seniorOwners } });
  const enhancedSeniorDeduction = roundDollar(senior.seniorDeduction);
  const taxableIncome = zeroFloor(taxableBenefits.minus(standard.standardDeduction).minus(enhancedSeniorDeduction));
  const tax = roundDollar(calculateRegularIncomeTax(taxableIncome, filingStatus, constants));
  const withholding = roundDollar(exactWithholding);
  let filingReview: SocialSecurityOnly2026FilingReview = "incomplete-year";
  if (scope === "complete-year") {
    // The lower base threshold is conservative. It does not depend on age or blindness.
    if (taxableBenefits.gte(standard.baseDeduction)) filingReview = "review-income-threshold";
    else if (exactWithholding.gt(0)) filingReview = "review-withholding-refund";
    else filingReview = "below-general-income-threshold";
  }
  return { status: "provisional-federal-estimate" as const, taxYear, scope, observedThrough, filingReview,
    amounts: { netBenefits, taxableBenefits, totalIncome: taxableBenefits, agi: taxableBenefits, standardDeduction: standard.standardDeduction,
      enhancedSeniorDeduction, taxableIncome, tax, exactWithholding, withholding, refund: zeroFloor(withholding.minus(tax)), balanceDue: zeroFloor(tax.minus(withholding)) },
    worksheet,
  };
}
