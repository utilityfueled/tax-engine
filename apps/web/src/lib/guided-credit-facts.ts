import Decimal from "decimal.js";
import type { DependentCareData, FilingStatus, PersonalInfoData } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
import { calculateGuidedCareBenefits, careBenefitsFactErrors, guidedCareProviderPaperIdentity, type CareBenefitsContext } from "./guided-dependent-care-benefits";
import { amountError, hasEnteredAmount } from "./guided-required-facts";
import {
  CARE_DEPENDENT_PROVIDER_CONFLICT, hasCarePersonBirthDateConflict, hasCareProviderDependentConflict,
  type DependentBirthDate,
} from "@/engine/forms/form-2441-qualifying-person";
import { hasForm2441MfsLivingApartDisqualification, hasForm2441MfsWorksheetACredit } from "@/engine/forms/form-2441";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date";

const mfsLivingApartFields = ["spouseLivedApartLast6Months", "paidOverHalfHomeCost", "qualifyingPersonMainHomeOverHalfYear"] as const;

export function supportsGuidedCarePartIILivingApart(taxYear: number | null | undefined, hasPartIII: boolean): boolean {
  return taxYear === 2025 || (taxYear === 2026 && !hasPartIII);
}

export function isGuidedMfsPriorYearCareCandidate(data: DependentCareData, filingStatus: FilingStatus | null | undefined,
  taxYear: number | null | undefined, hasPartIII: boolean): boolean {
  if (taxYear !== 2026 || filingStatus !== "mfs" || hasPartIII || data.receivedBenefits !== false
    || !hasForm2441MfsLivingApartDisqualification(data.mfsLivingApart)) return false;
  const { expenses, excludedDependentCareBenefits, priorYearExpenseCredit } = data;
  try {
    return [expenses, excludedDependentCareBenefits, priorYearExpenseCredit].every(hasEnteredAmount)
      && parseGuidedCurrency(expenses).isZero() && parseGuidedCurrency(excludedDependentCareBenefits).isZero()
      && parseGuidedCurrency(priorYearExpenseCredit).gt(0);
  } catch {
    return false;
  }
}

export function clearGuidedMfsPriorYearCareConfirmation(data: DependentCareData): DependentCareData {
  return data.mfsPriorYearExpenseEligibilityConfirmed == null ? data : { ...data, mfsPriorYearExpenseEligibilityConfirmed: null };
}

type GuidedCareContext = CareBenefitsContext & { personal?: PersonalInfoData };

function observedGuidedCareSpouseDeath(filingStatus: FilingStatus | null | undefined, context?: GuidedCareContext): boolean | undefined {
  const personal = context?.personal;
  const facts = personal?.standardDeductionFacts;
  const date = facts?.spouseDeathDate;
  const birth = personal?.spouse?.dateOfBirth;
  if (filingStatus !== "mfj" || context?.year !== 2026 || birth === undefined || !isActualDate(birth)) return undefined;
  if (facts?.spouseDeceased === false && !date?.trim()) return false;
  if (facts?.spouseDeceased === true
    && date !== undefined && isActualDate(date) && date.startsWith("2026-")
    && date >= birth && date <= currentLocalCivilDate()) return true;
  return undefined;
}

function hasGuidedCareSurvivingPrimary(context: GuidedCareContext | undefined, spouseDeath: boolean | undefined): boolean {
  const facts = context?.personal?.standardDeductionFacts;
  return spouseDeath === true && facts?.primaryDeceased === false && !facts.primaryDeathDate?.trim();
}

type GuidedCareBenefits = ReturnType<typeof calculateGuidedCareBenefits>;

function hasSurvivingSpouseCreditExpenses(data: DependentCareData, benefits: GuidedCareBenefits, hasPartIII: boolean): boolean {
  if (data.eligibilityConfirmed !== true || !/^\d+$/.test(data.qualifyingIndividuals) || Number(data.qualifyingIndividuals) < 1) return false;
  if (hasPartIII) return benefits?.qualifyingCreditExpenses.gt(0) === true;
  if (!hasEnteredAmount(data.expenses) || !hasEnteredAmount(data.excludedDependentCareBenefits)) return false;
  try {
    const excluded = parseGuidedCurrency(data.excludedDependentCareBenefits);
    const expenseCap = Number(data.qualifyingIndividuals) === 1 ? "3000" : "6000";
    return !excluded.isNegative() && excluded.lt(expenseCap) && parseGuidedCurrency(data.expenses).gt(excluded);
  } catch {
    return false;
  }
}

export function showsGuidedCareSurvivingSpouseChoice(data: DependentCareData, filingStatus?: FilingStatus | null, context?: GuidedCareContext): boolean {
  if (!hasGuidedCareSurvivingPrimary(context, observedGuidedCareSpouseDeath(filingStatus, context))) return false;
  try {
    const benefits = context?.data ? calculateGuidedCareBenefits(context, filingStatus, context.personal?.dependents) : undefined;
    return hasSurvivingSpouseCreditExpenses(data, benefits, context?.data !== undefined);
  } catch {
    return false;
  }
}

export function clearGuidedCareSurvivingSpouseChoice(data: DependentCareData): DependentCareData {
  return data.useDeceasedSpouseEarnedIncome == null ? data : { ...data, useDeceasedSpouseEarnedIncome: null };
}

export function careFactErrors(data: DependentCareData | undefined, filingStatus?: FilingStatus | null,
  benefitsContext?: GuidedCareContext, dependents: readonly DependentBirthDate[] = []): Record<string, string> {
  const errors: Record<string, string> = {};
  const partIII = benefitsContext?.data;
  const spouseDeath = observedGuidedCareSpouseDeath(filingStatus, benefitsContext);
  if (spouseDeath !== undefined && typeof partIII?.spouseDiedDuringYear === "boolean" && partIII.spouseDiedDuringYear !== spouseDeath) {
    errors.careBenefitsSpouseDeath = "Reconcile the Part III spouse death answer with the actual household facts in Personal Info.";
  }
  if (!data) return errors;
  const supportsPartII = supportsGuidedCarePartIILivingApart(benefitsContext?.year, partIII !== undefined);
  const partII = filingStatus === "mfs" && supportsPartII ? data.mfsLivingApart : undefined;
  const mfsPriorYearOnly = isGuidedMfsPriorYearCareCandidate(data, filingStatus, benefitsContext?.year, partIII !== undefined);
  if (!Object.values(data).some(value => typeof value === "boolean" || (Array.isArray(value) && value.length > 0) || (typeof value === "string" && value.trim() !== ""))
    && !mfsLivingApartFields.some(field => typeof partII?.[field] === "boolean")) return errors;
  let benefits: GuidedCareBenefits;
  if (partIII) {
    try { benefits = calculateGuidedCareBenefits(benefitsContext, filingStatus, dependents); }
    catch (error) { errors.careBenefitsRequired = error instanceof Error ? error.message : "Complete the actual care benefit records."; }
  } else if (data.receivedBenefits === true) errors.careBenefitsRequired = "Complete the actual dependent-care benefit sources and Part III worksheets before claiming the care credit.";

  const survivingSpouse = hasGuidedCareSurvivingPrimary(benefitsContext, spouseDeath);
  const choiceApplies = survivingSpouse && hasSurvivingSpouseCreditExpenses(data, benefits, partIII !== undefined);
  const choice = data.useDeceasedSpouseEarnedIncome;
  if (choice != null && !survivingSpouse) {
    errors.careSurvivingSpouseChoice = "Review the actual spouse and death date in Personal Info before using the Form 2441 surviving spouse choice.";
  } else if (choiceApplies && typeof choice !== "boolean") {
    errors.careSurvivingSpouseChoice = "Choose whether to use your deceased spouse's earned income for the current care credit.";
  }
  const spouseWorksheetNeeded = filingStatus === "mfj" && !(choiceApplies && choice === false);

  const recordAmount = (key: string, value: string | undefined, label: string, signed = false) => {
    let error = amountError(value, label);
    if (signed && hasEnteredAmount(value)) {
      try { parseGuidedCurrency(value); error = undefined; } catch { /* Keep invalid amount error. */ }
    }
    if (error) errors[key] = error;
  };
  recordAmount("careExpenses", data.expenses, "dependent-care expenses");
  if (!/^\d+$/.test(data.qualifyingIndividuals) || Number(data.qualifyingIndividuals) < 1 || Number(data.qualifyingIndividuals) > 20) errors.careIndividuals = "Enter the actual number of qualifying individuals who received care.";
  for (const field of ["primaryEarnedIncome", ...(!benefits || hasEnteredAmount(data.excludedDependentCareBenefits) ? ["excludedDependentCareBenefits" as const] : []), "priorYearExpenseCredit", ...(spouseWorksheetNeeded ? ["spouseEarnedIncome" as const] : [])] as const) {
    recordAmount(`care-${field}`, data[field], field === "excludedDependentCareBenefits" ? "excluded dependent-care benefits from Form 2441 Part III"
      : field === "priorYearExpenseCredit" ? "completed prior-year expense worksheet credit, including zero when none applies"
      : "earned income from Form 2441 line 4 or 5", field.endsWith("EarnedIncome"));
  }
  if (filingStatus !== "mfj" && hasEnteredAmount(data.spouseEarnedIncome)) recordAmount("careSpouseIncome", data.spouseEarnedIncome, "spouse earned income", true);
  if (typeof data.eligibilityConfirmed !== "boolean") errors.careEligibility = "Confirm the qualifying-person, work-related care and eligible-provider requirements from Form 2441.";
  if (data.sourceFactsConfirmed !== true) errors.careSourceFacts = "Confirm the care credit facts and Worksheet A amount against your records for this tax year.";
  if (typeof data.receivedBenefits !== "boolean") errors.careReceivedBenefits = "Confirm whether you received dependent-care benefits, including employer-provided care.";
  if (typeof data.usesDeemedIncome !== "boolean") errors.careDeemedIncome = "Confirm whether either earned-income amount includes substantiated student or incapacity deemed income.";
  if (benefits && hasEnteredAmount(data.excludedDependentCareBenefits) && !errors["care-excludedDependentCareBenefits"] && !parseGuidedCurrency(data.excludedDependentCareBenefits).eq(benefits.totalBenefitsApplied)) errors.careBenefitReconciliation = "Reconcile the supplied exclusion amount to the actual Part III line 28 amount, or leave the duplicate amount blank.";
  if (benefits && Number(data.qualifyingIndividuals) !== Number(benefitsContext?.data?.qualifyingIndividuals)) errors.carePersonCount = "Reconcile the qualifying-person count with the actual Part III facts.";
  if (benefits && data.receivedBenefits === false && benefits.requiresForm2441) errors.careBenefitConflict = "The no-benefits answer conflicts with the actual benefit sources.";
  if (data.receivedBenefits === false && !errors["care-excludedDependentCareBenefits"] && parseGuidedCurrency(data.excludedDependentCareBenefits).gt(0)) errors.careBenefitConflict = "Excluded benefits conflict with the answer that no care benefits were received.";
  if (filingStatus === "mfs") {
    if (partIII && mfsLivingApartFields.some(field => typeof partII?.[field] === "boolean" && partII[field] !== partIII[field])) {
      errors.careMfsLivingApart = "Reconcile the living-apart answers for Form 2441 Parts II and III.";
    }
    if (mfsPriorYearOnly) {
      if (data.mfsPriorYearExpenseEligibilityConfirmed !== true) {
        errors.careMfsPriorYearEligibility = "Confirm that the 2025 care qualified and the completed 2026 Worksheet A amount reflects only eligible 2025 care paid in 2026.";
      }
      if (!errors.careIndividuals && !hasForm2441MfsWorksheetACredit(parseGuidedCurrency(data.priorYearExpenseCredit), Number(data.qualifyingIndividuals))) {
        errors.careWorksheetA = "Reconcile the completed Worksheet A credit to the positive whole-dollar result within the 2025 limit.";
      }
      Object.assign(errors, careBenefitsFactErrors(undefined, benefitsContext?.year, filingStatus, benefitsContext?.sources));
    } else if (benefits?.treatedAsUnmarried !== true) {
      if (!supportsPartII || partIII) {
        errors.careFilingStatus = "A separate-return care claim needs confirmed Form 2441 living-apart facts.";
      } else {
        if (!mfsLivingApartFields.every(field => partII?.[field] === true)) {
          errors.careMfsLivingApart = "All three Form 2441 living-apart answers must be Yes to claim the separate-return credit.";
        }
        if (data.receivedBenefits !== false || data.eligibilityConfirmed !== true
          || errors["care-excludedDependentCareBenefits"] || !parseGuidedCurrency(data.excludedDependentCareBenefits).isZero()) {
          errors.careFilingStatus = "Confirm care eligibility, no dependent-care benefits received, and zero excluded benefits for the separate-return Part II claim.";
        }
        Object.assign(errors, careBenefitsFactErrors(undefined, benefitsContext?.year, filingStatus, benefitsContext?.sources));
      }
    }
  }

  const providers = data.providers ?? [];
  if (benefits && benefitsContext?.data?.providers) {
    const amountKey = (value: string) => { try { return hasEnteredAmount(value) ? parseGuidedCurrency(value).toFixed() : value; } catch { return value; } };
    const providerKey = (provider: typeof providers[number]) => {
      const identity = guidedCareProviderPaperIdentity(provider, benefitsContext.year);
      return JSON.stringify({ name: provider.name.trim(), address: identity.address, identifierType: provider.identifierType,
        taxId: identity.taxId?.replace(/-/g, "") ?? "", dueDiligenceStatement: identity.dueDiligenceStatement ?? "", householdEmployee: provider.householdEmployee, amountPaid: amountKey(provider.amountPaid) });
    };
    if (JSON.stringify(providers.map(providerKey).sort()) !== JSON.stringify(benefitsContext.data.providers.map(providerKey).sort())) errors.careBenefitProviders = "Reconcile the full actual provider records used by the credit and benefit worksheets before rendering a single Form 2441.";
  }
  const persons = data.qualifyingPersons ?? [];
  if (!providers.length || providers.length > 50) errors.careProviders = "Enter each actual care provider (up to 50).";
  if (!persons.length || persons.length > 20) errors.carePersons = "Enter each qualifying person's actual details (up to 20).";
  if (persons.length && persons.length !== Number(data.qualifyingIndividuals)) errors.carePersonCount = "Reconcile the qualifying-person count with the individual records, including persons with zero expenses.";
  const hasCurrentCareClaim = data.eligibilityConfirmed === true && !errors.careExpenses && parseGuidedCurrency(data.expenses).gt(0);
  providers.forEach((provider, index) => {
    const key = `care-provider-${index}`;
    if (!provider.name.trim()) errors[`${key}-name`] = "Enter the actual care provider's name.";
    if (!guidedCareProviderPaperIdentity(provider, benefitsContext?.year).address) errors[`${key}-address`] = "Enter the actual care provider's address.";
    if (!["tin", "tax_exempt", "foreign_no_us_tin", "employer_furnished", "withheld"].includes(provider.identifierType)) errors[`${key}-identifier`] = "Choose the actual provider identification status.";
    if (provider.identifierType === "tin" && !/^\d{9}$/.test((provider.taxId ?? "").replace(/-/g, ""))) errors[`${key}-taxId`] = "Enter the provider's actual SSN, ITIN or EIN.";
    if (provider.identifierType === "withheld" && !provider.dueDiligenceStatement?.trim()) errors[`${key}-statement`] = "Explain the documented efforts to obtain the provider's information.";
    if (typeof provider.householdEmployee !== "boolean") errors[`${key}-employee`] = "Confirm whether this provider was your household employee.";
    recordAmount(`${key}-amount`, provider.amountPaid, "amount actually paid to this provider");
    if ((hasCurrentCareClaim || benefits?.totalBenefitsApplied.gt(0)) && !errors[`${key}-amount`]
      && hasCareProviderDependentConflict(provider, dependents, parseGuidedCurrency(provider.amountPaid))) {
      errors[`${key}-taxId`] = CARE_DEPENDENT_PROVIDER_CONFLICT;
    }
    if (provider.identifierType === "employer_furnished" && (provider.householdEmployee !== false || data.receivedBenefits !== true
      || (!errors[`${key}-amount`] && !parseGuidedCurrency(provider.amountPaid).isZero()))) errors[`${key}-employer`] = "Employer-furnished care requires benefits received, no household employment and the actual zero payment entry described in Form 2441.";
  });
  const personIds = new Set<string>();
  const year = benefitsContext?.year;
  const checkCurrentBirthDates = year === 2026 && hasCurrentCareClaim;
  const careServiceYear = mfsPriorYearOnly ? 2025 : checkCurrentBirthDates ? year : undefined;
  persons.forEach((person, index) => {
    const key = `care-person-${index}`;
    if (!person.firstName.trim() || !person.lastName.trim()) errors[`${key}-name`] = "Enter the qualifying person's actual name.";
    if (mfsPriorYearOnly && person.identifierType !== "tax_id") errors[`${key}-identifier`] = "Enter this person's actual taxpayer identification number from Worksheet A.";
    else if (!["tax_id", "died"].includes(person.identifierType)) errors[`${key}-identifier`] = "Choose the person's actual identification status.";
    const identifier = (person.taxId ?? "").replace(/-/g, "");
    if (person.identifierType === "tax_id") {
      if (!/^\d{9}$/.test(identifier)) errors[`${key}-taxId`] = "Enter the qualifying person's actual SSN, ITIN or ATIN.";
      else if (personIds.has(identifier)) errors[`${key}-duplicate`] = "This qualifying person is already listed; reconcile the duplicate.";
      else personIds.add(identifier);
    }
    if (typeof person.over12Disabled !== "boolean") errors[`${key}-disabled`] = "Confirm the over-age-12 and incapable-of-self-care answer at the time care was provided.";
    const bornAfter2025 = mfsPriorYearOnly && person.identifierType === "tax_id" && /^\d{9}$/.test(identifier)
      && dependents.some(dependent => dependent.ssn.replace(/-/g, "") === identifier
        && isActualDate(dependent.dateOfBirth) && dependent.dateOfBirth > "2025-12-31");
    if (bornAfter2025) {
      errors[`${key}-age`] = "This dependent's birth date is after the 2025 care year. Reconcile the records from Worksheet A.";
    } else if (careServiceYear !== undefined && hasCarePersonBirthDateConflict(person, dependents, careServiceYear)) {
      errors[`${key}-age`] = mfsPriorYearOnly ? "Reconcile the 2025 care with this dependent's birth date and incapacity at the time of care."
        : "Reconcile current qualifying care with this dependent's birth date and incapacity answer.";
    }
    if (typeof person.qualifyingPersonConfirmed !== "boolean" || ((data.eligibilityConfirmed || mfsPriorYearOnly) && !person.qualifyingPersonConfirmed)) errors[`${key}-eligibility`] = "Confirm this person's qualifying-child, disabled-person, residence and dependency requirements in Form 2441.";
    recordAmount(`${key}-expenses`, person.qualifiedExpenses, "qualified expenses incurred and paid for this person, after excluded benefits");
  });
  if (!Object.keys(errors).length) {
    const gross = parseGuidedCurrency(data.expenses);
    const excluded = benefits?.totalBenefitsApplied ?? parseGuidedCurrency(data.excludedDependentCareBenefits);
    const netPaid = benefits ? parseGuidedCurrency(benefitsContext?.data?.qualifiedExpensesPaidForCredit) : Decimal.max(0, gross.minus(excluded));
    if (benefits && netPaid.gt(gross)) errors.careBenefitReconciliation = "The actual net credit expenses cannot exceed the gross qualified care expenses.";
    const total = persons.reduce((sum, person) => sum.plus(parseGuidedCurrency(person.qualifiedExpenses)), new Decimal(0));
    if (!total.eq(netPaid)) errors.careExpenseAllocation = "Reconcile per-person qualified expenses to the actual net credit expenses after benefits; do not subtract the benefits a second time or include prior-year or prepaid future care.";
    const providerPayments = providers.reduce((sum, provider) => sum.plus(parseGuidedCurrency(provider.amountPaid)), new Decimal(0));
    if (mfsPriorYearOnly && providerPayments.lt(parseGuidedCurrency(data.priorYearExpenseCredit))) {
      errors.careProviderPayments = "The actual provider payments made in 2026 for the 2025 care must cover the Worksheet A credit.";
    }
    // Employer-furnished care is reported at zero in provider column (e).
    if (!providers.some(provider => provider.identifierType === "employer_furnished") && providerPayments.lt(gross)) errors.careProviderPayments = "The provider payments cannot be less than the current qualified care expenses; reconcile the actual records.";
  }
  return errors;
}
