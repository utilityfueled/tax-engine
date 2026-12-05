/** Spec: state/pa-2026-married-ordinary-draft.yaml. Expected amounts were hand-derived before product output. */
import { expect, it } from 'vitest';
import { calculatePA2026MarriedOrdinaryDraft, calculatePA2026MarriedWageEstimate, calculatePAMarriedOrdinaryReturn, fingerprintPAMarriedWageOriginal } from '@/engine/state/pa-married-ordinary-return.js';
import { electPA2026MarriedDisposition, pa2026MarriedOrdinaryDraftFixture, rebindPA2026MarriedDraft } from '../../fixtures/pa-2026-married-ordinary-draft.js';
import { paMarriedOrdinaryFixture } from '../../fixtures/pa-married-ordinary-return.js';

type Fixture = ReturnType<typeof pa2026MarriedOrdinaryDraftFixture>;

function confirmTaxability(f: Fixture) {
  for (const row of f.sources.wages) {
    if (row.originalIndex === null) throw new Error('Fictional W-2 missing');
    row.federalBox1Taxability = { status: 'all-taxable', originalSha256: fingerprintPAMarriedWageOriginal(f.input.w2s[row.originalIndex]) };
  }
}

// Schedule SP Table 2 (TRC section 304(d)): married base 13,000 + 2 x 9,500 = 32,000 for 100 percent,
// then 10 points less for each further $250 "not in excess of" step, 0 above 32,000 + 2,250 = 34,250.
// PA-40 line 12 = round(line 11 x 0.0307); SP line 16 = round(line 14 x decimal); whole dollars, 50 cents up.
const families = {
  // 33,124.60 -> 33,125; tax 1,016.9375 -> 1,017; withheld 1,016.93 -> 1,017.
  // 33,125 <= 33,250 (32,000 + 5 x 250) -> 50 percent; 1,017 x 0.5 = 508.5 -> 509; line 24 = 1,526; line 29 = 509.
  'one W-2 fifty percent': { wages: ['33124.60'], withholding: ['1016.93'], comp: '33125', tax: '1017', withheld: '1017', pct: '50', credit: '509', due: '0', over: '509' },
  // Both spouses: 20,000.30 + 13,124.30 = 33,124.60 -> 33,125 (sum, then round once); 614.01 + 402.92 = 1,016.93 -> 1,017.
  'two W-2 fifty percent': { wages: ['20000.30', '13124.30'], withholding: ['614.01', '402.92'], comp: '33125', tax: '1017', withheld: '1017', pct: '50', credit: '509', due: '0', over: '509' },
  // 34,250.50 -> 34,251 > 34,250 -> 0 percent; tax 34,251 x 0.0307 = 1,051.5057 -> 1,052; withheld 1,051.49 -> 1,051; due 1.
  'just above the range': { wages: ['34250.50'], withholding: ['1051.49'], comp: '34251', tax: '1052', withheld: '1051', pct: '0', credit: '0', due: '1', over: '0' },
  // 34,250.49 -> 34,250 = limit -> 10 percent; tax 1,051.475 -> 1,051; 1,051 x 0.1 = 105.1 -> 105; line 29 = 105.
  'last 250 step boundary': { wages: ['34250.49'], withholding: ['1051.49'], comp: '34250', tax: '1051', withheld: '1051', pct: '10', credit: '105', due: '0', over: '105' },
  // 32,250.00 = 32,000 + 250 -> 90 percent; tax 32,250 x 0.0307 = 990.075 -> 990; 990 x 0.9 = 891.
  'first 250 step boundary': { wages: ['32250.00'], withholding: ['990.00'], comp: '32250', tax: '990', withheld: '990', pct: '90', credit: '891', due: '0', over: '891' },
  // 32,250.50 -> 32,251 > 32,250 -> 80 percent; tax 32,251 x 0.0307 = 990.1057 -> 990; 990 x 0.8 = 792.
  'first 250 step plus one dollar': { wages: ['32250.50'], withholding: ['990.00'], comp: '32251', tax: '990', withheld: '990', pct: '80', credit: '792', due: '0', over: '792' },
} as const;

it.each(Object.keys(families))('PA2026 married joint draft applies statutory Schedule SP for the %s family', name => {
  const c = families[name as keyof typeof families];
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: [...c.wages], withholding: [...c.withholding] });
  electPA2026MarriedDisposition(f, c.over, c.due);
  const before = JSON.stringify(f);
  const r = calculatePA2026MarriedOrdinaryDraft(f.input, f.sources);
  expect(r.kind).toBe('pa-2026-married-ordinary-source-draft');
  expect(r.pa.filingMode).toBe('J');
  expect(r.pa.returns.map(row => [row.accountHolder, row.filingChoice, row.schoolDistrictCode])).toEqual([['joint', 'J', '06700']]);
  const [joint] = r.pa.returns;
  const p = joint.pa40, sp = joint.scheduleSP;
  expect([p.compensation, p.totalPATaxableIncome, p.taxLiability, p.stateWithholding].map(v => v.toFixed())).toEqual([c.comp, c.comp, c.tax, c.withheld]);
  expect([sp.filingCategory, sp.dependents]).toEqual(['married', 2]);
  expect([sp.paTaxableIncome, sp.eligibilityIncome, sp.baseThreshold, sp.forgivenessPercentage, sp.taxForgivenessCredit].map(v => v.toFixed()))
    .toEqual([c.comp, c.comp, '32000', c.pct, c.credit]);
  expect([p.taxForgivenessCredit, p.taxDue, p.netOverpayment, p.penaltiesAndInterest].map(v => v.toFixed())).toEqual([c.credit, c.due, c.over, '0']);
  expect(joint.refundDisposition.refund.toFixed()).toBe(c.over);
  expect(JSON.stringify(f)).toBe(before);
});

it('PA2026 married joint draft holds the Working Pennsylvanians Tax Credit until the federal 2026 EIC is calculated', () => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['33124.60'], withholding: ['1016.93'] });
  electPA2026MarriedDisposition(f, '509', '0');
  const r = calculatePA2026MarriedOrdinaryDraft(f.input, f.sources);
  expect(r.workingCredit).toEqual({ status: 'held', reason: 'federal-2026-earned-income-credit-not-calculated' });
  expect(r.pa.returns[0]).not.toHaveProperty('workingCredit');
  expect(r.pa.returns[0]).not.toHaveProperty('wptcProcessing');
  expect(r).not.toHaveProperty('federal');
  expect(r.pa).not.toHaveProperty('federal');
  expect(r.readiness).toEqual({ filingEligible: false, fullFederalCalculated: false, blockers: expect.arrayContaining([
    'state-only-source-draft', 'full-federal-calculation-unavailable', 'working-pennsylvanians-tax-credit-held-pending-federal-2026-eic',
    'final-2026-forms-unqualified', 'review-only-not-qualified-for-filing']) });
  expect(r.pa.readiness.filingEligible).toBe(false);
  expect(r.pa.readiness.blockers).toContain('final-2026-forms-unqualified');
  // The full-federal entrypoint keeps its 2026 denial.
  expect(() => calculatePAMarriedOrdinaryReturn(f.input, f.sources)).toThrow(/2026.*rule pack.*incomplete/i);
});

it.each([
  ['overpayment', ['1600', '1600'], '3200', '130', '0', '129', '0', /election does not reconcile fresh printed overpayment/],
  ['balance', ['1535', '1500'], '3035', '0', '35', '0', '34', /remaining principal needs explicit source-supported/],
] as const)('PA2026 joint wage estimate precedes the %s election', (_name, withholding, withheld, overpaid, due, wrongRefund, wrongDue, mismatch) => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['50000', '50000'], withholding: [...withholding], children: 0 });
  confirmTaxability(f);
  const disposition = f.sources.dispositions;
  f.sources.dispositions = [];
  const unchanged = JSON.stringify(f);
  const estimate = calculatePA2026MarriedWageEstimate(f.input, f.sources);
  const p = estimate.pa40;
  expect([p.totalPATaxableIncome, p.netTaxLiability, p.stateWithholding, p.netOverpayment, p.totalAmountDue].map(v => v.toFixed()))
    .toEqual(['100000', '3070', withheld, overpaid, due]);
  expect(estimate.workingCredit).toMatchObject({ status: 'not-eligible', reason: 'joint-wages-at-or-above-federal-eic-phaseout' });
  expect(estimate.readiness).toMatchObject({ filingEligible: false, fullFederalCalculated: false, blockers: expect.arrayContaining(['final-2026-forms-unqualified']) });
  expect(JSON.stringify(f)).toBe(unchanged);
  expect(() => calculatePA2026MarriedOrdinaryDraft(f.input, f.sources)).toThrow(/exact actual return disposition coverage/);

  f.sources.dispositions = disposition;
  electPA2026MarriedDisposition(f, wrongRefund, wrongDue);
  expect(calculatePA2026MarriedWageEstimate(f.input, f.sources)).toEqual(estimate);
  expect(() => calculatePA2026MarriedOrdinaryDraft(f.input, f.sources)).toThrow(mismatch);
  electPA2026MarriedDisposition(f, overpaid, due);
  expect(calculatePA2026MarriedOrdinaryDraft(f.input, f.sources).pa.returns[0].pa40).toMatchObject(p);
});

it.each([
  ['70243.99', '35243.99', 'held'],
  ['70244.00', '35244.00', 'not-eligible'],
  ['70244.01', '35244.01', 'not-eligible'],
] as const)('PA2026 joint wage estimate checks the highest exact EIC phaseout at %s', (_total, spouseWages, status) => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['35000', spouseWages], withholding: ['1100', '1100'] });
  confirmTaxability(f);
  f.sources.dispositions = [];
  const result = calculatePA2026MarriedWageEstimate(f.input, f.sources);
  expect(result.workingCredit.status).toBe(status);
  expect(result.readiness.blockers.includes('working-pennsylvanians-tax-credit-held-pending-federal-2026-eic')).toBe(status === 'held');
  if (status === 'not-eligible') {
    expect(result.workingCredit).toMatchObject({ status, reason: 'joint-wages-at-or-above-federal-eic-phaseout' });
    if (result.workingCredit.status === 'not-eligible') expect(result.workingCredit.credit.toFixed()).toBe('0');
  }
  expect(result.readiness).toMatchObject({ filingEligible: false, fullFederalCalculated: false });
  expect(result.readiness.blockers).toContain('final-2026-forms-unqualified');
  expect(result).not.toHaveProperty('federal');
});

it.each(['primary', 'spouse'] as const)('PA2026 joint wage estimate supports confirmed one-earner Tax Forgiveness for the %s earner', earner => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['14124.60'], withholding: ['433.63'], children: 0 });
  const withoutWages = earner === 'primary' ? 'spouse' : 'primary';
  const person = f.sources.owners.find(owner => owner.accountHolder === earner);
  if (!person) throw new Error('Fictional owner missing');
  f.input.w2s[0].accountHolder = earner;
  f.sources.wages[0].accountHolder = earner;
  f.sources.wages[0].originalRecipientSsn = person.originalTaxpayer.ssn;
  rebindPA2026MarriedDraft(f);
  confirmTaxability(f);
  const sources = { ...f.sources, ownerWithNoWages: withoutWages, neitherSpouseInstitutionalHalfYearConfirmed: true, dispositions: [] };
  const result = calculatePA2026MarriedWageEstimate(f.input, sources);
  const p = result.pa40;
  expect([p.totalPATaxableIncome, p.netTaxLiability, p.stateWithholding, p.netOverpayment, p.totalAmountDue].map(v => v.toFixed()))
    .toEqual(['14125', '217', '434', '217', '0']);
  expect(p).toHaveProperty('taxForgivenessCredit', p.netTaxLiability);
  expect(result.workingCredit.status).toBe('held');
  expect(result.readiness).toMatchObject({ filingEligible: false, fullFederalCalculated: false });
  expect(sources.dispositions).toEqual([]);
});

it('PA2026 joint wage estimate rejects missing or contradictory no-wages owner proof', () => {
  const one = pa2026MarriedOrdinaryDraftFixture({ wages: ['14124.60'], withholding: ['433.63'], children: 0 });
  expect(() => calculatePA2026MarriedWageEstimate(one.input, one.sources)).toThrow(/confirm which spouse had no wages/i);
  expect(() => calculatePA2026MarriedWageEstimate(one.input, { ...one.sources, ownerWithNoWages: 'primary' })).toThrow(/confirm which spouse had no wages/i);
  const two = pa2026MarriedOrdinaryDraftFixture({ wages: ['50000', '50000'], withholding: ['1600', '1600'], children: 0 });
  expect(() => calculatePA2026MarriedWageEstimate(two.input, { ...two.sources, ownerWithNoWages: 'spouse' })).toThrow(/no-wages selection conflicts/i);
});

it('PA2026 positive joint Tax Forgiveness requires complete claimant eligibility', () => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['14124.60'], withholding: ['433.63'], children: 0 });
  const sources = { ...f.sources, ownerWithNoWages: 'spouse', dispositions: [] };
  expect(() => calculatePA2026MarriedWageEstimate(f.input, sources)).toThrow(/confirm both spouses meet the tax forgiveness residence condition/i);
  expect(() => calculatePA2026MarriedWageEstimate(f.input, { ...sources, neitherSpouseInstitutionalHalfYearConfirmed: false })).toThrow(/outside the tax forgiveness residence condition/i);
});

it('PA2026 joint wage estimate keeps WPTC pending without both current Box 1 taxability answers', () => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['35000', '35244'], withholding: ['1100', '1100'] });
  f.sources.dispositions = [];
  expect(calculatePA2026MarriedWageEstimate(f.input, f.sources).workingCredit.status).toBe('held');
  confirmTaxability(f);
  f.input.w2s[1].stateTaxWithheld = '1101';
  rebindPA2026MarriedDraft(f);
  expect(calculatePA2026MarriedWageEstimate(f.input, f.sources).workingCredit.status).toBe('held');
  confirmTaxability(f);
  expect(calculatePA2026MarriedWageEstimate(f.input, f.sources).workingCredit.status).toBe('not-eligible');
});

it('PA2026 joint wage estimate holds WPTC with reported federal Box 1 exclusions', () => {
  // The spouse’s $35,244 in Box 1 includes $10,000 of federally excluded waiver payments.
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['35000', '35244'], withholding: ['1100', '1100'] });
  f.sources.dispositions = [];
  confirmTaxability(f);
  f.sources.wages[1].federalBox1Taxability = {
    status: 'has-exclusions', originalSha256: fingerprintPAMarriedWageOriginal(f.input.w2s[1]),
  };
  const result = calculatePA2026MarriedWageEstimate(f.input, f.sources);
  expect(result.workingCredit.status).toBe('held');
  expect(result.readiness.blockers).toContain('working-pennsylvanians-tax-credit-held-pending-federal-2026-eic');
});

it('PA2026 joint wage estimate excludes Schedule SP gifts from federal phaseout proof', () => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['35000', '35243.99'], withholding: ['1100', '1100'] });
  f.sources.dispositions = [];
  confirmTaxability(f);
  f.sources.owners[0].sp.categories['5'] = {
    status: 'entries', sourceReference: 'Fictional Schedule SP gift history',
    entries: [{
      sourceReference: 'Fictional distinct gift receipt', date: '2026-05-01', amount: '1', notElsewhereConfirmed: true,
      original: { kind: 'outside_household_gift', date: '2026-05-01', amount: '1', donorName: 'Fictional Friend',
        recipientSsn: f.input.taxpayer.primary.ssn, donorInHousehold: false },
    }],
  };
  expect(calculatePA2026MarriedWageEstimate(f.input, f.sources).workingCredit.status).toBe('held');
});

it('PA2026 joint wage estimate still requires confirmed current wage and tax-account originals', () => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['50000', '50000'], withholding: ['1600', '1600'], children: 0 });
  f.sources.owners[1].payments.allCurrentPaymentsReviewedConfirmed = null;
  expect(() => calculatePA2026MarriedWageEstimate(f.input, f.sources)).toThrow(/complete payment history unknown/);
  f.sources.owners[1].payments.allCurrentPaymentsReviewedConfirmed = true;
  f.sources.dispositions[0].remainingPayment.status = 'actual_payment';
  expect(() => calculatePA2026MarriedWageEstimate(f.input, f.sources)).toThrow(/actual remaining payment requires/);
  f.sources.dispositions = [];
  f.input.w2s[1].stateTaxWithheld = '1601';
  expect(() => calculatePA2026MarriedWageEstimate(f.input, f.sources)).toThrow(/original household snapshot changed/);
});

const rejections: Array<[string, (f: Fixture) => void, RegExp]> = [
  ['mixed residency with an Ohio domicile', f => { f.sources.owners[1].residency.domicileState = 'OH'; }, /full-year PA domicile/],
  ['a part-year residency packet', f => { Object.assign(f.sources, { residencySources: { sourceTaxYear: 2026 } }); }, /full-year Pennsylvania residents/],
  ['separate PA returns', f => {
    f.sources.filingMode = 'M';
    f.sources.dispositions = (['primary', 'spouse'] as const).map(accountHolder => ({ ...structuredClone(f.sources.dispositions[0]), accountHolder }));
  }, /separate PA returns are not supported/],
  ['a federal married filing separately return', f => { f.input.taxpayer.filingStatus = 'married_filing_separately'; }, /joint federal originals/],
  ['an unreviewed dependent child', f => { f.sources.dependentChildren = f.sources.dependentChildren?.slice(0, 1); }, /complete actual dependent child coverage/],
  ['an unconfirmed federal dependent claim', f => { const [row] = f.sources.dependentChildren ?? []; if (row) row.federalReturnClaimConfirmed = false; }, /federal claim and custody source qualification/],
  ['unknown dependent review', f => { Object.assign(f.sources, { allDependentSourcesReviewedConfirmed: null }); }, /dependent review is unknown/],
  ['actual care expenses', f => {
    f.sources.coverage.allCareExpensesAndEmployerBenefitsKnownNoneConfirmed = false;
    Object.assign(f.sources, { care: { status: 'actual_expenses', sourceReference: 'Fictional care records', allCarePaymentSourcesReviewedConfirmed: true, allEmployerBenefitsIncludedConfirmed: true, payerAssignments: [], originalCarePayments: [] } });
  }, /care requires the full federal Form 2441 calculation/],
  ['an estimated payment account', f => { Object.assign(f.sources, { paymentSources: { sourceTaxYear: 2026 } }); }, /estimated, extension or prior-year payment accounts/],
  ['a retained business original', f => { Object.assign(f.input, { scheduleC: { grossReceipts: '0' } }); }, /PA married ordinary/],
];
it.each(rejections)('PA2026 married draft rejects %s', (_name, change, message) => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ['33124.60'], withholding: ['1016.93'] });
  electPA2026MarriedDisposition(f, '509', '0');
  change(f);
  rebindPA2026MarriedDraft(f);
  expect(() => calculatePA2026MarriedOrdinaryDraft(f.input, f.sources)).toThrow(message);
});

it('PA2026 married draft entrypoint rejects a 2025 household', () => {
  const f = paMarriedOrdinaryFixture('J');
  expect(() => calculatePA2026MarriedOrdinaryDraft(f.input, f.sources)).toThrow(/requires actual 2026 household originals/);
});
