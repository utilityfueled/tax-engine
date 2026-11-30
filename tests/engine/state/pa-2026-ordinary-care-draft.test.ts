import Decimal from 'decimal.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { calculateScheduleDC } from '@/engine/state/pa-schedule-dc.js';
import { confirmGuidedPACareSources } from '../../../apps/web/src/lib/guided-pa-care-sources.js';
import {
  buildGuidedPAOrdinaryReturnCompletionSources, confirmGuidedPAOrdinaryReturnCompletionSources,
} from '../../../apps/web/src/lib/guided-pa-ordinary-return-completion.js';
import { pa2026OrdinaryDraftFixture, rebindPA2026Draft } from '../../fixtures/pa-2026-ordinary-draft.js';
import { paOrdinaryCareFixture } from '../../fixtures/pa-ordinary-care-sources.js';


// The annual source fixtures include fictional year-end payroll.
beforeEach(() => vi.setSystemTime(new Date(2027, 3, 16, 12)));
afterEach(() => vi.useRealTimers());
type DraftCareFixture = ReturnType<typeof careFixture>;

function bind(f: DraftCareFixture) {
  f.sources.care.careSources.originalDependentCare = structuredClone(f.input.dependentCare);
  rebindPA2026Draft(f);
}

function careFixture(expenses = '1800', wages = '74000', refund = '588') {
  const f = paOrdinaryCareFixture(2026);
  delete f.input.eic;
  f.input.form1099Int = [];
  f.input.paResidencySources.interest = [];
  f.input.deductionElection = 'standard';
  const w2 = f.input.w2s[0];
  Object.assign(w2, {
    wages, socialSecurityWages: wages, socialSecurityWithheld: '4588',
    medicareWages: wages, medicareWithheld: '1073', stateWages: wages, stateTaxWithheld: '2500',
  });
  Object.assign(f.input.paResidencySources.wages[0].payroll[0], {
    grossCompensation: wages, paServicesCompensation: wages, outsidePAServicesCompensation: '0',
  });
  const care = f.input.dependentCare;
  Object.assign(care, { primaryEarnedIncome: wages, expenses });
  care.providers![0].amountPaid = expenses;
  care.qualifyingPersons![0].qualifiedExpenses = expenses;
  f.facts.disposition = {
    kind: 'allocation', sourceReference: 'Fictional actual requested refund',
    refundRequested: refund, nextYearCreditRequested: '0', donations: [],
  };
  const source = f.sources.care.careSources;
  const payment = source.payments[0];
  payment.amount = expenses;
  payment.originalReceipt.amount = expenses;
  const withDraftReview = {
    ...f,
    sources: {
      ...f.sources,
      care: {
        ...f.sources.care,
        careSources: {
          ...source,
          ordinaryDraft2026: {
            sourceReference: 'PRIVATE-HOUSEHOLD-AND-FEDERAL-REVIEW',
            singleNotEligibleForHeadOfHouseholdConfirmed: true as boolean | null,
            standardDeductionOnlyAndNoOtherFederalTaxReductionsConfirmed: true as boolean | null,
            directFederalDependentEligibilityConfirmed: true as boolean | null,
            unrelatedProviderEligibilityConfirmed: true as boolean | null,
            sameExpensesWillBeClaimedOnFederalReturnConfirmed: true as boolean | null,
          },
          payments: [{
            ...payment,
            payerReview2026: {
              sourceReference: 'PRIVATE-CLAIMANT-PAYMENT-EVIDENCE',
              claimantPaidWithOwnFundsConfirmed: true as boolean | null,
              noThirdPartyPaymentOrReimbursementConfirmed: true as boolean | null,
            },
          }],
        },
      },
    },
  };
  bind(withDraftReview);
  return withDraftReview;
}

function hohFixture() {
  const f = careFixture();
  const taxpayer = f.input.taxpayer;
  taxpayer.filingStatus = 'head_of_household';
  taxpayer.primary.usResidencyMonths = 12;
  taxpayer.address = { street: '28 Fictional Way', city: 'Pittsburgh', state: 'PA', zip: '15222' };
  f.input.standardDeductionFacts = {
    primaryCanBeClaimedAsDependent: false, nonresidentAlien: false, dualStatusAlien: false,
    shortTaxYear: false, primaryDeathDate: null,
  };
  const identity = ({ firstName, lastName, ssn, dateOfBirth }: typeof taxpayer.dependents[number]) =>
    ({ firstName, lastName, ssn, dateOfBirth });
  f.sources.care.careSources.ordinaryDraft2026.singleNotEligibleForHeadOfHouseholdConfirmed = null;
  const review = {
    actualAllYearPAMainHomeConfirmed: true as boolean | null,
    originalHousehold: {
      taxYear: 2026, sourceReference: 'PRIVATE-PHYSICAL-HOME-UPKEEP-ORIGINAL',
      primary: {
        firstName: taxpayer.primary.firstName, lastName: taxpayer.primary.lastName,
        ssn: taxpayer.primary.ssn, dateOfBirth: taxpayer.primary.dateOfBirth,
      },
      homeAddress: structuredClone(taxpayer.address),
      child: { ...identity(taxpayer.dependents[0]), relationship: 'child', dependentIndex: 0, actualNightsInHome: 365 },
      totalEligibleHomeCosts: '20873.20', paidByPrimary: '10436.61',
      unmarriedAndNotSurvivingSpouseConfirmed: true, fullYearResidentAndNotDependentConfirmed: true,
      qualifyingChildTestsConfirmed: true, noOtherQualifyingClaimantConfirmed: true,
      noSpecialQualificationRulesConfirmed: true, eligibleUpkeepCostsAndPaymentsCompleteConfirmed: true,
      primaryPaymentsFromOwnFundsConfirmed: true,
    },
  };
  bind(f);
  return {
    ...f,
    sources: { ...f.sources, care: { ...f.sources.care, careSources: { ...f.sources.care.careSources, headOfHousehold2026: review } } },
  };
}

// Spec: spec/state/pa-2026-ordinary-draft.yaml#resident-head-of-household-dependent-care
it('PA2026 Head of Household care uses independently proven filing facts and a conservative liability floor', () => {
  const { input, facts, sources } = hohFixture();
  const result = calculatePA2026OrdinaryDraft(input, facts, sources);
  expect(result.pa.filingChoice).toBe('S');
  expect(result.pa.scheduleDC?.lines.find(line => line.line === '2026_federal_liability_floor')?.value.toFixed()).toBe('2966');
  expect(result.pa.scheduleDC?.federalCredit.toFixed()).toBe('630');
  expect(result.pa.pa40.otherCredits.toFixed()).toBe('360');
  expect(result.pa.pa40.taxLiability.toFixed()).toBe('2272');
  expect(result.pa.pa40.netOverpayment.toFixed()).toBe('588');
  expect(result.dependencyProof.federalEarnedIncomeCredit.toFixed()).toBe('0');
  expect(result.readiness).toMatchObject({ filingEligible: false, fullFederalCalculated: false });
  expect(result.pa.readiness).toMatchObject({ filingEligible: false, formStatus: 'draft_2026_review_only' });
  expect(result).not.toHaveProperty('federal');
  expect(JSON.stringify(result)).not.toMatch(/PRIVATE-PHYSICAL-HOME|20873\.20|10436\.61|900-70-0312/);
});

it.each([
  ['missing household proof', (f: ReturnType<typeof hohFixture>) => { Reflect.deleteProperty(f.sources.care.careSources, 'headOfHousehold2026'); }, /household proof/i],
  ['contradictory Single proof', (f: ReturnType<typeof hohFixture>) => { f.sources.care.careSources.ordinaryDraft2026.singleNotEligibleForHeadOfHouseholdConfirmed = true; }, /Single proof/i],
  ['unverified all-year home', (f: ReturnType<typeof hohFixture>) => { f.sources.care.careSources.headOfHousehold2026.actualAllYearPAMainHomeConfirmed = null; }, /year.*main home/i],
  ['part-year presence', (f: ReturnType<typeof hohFixture>) => { f.sources.care.careSources.headOfHousehold2026.originalHousehold.child.actualNightsInHome = 364; }, /year.*main home/i],
  ['other home', (f: ReturnType<typeof hohFixture>) => { f.sources.care.careSources.headOfHousehold2026.originalHousehold.homeAddress.street = 'Updated fictional address'; }, /matching actual primary and qualifying.child/i],
  ['other child', (f: ReturnType<typeof hohFixture>) => { f.sources.care.careSources.headOfHousehold2026.originalHousehold.child.ssn = '900-70-0412'; }, /matching actual primary and qualifying.child/i],
  ['exact half', (f: ReturnType<typeof hohFixture>) => { f.sources.care.careSources.headOfHousehold2026.originalHousehold.paidByPrimary = '10436.60'; }, /eligible home upkeep/i],
] as const)('PA2026 Head of Household care holds %s', (_, contradict, message) => {
  const f = hohFixture();
  contradict(f);
  expect(() => calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources)).toThrow(message);
});

it('PA2026 accepts Head of Household proof only on its own state-only actual-care path', () => {
  const hoh = hohFixture();
  const historical = paOrdinaryCareFixture(2025);
  const historicalCare = { ...historical.sources.care, careSources: {
    ...historical.sources.care.careSources, headOfHousehold2026: hoh.sources.care.careSources.headOfHousehold2026,
  } };
  expect(() => calculatePAOrdinaryReturn(historical.input, historical.facts, { ...historical.sources, care: historicalCare })).toThrow(/state-only/i);
  const withoutCare = pa2026OrdinaryDraftFixture();
  withoutCare.input.taxpayer.filingStatus = 'head_of_household';
  rebindPA2026Draft(withoutCare);
  expect(() => calculatePA2026OrdinaryDraft(withoutCare.input, withoutCare.facts, withoutCare.sources)).toThrow(/Single|care/i);
  hoh.input.taxpayer.filingStatus = 'single';
  hoh.sources.care.careSources.ordinaryDraft2026.singleNotEligibleForHeadOfHouseholdConfirmed = true;
  bind(hoh);
  expect(() => calculatePA2026OrdinaryDraft(hoh.input, hoh.facts, hoh.sources)).toThrow(/Single proof/i);
});

it('PA2026 Head of Household care holds conflicting retained proof', () => {
  const f = hohFixture();
  const retained = structuredClone(f.sources);
  Reflect.set(f.input, 'paOrdinaryReturnCompletionSources', retained);
  expect(calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources).pa.pa40.otherCredits.toFixed()).toBe('360');
  retained.care.careSources.headOfHousehold2026.originalHousehold.paidByPrimary = '10436.60';
  expect(() => calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources)).toThrow(/retained Head of Household proof differs/i);
  Reflect.set(f.input, 'paOrdinaryReturnCompletionSources', careFixture().sources);
  expect(() => calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources)).toThrow(/retained Single proof conflicts/i);
});

// Spec: spec/state/pa-2026-ordinary-draft.yaml#resident-actual-dependent-care
it('PA2026 actual resident care applies the frozen state rate without a federal return', () => {
  const { input, facts, sources } = careFixture();
  const result = calculatePA2026OrdinaryDraft(input, facts, sources);

  expect(result.pa.scheduleDC?.federalCredit.toFixed()).toBe('630');
  expect(result.pa.scheduleDC?.credit.toFixed()).toBe('360');
  expect(result.pa.pa40.otherCredits.toFixed()).toBe('360');
  expect(result.pa.pa40.taxLiability.toFixed()).toBe('2272');
  expect(result.pa.pa40.netOverpayment.toFixed()).toBe('588');
  expect(result.pa.refundDisposition.refund.toFixed()).toBe('588');
  expect(result.dependencyProof.careCredit.toFixed()).toBe('360');
  expect(result.dependencyProof.federalEarnedIncomeCredit.toFixed()).toBe('0');
  expect(result.pa.scheduleDC?.lines.find(line => line.line === '2026_federal_liability_floor')?.value.toFixed()).toBe('3600');
  expect(result.readiness).toMatchObject({ filingEligible: false, fullFederalCalculated: false });
  expect(result.pa.readiness).toMatchObject({ filingEligible: false, formStatus: 'draft_2026_review_only' });
  expect(result).not.toHaveProperty('federal');
  expect(JSON.stringify(result)).not.toMatch(/PRIVATE-HOUSEHOLD|PRIVATE-CLAIMANT|900-70-0312|98-7654321/);
});

it('PA2026 actual resident care retains the one-child cap and separate federal phase-down', () => {
  const { input, facts, sources } = careFixture('4000', '75001', '797');
  const result = calculatePA2026OrdinaryDraft(input, facts, sources);
  expect(result.pa.scheduleDC?.federalCredit.toFixed()).toBe('1020');
  expect(result.pa.scheduleDC?.credit.toFixed()).toBe('600');
  expect(result.pa.pa40.netOverpayment.toFixed()).toBe('797');
});

function careObservationFixture(asOfDate: string, paidOn: string, serviceThrough: string) {
  const f = careFixture();
  const payroll = f.input.paResidencySources.wages[0].payroll[0];
  payroll.paidOn = '2026-11-29';
  payroll.serviceThrough = payroll.paidOn;
  f.facts.timing.asOfDate = asOfDate;
  f.sources.otherStateTaxes.jurisdictions[0].completeThroughDate = asOfDate;
  const payment = f.sources.care.careSources.payments[0];
  payment.paidOn = paidOn;
  payment.originalReceipt.date = paidOn;
  payment.serviceThrough = serviceThrough;
  f.sources.care.originalCarePayments[0].recordDate = paidOn;
  return f;
}

const unobservedCare = /actual.*care.*date.*later than.*filing-source as-of date.*current local date/i;

// Spec: spec/state/pa-ordinary-care-sources.yaml#2026-actual-care-observation
it.each([
  ['payment', 'local', '2026-12-01', '2026-12-01', '2026-11-29'],
  ['service', 'local', '2026-12-01', '2026-11-29', '2026-12-01'],
  ['payment', 'filing-source', '2026-11-29', '2026-11-30', '2026-11-29'],
  ['service', 'filing-source', '2026-11-29', '2026-11-29', '2026-11-30'],
])('PA2026 care holds actual %s after the %s observation', (_kind, limit, asOfDate, paidOn, serviceThrough) => {
  vi.setSystemTime(new Date(2026, 10, 30, 12));
  const { input, facts, sources } = careObservationFixture(asOfDate, paidOn, serviceThrough);
  const saved = JSON.parse(JSON.stringify(sources));

  if (limit === 'local') {
    expect.soft(() => confirmGuidedPACareSources(input, sources.care.careSources)).toThrow(unobservedCare);
  }
  expect.soft(() => confirmGuidedPAOrdinaryReturnCompletionSources(input, sources, facts)).toThrow(unobservedCare);
  expect.soft(() => buildGuidedPAOrdinaryReturnCompletionSources(input, saved, facts)).toThrow(unobservedCare);
  const draftError = limit === 'local' ? unobservedCare : /actual.*care.*date.*(?:not future|later than)/i;
  expect.soft(() => calculatePA2026OrdinaryDraft(input, facts, sources)).toThrow(draftError);
});

it('PA2026 care accepts same-day originals and later saved replay', () => {
  vi.setSystemTime(new Date(2026, 10, 30, 12));
  const date = '2026-11-30';
  const { input, facts, sources } = careObservationFixture(date, date, date);
  const care = confirmGuidedPACareSources(input, sources.care.careSources);
  const confirmed = confirmGuidedPAOrdinaryReturnCompletionSources(input, {
    ...sources, care: { ...sources.care, careSources: care },
  }, facts);
  expect(calculatePA2026OrdinaryDraft(input, facts, confirmed).pa.scheduleDC?.credit.toFixed()).toBe('360');

  vi.setSystemTime(new Date(2027, 0, 2, 12));
  const reopened = buildGuidedPAOrdinaryReturnCompletionSources(input, JSON.parse(JSON.stringify(confirmed)), facts);
  expect(reopened.care.careSources?.payments[0].originalReceipt).toEqual(care.payments[0].originalReceipt);
  const result = calculatePA2026OrdinaryDraft(input, facts, reopened);
  expect(result.pa.pa40.netOverpayment.toFixed()).toBe('588');
  expect(result.readiness.filingEligible).toBe(false);
});

it('PA2026 ordinary care cannot bypass the public Schedule DC federal-limit requirement', () => {
  const input = {
    taxYear: 2026,
    qualifyingPersons: 1,
    paTaxableIncome: new Decimal(74000),
    federalCredit: new Decimal(630),
    source2022Conformity: {
      sourceTaxYear: 2026,
      sourceReference: 'Fictional stand-alone source review',
      sourceFactsConfirmed: true,
      residentIndividualEligibilityConfirmed: true,
      eligibilityUnder2022Section21Confirmed: true,
      currentYearExpensesOnlyConfirmed: true,
      actualEarnedIncomeOnlyConfirmed: true,
      expensesNotClaimedOnAnotherReturnConfirmed: true,
      liabilityEvidence: 'ordinary_single_wage_floor' as const,
      federal: {
        taxYear: 2026, filingStatus: 'single' as const, eligibilityConfirmed: true, earnedIncomeFactsVerified: true,
        careExpenses: new Decimal(1800), qualifyingIndividuals: 1, earnedIncome: new Decimal(74000),
        agi: new Decimal(74000), excludedDependentCareBenefits: new Decimal(0), priorYearExpenseCredit: new Decimal(0),
      },
    },
  };
  expect(() => calculateScheduleDC(input)).toThrow(/liability worksheet/);
});

it('PA2026 actual resident care rejects a record missing the separate provider attestation', () => {
  const f = careFixture();
  Reflect.deleteProperty(f.sources.care.careSources.ordinaryDraft2026, 'unrelatedProviderEligibilityConfirmed');
  expect(() => calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources)).toThrow(/complete actual completion source shape/);
});

it.each([
  ['absent household and federal review', (f: DraftCareFixture) => { Reflect.deleteProperty(f.sources.care.careSources, 'ordinaryDraft2026'); }],
  ['head-of-household source review', (f: DraftCareFixture) => { f.sources.care.careSources.ordinaryDraft2026.singleNotEligibleForHeadOfHouseholdConfirmed = null; }],
  ['other federal tax reductions', (f: DraftCareFixture) => { f.sources.care.careSources.ordinaryDraft2026.standardDeductionOnlyAndNoOtherFederalTaxReductionsConfirmed = false; }],
  ['child eligibility', (f: DraftCareFixture) => { f.sources.care.careSources.ordinaryDraft2026.directFederalDependentEligibilityConfirmed = null; }],
  ['ineligible provider relationship', (f: DraftCareFixture) => { f.sources.care.careSources.ordinaryDraft2026.unrelatedProviderEligibilityConfirmed = false; }],
  ['same expense federal claim', (f: DraftCareFixture) => { f.sources.care.careSources.ordinaryDraft2026.sameExpensesWillBeClaimedOnFederalReturnConfirmed = false; }],
  ['unverified payer', (f: DraftCareFixture) => { f.sources.care.careSources.payments[0].payerReview2026.claimantPaidWithOwnFundsConfirmed = null; }],
  ['third-party reimbursement', (f: DraftCareFixture) => { f.sources.care.careSources.payments[0].payerReview2026.noThirdPartyPaymentOrReimbursementConfirmed = false; }],
  ['missing payer evidence', (f: DraftCareFixture) => { f.sources.care.careSources.payments[0].payerReview2026.sourceReference = ''; }],
  ['positive prior-year care', (f: DraftCareFixture) => { f.input.dependentCare.priorYearExpenseCredit = '1'; bind(f); }],
  ['invalid claimant birth date', (f: DraftCareFixture) => { f.input.taxpayer.primary.dateOfBirth = '1988-02-31'; bind(f); }],
])('PA2026 actual resident care holds %s', (_, contradict) => {
  const f = careFixture();
  contradict(f);
  expect(() => calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources)).toThrow(/PA actual care sources/);
});
