/** Spec: state/pa-ordinary-return.yaml. Expected amounts from the independent reviewer derivation. */
import Decimal from 'decimal.js';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn} from '@/engine/state/pa-ordinary-return.js';
import {calculatePAMarriedOrdinaryReturn} from '@/engine/state/pa-married-ordinary-return.js';
import {calculatePAScheduleA} from '@/engine/state/pa-schedule-a.js';
import {calculatePAScheduleC} from '@/engine/state/pa-schedule-c.js';
import {shouldIncludePAScheduleAReferenceSummary} from '@/pdf/mappings/2025/fill-pa-schedule-a.js';
import {
  reviewerSingleFixture, taxpayer1Spec, taxpayer2Spec, taxpayer3Spec, taxpayer4Spec, taxpayer5Fixture, taxpayer6Spec, taxpayer7Fixture,
  taxpayer8Expenses, taxpayer8Fixture, withExpectedBalancePayment, withHomeStateAccount, withJointDisposition, withRefundElection,
  withTreasuryDirectBox3, type ReviewerYear,
} from '../../fixtures/pa-independent-reviewer-taxpayers.js';

afterEach(() => vi.useRealTimers());
type Single = ReturnType<typeof reviewerSingleFixture>;
const years = [2025, 2026] as const;

function compose(f: Single, at?: Date) {
  const year = f.input.taxpayer.taxYear;
  vi.useFakeTimers({toFake: ['Date']});
  vi.setSystemTime(at ?? new Date(year + 1, 0, 2, 12));
  if (year === 2025) return calculatePAOrdinaryReturn(f.input, f.facts, f.sources);
  return calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources).pa;
}
function composeJoint(f: ReturnType<typeof taxpayer5Fixture>) {
  vi.useFakeTimers({toFake: ['Date']});
  vi.setSystemTime(new Date(f.input.taxpayer.taxYear + 1, 0, 2, 12));
  return calculatePAMarriedOrdinaryReturn(f.input, f.sources);
}
const text = (values: Decimal[]) => values.map(value => value.toFixed());

/** Reviewer lines 1a 1c 9 11 12 13 18 24 26 28 29, in that order. */
function printed(p: ReturnType<typeof calculatePAOrdinaryReturn>['pa40']) {
  return text([p.compensation, p.netCompensation, p.totalPATaxableIncome, p.adjustedPATaxableIncome, p.taxLiability, p.stateWithholding,
    p.totalEstimatedPaymentsAndCredits, p.totalPaymentsAndCredits, p.taxDue, p.totalAmountDue, p.netOverpayment]);
}

describe('taxpayer 5 married filing jointly with Schedule SP and WPTC', () => {
  // Lines 1a 1c 9 11 12 13 18 24 26 28 29; line 30; SP line 11, line 15 as a percent, line 16;
  // federal EIC; WPTC; WPTC applied to line 26; WPTC paid in addition to the line 30 refund.
  const cases = [
    {variant: '5A', wages: '33124.60', withheld: '1016.93', lines: ['33125', '33125', '33125', '33125', '1017', '1017', '0', '1526', '0', '0', '509'],
      refund: '509', balance: '0', sp: ['33125', '50', '509', '509'], wptc: ['6593', '659', '0', '659']},
    {variant: '5B', wages: '34250.50', withheld: '1051.49', lines: ['34251', '34251', '34251', '34251', '1052', '1051', '0', '1051', '1', '1', '0'],
      refund: '0', balance: '1', sp: ['34251', '0', '0', '0'], wptc: ['6351', '635', '1', '634']},
    {variant: '5C', wages: '34250.49', withheld: '1051.49', lines: ['34250', '34250', '34250', '34250', '1051', '1051', '0', '1156', '0', '0', '105'],
      refund: '105', balance: '0', sp: ['34250', '10', '105', '105'], wptc: ['6351', '635', '0', '635']},
  ];

  it.each(cases)('$variant 2025 joint PA-40, Schedule SP and WPTC processing match the reviewer', ({wages, withheld, lines, refund, balance, sp, wptc}) => {
    const r = composeJoint(withJointDisposition(taxpayer5Fixture(2025, wages, withheld), refund, balance));
    expect(r.filingMode).toBe('J');
    const [joint] = r.returns;
    expect(joint.schoolDistrictCode).toBe('06700');
    expect(printed(joint.pa40)).toEqual(lines);
    expect(joint.refundDisposition.refund.toFixed()).toBe(refund);
    expect(joint.scheduleSP.filingCategory).toBe('married');
    expect(joint.scheduleSP.dependents).toBe(2);
    expect(text([joint.scheduleSP.eligibilityIncome, joint.scheduleSP.forgivenessPercentage, joint.scheduleSP.taxForgivenessCredit, joint.pa40.taxForgivenessCredit])).toEqual(sp);
    expect(text([r.federal.earnedIncomeCredit, joint.wptcProcessing.credit, joint.wptcProcessing.creditAppliedToTaxDue, joint.wptcProcessing.additionalOverpaymentBeforePenalties])).toEqual(wptc);
    expect(joint.pa40.refundableCredits.toFixed()).toBe('0');
  });

  it.each([['5A', '33124.60', '1016.93'], ['5B', '34250.50', '1051.49'], ['5C', '34250.49', '1051.49']] as const)('%s 2026 joint return is not admitted', (_variant, wages, withheld) => {
    expect(() => composeJoint(taxpayer5Fixture(2026, wages, withheld))).toThrow(/Tax year 2026 rule pack \S+ is incomplete; calculation is unavailable/);
  });
});

describe('single filers admitted with the reviewer facts in 2025', () => {
  // Every W-2 is entered with Box 1, Box 12 code D and Box 16 exactly as the reviewer states them.
  // Taxpayer 3 also needs a complete NY account; it assumes NY tax paid equals the NY W-2 withholding.
  const admitted = [
    ['taxpayer 3 New York commuter', (y: ReviewerYear) => withExpectedBalancePayment(withHomeStateAccount(reviewerSingleFixture(taxpayer3Spec(y), y), '1980.40', '1980.40'), '30'),
      'nonresident', '99999', ['56010', '56010', '56010', '56010', '1720', '1690', '0', '1690', '30', '30', '0'], '0'],
    ['taxpayer 4 two PA W-2s', (y: ReviewerYear) => withExpectedBalancePayment(reviewerSingleFixture(taxpayer4Spec(y), y), '19'),
      'resident', '35740', ['57420', '57420', '57420', '57420', '1763', '1744', '0', '1744', '19', '19', '0'], '0'],
    ['taxpayer 6A interest under 2500', (y: ReviewerYear) => withExpectedBalancePayment(reviewerSingleFixture(taxpayer6Spec(y, '6A'), y), '38'),
      'resident', '14800', ['58936', '58936', '60171', '60171', '1847', '1809', '0', '1809', '38', '38', '0'], '1235'],
    ['taxpayer 6B interest over 2500', (y: ReviewerYear) => withExpectedBalancePayment(reviewerSingleFixture(taxpayer6Spec(y, '6B'), y), '106'),
      'resident', '14800', ['58936', '58936', '62393', '62393', '1915', '1809', '0', '1809', '106', '106', '0'], '3457'],
  ] as const;

  it.each(admitted)('%s 2025 PA-40 matches the reviewer', (_name, build, residency, school, lines, interest) => {
    const r = compose(build(2025));
    expect(r.residencyStatus).toBe(residency);
    expect(r.schoolDistrictCode).toBe(school);
    expect(printed(r.pa40)).toEqual([...lines]);
    expect(text([r.pa40.interest, r.pa40.unreimbursedExpenses, r.pa40.residentCredit, r.pa40.taxForgivenessCredit, r.pa40.penaltiesAndInterest, r.wptcProcessing.credit]))
      .toEqual([interest, '0', '0', '0', '0', '0']);
    expect(r.penaltyCode).toBeNull();
    // No amount on Schedule A Lines 2 to 15, so the schedule is not submitted whatever the interest amount.
    expect(shouldIncludePAScheduleAReferenceSummary(r.scheduleA, r.residencyStatus)).toBe(false);
  });

  const bankInterest = 'PA2026 ordinary draft dependency sources: bank interest requires the ordinary high-wage single method without another special source or payment method';
  it.each([
    [admitted[2][0], admitted[2][1], bankInterest],
    [admitted[3][0], admitted[3][1], bankInterest],
  ] as const)('%s 2026 draft is not admitted', (_name, build, message) => {
    expect(() => compose(build(2026))).toThrow(message);
  });

  // Adversarial review item 5: all of taxpayers 3 and 4's PA income is withheld-on W-2 compensation, so the employer's
  // under-withholding is a plain balance due (REV-413(I) 2026). The reviewer gives the same lines for 2026 as for 2025.
  it.each([admitted[0], admitted[1]])('%s 2026 draft matches the reviewer', (_name, build, residency, school, lines) => {
    const r = compose(build(2026));
    expect(r.residencyStatus).toBe(residency);
    expect(r.schoolDistrictCode).toBe(school);
    expect(printed(r.pa40)).toEqual([...lines]);
  });

  it('taxpayer 3 without the NY account is rejected', () => {
    expect(() => compose(withExpectedBalancePayment(reviewerSingleFixture(taxpayer3Spec(2025), 2025), '30')))
      .toThrow('PA ordinary return composition sources: actual positive other-state withholding requires its source-qualified credit/refund successor');
  });
});

describe('reviewer facts the single-filer composer does not admit', () => {
  const oneMove = 'PA ordinary residency sources: one-move residency with a PA permanent abode and 183 or more confirmed PA days requires a separate residency method';
  const ssa = 'PA ordinary residency sources: additional retained income originals need their actual PA class source method';
  const definedBenefit = {planType: 'employer_401a_defined_benefit', normalRetirementAge: 62};
  it.each(years.flatMap(year => [
    ['taxpayer 1 inbound New York mover', year, () => reviewerSingleFixture(taxpayer1Spec(year), year), oneMove],
    ['taxpayer 2 outbound Delaware mover', year, () => reviewerSingleFixture(taxpayer2Spec(year), year), oneMove],
    ['taxpayer 7A-i pension with its SSA-1099', year, () => taxpayer7Fixture('7A-i', year, {socialSecurity: true, retirementPacket: true, qualification: definedBenefit}), ssa],
    ['taxpayer 7A-ii pension with its SSA-1099', year, () => taxpayer7Fixture('7A-ii', year, {socialSecurity: true, retirementPacket: true, qualification: definedBenefit}), ssa],
    ['taxpayer 8 Schedule C with dues, insurance, legal and telephone costs', year, () => taxpayer8Fixture(year),
      'PA ordinary business sources: actual business cost class requires its separately sourced deduction method'],
  ] as const))('%s %s is rejected', (_name, year, build, message) => {
    expect(() => compose(build(), new Date(year + 1, 3, 1, 12))).toThrow(message);
  });

  it.each([
    ['7A-i', '0'],
    ['7A-ii', '300'],
    ['7B', '0'],
  ] as const)('taxpayer %s 2026 retirement packet is rejected', (variant, refund) => {
    const f = withRefundElection(taxpayer7Fixture(variant, 2026, {socialSecurity: false, retirementPacket: true, qualification: variant === '7B' ? undefined : definedBenefit}), refund);
    expect(() => compose(f)).toThrow('PA actual eligible retirement sources: complete actual2025 source confirmations required');
  });
});

describe('taxpayer 7 retiree 2025 without the SSA-1099', () => {
  // The SSA-1099 is left out because the composer refuses it; Social Security is not PA income, so no line changes.
  const definedBenefit = {planType: 'employer_401a_defined_benefit', normalRetirementAge: 62};
  it.each([
    ['7A-i', '0', ['0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0']],
    ['7A-ii', '300', ['0', '0', '0', '0', '0', '300', '0', '300', '0', '0', '300']],
  ] as const)('taxpayer %s Code 7 defined-benefit pension after plan age 62 matches the reviewer', (variant, refund, lines) => {
    const r = compose(withRefundElection(taxpayer7Fixture(variant, 2025, {socialSecurity: false, retirementPacket: true, qualification: definedBenefit}), refund));
    expect(r.schoolDistrictCode).toBe('51500');
    expect(printed(r.pa40)).toEqual([...lines]);
    expect(r.refundDisposition.refund.toFixed()).toBe(refund);
  });

  it('taxpayer 7B Code 1 lump sum is PA compensation by cost recovery', () => {
    const r = compose(withExpectedBalancePayment(taxpayer7Fixture('7B', 2025, {socialSecurity: false, retirementPacket: true}), '299'));
    expect(r.schoolDistrictCode).toBe('25260');
    expect(printed(r.pa40)).toEqual(['9750', '9750', '9750', '9750', '299', '0', '0', '0', '299', '299', '0']);
    expect(r.penaltyCode).toBeNull();
  });
});

describe('taxpayer 8 probe with four cost classes moved to line 37', () => {
  // The business method admits only seven cost classes, so dues, insurance, legal and telephone move to line 37.
  // All four are whole dollars, so lines 38 and 39 are unchanged.
  function taxpayer8Probe(year: ReviewerYear) {
    const moved = ['duesAndPublications', 'insurance', 'legalAndProfessional', 'telephone'];
    const expenses = Object.fromEntries(Object.entries(taxpayer8Expenses).filter(([key]) => !moved.includes(key)));
    expenses.otherExpenses = moved.reduce((total, key) => total.plus(taxpayer8Expenses[key]), new Decimal(taxpayer8Expenses.otherExpenses)).toFixed(2);
    return withRefundElection(taxpayer8Fixture(year, expenses), '15');
  }
  it('taxpayer 8 2025 probe matches the reviewer PA-40', () => {
    const r = compose(taxpayer8Probe(2025), new Date(2026, 3, 1, 12));
    expect(r.schoolDistrictCode).toBe('51500');
    expect(text([r.pa40.netBusinessIncome, r.scheduleC?.line38 ?? new Decimal(-1), r.scheduleC?.line39 ?? new Decimal(-1), r.pa40.estimatedPayments])).toEqual(['48371', '5995', '48371', '1500']);
    expect(printed(r.pa40)).toEqual(['0', '0', '48371', '48371', '1485', '0', '1500', '1500', '0', '0', '15']);
    expect(text([r.refundDisposition.refund, r.pa40.penaltiesAndInterest, r.wptcProcessing.credit])).toEqual(['15', '0', '0']);
    expect(r.penaltyCode).toBeNull();
  });
  // The 2026 Schedule C draft (d572472f) needs W-2 wages that prove a zero federal EIC and no estimated payments;
  // taxpayer 8 has no W-2 and four 2026 estimates, so the draft holds.
  it('taxpayer 8 2026 probe draft is not admitted', () => {
    expect(() => compose(taxpayer8Probe(2026), new Date(2027, 3, 1, 12))).toThrow('PA2026 ordinary draft dependency sources: a 2026 Schedule C requires the ordinary high-wage single method without another special source or payment method');
  });
});

// Taxpayer 6C: bank Box 1 3,456.78 and a separate TreasuryDirect statement with Box 3 512.34. Schedule A Line 1 3969, 7 512,
// 10 and 16 3457; PA-40 Line 2 3457 and the reviewer's lines unchanged from 6B; Schedule A is attached because Line 7 has an amount.
describe('taxpayer 6C TreasuryDirect Box 3 on PA Schedule A Line 7', () => {
  const build = (year: ReviewerYear) => withExpectedBalancePayment(withTreasuryDirectBox3(reviewerSingleFixture(taxpayer6Spec(year, '6C'), year), '512.34'), '106');
  it('taxpayer 6C 2025 PA-40 and Schedule A match the reviewer', () => {
    const r = compose(build(2025));
    expect(printed(r.pa40)).toEqual(['58936', '58936', '62393', '62393', '1915', '1809', '0', '1809', '106', '106', '0']);
    expect(r.pa40.interest.toFixed()).toBe('3457');
    const a = r.scheduleA;
    expect(text([a.line1, a.line2, a.line3, a.line4, a.line5, a.line6, a.line7, a.line8, a.line9, a.line10, a.line16]))
      .toEqual(['3969', '0', '0', '3969', '0', '0', '512', '0', '512', '3457', '3457']);
    expect(shouldIncludePAScheduleAReferenceSummary(a, r.residencyStatus)).toBe(true);
  });
  it('taxpayer 6C 2026 draft holds with the Schedule A Line 7 message', () => {
    expect(() => compose(build(2026), new Date(2027, 3, 1, 12)))
      .toThrow('PA ordinary residency sources: U.S. Treasury interest (Form 1099-INT Box 3) is printed on PA Schedule A Line 7 only for a full-year 2025 resident');
  });
});

describe('schedule calculators on the reviewer amounts', () => {
  const d = (value: string) => new Decimal(value);
  it('PA Schedule A 6C lines 1 to 16 match and the Treasury amount triggers the attachment', () => {
    const a = calculatePAScheduleA({taxYear: 2025, federalInterestIncome: d('3456.78').plus('512.34'), usGovernmentInterest: d('512.34')});
    expect(text([a.line1, a.line2, a.line3, a.line4, a.line5, a.line6, a.line7, a.line8, a.line9, a.line10, a.line16]))
      .toEqual(['3969', '0', '0', '3969', '0', '0', '512', '0', '512', '3457', '3457']);
    expect(shouldIncludePAScheduleAReferenceSummary(a, 'resident')).toBe(true);
    for (const interest of ['1234.56', '3456.78']) {
      expect(shouldIncludePAScheduleAReferenceSummary(calculatePAScheduleA({taxYear: 2025, federalInterestIncome: d(interest)}), 'resident')).toBe(false);
    }
  });

  it('PA Schedule C taxpayer 8 lines follow whole-dollar form arithmetic', () => {
    const c = calculatePAScheduleC({taxYear: 2025, grossReceipts: d('28750.00').plus('19400.00').plus('6215.50'), returnsAndAllowances: d('0'), costOfGoodsSold: d('0'), otherIncome: d('0'),
      expenses: Object.fromEntries(Object.entries(taxpayer8Expenses).map(([key, value]) => [key, d(value)]))});
    expect(text([c.line1a, c.line1c, c.line3, c.line5, c.line6, c.line14, c.line15, c.line17, c.line20, c.line22, c.line23, c.line29, c.line30, c.line31, c.line37, c.line38, c.line39]))
      .toEqual(['54366', '54366', '54366', '54366', '1180', '295', '0', '612', '850', '438', '0', '0', '504', '640', '1476', '5995', '48371']);
  });
});
