/** Spec: state/pa-local-eit-final-return.yaml#guided-payments. Round three item c.
 * Fictional Cheltenham (460301, 1.5%) resident: Box 16 30,000 -> line 9 450; Box 19 475 -> line 10 475.
 * A 100 April 15 estimate plus a 25 prior-year credit -> line 11 125, line 13 600, refund 150 (hand-derived).
 * Unknown (no answer, blank amount) is never treated as none or zero.
 */
import { describe, expect, it } from 'vitest';
import { parseGuidedFlowState } from '@/lib/guided-interview-flow';
import {
  buildGuidedPALocalEITSources, calculateGuidedPALocalEIT, confirmGuidedPALocalEITSources, emptyGuidedPALocalEITDraft, guidedPALocalEITRowsFromW2s, type GuidedPALocalEITDraft,
} from '@/lib/guided-pa-local-eit-sources';
import { guidedPAW2Complete } from '../../fixtures/guided-pa-w2-complete';

const f = () => guidedPAW2Complete('PA', { locality: 'ABINGTON TWP', wages: '30000', withheld: '475.00' });
function draft(input: ReturnType<typeof f>['input'], payments: Partial<GuidedPALocalEITDraft['payments']>): GuidedPALocalEITDraft {
  const d = emptyGuidedPALocalEITDraft(2025);
  Object.assign(d, { sourceReference: 'Fictional complete local records', overpaymentDisposition: 'refund', timing: { kind: 'expected', date: '2026-04-15' } });
  d.residence = { sourceReference: 'Fictional residence calendar', periods: [{ from: '2025-01-01', through: '2025-12-31', psdCode: '460301', municipalityName: 'CHELTENHAM TWP', addressSourceReference: 'Fictional lease' }] };
  d.income = { sourceReference: 'Fictional income scope', ordinaryW2CompensationOnlyConfirmed: true, noUnreimbursedEmployeeExpensesConfirmed: true,
    noOtherEarnedIncomeConfirmed: true, noNetProfitsOrLossesConfirmed: true, noOutOfStateOrAct172CreditConfirmed: true };
  d.w2LocalRows = guidedPALocalEITRowsFromW2s(input).map(row => ({ ...row, classification: 'act32_eit', workPsdCode: '460101', sourceReference: 'Fictional work-site letter' }));
  d.payments = { ...d.payments, sourceReference: 'Fictional collector account', allPaymentsIncludedConfirmed: true, ...payments };
  return d;
}
const estimate = { psdCode: '460301', date: '2025-04-15', amount: '100', confirmationNumber: 'Fictional EST-1' };
const credit = { psdCode: '460301', amount: '25', sourceReference: 'Fictional 2024 return line 15' };

describe('PA local guided payments', () => {
  it('PA local guided payments carry an estimate and a prior-year credit to line 11 and survive save and reopen', () => {
    const { input, state } = f();
    const confirmed = confirmGuidedPALocalEITSources(input, draft(input, { status: 'some', estimatedPayments: [estimate], priorYearCredits: [credit] }));
    const [r] = calculateGuidedPALocalEIT(input, confirmed).returns;
    expect([r?.line9, r?.line10, r?.line11, r?.line13, r?.line14].map(v => v?.toFixed(0))).toEqual(['450', '475', '125', '600', '150']);
    const section = state.sectionData['state-return'];
    if (!section) throw new Error('Fictional state section required');
    section.paLocalEITSources = confirmed;
    const reopened = parseGuidedFlowState(JSON.stringify(state))?.sectionData['state-return']?.paLocalEITSources;
    expect(reopened?.payments).toEqual(confirmed.payments);
    expect(calculateGuidedPALocalEIT(input, reopened).returns[0]?.line14.toFixed(0)).toBe('150');
  });
  it('PA local guided payments answered none give line 11 zero', () => {
    const { input } = f();
    expect(calculateGuidedPALocalEIT(input, confirmGuidedPALocalEITSources(input, draft(input, { status: 'none' }))).returns[0]?.line11.toFixed(0)).toBe('0');
  });
  it('PA local guided payments keep a draft saved before the question as none only when it confirmed no payments', () => {
    const { input } = f();
    const legacy = draft(input, {});
    delete legacy.payments.status;
    expect(calculateGuidedPALocalEIT(input, confirmGuidedPALocalEITSources(input, legacy)).returns[0]?.line11.toFixed(0)).toBe('0');
  });
  const holds: Array<[string, Partial<GuidedPALocalEITDraft['payments']>, RegExp]> = [
    ['an unanswered question (unknown is not none)', { status: '' }, /unknown is not none/],
    ['answered some with nothing listed', { status: 'some' }, /list each local estimated payment/],
    ['answered none with a payment listed', { status: 'none', estimatedPayments: [estimate] }, /answered no local payments but listed some/],
    ['a blank amount (unknown is not zero)', { status: 'some', estimatedPayments: [{ ...estimate, amount: '' }] }, /Estimated payment 1 amount is unknown/],
    ['a zero amount', { status: 'some', estimatedPayments: [{ ...estimate, amount: '0' }] }, /must be a positive dollar amount/],
    ['a payment to a municipality outside the residence calendar', { status: 'some', estimatedPayments: [{ ...estimate, psdCode: '460101' }] }, /must name one of your residence municipalities/],
    ['a missing payment date', { status: 'some', estimatedPayments: [{ ...estimate, date: '' }] }, /needs its payment date/],
    ['a missing confirmation number', { status: 'some', estimatedPayments: [{ ...estimate, confirmationNumber: ' ' }] }, /confirmation or check number/],
    ['a prior-year credit without its source', { status: 'some', priorYearCredits: [{ ...credit, sourceReference: '' }] }, /Prior-year credit 1 needs the prior return/],
    ['every payment not confirmed listed', { status: 'some', estimatedPayments: [estimate], allPaymentsIncludedConfirmed: null }, /payments\.allPaymentsIncludedConfirmed/],
  ];
  it.each(holds)('PA local guided payments hold %s', (_label, payments, message) => {
    const { input } = f();
    expect(() => confirmGuidedPALocalEITSources(input, draft(input, payments))).toThrow(message);
    expect(() => buildGuidedPALocalEITSources(input, draft(input, payments))).toThrow();
  });
});
