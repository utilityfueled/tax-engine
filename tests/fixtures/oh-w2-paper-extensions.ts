/** FICTIONAL full-year Ohio resident W-2 returns for the additive paper extensions; no real taxpayer. */
import Decimal from 'decimal.js';
import { OhioReturnHeaderSourcesSchema } from '@/models/ohio-return-header-sources.js';
import { ohioOrdinaryOfficialReviewFixture } from './oh-ordinary-official-review.js';
import { ohioPaymentFixture } from './oh-payments.js';
import { ohioReturnHeaderFixture } from './oh-return-header-sources.js';

export type OhioPaperW2Shape = { wages: string; federalWithheld: string; ohioWithheld: string; ein: string; ohioId: string };

export function ohioResidentPaperFixture(w2s: OhioPaperW2Shape[], balanceDue?: string) {
  const baseline = ohioOrdinaryOfficialReviewFixture();
  const { ohioResidency: _residency, ohioPayments: _payments, ...original } = baseline;
  const { ohioResidency, ohioPayments } = ohioPaymentFixture('full_year_resident');
  const { header } = ohioReturnHeaderFixture();
  original.taxpayer.address = structuredClone(header.residence.originalAddress);
  const template = original.w2s[0];
  if (!template?.stateLocalSources) throw new Error('Fictional actual W-2 source required');
  const { stateLocalSources: proof, ...base } = template;
  original.w2s = w2s.map((shape, index) => {
    const record = { ...structuredClone(base), employer: { name: `FICTIONAL OHIO EMPLOYER ${index + 1}`, ein: shape.ein },
      wages: shape.wages, federalWithheld: shape.federalWithheld, socialSecurityWages: shape.wages,
      socialSecurityWithheld: new Decimal(shape.wages).times('0.062').toFixed(2), medicareWages: shape.wages,
      medicareWithheld: new Decimal(shape.wages).times('0.0145').toFixed(2), state: 'OH', stateWages: shape.wages, stateTaxWithheld: shape.ohioWithheld };
    return { ...record, stateLocalSources: { ...structuredClone(proof), sourceReference: `PRIVATE-FICTIONAL-W2-${index + 1}`, originalW2: record,
      stateReporting: 'single' as const, stateRows: [{ printedRow: 1, sourceReference: `PRIVATE-FICTIONAL-OH-ROW-${index + 1}`, state: 'OH',
        employerStateIDStatus: 'reported' as const, employerStateID: shape.ohioId, wages: shape.wages, withheld: shape.ohioWithheld }] } };
  });
  const total = w2s.reduce((sum, shape) => sum.plus(shape.wages), new Decimal(0)).toFixed(0);
  const wages = ohioResidency.owners[0]?.amounts.wages;
  if (!wages) throw new Error('Fictional full-year Ohio wages required');
  Object.assign(wages, { federalAmount: total, residentAmount: total });
  ohioResidency.originalFederalSources = structuredClone(original);
  const payments = { ...ohioPayments, originalFederalSources: structuredClone(original),
    remainingTaxPayment: balanceDue
      ? { status: 'expected_payment' as const, sourceReference: 'PRIVATE-FICTIONAL-APRIL-BALANCE-PLAN', sourceFactsConfirmed: true as const, date: '2026-04-15', amountAppliedToTax: balanceDue }
      : baseline.ohioPayments.remainingTaxPayment };
  const { firstName, lastName, ssn, dateOfBirth } = original.taxpayer.primary;
  return { ...original, ohioResidency, ohioPayments: payments,
    ohioReturnHeaderSources: OhioReturnHeaderSourcesSchema.parse({ ...header,
      owner: { accountHolder: 'primary', originalTaxpayer: { firstName, lastName, ssn, dateOfBirth } },
      originalFederalSources: structuredClone(original), originalOhioResidencySources: structuredClone(ohioResidency),
      originalOhioPaymentSources: structuredClone(payments),
    }),
  };
}
