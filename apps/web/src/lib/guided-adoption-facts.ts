import type { FilingStatus, PersonalInfoData } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
import { Form8839ChildSchema, Form8839MfsCarryforward2026Schema, Form8839SingleDomesticAttempt2026Schema, type Form8839MfsCarryforward2026, type Form8839SingleDomesticAttempt2026 } from "@/models/inputs";
import { getConstants } from "@/models/constants";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed";
import { form8839ExpenseAgeError, isForm8839ExpenseClaimYear } from "@/engine/forms/form-8839-expense-eligibility";
import { resolveForm8839PriorBenefits } from "@/engine/forms/form-8839-prior-benefits";
import { calculateForm8839 } from "@/engine/forms/form-8839";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { d } from "@/utils/decimal";
import { buildGuidedAdoptionHistory, type AdoptionPriorBenefitHistoryData } from "./guided-adoption-prior-benefits";
import { guidedSourceValuesChanged } from "./guided-source-confirmation";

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
  mfsCarryforward2026?: GuidedMfsAdoptionCarryforward;
  eligibilityConfirmed?: boolean | null;
  foreignEarnedIncomeExclusion?: string; foreignHousingExclusion?: string; possessionIncomeExclusion?: string;
  exclusionMagi?: string;
  carryforwardHistoryConfirmed?: boolean | null; carryforwardReconciled2025?: boolean | null;
  carryforwards?: { originTaxYear: string; amount: string }[];
}
export type GuidedSingleDomesticAdoptionAttempt = {
  [Field in keyof Form8839SingleDomesticAttempt2026]?: Form8839SingleDomesticAttempt2026[Field] extends true ? boolean | null : string;
};

const mfsReturnFields = ["priorReturnReference", "priorReturnFiledOn", "priorTaxpayerTin", "priorChildTin"] as const;
const mfsBalanceFields = ["filedChildLine3", "filedChildLine6", "filedForm8839Line14", "filedForm8839Line18", "correctedWorksheetLine20", "correctedWorksheetLine23"] as const;
export type GuidedMfsAdoptionCarryforward = Partial<Record<typeof mfsReturnFields[number] | typeof mfsBalanceFields[number], string>> & {
  filedSingleReturnConfirmed?: boolean | null;
  correctedCarryforwardReconciled?: boolean | null;
  noPre2025CarryforwardConfirmed?: boolean | null;
  noCurrentAdoptionCreditOrBenefitsConfirmed?: boolean | null;
};

export function clearMfsAdoptionCarryforwardConfirmations(data: AdoptionCreditData, justCurrentBenefits = false): AdoptionCreditData {
  const proof = data.mfsCarryforward2026;
  if (!proof) return data;
  return { ...data, mfsCarryforward2026: { ...proof, noCurrentAdoptionCreditOrBenefitsConfirmed: null,
    ...(!justCurrentBenefits ? { filedSingleReturnConfirmed: null, correctedCarryforwardReconciled: null, noPre2025CarryforwardConfirmed: null } : {}),
  } };
}

export function invalidateEditedMfsAdoptionCarryforward(previous: AdoptionCreditData | undefined, next: AdoptionCreditData): AdoptionCreditData {
  const before = previous?.mfsCarryforward2026;
  const after = next.mfsCarryforward2026;
  if (!before || !after) return next;
  if (guidedSourceValuesChanged(previous?.children, next.children)) {
    return clearMfsAdoptionCarryforwardConfirmations(next);
  }
  if (mfsReturnFields.some(field => before[field] !== after[field])) {
    return { ...next, mfsCarryforward2026: { ...after, filedSingleReturnConfirmed: null,
      correctedCarryforwardReconciled: null, noPre2025CarryforwardConfirmed: null,
    } };
  }
  if (mfsBalanceFields.some(field => before[field] !== after[field])) {
    return { ...next, mfsCarryforward2026: { ...after, correctedCarryforwardReconciled: null } };
  }
  return next;
}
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

function mfsCarryforwardSource(proof: GuidedMfsAdoptionCarryforward) {
  const { filedSingleReturnConfirmed, correctedCarryforwardReconciled, ...sources } = proof;
  return Form8839MfsCarryforward2026Schema.safeParse({
    ...sources,
    ...Object.fromEntries(mfsBalanceFields.map(field => [field, actualAmount(proof[field]) ? amount(proof[field]) : undefined])),
    priorTaxYear: 2025, priorFilingStatus: "single",
    filedReturnAndCorrectedWorksheetConfirmed: filedSingleReturnConfirmed === true && correctedCarryforwardReconciled === true,
  });
}

function checkMfsCarryforward(data: AdoptionCreditData, taxYear: number | null | undefined, filingStatus: FilingStatus | null | undefined,
  personal: PersonalInfoData | undefined, w2s: readonly { box12CodeT?: string }[]) {
  const proof = data.mfsCarryforward2026;
  if (taxYear !== 2026 || filingStatus !== "mfs") throw new Error("This original adoption carryforward requires a 2026 married filing separately return.");
  if (!proof || data.eligibilityConfirmed !== true || data.singleDomesticAttempt2026 || data.carryforwards?.length
    || present(data.exclusionMagi) || w2s.some(({ box12CodeT }) => present(box12CodeT) && (!actualAmount(box12CodeT) || !parseGuidedCurrency(box12CodeT).isZero()))) {
    throw new Error("Confirm the actual separate-return carryforward eligibility and clear other adoption claims or current W-2 adoption benefits.");
  }
  const original = mfsCarryforwardSource(proof);
  if (!original.success) throw new Error("Enter the filed 2025 return and corrected carryforward amounts, including zero when known, and confirm the source facts.");
  // Use the same source checks as the canonical worksheet. Zero is a validation-only limit here.
  calculateForm8839({
    taxYear, filingStatus: "married_filing_separately", eligibilityConfirmed: true, asOfDate: currentLocalCivilDate(),
    sourceTaxpayer: personal ? { primary: personal, spouse: personal.spouse } : undefined,
    mfsCarryforward2026: original.data, children: mfsCarryforwardChildren(data, original.data).map(child => Form8839ChildSchema.parse(child)),
    agi: d(0), foreignEarnedIncomeExclusion: d(0), foreignHousingExclusion: d(0), taxLiabilityLimit: d(0), constants: FEDERAL_2026_CONSTANTS.adoptionCredit,
  });
}

export function adoptionFactErrors(data: AdoptionCreditData | undefined, taxYear?: number | null, filingStatus?: FilingStatus | null, personal?: PersonalInfoData, w2s: readonly { box12CodeT?: string }[] = []): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!data || (!data.children.length && data.singleDomesticAttempt2026 === undefined && data.mfsCarryforward2026 === undefined)) return errors;
  const mfsCarryforward = data.mfsCarryforward2026 !== undefined;
  const currentYear = taxYear ?? 0;
  if (taxYear !== 2025 && taxYear !== 2026) errors.adoptionTaxYear = "Select the actual supported 2025 or 2026 adoption return year";
  if (typeof data.eligibilityConfirmed !== "boolean") errors.adoptionEligibility = "Confirm actual adoption credit and exclusion eligibility";
  if (filingStatus === "mfs" && !mfsCarryforward && data.eligibilityConfirmed !== false) errors.adoptionMfs = "Married-filing-separately adoption exceptions need a separately reviewed worksheet";
  for (const field of ["foreignEarnedIncomeExclusion", "foreignHousingExclusion", "possessionIncomeExclusion"] as const) if (!actualAmount(data[field])) errors[`adoption-${field}`] = "Enter each actual adoption MAGI adjustment, including zero";
  if (present(data.exclusionMagi) && !actualAmount(data.exclusionMagi, true)) errors.adoptionExclusionMagi = "Enter the actual Form 8839 employer-benefit exclusion MAGI worksheet amount";
  if (!mfsCarryforward && data.carryforwardHistoryConfirmed !== true) errors.adoptionHistory = "Review actual prior adoption-credit carryforwards, including a confirmed empty history";
  if (mfsCarryforward) {
    try { checkMfsCarryforward(data, taxYear, filingStatus, personal, w2s); }
    catch (error) { errors.adoptionMfsCarryforward = error instanceof Error ? error.message : "Reconcile the actual separate adoption carryforward."; }
  }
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
    for (const field of ["employerBenefits", "priorYearCreditsClaimed", "priorYearExclusionsClaimed"] as const) {
      if (mfsCarryforward && field === "priorYearCreditsClaimed") continue;
      if (!actualAmount(child[field])) errors[`${key}-${field}`] = "Enter actual benefits and prior credit/exclusion usage, including zero";
    }
    if ((actualAmount(child.employerBenefits) && parseGuidedCurrency(child.employerBenefits).gt(0)) || (!mfsCarryforward && child.isSpecialNeeds && child.employerPlanQualified)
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
    if (taxYear === 2026 && filingStatus === "mfs" && actualAmount(carry.amount) && parseGuidedCurrency(carry.amount).gt(0)) errors.adoptionCarryforward = "Use the original 2025 filed return and corrected worksheet for a separate adoption carryforward.";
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
  if (!data || (!data.children.length && data.singleDomesticAttempt2026 === undefined && data.mfsCarryforward2026 === undefined)) return undefined;
  const errors = adoptionFactErrors(data, taxYear, status, personal, w2s);
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
  const domesticAttempt = data.singleDomesticAttempt2026 === undefined ? undefined : singleDomesticAttemptFacts(data.singleDomesticAttempt2026);
  const mfsCarryforward = data.mfsCarryforward2026 === undefined ? undefined : mfsCarryforwardSource(data.mfsCarryforward2026);
  return {
    eligibilityConfirmed: data.eligibilityConfirmed as boolean,
    foreignEarnedIncomeExclusion: amount(data.foreignEarnedIncomeExclusion), foreignHousingExclusion: amount(data.foreignHousingExclusion), possessionIncomeExclusion: amount(data.possessionIncomeExclusion),
    ...(present(data.exclusionMagi) ? { exclusionMagi: amount(data.exclusionMagi) } : {}),
    carryforwards: (data.carryforwards ?? []).map((entry) => ({ originTaxYear: Number(entry.originTaxYear), amount: amount(entry.amount) })),
    children: mfsCarryforward?.success ? mfsCarryforwardChildren(data, mfsCarryforward.data) : mapAdoptionChildren(data),
    ...(domesticAttempt?.success ? { singleDomesticAttempt2026: domesticAttempt.data } : {}),
    ...(mfsCarryforward?.success ? { mfsCarryforward2026: mfsCarryforward.data } : { carryforwardReconciled2025: data.carryforwardReconciled2025 ?? undefined }),
  };
}
function mfsCarryforwardChildren(data: AdoptionCreditData, source: Form8839MfsCarryforward2026) {
  const priorCredit = d(source.filedChildLine3).plus(source.filedChildLine6).toFixed(0);
  return mapAdoptionChildren(data, priorCredit).map(child => ({ ...child, qualifiedExpenses: "0" }));
}
function mapAdoptionChildren(data: AdoptionCreditData, priorCreditFromFiledForm?: string) {
  return data.children.map((child) => ({
      childName: `${child.childFirstName?.trim()} ${child.childLastName?.trim()}`, childFirstName: child.childFirstName?.trim(), childLastName: child.childLastName?.trim(), childBirthYear: Number(child.childBirthYear), childIdentifyingNumber: child.childIdentifyingNumber?.trim(), childPermanentlyDisabled: child.childPermanentlyDisabled as boolean,
      isSpecialNeeds: child.isSpecialNeeds as boolean, isForeignAdoption: child.isForeignAdoption as boolean,
      adoptionBecameFinal: child.adoptionFinalized as boolean, adoptionFinalizedYear: child.adoptionFinalized ? Number(child.adoptionFinalizedYear) : null,
      expensesByYear: (child.expensesByYear ?? []).map((entry) => ({
        year: Number(entry.year), amount: amount(entry.amount),
        ...(typeof entry.incapableOfSelfCareWhenPaid === "boolean" ? { incapableOfSelfCareWhenPaid: entry.incapableOfSelfCareWhenPaid } : {}),
      })),
      employerBenefits: amount(child.employerBenefits), employerPlanQualified: child.employerPlanQualified as boolean,
      priorYearCreditsClaimed: priorCreditFromFiledForm ?? amount(child.priorYearCreditsClaimed), priorYearExclusionsClaimed: amount(child.priorYearExclusionsClaimed),
      ...(present(child.priorYearForeignBenefits) ? { priorYearForeignBenefits: amount(child.priorYearForeignBenefits) } : {}),
      ...(child.priorYearForeignBenefitHistory ? { priorYearForeignBenefitHistory: buildGuidedAdoptionHistory(child.priorYearForeignBenefitHistory) } : {}),
    }));
}
