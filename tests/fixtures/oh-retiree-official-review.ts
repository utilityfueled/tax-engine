/** Independently supplied FICTIONAL retiree originals for spec/state/oh-retiree-social-security-official-review.yaml; never product defaults. */
import { ohioMoverFixture, withOhioHeader, type OhioMoverShape } from './oh-mover-official-review.js';
import { rebind, type Input } from './oh-cents-source-rounding.js';

/** Reviewer TP7: PAT DELACROIX, single full-year Columbus retiree, code 7 pension and Social Security (fictional). */
export const retireeShape: OhioMoverShape = { status: 'full_year_resident', periods: [{ from: '2025-01-01', to: '2025-12-31', domicileState: 'OH' }],
  wages: '0', rows: [], residentWages: '0', nonresidentOhioWages: '0', balanceDue: '210', dateOfBirth: '1958-03-14',
  mailing: { street: '410 EXAMPLE DR', city: 'Columbus', state: 'OH', zip: '43229' },
  pension: { gross: '52137.84', federalWithheld: '4800.00', ohioWithheld: '540.00' }, statements: [] };

/** Add the SSA-1099 and the owner allocation of federal taxable benefits, then bind the header. */
export function retireeWithSocialSecurity(netBenefits = '28800.00', taxableBenefits = '24480', shape: OhioMoverShape = retireeShape): Input {
  const input = ohioMoverFixture(shape);
  input.formSSA1099 = [{ accountHolder: 'primary', sourceTaxYear: 2025, netBenefits, federalWithheld: '0' }];
  const owner = input.ohioResidency.owners[0];
  if (!owner) throw new Error('Fictional owner required');
  Object.assign(owner.amounts.otherIncome, { federalAmount: taxableBenefits, residentAmount: taxableBenefits, nonresidentOhioAmount: '0' });
  return withOhioHeader(rebind(input));
}
