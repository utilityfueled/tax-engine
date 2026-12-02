/** Fictional 2025 PA reciprocal claims with other Ohio AGI beside the reciprocal wages (Ohio lane).
 * Specs: state/oh-pa-reciprocal-bank-interest.yaml and state/oh-pa-reciprocal-outside-w2.yaml. */
import Decimal from 'decimal.js';
import type { W2 } from '@/models/inputs.js';
import { rebindReciprocalOuter } from './oh-reciprocal-wage-sources.js';
import { paResidentOhioCommuter2025 } from './pa-oh-reciprocal-pairs.js';

export function reciprocalBankForm(taxYear: number, interest: string) {
  return { taxYear, payer: 'Fictional Allegheny Savings Bank', payerTin: '25-0000417', accountReference: 'FICTIONAL-SAVINGS-0417',
    accountHolder: 'primary' as const, interestIncome: interest, earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0', federalWithheld: '0',
    foreignTaxPaid: '0', taxExemptInterest: '0', privateActivityBondInterest: '0', stateWithheld: '0' };
}

/** The 2025 PA-resident claim (Box 1 60,000.25, OH row withheld 2,000.60) with one Form 1099-INT. */
export function reciprocalWithBankInterest2025(interest: string, category = interest) {
  const { ohio } = paResidentOhioCommuter2025();
  ohio.input.form1099Int = [reciprocalBankForm(2025, interest)];
  const owner = ohio.facts.owners[0];
  if (!owner?.amounts) throw new Error('Fictional owner categories required');
  Object.assign(owner.amounts.interestDividends, { federalAmount: category, residentAmount: '0', nonresidentOhioAmount: '0' });
  rebindReciprocalOuter(ohio);
  return ohio;
}

/** The same claim plus a PA-only W-2 for work in Pennsylvania, listed (or not) in outsideOhioW2s. */
export function reciprocalWithPennsylvaniaW2(wages: string, paWithheld: string, { list = true, confirm = true, workState = 'PA' } = {}) {
  const { ohio } = paResidentOhioCommuter2025();
  const first = ohio.input.w2s[0];
  if (!first?.stateLocalSources) throw new Error('Fictional W-2 required');
  const { stateLocalSources: rows, ...record } = structuredClone(first);
  const second: W2 = { ...record, employer: { name: 'Fictional Keystone Only Corporation', ein: '90-7000613' }, wages, federalWithheld: '500.00',
    socialSecurityWages: wages, socialSecurityWithheld: '0', medicareWages: wages, medicareWithheld: '0', state: 'PA', stateWages: wages, stateTaxWithheld: paWithheld };
  second.stateLocalSources = { ...rows, sourceReference: 'FICTIONAL-PA-ONLY-W2', originalW2: structuredClone(second), stateReporting: 'single',
    stateRows: [{ printedRow: 1, sourceReference: 'FICTIONAL-PA-ONLY-ROW', state: 'PA', employerStateIDStatus: 'reported', employerStateID: 'FICTIONAL-PA-613', wages, withheld: paWithheld }] };
  ohio.input.w2s.push(second);
  const owner = ohio.facts.owners[0];
  if (!owner?.amounts) throw new Error('Fictional owner categories required');
  owner.amounts.wages.federalAmount = new Decimal(wages).plus('60000.25').toFixed();
  const sources = ohio.facts.reciprocalWageSources as typeof ohio.facts.reciprocalWageSources & { outsideOhioW2s?: unknown[] };
  if (list) sources.outsideOhioW2s = [{ w2Index: 1, sourceReference: 'FICTIONAL-PA-ONLY-W2', originalW2: structuredClone(second), workState,
    ...(confirm ? { allServicesOutsideOhioConfirmed: true } : {}) }];
  rebindReciprocalOuter(ohio);
  return ohio;
}
