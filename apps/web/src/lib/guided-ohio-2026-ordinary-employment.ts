/** Spec: state/guided-ohio-2026-ordinary-employment.yaml. Private source handoff. */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import Decimal from 'decimal.js';
import { calculateOhio2026ReturnDraft } from '@/engine/state/oh-2026-return-draft';
import { calculateOhio2026MoverEstimate } from '@/engine/state/oh-2026-mover-estimate';
import { calculateOhio2026OrdinarySource, calculateOhio2026PaWithholdingRefundResidentSource } from '@/engine/state/oh-2026-ordinary-source';
import type { TaxYearInput } from '@/models/inputs';
import { Ohio2026OrdinarySourcesSchema, type Ohio2026OrdinarySources } from '@/models/ohio-2026-return-draft';
import { OHIO_2026_PA_WITHHOLDING_REFUND_METHOD, Ohio2026PaWithholdingRefundSourcesSchema } from '@/models/ohio-2026-pa-withholding-refund';
import { ohioNrcCategories, type OhioResidencyFacts } from '@/models/ohio-residency';
import { currentLocalCivilDate } from '@/utils/civil-date';
import { parseGuidedCurrency } from './guided-currency';
import type { StateReturnData } from './guided-interview-flow';
import { assertGuidedOhioOrdinaryPaymentDraft, buildGuidedOhioPaymentFacts } from './guided-ohio-payment-facts';
import { buildGuidedOhioResidencyFacts, snapshotGuidedOhioOriginals, type OhioResidencyDraft } from './guided-ohio-residency-facts';

type Answer = boolean | null;
type PayrollOriginal = Ohio2026OrdinarySources['employmentOriginals'][number]['serviceRows'][number];
type PayrollDraft = Omit<PayrollOriginal, 'serviceState'> & { serviceState: string };
type EmploymentDraft = {
  w2Index: number | null;
  sourceReference: string;
  sourceTaxYear: string;
  accountHolder: string;
  employerTin: string;
  employerName: string;
  entityType: string;
  ordinaryEmployeeCompensationConfirmed: Answer;
  allServiceAndPaymentPeriodsIncludedConfirmed: Answer;
  serviceRows: PayrollDraft[];
};

/** Spec: state/oh-pa-reciprocal-withholding-refund.yaml. PA tax withheld in error from an Ohio resident's PA-service pay. */
export interface Ohio2026PaRefundOriginalDraft {
  w2Index: number | null;
  sourceReference: string;
  paWithheld: string;
  employeeCompensationOnlyConfirmed: Answer;
  paServicesWhileOhioResidentConfirmed: Answer;
}
export interface Ohio2026PaRefundClaimDraft {
  sourceTaxYear: string;
  sourceReference: string;
  residency: '' | 'nonresident' | 'part_year' | 'resident';
  status: '' | 'filed' | 'will_file';
  filedOn: string;
  reciprocalResidenceStatementSourceReference: string;
  w2CopySourceReference: string;
  ohioResidentReturnCopySourceReference: string;
  refundRequested: string;
}
export interface Ohio2026PaWithholdingRefundDraft {
  originals: Ohio2026PaRefundOriginalDraft[];
  claim: Ohio2026PaRefundClaimDraft;
}

export interface Ohio2026OrdinaryEmploymentDraft {
  sourceReference: string;
  allIncomeAndAdjustmentOriginalsIncludedConfirmed: Answer;
  noOtherIncomeOrAdjustmentSourcesConfirmed: Answer;
  noOhioAdjustmentsConfirmed: Answer;
  noQualifyingEitcChildrenConfirmed: Answer;
  noOtherOhioCreditSourcesConfirmed: Answer;
  noOtherStateTaxOnOhioResidentIncomeConfirmed: Answer;
  noOtherPaymentOrRefundableCreditSourcesConfirmed: Answer;
  employmentOriginals: EmploymentDraft[];
  moverEstimate?: { observedOn: string; noMoreWagesOrChangesExpected: Answer; confirmation?: string };
  /** Present only when the employer withheld PA tax in error; the PA-40 nonresident claim refunds it. */
  paWithholdingRefund?: Ohio2026PaWithholdingRefundDraft;
  /** Spec state/oh-2026-household-draft.yaml#guided-household: the federal dependents, one Ohio exemption each. */
  federalDependentReview?: Ohio2026FederalDependentReviewDraft;
  confirmation?: string;
}
export interface Ohio2026FederalDependentReviewDraft {
  sourceReference: string;
  dependentsClaimedOnFederalReturnConfirmed: Answer;
  allFederalDependentsIncludedConfirmed: Answer;
}
export function emptyOhio2026FederalDependentReviewDraft(): Ohio2026FederalDependentReviewDraft {
  return { sourceReference: '', dependentsClaimedOnFederalReturnConfirmed: null, allFederalDependentsIncludedConfirmed: null };
}

interface OrdinaryEmploymentHandoff {
  taxInput: TaxYearInput & {
    ohioResidency: OhioResidencyFacts;
    ohioPayments: NonNullable<TaxYearInput['ohioPayments']>;
  };
  sources: Ohio2026OrdinarySources;
}

export function emptyOhio2026OrdinaryEmploymentDraft(): Ohio2026OrdinaryEmploymentDraft {
  return {
    sourceReference: '', allIncomeAndAdjustmentOriginalsIncludedConfirmed: null,
    noOtherIncomeOrAdjustmentSourcesConfirmed: null, noOhioAdjustmentsConfirmed: null,
    noQualifyingEitcChildrenConfirmed: null, noOtherOhioCreditSourcesConfirmed: null,
    noOtherStateTaxOnOhioResidentIncomeConfirmed: null, noOtherPaymentOrRefundableCreditSourcesConfirmed: null,
    employmentOriginals: [],
  };
}

export function emptyOhioEmploymentOriginal(): EmploymentDraft {
  return { w2Index: null, sourceReference: '', sourceTaxYear: '', accountHolder: '', employerTin: '', employerName: '',
    entityType: '', ordinaryEmployeeCompensationConfirmed: null, allServiceAndPaymentPeriodsIncludedConfirmed: null, serviceRows: [] };
}

export function emptyOhio2026PaWithholdingRefundDraft(): Ohio2026PaWithholdingRefundDraft {
  return { originals: [], claim: { sourceTaxYear: '', sourceReference: '', residency: '', status: '', filedOn: '',
    reciprocalResidenceStatementSourceReference: '', w2CopySourceReference: '', ohioResidentReturnCopySourceReference: '', refundRequested: '' } };
}

export function emptyOhioPaRefundOriginal(): Ohio2026PaRefundOriginalDraft {
  return { w2Index: null, sourceReference: '', paWithheld: '', employeeCompensationOnlyConfirmed: null, paServicesWhileOhioResidentConfirmed: null };
}

const guidedMoney = (value: string) => /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value.trim()) ? value.trim().replaceAll(',', '') : value;

export function emptyOhioPayrollOriginal(): PayrollDraft {
  return { sourceId: '', sourceReference: '', from: '', to: '', paymentDate: '', serviceState: '', wages: '' };
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([, entry]) => entry !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, stable(entry)]));
  return value;
}

/** Compare saved source entries independently of the explicit confirmation action. */
export function ohioOrdinaryEmploymentValues(draft: Ohio2026OrdinaryEmploymentDraft | undefined) {
  if (!draft) return undefined;
  const { confirmation: _confirmation, moverEstimate: _planning, ...entries } = draft;
  return entries;
}

function neutralChildCredit(value: TaxYearInput['childTaxCredit']): boolean {
  if (value?.bonaFidePuertoRicoResident !== false) return false;
  return Object.entries(value).every(([key, amount]) => key === 'bonaFidePuertoRicoResident' || amount === undefined ||
    (['puertoRicoExcludedIncome', 'form4563ExcludedIncome', 'possessionIncomeExclusion'].includes(key) && typeof amount === 'string' && /^0+(?:\.0+)?$/.test(amount)));
}

export function ohio2026EmployeeEngineOriginals(input: TaxYearInput): TaxYearInput {
  // The normal guide includes empty document collections and neutral federal-only fields.
  // Hold any substantive facts by passing them through the ordinary engine's existing admission.
  const { scheduleBPartThree: _scheduleB, ...originals } = input;
  for (const field of ['form1099R', 'formSSA1099', 'formRRB1099'] as const) {
    if (Array.isArray(originals[field]) && originals[field].length === 0) delete originals[field];
  }
  if (originals.deductionElection === 'automatic' || originals.deductionElection === 'standard') delete originals.deductionElection;
  // The child tax credit's Puerto Rico and possession exclusions, all known zero, change no AGI; with federal dependents
  // (spec state/oh-2026-household-draft.yaml#guided-household) the guide records them too.
  if (neutralChildCredit(originals.childTaxCredit)) delete originals.childTaxCredit;
  return originals;
}

function agreesWithRetainedAmount(value: unknown, amount: string): boolean {
  if (value == null) return true;
  if (typeof value !== 'string') return false;
  try {
    return !value.trim() || parseGuidedCurrency(value).eq(amount);
  } catch {
    return false;
  }
}

function fullYearCategories(residency: OhioResidencyFacts, sources: Ohio2026OrdinarySources, rawResidency: OhioResidencyDraft | undefined): OhioResidencyFacts['owners'] {
  if (residency.owners.some(owner => owner.status !== 'full_year_resident')) return residency.owners;
  // The entered, complete payroll is all resident income for a full-year Ohio owner.
  // Explicit no-other-income and no-adjustment answers establish the other categories.
  return residency.owners.map(owner => {
    const wages = sources.employmentOriginals.filter(employment => employment.accountHolder === owner.accountHolder)
      .flatMap(employment => employment.serviceRows).reduce((total, row) => total.plus(row.wages), new Decimal(0)).toFixed();
    const retainedAmounts = rawResidency?.owners.find(row => row.accountHolder === owner.accountHolder)?.amounts;
    const amounts = Object.fromEntries(ohioNrcCategories.map(category => {
      const amount = category === 'wages' ? wages : '0';
      const current = { federalAmount: amount, residentAmount: amount, nonresidentOhioAmount: '0' };
      const retained = retainedAmounts?.[category];
      for (const field of ['federalAmount', 'residentAmount', 'nonresidentOhioAmount'] as const) {
        if (!agreesWithRetainedAmount(retained?.[field], current[field])) {
          throw new Error('Reconcile the retained Ohio income allocations with the full-year domicile and wage originals.');
        }
      }
      if (retained?.sourceReference != null && typeof retained.sourceReference !== 'string') {
        throw new Error('Correct or remove the invalid retained Ohio income allocation source reference.');
      }
      return [category, { ...current, sourceReference: retained?.sourceReference?.trim() || sources.sourceReference }];
    })) as NonNullable<OhioResidencyFacts['owners'][number]['amounts']>;
    return { ...owner, amounts };
  });
}

function prepare(input: TaxYearInput | null, data: StateReturnData, draft: Ohio2026OrdinaryEmploymentDraft, inYearPlanning = false) {
  if (input?.taxpayer.taxYear !== 2026 ||
      !['single', 'married_filing_jointly'].includes(input.taxpayer.filingStatus) ||
      [input.taxpayer.primary, input.taxpayer.spouse].some(person => person && (!person.dateOfBirth || person.dateOfBirth <= '1962-01-01'))) {
    throw new Error('Use current 2026 single or joint ordinary employee originals for adults under age 65.');
  }
  if (input.ohioResidency || input.ohioPayments || input.ohioSchoolDistrict || input.ohioReturnHeaderSources ||
      data.ohio2026SchoolSources || data.ohioSchoolDistrict || data.ohioReciprocalWages || data.ohioRetirementCredit ||
      data.ohioInterestAllocation || data.ohioResidency?.residentCreditSources || data.zeroIncomeMiscSources?.length ||
      data.ohioResidency?.unemploymentPaymentSource || data.ohioResidency?.unemploymentPaymentSchedule ||
      data.stateEstimatedPayments?.length || data.additionalStateWithholdingEntries?.length ||
      (data.additionalStateWithholding?.trim() && !/^0+(?:\.0+)?$/.test(data.additionalStateWithholding.trim()))) {
    throw new Error('Reconcile retained Ohio records using their separate source method before confirming ordinary employment.');
  }
  const rawResidency = data.ohioResidency;
  const residency = buildGuidedOhioResidencyFacts(rawResidency, input);
  const rawPayments = data.ohioPayments;
  if (inYearPlanning && (rawPayments || data.ohioReturnHeaderSources || draft.paWithholdingRefund || draft.federalDependentReview)) {
    throw new Error('Review the retained Ohio account or additional source records separately before estimating this wage-only move.');
  }
  if (!inYearPlanning) assertGuidedOhioOrdinaryPaymentDraft(rawPayments);
  const payments = inYearPlanning ? undefined : buildGuidedOhioPaymentFacts(rawPayments, input);
  if (payments && payments.currentTiming.asOfDate > currentLocalCivilDate()) throw new Error('Use an actual Ohio payment observation dated no later than today.');
  if (residency.schoolDistrictStatus !== 'no_ohio_taxing_district_residency') throw new Error('Confirm the actual absence of residence in an Ohio taxing school district.');
  if (draft.noOhioAdjustmentsConfirmed !== true || data.ohioResidency?.owners.some(owner => owner.stateAdditions.length || owner.stateDeductions.length)) {
    throw new Error('Complete the actual Ohio addition and deduction inventory for this ordinary wage-only method.');
  }
  const originalFederalSources = ohio2026EmployeeEngineOriginals(input);
  const { confirmation: _confirmation, moverEstimate: _planning, noOhioAdjustmentsConfirmed: _adjustments, paWithholdingRefund, federalDependentReview, ...inventory } = draft;
  // With federal dependents the household method replaces the no-EITC-child answer with the federal dependent review.
  const dependentCount = input.taxpayer.dependents?.length ?? 0;
  const { noQualifyingEitcChildrenConfirmed, ...withoutChildren } = inventory;
  const entered = dependentCount ? withoutChildren : { ...withoutChildren, noQualifyingEitcChildrenConfirmed };
  if (dependentCount && !federalDependentReview) throw new Error('Confirm the dependents claimed on the federal return before confirming ordinary employment.');
  const household = dependentCount && federalDependentReview ? { federalDependentReview: { ...federalDependentReview, sourceReference: federalDependentReview.sourceReference.trim() } } : {};
  const person = input.taxpayer.primary;
  const refundMethod = paWithholdingRefund === undefined ? {} : {
    methodId: OHIO_2026_PA_WITHHOLDING_REFUND_METHOD,
    paRefundOriginals: paWithholdingRefund.originals.map(original => ({ ...original, paWithheld: guidedMoney(original.paWithheld) })),
    paRefundClaim: { ...paWithholdingRefund.claim, form: 'PA-40',
      sourceTaxYear: /^\d{4}$/.test(paWithholdingRefund.claim.sourceTaxYear) ? Number(paWithholdingRefund.claim.sourceTaxYear) : paWithholdingRefund.claim.sourceTaxYear,
      refundRequested: guidedMoney(paWithholdingRefund.claim.refundRequested),
      owner: { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn } },
  };
  const parsed = (paWithholdingRefund === undefined ? Ohio2026OrdinarySourcesSchema : Ohio2026PaWithholdingRefundSourcesSchema).safeParse({
    ...entered, ...household, ...refundMethod, taxYear: input.taxpayer.taxYear, sourceFactsConfirmed: true, originalFederalSources,
    noTaxingSchoolDistrictResidencyConfirmed: true,
    employmentOriginals: draft.employmentOriginals.map(employment => ({
      ...employment, sourceTaxYear: /^\d{4}$/.test(employment.sourceTaxYear) ? Number(employment.sourceTaxYear) : employment.sourceTaxYear,
      serviceRows: employment.serviceRows.map(row => ({
        ...row, wages: /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(row.wages.trim()) ? row.wages.trim().replaceAll(',', '') : row.wages,
      })),
    })),
  });
  if (!parsed.success) throw new Error(`Complete the actual Ohio employment records (${parsed.error.issues[0]?.path.join(' ') || 'sources'}).`);
  const sources = parsed.data;
  if (sources.employmentOriginals.some(original => !/^\d{2}-?\d{7}$/.test(original.employerTin))) {
    throw new Error('Enter each actual employer EIN as nine digits, with the printed hyphen if shown.');
  }
  const taxInput = { ...originalFederalSources,
    ohioResidency: { ...residency, owners: fullYearCategories(residency, sources, rawResidency), originalFederalSources },
    ...(payments ? { ohioPayments: { ...payments, originalFederalSources } } : {}),
  };
  const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(stable({
    originalInput: snapshotGuidedOhioOriginals(input), residency, rawResidency, payments, rawPayments, entered, paWithholdingRefund, household,
  })))));
  return { taxInput, sources, confirmation };
}

function calculateEmployment(taxInput: TaxYearInput, sources: Ohio2026OrdinarySources) {
  if ((sources as { methodId?: unknown }).methodId === OHIO_2026_PA_WITHHOLDING_REFUND_METHOD) return calculateOhio2026PaWithholdingRefundResidentSource(taxInput, sources);
  return calculateOhio2026OrdinarySource(taxInput, sources);
}

export function confirmGuidedOhio2026OrdinaryEmployment(input: TaxYearInput | null, data: StateReturnData, draft: Ohio2026OrdinaryEmploymentDraft): Ohio2026OrdinaryEmploymentDraft {
  const { taxInput, sources, confirmation } = prepare(input, data, draft);
  calculateEmployment(taxInput, sources);
  return { ...draft, confirmation };
}

function replayEmployment(input: TaxYearInput | null, data: StateReturnData) {
  const draft = data.ohio2026OrdinaryEmployment;
  if (!draft?.confirmation) throw new Error('Explicitly confirm the current ordinary Ohio employment originals.');
  const { taxInput, sources, confirmation } = prepare(input, data, draft);
  if (confirmation !== draft.confirmation) throw new Error('Ohio employment, domicile, or payment originals changed. Reconfirm the current records.');
  const context = calculateEmployment(taxInput, sources);
  if (!taxInput.ohioPayments) throw new Error('Confirm the actual Ohio account records.');
  return { taxInput: { ...taxInput, ohioPayments: taxInput.ohioPayments }, sources, context };
}

export function buildGuidedOhio2026OrdinaryEmployment(input: TaxYearInput | null, data: StateReturnData): OrdinaryEmploymentHandoff {
  const { taxInput, sources } = replayEmployment(input, data);
  return { taxInput, sources };
}

export function supportsCompletedOhio2026WageEstimate(
  input: TaxYearInput,
  owners: readonly Pick<OhioResidencyDraft['owners'][number], 'accountHolder' | 'status'>[] | undefined,
  hasPaWithholdingRefund = false,
) {
  const { taxpayer, w2s } = input;
  if (taxpayer.taxYear !== 2026) return false;

  if (taxpayer.filingStatus === 'single') {
    const residency = owners?.[0]?.status;
    return residency === 'part_year_resident' || residency === 'nonresident'
      || (residency === 'full_year_resident' && w2s.length > 0 && (!hasPaWithholdingRefund || w2s.length === 1));
  }

  const dependents = taxpayer.dependents;
  const supportedJointDependents = dependents.length === 0 || (!hasPaWithholdingRefund && dependents.length === 2
    && dependents.every(child => child.relationship === 'child' && child.qualifiesForCTC && child.ctcSsnEligible === true));
  return taxpayer.filingStatus === 'married_filing_jointly' && !!taxpayer.spouse
    && supportedJointDependents && owners?.length === 2 && w2s.length === 2
    && (['primary', 'spouse'] as const).every(holder =>
      owners.some(owner => owner.accountHolder === holder && owner.status === 'full_year_resident')
      && w2s.some(w2 => w2.accountHolder === holder));
}

export function reviewCompletedOhio2026WageEstimate(input: TaxYearInput | null, data: StateReturnData) {
  const { taxInput, sources, context } = replayEmployment(input, data);
  const hasPaWithholdingRefund = context.methodId === OHIO_2026_PA_WITHHOLDING_REFUND_METHOD;
  const supportedMethod = context.methodId === 'oh-2026-ordinary-employee-draft-v1' || hasPaWithholdingRefund;
  if (!supportedMethod || !supportsCompletedOhio2026WageEstimate(taxInput, taxInput.ohioResidency.owners, hasPaWithholdingRefund)) {
    throw new Error('Complete a supported Ohio ordinary wage method.');
  }
  return {
    ...calculateOhio2026ReturnDraft(taxInput, sources, context),
    recordsAsOf: taxInput.ohioPayments.currentTiming.asOfDate,
  };
}

/** Recompute the estimate from entered dollars and current work/domicile records on every reopen. */
export function reviewGuidedOhio2026MoverEstimate(input: TaxYearInput | null, data: StateReturnData, draft: Ohio2026OrdinaryEmploymentDraft) {
  const assumptions = draft.moverEstimate;
  if (!assumptions) throw new Error('Enter the dated wage estimate assumptions.');
  const { taxInput, sources, confirmation: originalDigest } = prepare(input, data, draft, true);
  const result = calculateOhio2026MoverEstimate(taxInput, sources, assumptions, currentLocalCivilDate());
  const confirmation = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([originalDigest, assumptions.observedOn, assumptions.noMoreWagesOrChangesExpected]))));
  return { result, confirmation };
}
