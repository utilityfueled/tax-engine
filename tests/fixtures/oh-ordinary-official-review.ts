/** Independently supplied FICTIONAL actual originals; not user or agency evidence. */
import type { OhioPaymentFacts } from '@/models/ohio-payments.js';
import type { W2StateLocalSources } from '@/models/w2-state-local.js';
import { OhioReturnHeaderSourcesSchema } from '@/models/ohio-return-header-sources.js';
import { ohioPaymentFixture } from './oh-payments.js';
import { ohioReturnHeaderFixture } from './oh-return-header-sources.js';

export function ohioOrdinaryOfficialReviewFixture(ohioWithholding = '1000') {
  const base = ohioPaymentFixture('nonresident');
  base.taxpayer.address = { street: '611 FICTIONAL VIRGINIA LANE', city: 'RICHMOND', state: 'VA', zip: '23219' };
  const w2 = base.w2s[0];
  if (!w2) throw new Error('Fictional paper fixture requires actual W2 original');
  Object.assign(w2, { employer: { name: 'FICTIONAL-PAPER-PRIVATE-EMPLOYER', ein: '90-7000612' },
    federalWithheld: '10000', socialSecurityWithheld: '6200', medicareWithheld: '1450',
    state: 'VA', stateWages: '100000', stateTaxWithheld: '0',
    socialSecurityTips: '0', allocatedTips: '0', box10DependentCareBenefits: '0',
    box12CodeW: '0', box12CodeD: '0', box12CodeE: '0', box12CodeF: '0', box12CodeG: '0', box12CodeH: '0', box12CodeS: '0',
    box12CodeAA: '0', box12CodeBB: '0', box12CodeEE: '0', box12CodeT: '0', localWages: '0', localTaxWithheld: '0', localityName: '' });
  const person = base.taxpayer.primary;
  const actual: W2StateLocalSources = {
    sourceTaxYear: 2025, sourceReference: 'PRIVATE-FICTIONAL-PAPER-ALL-W2-ORIGINALS', sourceFactsConfirmed: true,
    owner: { accountHolder: 'primary', originalTaxpayer: { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn } },
    originalW2: structuredClone(w2), currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: 'multiple', localReporting: 'none', legacyScalarProjection: 'first_entered_rows',
    stateRows: [
      { printedRow: 1, sourceReference: 'PRIVATE-FICTIONAL-PAPER-VA-ROW', state: 'VA', employerStateIDStatus: 'reported', employerStateID: 'PRIVATE-VA-ORIGINAL-ID', wages: '100000', withheld: '0' },
      { printedRow: 2, sourceReference: 'PRIVATE-FICTIONAL-PAPER-OH-ROW', state: 'OH', employerStateIDStatus: 'reported', employerStateID: 'PRIVATE-OH-ORIGINAL-ID', wages: '20000', withheld: ohioWithholding },
    ], localRows: [],
  };
  w2.stateLocalSources = actual;
  const payments: OhioPaymentFacts = { ...base.ohioPayments,
    sourceReference: 'PRIVATE-FICTIONAL-COMPLETE-PAPER-ACCOUNT',
    remainingTaxPayment: ohioWithholding === '1000'
      ? { status: 'no_remaining_tax', sourceReference: 'PRIVATE-FICTIONAL-ACTUAL-ACCOUNT-NO-BALANCE', sourceFactsConfirmed: true }
      : base.ohioPayments.remainingTaxPayment,
  };
  const input = { ...base, ohioPayments: payments };
  const { ohioResidency: _r, ohioPayments: _p, ...original } = input;
  input.ohioResidency.originalFederalSources = structuredClone(original);
  input.ohioPayments.originalFederalSources = structuredClone(original);
  return input;
}

export function ohioOrdinaryResidentOneW2Fixture(withholding = '600') {
  const baseline = ohioOrdinaryOfficialReviewFixture();
  const { ohioResidency: _residency, ohioPayments: _payments, ...original } = baseline;
  const { ohioResidency, ohioPayments } = ohioPaymentFixture('full_year_resident');
  const { header } = ohioReturnHeaderFixture();
  original.taxpayer.address = structuredClone(header.residence.originalAddress);
  const w2 = original.w2s[0];
  if (!w2?.stateLocalSources) throw new Error('Fictional actual one-W-2 source required');
  const { stateLocalSources: proof, ...record } = w2;
  Object.assign(record, {
    wages: '35000', federalWithheld: '2000', socialSecurityWages: '35000', socialSecurityWithheld: '2170',
    medicareWages: '35000', medicareWithheld: '507.50', state: 'OH', stateWages: '35000', stateTaxWithheld: withholding,
  });
  original.w2s[0] = { ...record, stateLocalSources: { ...proof, originalW2: record,
    stateReporting: 'single', stateRows: [{ printedRow: 1, sourceReference: 'PRIVATE-FICTIONAL-OH-SOLE-ROW', state: 'OH',
      employerStateIDStatus: 'reported', employerStateID: '071004129', wages: '35000', withheld: withholding }],
  } };
  const owner = ohioResidency.owners[0];
  const wages = owner?.amounts.wages;
  if (!wages) throw new Error('Fictional full-year Ohio wages required');
  Object.assign(wages, { federalAmount: '35000', residentAmount: '35000' });
  ohioResidency.originalFederalSources = structuredClone(original);
  const payments = { ...ohioPayments, originalFederalSources: structuredClone(original),
    remainingTaxPayment: baseline.ohioPayments.remainingTaxPayment };
  const { firstName, lastName, ssn, dateOfBirth } = original.taxpayer.primary;
  return { ...original, ohioResidency, ohioPayments: payments,
    ohioReturnHeaderSources: OhioReturnHeaderSourcesSchema.parse({ ...header,
      owner: { accountHolder: 'primary', originalTaxpayer: { firstName, lastName, ssn, dateOfBirth } },
      originalFederalSources: structuredClone(original), originalOhioResidencySources: structuredClone(ohioResidency),
      originalOhioPaymentSources: structuredClone(payments),
    }),
  };
}
