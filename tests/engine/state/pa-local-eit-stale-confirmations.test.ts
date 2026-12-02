/** Spec: state/pa-local-eit-final-return.yaml#stale-confirmations. Codex review finding on PR #14. */
import { describe, expect, it } from 'vitest';
import { calculatePALocalEITFinalReturns } from '@/engine/state/pa-local-eit-final-return.js';
import { CryptoIncomeInputSchema, Form1099MiscSchema, Form1099NecSchema, Form4137Schema, ScheduleCInputSchema, ScheduleFInputSchema, type TaxYearInput } from '@/models/inputs.js';
import { fillPALocalEITFinalReturnReview, preparePALocalEITFinalReturnReview } from '@/pdf/fill-pa-local-eit-final-return.js';
import { cheltenhamFullYear, type PALocalFixture } from '../../fixtures/pa-local-eit-final-return.js';

const run = (f: PALocalFixture) => calculatePALocalEITFinalReturns(f.input, f.sources);
const attach = (f: PALocalFixture) => Object.assign(f.input, { paLocalEITSources: f.sources });
/** The Codex fixture: a primary-owner business operated in Cheltenham, 10,000 receipts, no expenses. */
const withCheltenhamBusiness = () => {
  const f = cheltenhamFullYear();
  f.input.scheduleC = ScheduleCInputSchema.parse({ accountHolder: 'primary', businessName: 'FICTIONAL CHELTENHAM DESIGN', principalBusinessActivity: 'Design services',
    accountingMethod: 'cash', grossReceipts: '10000', expenses: {} });
  return f;
};

describe('PA local stale confirmations', () => {
  it('PA local holds a saved Schedule C beside the no-net-profit confirmation', async () => {
    // W-2-only projection would print line 8 60,000, line 9 900 and a 50 refund. With the profit: line 8 70,000,
    // line 9 = 70,000 x 1.5% = 1,050, line 10 950, 100 due. Held until local net profits are supported.
    const f = withCheltenhamBusiness();
    expect(f.sources.income.noNetProfitsOrLossesConfirmed).toBe(true);
    expect(() => run(f)).toThrow(/Schedule C.*net profit/);
    expect(() => preparePALocalEITFinalReturnReview(attach(withCheltenhamBusiness()))).toThrow(/Schedule C.*net profit/);
    await expect(fillPALocalEITFinalReturnReview(attach(withCheltenhamBusiness()), '/nonexistent-never-written')).rejects.toThrow(/Schedule C.*net profit/);
  });

  const others: Array<[string, (input: TaxYearInput) => void, RegExp]> = [
    ['a Schedule F', input => { input.scheduleF = ScheduleFInputSchema.parse({ accountHolder: 'primary', principalCropOrActivity: 'Fictional orchard', salesOfProductsRaised: '5000' }); }, /net profit/],
    ['a 1099-NEC', input => { input.form1099Nec = [Form1099NecSchema.parse({ payer: 'FICTIONAL CLIENT', nonemployeeCompensation: '3000' })]; }, /net profit/],
    ['a business crypto mining activity', input => { input.cryptoIncome = CryptoIncomeInputSchema.parse({ isMiningBusiness: true }); }, /net profit/],
    ['Form 4137 unreported tips', input => { input.form4137 = Form4137Schema.parse({ accountHolder: 'primary', unreportedTipIncome: '400' }); }, /other earned income/],
    ['a 1099-MISC', input => { input.form1099Misc = [Form1099MiscSchema.parse({ payer: 'FICTIONAL PAYER', otherIncome: '500' })]; }, /other earned income/],
  ];
  it.each(others)('PA local holds %s beside the confirmed W-2-only scope', (_label, add, message) => {
    const f = cheltenhamFullYear();
    add(f.input);
    expect(() => run(f)).toThrow(message);
  });
});
