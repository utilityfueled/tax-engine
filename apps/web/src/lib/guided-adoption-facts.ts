import type { FilingStatus, PersonalInfoData } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
import { Form8839ChildSchema, Form8839SingleDomesticAttempt2026Schema, type Form8839SingleDomesticAttempt2026 } from "@/models/inputs";
import { getConstants } from "@/models/constants";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed";
import { form8839ExpenseAgeError, isForm8839ExpenseClaimYear } from "@/engine/forms/form-8839-expense-eligibility";
import { resolveForm8839PriorBenefits } from "@/engine/forms/form-8839-prior-benefits";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { buildGuidedAdoptionHistory, type AdoptionPriorBenefitHistoryData } from "./guided-adoption-prior-benefits";

export interface AdoptionChildData {
  childFirstName?: string; childLastName?: string; childBirthYear?: string; childIdentifyingNumber?: string;
  childPermanentlyDisabled?: boolean | null; isSpecialNeeds?: boolean | null; isForeignAdoption?: boolean | null;
  adoptionFinalized?: boolean | null; adoptionFinalizedYear?: string;
  expensesConfirmed?: boolean | null;
  expensesByYear?: { year: string; amount: string; incapableOfSelfCareWhenPaid?: boolean | null }[];
  employerBenefits?: string; employerPlanQualified?: boolean | null;
  priorYearCreditsClaimed?: string; priorYearExclusionsClaimed?: string; priorYearForeignBenefits?: string;
  priorYearForeignBenefitHistory?: AdoptionPriorBenefitHistoryData;
}
export interface AdoptionCreditData {
  children: AdoptionChildData[];
  singleDomesticAttempt2026?: GuidedSingleDomesticAdoptionAttempt;
  eligibilityConfirmed?: boolean | null;
  foreignEarnedIncomeExclusion?: string; foreignHousingExclusion?: string; possessionIncomeExclusion?: string;
  exclusionMagi?: string;
  carryforwardHistoryConfirmed?: boolean | null; carryforwardReconciled2025?: boolean | null;
  carryforwards?: { originTaxYear: string; amount: string }[];
}
export type GuidedSingleDomesticAdoptionAttempt = {
  [Field in keyof Form8839SingleDomesticAttempt2026]?: Form8839SingleDomesticAttempt2026[Field] extends true ? boolean | null : string;
};
const present = (value: string | undefined) => !!value?.trim();
function actualAmount(value: string | undefined, signed = false): boolean {
  if (!present(value)) return false;
  try { const parsed = parseGuidedCurrency(value); return signed || parsed.gte(0); } catch { return false; }
}
function amount(value: string | undefined): string { parseGuidedCurrency(value); return (value ?? "").trim().replace(/,/g, ""); }
function year(value: string | undefined, latest: number): boolean { return !!value && /^\d{4}$/.test(value) && Number(value) >= 1900 && Number(value) <= latest; }
function singleDomesticAttemptFacts(source: GuidedSingleDomesticAdoptionAttempt) {
  const paid = source?.paid2025QualifiedExpenses;
  return Form8839SingleDomesticAttempt2026Schema.safeParse({
    ...source, paid2025QualifiedExpenses: actualAmount(paid) ? amount(paid) : undefined,
  });
}

export function adoptionFactErrors(data: AdoptionCreditData | undefined, taxYear?: number | null, filingStatus?: FilingStatus | null, personal?: PersonalInfoData, w2s: readonly { box12CodeT?: string }[] = []): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!data || (!data.children.length && data.singleDomesticAttempt2026 === undefined)) return errors;
  const currentYear = taxYear ?? 0;
  if (taxYear !== 2025 && taxYear !== 2026) errors.adoptionTaxYear = "Select the actual supported 2025 or 2026 adoption return year";
  if (typeof data.eligibilityConfirmed !== "boolean") errors.adoptionEligibility = "Confirm actual adoption credit and exclusion eligibility";
  if (filingStatus === "mfs" && data.eligibilityConfirmed !== false) errors.adoptionMfs = "Married-filing-separately adoption exceptions need a separately reviewed worksheet";
  for (const field of ["foreignEarnedIncomeExclusion", "foreignHousingExclusion", "possessionIncomeExclusion"] as const) if (!actualAmount(data[field])) errors[`adoption-${field}`] = "Enter each actual adoption MAGI adjustment, including zero";
  if (present(data.exclusionMagi) && !actualAmount(data.exclusionMagi, true)) errors.adoptionExclusionMagi = "Enter the actual Form 8839 employer-benefit exclusion MAGI worksheet amount";
  if (data.carryforwardHistoryConfirmed !== true) errors.adoptionHistory = "Review actual prior adoption-credit carryforwards, including a confirmed empty history";
  if (data.singleDomesticAttempt2026 !== undefined) {
    const source = singleDomesticAttemptFacts(data.singleDomesticAttempt2026);
    if (taxYear !== 2026 || !filingStatus || filingStatus === "mfs" || data.eligibilityConfirmed !== true) {
      errors.domesticAdoptionEligibility = "The domestic attempt requires ordinary adoption credit eligibility on a 2026 return.";
    }
    if (data.children.length || data.carryforwards?.length || present(data.exclusionMagi) || w2s.some(({ box12CodeT }) =>
      present(box12CodeT) && (!actualAmount(box12CodeT) || !parseGuidedCurrency(box12CodeT).isZero()))) {
      errors.domesticAdoptionConflict = "This domestic attempt requires a separate method when identified children, carryforwards or employer adoption benefits, including W-2 Code T, are present.";
    }
    if (!source.success) {
      errors.domesticAdoptionSource = "Confirm the completed agency home study, documented unsuccessful closure, positive 2025 payments and the single-effort facts.";
    } else if (source.data.closedUnsuccessfullyOn > currentLocalCivilDate()) {
      errors.domesticAdoptionSource = "Enter an unsuccessful closure date that has already occurred.";
    }
    return errors;
  }
  const ids = new Set<string>();
  data.children.forEach((child, index) => {
    const key = `adoption-${index}`;
    const id = child.childIdentifyingNumber?.replace(/-/g, "").trim() ?? "";
    if (!child.childFirstName?.trim() || !child.childLastName?.trim() || !/^\d{9}$/.test(id) || ids.has(id)) errors[`${key}-identity`] = "Enter each child's actual first/last name and unique SSN, ATIN or ITIN";
    ids.add(id);
    if (!year(child.childBirthYear, currentYear)) errors[`${key}-birthYear`] = "Enter the child's actual birth year";
    for (const field of ["childPermanentlyDisabled", "isSpecialNeeds", "isForeignAdoption", "adoptionFinalized", "employerPlanQualified"] as const) if (typeof child[field] !== "boolean") errors[`${key}-${field}`] = "Confirm each actual disability, adoption and employer-plan fact";
    if (child.adoptionFinalized && (!year(child.adoptionFinalizedYear, currentYear) || Number(child.adoptionFinalizedYear) < Number(child.childBirthYear))) errors[`${key}-finality`] = "Enter the actual finality year, on or after birth and no later than this return";
    if (child.adoptionFinalized === false && present(child.adoptionFinalizedYear)) errors[`${key}-finality`] = "Clear the finality year or correct the answer that the adoption was not finalized";
    if (child.expensesConfirmed !== true || !child.expensesByYear) errors[`${key}-expenses`] = "Confirm the complete actual unreimbursed expense history, including no expenses if applicable";
    const finalYear = child.adoptionFinalized ? Number(child.adoptionFinalizedYear) : null;
    const usesActualExpenses = taxYear === 2026 && data.eligibilityConfirmed === true && filingStatus !== "mfs"
      && typeof child.adoptionFinalized === "boolean" && typeof child.isForeignAdoption === "boolean"
      && !errors[`${key}-finality`] && !errors[`${key}-birthYear`]
      && !(child.isSpecialNeeds && !child.isForeignAdoption && finalYear === taxYear);
    const years = new Set<string>();
    for (const expense of child.expensesByYear ?? []) {
      if (!year(expense.year, currentYear) || years.has(expense.year) || !actualAmount(expense.amount)) {
        errors[`${key}-expenses`] = "Enter one actual nonnegative expense total per calendar year";
      } else if (usesActualExpenses && isForm8839ExpenseClaimYear(Number(expense.year), currentYear, finalYear, child.isForeignAdoption === true)
        && parseGuidedCurrency(expense.amount).gt(0)) {
        const ageError = form8839ExpenseAgeError(Number(expense.year), Number(child.childBirthYear), finalYear ?? currentYear, expense.incapableOfSelfCareWhenPaid ?? undefined);
        if (ageError) errors[`${key}-expenses`] ??= ageError;
      }
      years.add(expense.year);
    }
    for (const field of ["employerBenefits", "priorYearCreditsClaimed", "priorYearExclusionsClaimed"] as const) if (!actualAmount(child[field])) errors[`${key}-${field}`] = "Enter actual benefits and prior credit/exclusion usage, including zero";
    if ((actualAmount(child.employerBenefits) && parseGuidedCurrency(child.employerBenefits).gt(0)) || (child.isSpecialNeeds && child.employerPlanQualified)
      || child.priorYearForeignBenefitHistory || (actualAmount(child.priorYearForeignBenefits) && parseGuidedCurrency(child.priorYearForeignBenefits).gt(0))) {
      if (!actualAmount(data.exclusionMagi, true)) errors.adoptionExclusionMagi = "Enter the actual Form 8839 employer-benefit exclusion MAGI worksheet amount";
    }
    if (child.isForeignAdoption && !actualAmount(child.priorYearForeignBenefits)) errors[`${key}-foreignBenefits`] = "Enter actual prior-year foreign-adoption employer benefits, including zero";
    if (present(child.priorYearForeignBenefits) && !actualAmount(child.priorYearForeignBenefits)) errors[`${key}-foreignBenefits`] = "Enter the actual nonnegative prior-year foreign-adoption benefits";
  });
  const origins = new Set<string>();
  for (const carry of data.carryforwards ?? []) {
    if (!year(carry.originTaxYear, currentYear - 1) || origins.has(carry.originTaxYear) || !actualAmount(carry.amount)) errors.adoptionCarryforward = "Enter one actual unused-credit amount per prior origin year";
    origins.add(carry.originTaxYear);
    if (taxYear === 2026 && actualAmount(carry.amount) && parseGuidedCurrency(carry.amount).gt(0) && data.carryforwardReconciled2025 !== true) errors.adoptionCarryforward = "Confirm carryforwards reconcile to the corrected 2025 refundable-credit worksheet";
  }
  if (!Object.keys(errors).length && data.children.some(child => child.priorYearForeignBenefitHistory || (actualAmount(child.priorYearForeignBenefits) && parseGuidedCurrency(child.priorYearForeignBenefits).gt(0)))) {
    try {
      if (!filingStatus) throw new Error("Confirm the actual filing status for historical adoption sources");
      const statuses = { single: "single", mfj: "married_filing_jointly", mfs: "married_filing_separately", hoh: "head_of_household", qss: "qualifying_surviving_spouse" } as const;
      const middleInitial = personal?.middleName?.replace(/[^A-Za-z]/g, "").charAt(0).toUpperCase();
      resolveForm8839PriorBenefits({ taxYear: currentYear, maxExclusionPerChild: (currentYear === 2026 ? FEDERAL_2026_CONSTANTS : getConstants(currentYear)).adoptionCredit.maxCreditPerChild, filingStatus: statuses[filingStatus], eligibilityConfirmed: data.eligibilityConfirmed ?? undefined,
        sourceTaxpayer: personal ? { primary: { firstName: [personal.firstName.trim(), middleInitial].filter(Boolean).join(" "), lastName: personal.lastName, ssn: personal.ssn },
          ...(filingStatus === "mfj" && personal.spouse ? { spouse: personal.spouse } : {}) } : undefined,
        children: mapAdoptionChildren(data).map(child => Form8839ChildSchema.parse(child)) });
    } catch (error) { errors.adoptionPriorBenefits = error instanceof Error ? error.message : "Reconcile the actual historical adoption sources"; }
  }
  return errors;
}
export function buildAdoptionInput(data: AdoptionCreditData | undefined, taxYear?: number | null, status?: FilingStatus | null, personal?: PersonalInfoData, w2s?: readonly { box12CodeT?: string }[]) {
  if (!data || (!data.children.length && data.singleDomesticAttempt2026 === undefined)) return undefined;
  const errors = adoptionFactErrors(data, taxYear, status, personal, w2s);
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
  const domesticAttempt = data.singleDomesticAttempt2026 === undefined ? undefined : singleDomesticAttemptFacts(data.singleDomesticAttempt2026);
  return {
    eligibilityConfirmed: data.eligibilityConfirmed as boolean,
    foreignEarnedIncomeExclusion: amount(data.foreignEarnedIncomeExclusion), foreignHousingExclusion: amount(data.foreignHousingExclusion), possessionIncomeExclusion: amount(data.possessionIncomeExclusion),
    ...(present(data.exclusionMagi) ? { exclusionMagi: amount(data.exclusionMagi) } : {}),
    carryforwards: (data.carryforwards ?? []).map((entry) => ({ originTaxYear: Number(entry.originTaxYear), amount: amount(entry.amount) })),
    carryforwardReconciled2025: data.carryforwardReconciled2025 ?? undefined,
    children: mapAdoptionChildren(data),
    ...(domesticAttempt?.success ? { singleDomesticAttempt2026: domesticAttempt.data } : {}),
  };
}
function mapAdoptionChildren(data: AdoptionCreditData) {
  return data.children.map((child) => ({
      childName: `${child.childFirstName?.trim()} ${child.childLastName?.trim()}`, childFirstName: child.childFirstName?.trim(), childLastName: child.childLastName?.trim(), childBirthYear: Number(child.childBirthYear), childIdentifyingNumber: child.childIdentifyingNumber?.trim(), childPermanentlyDisabled: child.childPermanentlyDisabled as boolean,
      isSpecialNeeds: child.isSpecialNeeds as boolean, isForeignAdoption: child.isForeignAdoption as boolean,
      adoptionBecameFinal: child.adoptionFinalized as boolean, adoptionFinalizedYear: child.adoptionFinalized ? Number(child.adoptionFinalizedYear) : null,
      expensesByYear: (child.expensesByYear ?? []).map((entry) => ({
        year: Number(entry.year), amount: amount(entry.amount),
        ...(typeof entry.incapableOfSelfCareWhenPaid === "boolean" ? { incapableOfSelfCareWhenPaid: entry.incapableOfSelfCareWhenPaid } : {}),
      })),
      employerBenefits: amount(child.employerBenefits), employerPlanQualified: child.employerPlanQualified as boolean,
      priorYearCreditsClaimed: amount(child.priorYearCreditsClaimed), priorYearExclusionsClaimed: amount(child.priorYearExclusionsClaimed),
      ...(present(child.priorYearForeignBenefits) ? { priorYearForeignBenefits: amount(child.priorYearForeignBenefits) } : {}),
      ...(child.priorYearForeignBenefitHistory ? { priorYearForeignBenefitHistory: buildGuidedAdoptionHistory(child.priorYearForeignBenefitHistory) } : {}),
    }));
}
