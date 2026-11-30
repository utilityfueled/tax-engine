import { HsaTimelyPersonalContributionReturnSchema } from "@/models/inputs";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed";
import { currentLocalCivilDate } from "@/utils/civil-date";
import type { PersonalInfoData } from "./guided-interview-flow";
import type { HsaAccountData } from "./guided-hsa-facts";
import type { HsaDistributionSource } from "./guided-hsa-distribution-facts";
import { parseGuidedCurrency } from "./guided-currency";
import { isActualDate } from "./guided-required-facts";

/** Original trustee/account facts, not a computed excess or a planned withdrawal. */
export interface HsaTimelyExcessCorrection {
  contributionReference?: string;
  returnReference?: string;
  recipientFirstName?: string;
  recipientLastName?: string;
  recipientSsn?: string;
  payerTin?: string;
  accountReference?: string;
  contributionTaxYear?: string;
  contributionDate?: string;
  contributionAmount?: string;
  returnReceivedDate?: string;
  returnedPrincipal?: string;
  postedGross?: string;
  postedEarnings?: string;
  hsaAccountConfirmed?: boolean | null;
  completePersonalContributionInventoryConfirmed?: boolean | null;
  personalContributionConfirmed?: boolean | null;
  postedAndNotReversed?: boolean | null;
  allAttributableIncomeReturned?: boolean | null;
  onlyCorrectionForOwner?: boolean | null;
  ordinaryCalendarYearTaxpayer?: boolean | null;
  noSpecialRelief?: boolean | null;
}
export interface HsaFollowingYearCorrection extends HsaTimelyExcessCorrection {
  settledReceiptReference?: string;
  settledReceiptDate?: string;
  settledGross?: string;
  originalFilingPendingConfirmed?: boolean | null;
  sameOwnerAndTrusteeDisbursementConfirmed?: boolean | null;
}
export const correctionTextFields = [
  ["contributionReference", "Original contribution record reference"], ["returnReference", "Posted correction record reference"],
  ["recipientFirstName", "Original recipient first name"], ["recipientLastName", "Original recipient last name"],
  ["recipientSsn", "Original recipient full SSN"], ["payerTin", "Correction trustee TIN"],
  ["accountReference", "Correction account reference"], ["contributionTaxYear", "Original contribution designation year"],
  ["contributionDate", "Actual original contribution date"], ["returnReceivedDate", "Actual date the owner received the correction"],
] as const;
export const correctionMoneyFields = [
  ["contributionAmount", "Original personal contribution before its return"],
  ["returnedPrincipal", "Posted returned contribution principal"], ["postedGross", "Posted gross amount received"],
  ["postedEarnings", "Posted attributable earnings received, including known zero"],
] as const;
export const correctionBooleanFields = [
  ["hsaAccountConfirmed", "The originals identify an HSA, not an Archer or Medicare Advantage MSA"],
  ["completePersonalContributionInventoryConfirmed", "The original contribution record covers all personal contributions for this owner and year"],
  ["personalContributionConfirmed", "The original was a personal contribution, not employer or payroll funding"],
  ["postedAndNotReversed", "The owner actually received this posted return and it has not been reversed"],
  ["allAttributableIncomeReturned", "The trustee returned all net income attributable to this excess"],
  ["onlyCorrectionForOwner", "This is the owner's only contribution correction and the originals cover all personal contributions"],
  ["ordinaryCalendarYearTaxpayer", "The owner is an ordinary calendar-year taxpayer, with no short or final-year return"],
  ["noSpecialRelief", "No late correction, amended-return relief, special deadline or other correction treatment applies"],
] as const;
export type HsaCorrectionRecipient = Pick<PersonalInfoData, "firstName" | "lastName" | "ssn" | "dateOfBirth">;
export function hsaCorrectionRecipient(personal: PersonalInfoData | undefined, owner: "primary" | "spouse"): HsaCorrectionRecipient | undefined {
  return owner === "primary" ? personal : personal?.spouse;
}
const tin = (value?: string) => (value ?? "").replace(/-/g, "");
const name = (value?: string) => (value ?? "").trim().toLocaleUpperCase("en-US");
const validMoney = (value: string | undefined): value is string =>
  typeof value === "string" && /^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{1,2})?$/.test(value);

function correctionOriginalErrors(
  facts: HsaTimelyExcessCorrection,
  recipient: HsaCorrectionRecipient | undefined,
  followingYear: boolean,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [field, label] of correctionTextFields) if (!facts[field]?.trim()) errors[field] = `Enter the actual ${label.toLowerCase()}.`;
  for (const [field, label] of correctionMoneyFields) if (!validMoney(facts[field])) errors[field] = `Enter the actual nonnegative ${label.toLowerCase()} with at most twelve integer digits and two decimal places. A blank amount is unknown.`;
  for (const [field, label] of correctionBooleanFields) if (facts[field] !== true) errors[field] = `Confirm from the originals. ${label}.`;
  if (!recipient || !/^\d{9}$/.test(tin(facts.recipientSsn)) || tin(facts.recipientSsn) !== tin(recipient.ssn) || !name(recipient.firstName) || !name(recipient.lastName) || name(facts.recipientFirstName) !== name(recipient.firstName) || name(facts.recipientLastName) !== name(recipient.lastName)) errors.correctionRecipient = "Reconcile the original full recipient identity with the actual current household owner.";
  if (!/^\d{9}$/.test(tin(facts.payerTin))) errors.payerTin = "Enter the trustee's actual TIN.";
  if (facts.contributionReference?.trim() === facts.returnReference?.trim()) errors.correctionReferences = "Distinguish the original contribution record from the posted return record.";
  const firstReceiptDay = followingYear ? "2027-01-01" : "2026-01-01";
  const lastReceiptDay = followingYear ? "2027-04-15" : "2026-12-31";
  const contributionDate = facts.contributionDate ?? "";
  const receivedDate = facts.returnReceivedDate ?? "";
  if (!isActualDate(contributionDate) || !contributionDate.startsWith("2026-") || !isActualDate(receivedDate) || receivedDate < firstReceiptDay || receivedDate > lastReceiptDay || receivedDate < contributionDate || (recipient?.dateOfBirth !== undefined && contributionDate < recipient.dateOfBirth)) {
    errors.correctionDates = followingYear
      ? "Enter the actual 2026 contribution date and a settled receipt date from January 1 through April 15, 2027."
      : "Enter the actual 2026 contribution and received-return dates in order, after the owner's birth date.";
  }
  const reviewDate = currentLocalCivilDate();
  if (!isActualDate(reviewDate) || contributionDate > reviewDate || receivedDate > reviewDate) errors.correctionPosting = "The original contribution and posted return must actually have occurred on or before today's local calendar date. A future posting or payment cannot establish received treatment.";
  if (correctionMoneyFields.every(([field]) => validMoney(facts[field]))) {
    const principal = parseGuidedCurrency(facts.returnedPrincipal);
    if (!principal.gt(0) || principal.gt(parseGuidedCurrency(facts.contributionAmount))) errors.correctionPrincipal = "The posted principal must be positive and cannot exceed the original personal contribution.";
    if (!principal.plus(parseGuidedCurrency(facts.postedEarnings)).eq(parseGuidedCurrency(facts.postedGross))) errors.correctionSplit = "Posted gross must equal the actual returned principal plus all attributable earnings exactly. A loss needs its separate worksheet.";
  }
  return errors;
}

export function hsaTimelyCorrectionErrors(record: HsaDistributionSource, taxYear: number, recipient?: HsaCorrectionRecipient): Record<string, string> {
  const facts = record.excessCorrection;
  if (record.distributionCode !== "2") return facts ? { savedCorrection: "Saved correction originals cannot be reinterpreted as another distribution code. Reconcile the actual source." } : {};
  if (!facts) return { correctionOriginals: "Contribution returns require the original contribution and posted trustee correction facts; code 2 alone does not establish timely treatment." };
  const errors = correctionOriginalErrors(facts, recipient, false);
  if (taxYear !== 2026 || record.sourceTaxYear !== "2026" || facts.contributionTaxYear !== "2026") errors.correctionYear = "This correction worksheet requires actual 2026 contributions returned and received in 2026.";
  if (!record.sourceReference?.trim() || record.sourceReference.trim() !== facts.returnReference?.trim()) errors.correctionStatementReference = "Reconcile the independently entered original statement reference with the posted return original.";
  if (!/^\d{9}$/.test(tin(record.recipientSsn)) || tin(record.recipientSsn) !== tin(facts.recipientSsn)) errors.correctionStatementRecipient = "Reconcile the original statement recipient SSN with the actual correction recipient.";
  if (!/^\d{9}$/.test(tin(facts.payerTin)) || tin(facts.payerTin) !== tin(record.payerTin) || !facts.accountReference?.trim() || facts.accountReference.trim() !== record.accountReference.trim()) errors.correctionAccount = "The correction and statement must identify the same trustee and actual account.";
  if (correctionMoneyFields.every(([field]) => validMoney(facts[field]))) {
    if (!validMoney(record.grossDistribution) || !validMoney(record.earningsOnExcessContributions) || !parseGuidedCurrency(facts.postedGross).eq(parseGuidedCurrency(record.grossDistribution)) || !parseGuidedCurrency(facts.postedEarnings).eq(parseGuidedCurrency(record.earningsOnExcessContributions))) errors.correctionBoxes = "Reconcile the posted gross and earnings exactly with original Form 1099-SA Boxes 1 and 2.";
  }
  if (record.events?.length !== 1 || record.events.some(event => event.distributionDate !== facts.returnReceivedDate || !validMoney(event.grossDistribution) || !validMoney(facts.postedGross) || !parseGuidedCurrency(event.grossDistribution).eq(parseGuidedCurrency(facts.postedGross)) || !validMoney(event.medicalExpenses) || !parseGuidedCurrency(event.medicalExpenses).isZero() || !validMoney(event.rolloverAmount) || !parseGuidedCurrency(event.rolloverAmount).isZero())) errors.correctionEvent = "Enter the one actual received-return event with matching posted date/gross and known zero medical and rollover allocations.";
  return errors;
}

export function hsaTimelyCorrectionAccountErrors(account: HsaAccountData, personal?: PersonalInfoData): Record<string, string> {
  const corrections = (account.distributions ?? []).filter(source => source.distributionCode === "2");
  const followingYear = account.followingYearCorrection;
  if (!corrections.length && !followingYear) return account.correctionsRequired === true ? { corrections: "Returned contributions or relief need the actual correction worksheet before calculating." } : {};
  const recipient = account.accountOwner ? hsaCorrectionRecipient(personal, account.accountOwner) : undefined;
  const errors = followingYear ? correctionOriginalErrors(followingYear, recipient, true) : {};
  if (followingYear) {
    const receiptReference = followingYear.settledReceiptReference?.trim();
    if (account.correctionsRequired !== true || account.hasDistributions !== false || account.distributions?.length) errors.corrections = "Confirm the 2027 correction separately. This worksheet requires no 2026 HSA distributions for this owner.";
    if (followingYear.contributionTaxYear !== "2026") errors.correctionYear = "Enter the actual 2026 contribution designation year.";
    if (!receiptReference || [followingYear.contributionReference?.trim(), followingYear.returnReference?.trim()].includes(receiptReference)) errors.settledReceiptReference = "Enter a separate reference for the settled owner receipt.";
    if (!isActualDate(followingYear.settledReceiptDate) || followingYear.settledReceiptDate !== followingYear.returnReceivedDate) errors.settledReceiptDate = "Match the settled receipt date to the actual received date on the correction record.";
    if (!validMoney(followingYear.settledGross) || !validMoney(followingYear.postedGross) || !parseGuidedCurrency(followingYear.settledGross).eq(parseGuidedCurrency(followingYear.postedGross))) errors.settledGross = "Match the exact settled receipt amount to the separate posted correction record.";
    if (followingYear.originalFilingPendingConfirmed !== true) errors.originalFilingPendingConfirmed = "Confirm this original 2026 return has not already been filed.";
    if (followingYear.sameOwnerAndTrusteeDisbursementConfirmed !== true) errors.sameOwnerAndTrusteeDisbursementConfirmed = "Confirm the settled receipt matches the same owner and trustee disbursement.";
  } else if (account.correctionsRequired !== true || corrections.length !== 1 || account.distributions?.length !== 1 || account.hasDistributions !== true) {
    errors.corrections = "Confirm the actual correction and keep this owner's one correction original only once.";
  }
  const birthDate = recipient?.dateOfBirth ?? "";
  if (!recipient || !isActualDate(birthDate) || birthDate > "2026-12-31" || Number(birthDate.slice(0, 4)) <= 1971 || personal?.standardDeductionFacts?.shortTaxYear !== false || personal?.standardDeductionFacts?.primaryDeceased !== false || (account.accountOwner === "spouse" && personal?.standardDeductionFacts?.spouseDeceased !== false)) errors.correctionCohort = "This correction route requires the actual living, under-55 owner and an ordinary full calendar-year return.";
  if (account.contributionTaxYear !== "2026" || account.coverageByMonth?.length !== 12 || account.coverageByMonth.some(value => value !== "self_only") || account.medicareByMonth?.length !== 12 || account.medicareByMonth.some(value => value !== false) || account.otherDisqualifyingCoverageByMonth?.length !== 12 || account.otherDisqualifyingCoverageByMonth.some(value => value !== false) || account.canBeClaimedAsDependent !== false || account.useLastMonthRule !== false || account.testingPeriodFailure !== false) errors.correctionEligibility = "This complete ordinary correction requires twelve eligible self-only months with no dependent, Medicare, other coverage or testing-period treatment.";
  for (const field of ["employerW2Contributions", "employerPriorYearContributions", "employerFollowingYearContributions", "excessEmployerContributionsAlreadyInWages", "archerMsaContributions", "qualifiedFundingDistribution", "priorYearExcessContributions", "priorYearAdditionalTax"] as const) if (!validMoney(account[field]) || !parseGuidedCurrency(account[field]).isZero()) errors[`correction-${field}`] = "Employer, payroll, prior excess and other funding need their separate correction worksheet; enter known zero only when supported.";
  const facts = followingYear ?? corrections[0]?.excessCorrection;
  if (!facts || !validMoney(facts.contributionAmount) || !validMoney(facts.returnedPrincipal) || !validMoney(account.contributionsMade) || !parseGuidedCurrency(facts.contributionAmount).minus(parseGuidedCurrency(facts.returnedPrincipal)).eq(parseGuidedCurrency(account.contributionsMade)) || !parseGuidedCurrency(account.contributionsMade).eq(FEDERAL_2026_CONSTANTS.hsa.selfOnlyContributionLimit)) errors.correctionNet = "Reconcile original personal contributions minus returned principal to the entered net personal contributions and the complete 2026 self-only limit. Do not deduct returned principal or remove otherwise deductible contributions.";
  // Distribution-level validation separately checks every actual original and recipient.
  return errors;
}

/** Called only after the original/owner/account checks above; parsing retains all canonical requirements. */
export function buildHsaTimelyCorrectionOriginal(account: HsaAccountData, owner: "primary" | "spouse") {
  const record = account.distributions?.[0];
  const followingYear = account.followingYearCorrection;
  const facts = followingYear ?? (record?.distributionCode === "2" ? record.excessCorrection : undefined);
  if (!facts) return undefined;
  const canonicalAmount = (value?: string) => validMoney(value) ? value.replaceAll(",", "") : undefined;
  return HsaTimelyPersonalContributionReturnSchema.parse({
    contributionTaxYear: Number(facts.contributionTaxYear), accountOwner: owner,
    recipientFirstName: facts.recipientFirstName, recipientLastName: facts.recipientLastName, recipientSsn: facts.recipientSsn,
    contributionSourceReference: facts.contributionReference, distributionSourceReference: facts.returnReference,
    payerTin: facts.payerTin, accountReference: facts.accountReference, contributionDate: facts.contributionDate,
    receivedDate: facts.returnReceivedDate, originalPersonalContributions: canonicalAmount(facts.contributionAmount),
    returnedPrincipal: canonicalAmount(facts.returnedPrincipal), postedGross: canonicalAmount(facts.postedGross), postedEarnings: canonicalAmount(facts.postedEarnings),
    hsaAccountConfirmed: facts.hsaAccountConfirmed, personalContributionConfirmed: facts.personalContributionConfirmed,
    completePersonalContributionInventoryConfirmed: facts.completePersonalContributionInventoryConfirmed,
    onlyCorrectionForOwner: facts.onlyCorrectionForOwner, postedAndNotReversed: facts.postedAndNotReversed,
    allAttributableIncomeReturned: facts.allAttributableIncomeReturned, ordinaryCalendarYearTaxpayer: facts.ordinaryCalendarYearTaxpayer,
    noSpecialRelief: facts.noSpecialRelief, sourceFactsConfirmed: followingYear ? account.sourceFactsConfirmed : record?.sourceFactsConfirmed,
    ...(followingYear ? { followingYearTrusteeReceipt: {
      receivedTaxYear: 2027,
      settledReceiptReference: followingYear.settledReceiptReference,
      settledReceiptDate: followingYear.settledReceiptDate,
      settledGross: canonicalAmount(followingYear.settledGross),
      originalFilingPendingConfirmed: followingYear.originalFilingPendingConfirmed,
      sameOwnerAndTrusteeDisbursementConfirmed: followingYear.sameOwnerAndTrusteeDisbursementConfirmed,
    } } : {}),
  });
}
