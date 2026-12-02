/** Spec: state/pa-local-eit-final-return.yaml#net-profits, #net-loss-no-offset, #net-profit-estimates. Hand-derived before running. */
import { describe, expect, it } from 'vitest';
import { calculatePALocalEITFinalReturns, type PALocalEITFinalReturn } from '@/engine/state/pa-local-eit-final-return.js';
import { CryptoIncomeInputSchema, Form1099KSchema, Form1099NecSchema, ScheduleCInputSchema, ScheduleFInputSchema } from '@/models/inputs.js';
import { abingtonToCheltenham, cheltenhamFullYear, type PALocalFixture } from '../../fixtures/pa-local-eit-final-return.js';

const run = (f: PALocalFixture) => calculatePALocalEITFinalReturns(f.input, f.sources);
const lines = (r: PALocalEITFinalReturn | undefined) => r && [r.line4, r.line5, r.line6, r.line7, r.line8, r.line9, r.line10, r.line11, r.line13, r.line14, r.line16].map(v => v.toFixed(0));

/** The Codex PR #14 fixture with the net-profit method declared. */
export function withCheltenhamBusiness(schedule: Record<string, unknown> = { grossReceipts: '10000', expenses: {} }, f: PALocalFixture = cheltenhamFullYear()) {
  f.input.scheduleC = ScheduleCInputSchema.parse({ accountHolder: 'primary', businessName: 'FICTIONAL CHELTENHAM DESIGN', principalBusinessActivity: 'Design services', accountingMethod: 'cash', ...schedule });
  delete (f.sources.income as { noNetProfitsOrLossesConfirmed?: true }).noNetProfitsOrLossesConfirmed;
  f.sources.netProfits = { sourceReference: 'PRIVATE-BUSINESS-BOOKS', businesses: [{ owner: 'primary', kind: 'schedule_c', sourceReference: 'PRIVATE-SCHEDULE-C',
    operatedAtPsdCode: '460301', operatedOnlyAtThatMunicipalityConfirmed: true, noPartnershipOrCorporationConfirmed: true }] };
  return f;
}

describe('PA local net profits', () => {
  it('PA local taxes the Cheltenham Schedule C net profit at the resident rate', () => {
    // L4 60000; L5 10000; L6 0; L7 10000; L8 70000; L9 1050; L10 950; L11 0; L13 950; L14 0; L16 100.
    expect(lines(run(withCheltenhamBusiness()).returns[0])).toEqual(['60000', '10000', '0', '10000', '70000', '1050', '950', '0', '950', '0', '100']);
  });

  it('PA local business loss does not offset wages', () => {
    const f = withCheltenhamBusiness({ grossReceipts: '2000', expenses: { otherExpenses: '5000' }, otherExpenseDescription: 'Fictional studio rent' });
    expect(lines(run(f).returns[0])).toEqual(['60000', '0', '3000', '0', '60000', '900', '950', '0', '950', '50', '0']);
  });

  it('PA local credits quarterly net-profit estimates on line 11', () => {
    const f = withCheltenhamBusiness();
    f.sources.payments.estimatedPayments = ['2025-04-15', '2025-07-15', '2025-10-15', '2026-01-15']
      .map((date, i) => ({ psdCode: '460301', date, amount: '37.50', confirmationNumber: `PRIVATE-EST-Q${i + 1}` }));
    expect(lines(run(f).returns[0])).toEqual(['60000', '10000', '0', '10000', '70000', '1050', '950', '150', '1100', '50', '0']);
  });

  it('PA local admits a 1099-NEC that is part of the same owner\'s Schedule C receipts', () => {
    const f = withCheltenhamBusiness();
    f.input.form1099Nec = [Form1099NecSchema.parse({ payer: 'FICTIONAL CLIENT', nonemployeeCompensation: '6000' })];
    expect(lines(run(f).returns[0])?.slice(1, 6)).toEqual(['10000', '0', '10000', '70000', '1050']);
  });

  const holds: Array<[string, (f: PALocalFixture) => void, RegExp]> = [
    ['a business operated in another municipality', f => { const b = f.sources.netProfits?.businesses[0]; if (b) b.operatedAtPsdCode = '460101'; }, /operated outside the resident municipality.*contact Berkheimer/],
    ['net profits with a part-year residence', f => { const moved = abingtonToCheltenham(); f.sources.residence = moved.sources.residence; }, /part-year residence with net profits/],
    ['a Schedule K-1', f => { Object.assign(f.input, { scheduleK1: [{}] }); }, /Schedule K-1.*partnership/],
    ['a Schedule F', f => { f.input.scheduleF = ScheduleFInputSchema.parse({ accountHolder: 'primary', principalCropOrActivity: 'Fictional orchard', salesOfProductsRaised: '5000' }); }, /Schedule F/],
    ['business crypto', f => { f.input.cryptoIncome = CryptoIncomeInputSchema.parse({ isMiningBusiness: true }); }, /business crypto/],
    ['depreciation', f => { const c = f.input.scheduleC; if (c) c.expenses = { depreciation: '500' }; }, /depreciation.*PA depreciation method/],
    ['a home office', f => { const c = f.input.scheduleC; if (c) c.homeOffice = { method: 'simplified', squareFeet: 100 }; }, /home office/],
    ['a 1099-NEC above the Schedule C receipts', f => { f.input.form1099Nec = [Form1099NecSchema.parse({ payer: 'FICTIONAL CLIENT', nonemployeeCompensation: '12000' })]; }, /1099-NEC and 1099-K amounts exceed/],
    ['a 1099-K for another owner', f => { f.input.form1099K = [Form1099KSchema.parse({ pse: 'FICTIONAL PLATFORM', grossAmount: '100', accountHolder: 'spouse' })]; }, /same owner/],
    ['a Schedule C without the net-profit facts', f => { delete f.sources.netProfits; f.sources.income.noNetProfitsOrLossesConfirmed = true; }, /contradict the confirmed no net profit/],
    ['net-profit facts without a Schedule C', f => { delete f.input.scheduleC; }, /net-profit facts name a Schedule C that is not on the return/],
  ];
  it.each(holds)('PA local net profits hold %s', (_label, edit, message) => {
    const f = withCheltenhamBusiness();
    edit(f);
    expect(() => run(f)).toThrow(message);
  });
});
