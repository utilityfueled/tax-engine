/** Spec: spec/state/pa-reciprocal-ohio-refund.yaml. Expected amounts derived by hand before product. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { paResidentOhioCommuter2025, paResidentOhioCommuter2026, rebindPAResident, type PAResidentPacket } from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

const run = (p: PAResidentPacket) => calculatePAOrdinaryReturn(p.input, p.facts, p.sources);
function proof(p: PAResidentPacket) {
  const packet = p.sources.otherStateTaxes.reciprocalOhioRefundSources;
  if (!packet) throw new Error('Fictional reciprocal refund packet required');
  return packet;
}

describe('PA resident with Ohio tax withheld from reciprocal wages', () => {
  it('PA resident keeps full Ohio-service wages taxable and claims no credit for refundable Ohio withholding', () => {
    const { pa } = paResidentOhioCommuter2025();
    const before = JSON.stringify(pa);
    const result = run(pa);
    // 60000.25 compensation rounds to 60000; 60000 x 3.07% = 1842.00.
    expect(result.residencyStatus).toBe('resident');
    expect(result.pa40.compensation.toFixed()).toBe('60000');
    expect(result.pa40.totalPATaxableIncome.toFixed()).toBe('60000');
    expect(result.pa40.taxLiability.toFixed()).toBe('1842');
    expect(result.pa40.stateWithholding.toFixed()).toBe('0');
    expect(result.pa40.residentCredit.toFixed()).toBe('0');
    expect(result.pa40.taxDue.toFixed()).toBe('1842');
    // No PA withholding or estimates: REV-1630 90% installments 414.45 x (365+304+212+90 days) x 0.000192 = 77.27 -> 77.
    expect(result.rev1630.totalInterest.toFixed()).toBe('77');
    expect(result.penaltyCode).toBe('E');
    expect(result.pa40.totalAmountDue.toFixed()).toBe('1919');
    expect(result.residentCreditSources).toBeUndefined();
    expect(result.reciprocalOhioRefund?.ohioWithholding.toFixed(2)).toBe('2000.60');
    expect(result.reciprocalOhioRefund?.expectedOhioRefund.toFixed()).toBe('2001');
    expect(result.reciprocalOhioRefund?.ohioReciprocityWages.toFixed()).toBe('60000');
    expect(result.reciprocalOhioRefund?.paResidentCredit.toFixed()).toBe('0');
    expect(result.readiness.filingEligible).toBe(false);
    expect(result.readiness.blockers).toContain('separate-ohio-it1040-reciprocal-refund-claim-required');
    expect(JSON.stringify(pa)).toBe(before);
  });

  it('still rejects positive Ohio withholding without the reciprocal refund proof', () => {
    const { pa } = paResidentOhioCommuter2025();
    delete pa.sources.otherStateTaxes.reciprocalOhioRefundSources;
    expect(() => run(pa)).toThrow(/positive other-state withholding requires its source-qualified credit\/refund successor|actual paid history requires/);
  });

  it('binds the Ohio refund claim to the actual original W-2 rows', () => {
    const cents = paResidentOhioCommuter2025();
    proof(cents.pa).originals[0].ohioWithheld = '2000.61';
    expect(() => run(cents.pa)).toThrow(/Ohio Box 17 rows in cents/);

    const stale = paResidentOhioCommuter2025();
    stale.pa.input.w2s[0].federalWithheld = '1';
    stale.pa.facts.originalFederalSources = structuredClone(stale.pa.facts.originalFederalSources);
    expect(() => run(stale.pa)).toThrow(/snapshot|changed|stale|reconfirm/i);

    const duplicate = paResidentOhioCommuter2025();
    proof(duplicate.pa).originals.push(structuredClone(proof(duplicate.pa).originals[0]));
    expect(() => run(duplicate.pa)).toThrow(/exactly one proof/);

    const missing = paResidentOhioCommuter2025();
    proof(missing.pa).originals = [];
    expect(() => run(missing.pa)).toThrow(/needs its proof/);

    const history = paResidentOhioCommuter2025();
    history.pa.sources.otherStateTaxes.jurisdictions[0].incomeTaxWithheld = '0';
    expect(() => run(history.pa)).toThrow(/Ohio history must record the exact reciprocal withholding and zero Ohio tax/);

    const taxed = paResidentOhioCommuter2025();
    taxed.pa.sources.otherStateTaxes.jurisdictions[0].taxPaid = '100';
    expect(() => run(taxed.pa)).toThrow(/Ohio history must record the exact reciprocal withholding and zero Ohio tax/);

    const unpaid = paResidentOhioCommuter2025();
    unpaid.pa.sources.otherStateTaxes.status = 'none_paid';
    expect(() => run(unpaid.pa)).toThrow(/no-paid history cannot suppress/);

    const refund = paResidentOhioCommuter2025();
    proof(refund.pa).ohioRefundClaim.refundRequested = '2000';
    expect(() => run(refund.pa)).toThrow(/Ohio withholding in whole dollars/);

    const deduction = paResidentOhioCommuter2025();
    proof(deduction.pa).ohioRefundClaim.reciprocityWagesDeducted = '60001';
    expect(() => run(deduction.pa)).toThrow(/line 14 must deduct/);

    const services = paResidentOhioCommuter2025();
    const residency = services.pa.input.paResidencySources as { wages: Array<{ payroll: Array<Record<string, string>> }> };
    Object.assign(residency.wages[0].payroll[0], { paServicesCompensation: '60000.25', outsidePAServicesCompensation: '0' });
    expect(() => run(services.pa)).toThrow(/exceed the actual outside-PA service compensation/);

    const filed = paResidentOhioCommuter2025();
    Object.assign(proof(filed.pa).ohioRefundClaim, { status: 'filed', filedOn: '2026-02-15' });
    expect(run(filed.pa).reciprocalOhioRefund?.claimStatus).toBe('filed');
    proof(filed.pa).ohioRefundClaim.filedOn = '2026-03-02';
    expect(() => run(filed.pa)).toThrow(/filing date is outside/);
  });

  it('rejects compensation and facts outside the reciprocal agreement', () => {
    const cases: Array<[string, (p: PAResidentPacket) => void, RegExp]> = [
      ['unknown ownership', p => { proof(p).originals[0].employerOwnership = ''; }, /ownership fact is unknown/],
      ['20 percent pass-through owner', p => { proof(p).originals[0].employerOwnership = 'pass_through_owner_20_percent_or_more'; }, /not covered by the PA\/Ohio agreement.*Schedule G-L/],
      ['not employee compensation', p => { proof(p).originals[0].employeeCompensationOnlyConfirmed = null; }, /employee compensation for Ohio services/],
      ['Ohio residency on the claim', p => { proof(p).ohioRefundClaim.ohioResidency = 'full_year_resident'; }, /contradicts the PA domicile/],
      ['unknown claim status', p => { proof(p).ohioRefundClaim.status = ''; }, /claim status is unknown/],
      ['other Ohio income', p => { proof(p).ohioRefundClaim.noOtherOhioIncomeConfirmed = false; }, /other Ohio-source income/],
      ['wrong year', p => { proof(p).ohioRefundClaim.sourceTaxYear = 2024; }, /same-year Ohio IT 1040/],
      ['wrong owner', p => { proof(p).owner.ssn = '900-70-0999'; }, /owner identity/],
    ];
    for (const [label, edit, message] of cases) {
      const { pa } = paResidentOhioCommuter2025();
      edit(pa);
      expect(() => run(pa), label).toThrow(message);
    }
    const partYear = paResidentOhioCommuter2025();
    const residency = partYear.pa.input.paResidencySources as { residency: Record<string, unknown> };
    Object.assign(residency.residency, { status: 'part_year', domicilePeriods: [
      { from: '2025-01-01', through: '2025-06-30', state: 'OH', daysInPA: 10 }, { from: '2025-07-01', through: '2025-12-31', state: 'PA', daysInPA: 150 }],
    paPermanentAbodePeriods: [{ from: '2025-07-01', through: '2025-12-31' }], outsidePAPermanentAbodePeriods: [{ from: '2025-01-01', through: '2025-06-30' }],
    moveAbandonmentNewDomicileAndPresenceConfirmed: true });
    const wages = partYear.pa.input.paResidencySources as { wages: Array<{ payroll: unknown[] }> };
    wages.wages[0].payroll = [
      { sourceReference: 'Fictional first-half payroll', paidOn: '2025-06-30', serviceFrom: '2025-01-01', serviceThrough: '2025-06-30', grossCompensation: '30000', paServicesCompensation: '0', outsidePAServicesCompensation: '30000' },
      { sourceReference: 'Fictional second-half payroll', paidOn: '2025-12-31', serviceFrom: '2025-07-01', serviceThrough: '2025-12-31', grossCompensation: '30000.25', paServicesCompensation: '0', outsidePAServicesCompensation: '30000.25' }];
    const w2 = partYear.pa.input.w2s[0];
    const reporting = w2.stateLocalSources;
    if (!reporting) throw new Error('Fictional W-2 rows required');
    const paRow = reporting.stateRows.find(row => row.state === 'PA');
    if (!paRow) throw new Error('Fictional PA row required');
    paRow.wages = '30000.25';
    w2.stateWages = '30000.25';
    const { stateLocalSources: _rows, ...original } = w2;
    reporting.originalW2 = structuredClone(original);
    rebindPAResident(partYear.pa);
    expect(() => run(partYear.pa)).toThrow(/mover between Ohio and Pennsylvania files the Ohio refund claim as a part-year Ohio resident/);
    const periods = residency.residency.domicilePeriods as Array<{ state: string }>;
    if (!periods[0]) throw new Error('Fictional domicile period required');
    periods[0].state = 'VA';
    rebindPAResident(partYear.pa);
    expect(() => run(partYear.pa)).toThrow(/only a full-year PA-domiciled resident or a single move between Ohio and Pennsylvania/);
  });

  it('applies the same reciprocal refund method to the provisional 2026 PA draft', () => {
    const { pa } = paResidentOhioCommuter2026();
    const draft = calculatePA2026OrdinaryDraft(pa.input, pa.facts, pa.sources);
    // 75000 x 3.07% = 2302.50 -> 2303, paid exactly by the PA row; the Ohio row (1000) is refunded by Ohio.
    expect(draft.pa.pa40.compensation.toFixed()).toBe('75000');
    expect(draft.pa.pa40.taxLiability.toFixed()).toBe('2303');
    expect(draft.pa.pa40.stateWithholding.toFixed()).toBe('2303');
    expect(draft.pa.pa40.residentCredit.toFixed()).toBe('0');
    expect(draft.pa.pa40.totalAmountDue.toFixed()).toBe('0');
    expect(draft.pa.pa40.netOverpayment.toFixed()).toBe('0');
    expect(draft.pa.reciprocalOhioRefund?.expectedOhioRefund.toFixed()).toBe('1000');
    expect(draft.pa.readiness.formStatus).toBe('draft_2026_review_only');
    expect(draft.pa.readiness.blockers).toEqual(expect.arrayContaining(['final-2026-forms-unqualified', 'separate-ohio-it1040-reciprocal-refund-claim-required']));
    expect(draft.readiness.filingEligible).toBe(false);
  });
});
