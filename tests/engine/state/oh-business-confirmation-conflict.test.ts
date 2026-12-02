/** Spec: spec/state/oh-business-confirmation-conflict.yaml. */
import { expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { ohioMoverFixture, residentTwoEmployers, type OhioMoverShape } from '../../fixtures/oh-mover-official-review.js';

const first = residentTwoEmployers.statements?.[0];
if (!first) throw new Error('Fictional first W-2 required');
const resident: OhioMoverShape = { ...residentTwoEmployers, wages: '35000', residentWages: '35000', statements: [first] };

it('rejects a Schedule C beside a confirmed no-business-income inventory', () => {
  const input = ohioMoverFixture(resident);
  input.scheduleC = { accountHolder: 'primary', businessName: 'FICTIONAL ILLUSTRATION', businessCode: '711510', accountingMethod: 'cash', grossReceipts: '20000',
    returnsAndAllowances: '0', costOfGoodsSold: '0', otherIncome: '0', expenses: { otherExpenses: '5000', wages: '0', rentOnBusinessProperty: '0', depreciation: '0' }, isSST: false } as typeof input.scheduleC;
  // Allocate the federal Schedule C profit and the SE-tax adjustment so only the conflicting confirmation remains.
  const federal = calculateFederalTax(input), owner = input.ohioResidency.owners[0];
  if (!owner || !federal.scheduleC) throw new Error('Fictional Schedule C result required');
  Object.assign(owner.amounts.otherIncome, { federalAmount: federal.scheduleC.netProfit.toFixed(), residentAmount: federal.scheduleC.netProfit.toFixed() });
  Object.assign(owner.amounts.federalAdjustments, { federalAmount: federal.adjustmentsToIncome.toFixed(), residentAmount: federal.adjustmentsToIncome.toFixed() });
  const { ohioResidency, ohioPayments, ...original } = input;
  ohioResidency.originalFederalSources = structuredClone(original);
  ohioPayments.originalFederalSources = structuredClone(original);
  expect(input.ohioResidency.noBusinessIncomeConfirmed).toBe(true);
  expect(() => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) }))
    .toThrow(/confirmed no business income conflicts with the Schedule C or Schedule F/);
});

// Spec line other-business-originals: the same confirmation hold for the business originals the school district source names.
const otherBusiness: Array<[string, (input: ReturnType<typeof ohioMoverFixture>) => void, RegExp]> = [
  ['a 1099-NEC', input => { input.form1099Nec = [{ payer: 'FICTIONAL CLIENT', accountHolder: 'primary', nonemployeeCompensation: '4000' } as NonNullable<typeof input.form1099Nec>[number]]; }, /conflicts with the 1099-NEC originals/],
  ['a 1099-K', input => { input.form1099K = [{ pse: 'FICTIONAL PAYMENTS', accountHolder: 'primary', grossAmount: '4000' } as NonNullable<typeof input.form1099K>[number]]; }, /conflicts with the 1099-K originals/],
  ['a Schedule K-1', input => { input.scheduleK1 = [{ partnershipName: 'FICTIONAL PARTNERS', partnershipEIN: '90-7000999', accountHolder: 'primary', ordinaryIncome: '10000' } as NonNullable<typeof input.scheduleK1>[number]]; }, /conflicts with the Schedule K-1 originals/],
  ['business crypto mining', input => { input.cryptoIncome = { isMiningBusiness: true, isStakingBusiness: false, nftTransactions: [] } as unknown as NonNullable<typeof input.cryptoIncome>; }, /conflicts with the business crypto activity originals/],
];
it.each(otherBusiness)('rejects %s beside a confirmed no-business-income inventory', (_label, add, message) => {
  const input = ohioMoverFixture(resident), federal = calculateFederalTax(input);
  add(input);
  expect(input.ohioResidency.noBusinessIncomeConfirmed).toBe(true);
  expect(() => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal })).toThrow(message);
});
