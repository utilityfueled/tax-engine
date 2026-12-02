/** Fictional full-year Ohio residents with ordinary bank interest or a pension.
 * Spec: state/oh-sd-100-district-register.yaml#non-wage-income-bases. Every amount is a supplied original.
 */
import { Form1099IntSchema, Form1099RSchema } from '@/models/inputs.js';
import { bindSchoolDistrictFixture, type SchoolDistrictFixtureInput } from './oh-school-district-sources.js';
import { ohioDistrictCohortFixture } from './oh-sd-100-district-register.js';
import { withW2 } from './oh-sd-100-reviewer.js';

type District = { code: string; name: string; city: string; zip: string };
const ownerAmounts = (input: SchoolDistrictFixtureInput) => input.ohioResidency.owners[0]?.amounts ?? (() => { throw new Error('Fictional owner amounts missing'); })();

/** Adds one ordinary 1099-INT (box 1 only) and its owner classification. */
export function withInterest(input: SchoolDistrictFixtureInput, interest: string): SchoolDistrictFixtureInput {
  Object.assign(input, { form1099Int: [Form1099IntSchema.parse({ taxYear: 2025, payer: 'FICTIONAL SAVINGS BANK', accountHolder: 'primary', interestIncome: interest })] });
  Object.assign(input.ohioSchoolDistrict.income, { ordinaryInterest1099IntConfirmed: true });
  Object.assign(ownerAmounts(input).interestDividends ?? {}, { federalAmount: interest, residentAmount: interest });
  bindSchoolDistrictFixture(input);
  return input;
}

/** A retiree under 65 with one code 7 pension and no W-2. */
export function retireeFixture(residence: District, pension: string): SchoolDistrictFixtureInput {
  const input = ohioDistrictCohortFixture({ residence, withheldFor: { code: residence.code, locality: residence.code }, withheld: '0' });
  input.w2s = [];
  input.ohioSchoolDistrict.w2Sources = [];
  input.taxpayer.primary.dateOfBirth = '1963-06-01';
  input.ohioSchoolDistrict.owner.originalTaxpayer.dateOfBirth = '1963-06-01';
  Object.assign(input, { form1099R: [Form1099RSchema.parse({ taxYear: 2025, payer: 'FICTIONAL PENSION PLAN', accountHolder: 'primary', grossDistribution: pension, taxableAmount: pension,
    taxableAmountNotDetermined: false, federalWithheld: '4000', state: 'OH', stateWithheld: '1000', distributionCode: '7', iraSepSimple: false })] });
  Object.assign(input.ohioSchoolDistrict.income, { retirement1099RCodeSevenConfirmed: true });
  Object.assign(ownerAmounts(input).wages ?? {}, { federalAmount: '0', residentAmount: '0' });
  Object.assign(ownerAmounts(input).pensions ?? {}, { federalAmount: pension, residentAmount: pension });
  bindSchoolDistrictFixture(input);
  return input;
}

/** SD balance not yet paid: the account shows nothing credited for this original. */
export function unpaid(input: SchoolDistrictFixtureInput): SchoolDistrictFixtureInput {
  Object.assign(input.ohioSchoolDistrict.payments, { remainingTaxPayment: { status: 'unpaid', sourceReference: 'PRIVATE-EXPLICIT-SD-BALANCE-UNPAID', sourceFactsConfirmed: true } });
  Object.assign(input.ohioSchoolDistrict.payments.account, { currentOriginalReturnPaymentCredited: '0' });
  bindSchoolDistrictFixture(input);
  return input;
}

export const talawanda: District = { code: '0909', name: 'Talawanda CSD', city: 'Oxford', zip: '45056' };
export const crestline: District = { code: '1704', name: 'Crestline EVSD', city: 'Crestline', zip: '44827' };
const amandaClearcreek: District = { code: '2301', name: 'Amanda-Clearcreek LSD', city: 'Amanda', zip: '43102' };

export const talawandaWithInterest = () => withInterest(ohioDistrictCohortFixture({ residence: talawanda, withheldFor: { code: '0909', locality: 'TALAWANDA CSD 0909' }, withheld: '800' }), '1284.25');
/** Reviewer B2 full input (Box 17 3000 instead of 980.15 so the separate IT 1040 stays a refund). */
export const reviewerB2 = () => withInterest(withW2(ohioDistrictCohortFixture({ residence: amandaClearcreek, withheldFor: { code: '2301', locality: '2301' }, withheld: '1046.20' }),
  { wages: '52310.20', fitw: '4410.00', stateWithheld: '3000.00', localWages: '52310.20', localWithheld: '1046.20' }), '1284.25');
export const retireeTalawanda = () => unpaid(retireeFixture(talawanda, '42130'));
export const retireeCrestline = () => retireeFixture(crestline, '42130');
