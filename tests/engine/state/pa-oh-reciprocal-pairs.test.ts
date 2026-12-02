/** Spec: spec/state/pa-oh-reciprocal-pairs.yaml. Both returns of one fictional taxpayer from one W-2 original.
 * Expected amounts are derived by hand in the spec before running either engine. */
import Decimal from 'decimal.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateW2StateLocalSources } from '@/engine/forms/w2-state-local.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn, type PAOrdinaryReturnResult } from '@/engine/state/pa-ordinary-return.js';
import { calculatePAReciprocalCompensation } from '@/engine/state/pa-reciprocity.js';
import { TaxYearInputSchema, type TaxYearInput } from '@/models/inputs.js';
import {
  addPennsylvaniaRowToOhio2026Reciprocal, federalOriginals, ohio2026PaReciprocalCommuter, ohioResidentPennsylvaniaCommuter2025,
  ohioResidentPennsylvaniaCommuterPair2026, ohioToPennsylvaniaMover2025, paOhioResidentTwoPennsylvaniaEmployers2025, paResidentTwoOhioEmployers2025, ohioToPennsylvaniaMover2026, paMoverFromOriginals, paOhioToPennsylvaniaMover2025, paResidentFromOriginals, paResidentOhioCommuter2025, paResidentOhioCommuter2026,
} from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

const whole = (value: Decimal) => value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed();
const stable = (value: unknown): string => JSON.stringify(value, (_key, child: unknown) => child && typeof child === 'object' && !Array.isArray(child)
  ? Object.fromEntries(Object.entries(child as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : child);

interface Claimed { paWages: string; paWithholding: string; paResidentCredit: string; ohioWages: string; ohioWithholding: string; ohioResidentCredit: string }
/** Scenario 3: both returns tie to the same original Box 1 and Box 16 rows; each state claims only its own Box 17 rows. */
function reconcile(paInput: TaxYearInput, ohioInput: TaxYearInput, claimed: Claimed) {
  expect(paInput.w2s.length).toBeGreaterThan(0);
  expect(paInput.w2s).toHaveLength(ohioInput.w2s.length);
  paInput.w2s.forEach((paW2, index) => expect(stable(paW2)).toBe(stable(ohioInput.w2s[index])));
  // Same federal originals once each state's own packets are set aside.
  const federalOnly = (input: TaxYearInput) => Object.fromEntries(Object.entries(TaxYearInputSchema.parse(input)).filter(([key]) => !/^(ohio|pa[A-Z])/.test(key)));
  expect(stable(federalOnly(paInput))).toBe(stable(federalOnly(ohioInput)));
  // Every original's rows, so a second employer that withheld nothing still counts toward the wages.
  const rows = paInput.w2s.flatMap((w2, index) => {
    if (!w2.stateLocalSources) throw new Error('Fictional W-2 state rows required');
    return calculateW2StateLocalSources(paInput, index, w2.stateLocalSources).stateRows;
  });
  const sum = (state: string, key: 'wages' | 'withheld') => rows.filter(row => row.state === state).reduce((total, row) => total.plus(row[key]), new Decimal(0));
  const box1 = whole(paInput.w2s.reduce((total, w2) => total.plus(w2.wages), new Decimal(0)));
  // Wages: each return reports all of Box 1 (resident) or the matching Box 16 row (nonresident), never an invented amount.
  expect([box1, whole(sum('PA', 'wages')), '0']).toContain(claimed.paWages);
  expect([box1, whole(sum('OH', 'wages'))]).toContain(claimed.ohioWages);
  // Withholding: PA claims exactly the PA rows and Ohio exactly the OH rows, so none is claimed twice or dropped.
  expect(claimed.paWithholding).toBe(whole(sum('PA', 'withheld')));
  expect(claimed.ohioWithholding).toBe(whole(sum('OH', 'withheld')));
  expect(new Decimal(claimed.paWithholding).plus(claimed.ohioWithholding).toFixed()).toBe(
    new Decimal(whole(sum('PA', 'withheld'))).plus(whole(sum('OH', 'withheld'))).toFixed());
  // Neither state gives a resident credit for tax the other state must refund under the agreement.
  expect(claimed.paResidentCredit).toBe('0');
  expect(claimed.ohioResidentCredit).toBe('0');
}
const paClaimed = (r: PAOrdinaryReturnResult) => ({ paWages: r.pa40.compensation.toFixed(), paWithholding: r.pa40.stateWithholding.toFixed(), paResidentCredit: r.pa40.residentCredit.toFixed() });
const pa2025 = (p: { input: TaxYearInput; facts: unknown; sources: unknown }) => calculatePAOrdinaryReturn(p.input, p.facts, p.sources);
const pa2026 = (p: { input: TaxYearInput; facts: unknown; sources: unknown }) => calculatePA2026OrdinaryDraft(p.input, p.facts, p.sources).pa;
const ohio2025 = (input: TaxYearInput) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });

describe('Scenario 1: full-year PA resident working in Ohio', () => {
  it('2025 case B: PA-40 taxes all wages and Ohio refunds its erroneous withholding', () => {
    const { ohio, pa } = paResidentOhioCommuter2025();
    const paResult = pa2025(pa), ohioResult = ohio2025(ohio.input);
    expect(paResult.pa40.taxLiability.toFixed()).toBe('1842');
    expect(paResult.pa40.totalAmountDue.toFixed()).toBe('1919');
    expect(ohioResult.it1040.line3_ohioAgi.toFixed()).toBe('0');
    expect(ohioResult.it1040.line10_taxAfterCredits.toFixed()).toBe('0');
    expect(ohioResult.it1040.line26_refund.toFixed()).toBe('2001');
    expect(paResult.reciprocalOhioRefund?.expectedOhioRefund.toFixed()).toBe(ohioResult.it1040.line26_refund.toFixed());
    expect(paResult.reciprocalOhioRefund?.ohioReciprocityWages.toFixed()).toBe(ohioResult.scheduleOfAdjustments.line47_totalDeductions.toFixed());
    reconcile(pa.input, ohio.input, { ...paClaimed(paResult), ohioWages: ohioResult.it1040.line1_federalAgi.toFixed(),
      ohioWithholding: ohioResult.it1040.line14_ohioWithholding.toFixed(), ohioResidentCredit: ohioResult.scheduleOfCredits.line39_residentCredit.toFixed() });
  });

  it('2025 case A: PA withholding only, so no Ohio return or refund claim exists', () => {
    const { ohio } = paResidentOhioCommuter2025();
    const originals = federalOriginals(ohio.input);
    const w2 = originals.w2s[0];
    const reporting = w2?.stateLocalSources;
    if (!w2 || !reporting) throw new Error('Fictional W-2 rows required');
    reporting.stateRows = reporting.stateRows.filter(row => row.state === 'PA').map(row => ({ ...row, printedRow: 1, withheld: '1842.01' }));
    reporting.stateReporting = 'single';
    Object.assign(w2, { state: 'PA', stateWages: '60000.25', stateTaxWithheld: '1842.01' });
    const { stateLocalSources: _rows, ...record } = w2;
    reporting.originalW2 = structuredClone(record);
    const pa = paResidentFromOriginals(originals, { remainingTax: '0', otherState: 'none_paid' });
    const paResult = pa2025(pa);
    expect(paResult.pa40.taxLiability.toFixed()).toBe('1842');
    expect(paResult.pa40.stateWithholding.toFixed()).toBe('1842');
    expect(paResult.pa40.totalAmountDue.toFixed()).toBe('0');
    expect(paResult.reciprocalOhioRefund).toBeUndefined();
    // Ohio booklet p.12: a full-year PA resident whose only Ohio income is wages need not file. No Ohio row exists to refund,
    // so the pair is the PA-40 alone; a PA history with positive Ohio withholding would need the case B refund proof.
    expect(calculateW2StateLocalSources(originals, 0, reporting).stateRows.map(row => row.state)).toEqual(['PA']);
  });

  it('2026 case B: both rows withheld; PA keeps its own row and Ohio refunds its row', () => {
    const { ohio, pa } = paResidentOhioCommuter2026();
    const paResult = pa2026(pa);
    const ohioResult = calculateOhio2026ReturnDraftFromSources({ taxInput: ohio.input, sources: ohio.sources });
    expect(paResult.pa40.taxLiability.toFixed()).toBe('2303');
    expect(paResult.pa40.totalAmountDue.toFixed()).toBe('0');
    expect(ohioResult.ohioAgi.toFixed()).toBe('0');
    expect(ohioResult.refund.toFixed()).toBe('1000');
    expect(paResult.reciprocalOhioRefund?.expectedOhioRefund.toFixed()).toBe(ohioResult.refund.toFixed());
    reconcile(pa.input, ohio.input, { ...paClaimed(paResult), ohioWages: ohioResult.federalAgi.toFixed(), ohioWithholding: ohioResult.withholding.toFixed(),
      ohioResidentCredit: ohioResult.residentCredit?.toFixed() ?? '0' });
  });

  it('2026 case A: Ohio row withheld zero, so the Ohio draft is zero and PA owes nothing more', () => {
    const ohio = ohio2026PaReciprocalCommuter('75000', '0');
    addPennsylvaniaRowToOhio2026Reciprocal(ohio, '75000', '2303');
    const pa = paResidentFromOriginals(federalOriginals(ohio.input), { remainingTax: '0', otherState: 'none_paid' });
    const paResult = pa2026(pa);
    const ohioResult = calculateOhio2026ReturnDraftFromSources({ taxInput: ohio.input, sources: ohio.sources });
    expect(paResult.pa40.totalAmountDue.toFixed()).toBe('0');
    expect(ohioResult.incomeTax.toFixed()).toBe('0');
    expect(ohioResult.refund.toFixed()).toBe('0');
    reconcile(pa.input, ohio.input, { ...paClaimed(paResult), ohioWages: ohioResult.federalAgi.toFixed(), ohioWithholding: ohioResult.withholding.toFixed(),
      ohioResidentCredit: ohioResult.residentCredit?.toFixed() ?? '0' });
  });
});

describe('Two employers, only one withholding the other state (PR #14 review)', () => {
  it('2025: Ohio line 14 deducts both Ohio jobs and Ohio refunds only employer A withholding', () => {
    const { ohio, pa } = paResidentTwoOhioEmployers2025();
    const paResult = pa2025(pa), ohioResult = ohio2025(ohio.input);
    // PA-40: 70000.25 reported 70000, tax 2149, no PA withholding, no G-L credit, REV-1630 interest 90, due 2239.
    expect([paResult.pa40.compensation, paResult.pa40.taxLiability, paResult.pa40.stateWithholding, paResult.pa40.residentCredit,
      paResult.rev1630.totalInterest, paResult.pa40.totalAmountDue].map(value => value.toFixed())).toEqual(['70000', '2149', '0', '0', '90', '2239']);
    const refund = paResult.reciprocalOhioRefund;
    expect([refund?.ohioReciprocityWages, refund?.ohioWithholding, refund?.expectedOhioRefund, refund?.ohioTax].map(value => value?.toFixed()))
      .toEqual(['70000', '2000.6', '2001', '0']);
    expect(refund?.coveredOriginalIndices).toEqual([0, 1]);
    // Ohio IT 1040 nonresident: line 1 70000, Schedule of Adjustments line 14 70000, Ohio AGI 0, tax 0, withholding 2001 (A only), refund 2001.
    expect([ohioResult.it1040.line1_federalAgi, ohioResult.scheduleOfAdjustments.line47_totalDeductions, ohioResult.it1040.line3_ohioAgi,
      ohioResult.it1040.line10_taxAfterCredits, ohioResult.it1040.line14_ohioWithholding, ohioResult.it1040.line26_refund].map(value => value.toFixed()))
      .toEqual(['70000', '70000', '0', '0', '2001', '2001']);
    expect(refund?.expectedOhioRefund.toFixed()).toBe(ohioResult.it1040.line26_refund.toFixed());
    expect(refund?.ohioReciprocityWages.toFixed()).toBe(ohioResult.scheduleOfAdjustments.line47_totalDeductions.toFixed());
    reconcile(pa.input, ohio.input, { ...paClaimed(paResult), ohioWages: ohioResult.it1040.line1_federalAgi.toFixed(),
      ohioWithholding: ohioResult.it1040.line14_ohioWithholding.toFixed(), ohioResidentCredit: ohioResult.scheduleOfCredits.line39_residentCredit.toFixed() });
  });

  it('2025: rejects the 60000 line 14 that dropped employer B, and verifies B employee and ownership facts', () => {
    const claim = (edit: (packet: ReturnType<typeof paResidentTwoOhioEmployers2025>['pa']) => void) => {
      const { pa } = paResidentTwoOhioEmployers2025();
      edit(pa);
      return () => pa2025(pa);
    };
    const proof = (packet: ReturnType<typeof paResidentTwoOhioEmployers2025>['pa']) => {
      const source = packet.sources.otherStateTaxes.reciprocalOhioRefundSources;
      if (!source) throw new Error('Fictional reciprocal proof required');
      return source;
    };
    expect(claim(packet => { proof(packet).ohioRefundClaim.reciprocityWagesDeducted = '60000'; }))
      .toThrow('Ohio Schedule of Adjustments line 14 must deduct the actual Ohio Box 16 wages in whole dollars');
    expect(claim(packet => { proof(packet).originals.pop(); }))
      .toThrow('every original with actual Ohio wages or withholding needs its proof, including one whose employer withheld no Ohio tax');
    expect(claim(packet => { Object.assign(proof(packet).originals[1] ?? {}, { employeeCompensationOnlyConfirmed: null }); }))
      .toThrow('confirm employee compensation for Ohio services earned while a PA resident');
    expect(claim(packet => { Object.assign(proof(packet).originals[1] ?? {}, { employerOwnership: '' }); })).toThrow('the employer ownership fact is unknown');
    expect(claim(packet => { Object.assign(proof(packet).originals[1] ?? {}, { employerOwnership: 'pass_through_owner_20_percent_or_more' }); }))
      .toThrow('compensation from a pass-through entity owned 20% or more is not covered');
    expect(claim(packet => { Object.assign(proof(packet).originals[1] ?? {}, { ohioWithheld: '0.01' }); }))
      .toThrow('proof Ohio withholding must equal the actual Ohio Box 17 rows in cents');
    // The Ohio return needs employer B's own originals too.
    const { ohio } = paResidentTwoOhioEmployers2025();
    delete (ohio.facts.reciprocalWageSources as { additionalEmployers?: unknown }).additionalEmployers;
    expect(() => ohio2025(ohio.input)).toThrow('one employer original per current W2 in order');
  });

  it('2025 mirror: the Ohio resident PA-40 excludes both PA jobs, including the one that withheld no PA tax', () => {
    const pa = paOhioResidentTwoPennsylvaniaEmployers2025();
    const result = pa2025(pa);
    // PA-40 nonresident: 35000 + 10000 reciprocal compensation excluded, line 1a 0, tax 0, line 13 1074.50 reported 1075, refund 1075.
    expect([result.residencyStatus, result.pa40.compensation.toFixed(), result.pa40.taxLiability.toFixed(), result.pa40.stateWithholding.toFixed(),
      result.refundDisposition.refund.toFixed()]).toEqual(['nonresident', '0', '0', '1075', '1075']);
    const exclusion = calculatePAReciprocalCompensation(pa.input, pa.input.paResidencySources, pa.input.paReciprocitySources);
    expect(exclusion.totalExcludedPACompensation.toFixed()).toBe('45000');
    expect(exclusion.originals.map(original => original.refundSupportStatus)).toEqual(['complete', 'not_requested']);
    // Employer B's PA services need their own segment proof even though B withheld nothing.
    (pa.input.paReciprocitySources as { segments: unknown[] }).segments.pop();
    expect(() => calculatePAReciprocalCompensation(pa.input, pa.input.paResidencySources, pa.input.paReciprocitySources))
      .toThrow('complete reciprocal positive-service segment coverage required');
  });
});

describe('Scenario 2: full-year Ohio resident working in PA', () => {
  it('2025 case B: Ohio taxes all wages and PA refunds its erroneous withholding', () => {
    const { ohio, pa } = ohioResidentPennsylvaniaCommuter2025();
    const ohioResult = ohio2025(ohio);
    const paResult = pa2025(pa);
    expect(ohioResult.it1040.line8c_totalTax.toFixed()).toBe('522');
    expect(ohioResult.it1040.line26_refund.toFixed()).toBe('78');
    // PA-40 nonresident: line 1a 0, line 13 1074.50 rounded to 1075, refund 1075.
    expect(paResult.residencyStatus).toBe('nonresident');
    expect(paResult.pa40.compensation.toFixed()).toBe('0');
    expect(paResult.pa40.taxLiability.toFixed()).toBe('0');
    expect(paResult.pa40.stateWithholding.toFixed()).toBe('1075');
    expect(paResult.refundDisposition.refund.toFixed()).toBe('1075');
    const exclusion = calculatePAReciprocalCompensation(pa.input, pa.input.paResidencySources, pa.input.paReciprocitySources);
    expect(exclusion.totalExcludedPACompensation.toFixed()).toBe('35000');
    expect(exclusion.originals[0]?.refundSupportStatus).toBe('complete');
    reconcile(pa.input, ohio, { ...paClaimed(paResult), ohioWages: ohioResult.it1040.line1_federalAgi.toFixed(), ohioWithholding: ohioResult.it1040.line14_ohioWithholding.toFixed(),
      ohioResidentCredit: ohioResult.scheduleOfCredits.line39_residentCredit.toFixed() });
  });

  it('2025 case A: Ohio withholding only, so the PA-40 has no tax and nothing to refund', () => {
    const { ohio, pa } = ohioResidentPennsylvaniaCommuter2025('0');
    const ohioResult = ohio2025(ohio);
    const paResult = pa2025(pa);
    expect(ohioResult.it1040.line26_refund.toFixed()).toBe('78');
    expect(paResult.pa40.taxLiability.toFixed()).toBe('0');
    expect(paResult.pa40.stateWithholding.toFixed()).toBe('0');
    expect(paResult.pa40.netOverpayment.toFixed()).toBe('0');
    const exclusion = calculatePAReciprocalCompensation(pa.input, pa.input.paResidencySources, pa.input.paReciprocitySources);
    expect(exclusion.originals[0]?.refundSupportStatus).toBe('not_requested');
    reconcile(pa.input, ohio, { ...paClaimed(paResult), ohioWages: ohioResult.it1040.line1_federalAgi.toFixed(), ohioWithholding: ohioResult.it1040.line14_ohioWithholding.toFixed(),
      ohioResidentCredit: ohioResult.scheduleOfCredits.line39_residentCredit.toFixed() });
  });

  it('2026 case B: Ohio draft taxes all wages and the PA draft refunds the PA row', () => {
    const { ohio, pa } = ohioResidentPennsylvaniaCommuterPair2026();
    const ohioResult = calculateOhio2026ReturnDraftFromSources({ taxInput: ohio.input, sources: ohio.sources as unknown });
    const paResult = pa2026(pa);
    expect(ohioResult.incomeTax.toFixed()).toBe('1619');
    expect(ohioResult.refund.toFixed()).toBe('81');
    expect(paResult.pa40.compensation.toFixed()).toBe('0');
    expect(paResult.pa40.stateWithholding.toFixed()).toBe('2303');
    expect(paResult.refundDisposition.refund.toFixed()).toBe('2303');
    reconcile(pa.input, ohio.input, { ...paClaimed(paResult), ohioWages: ohioResult.federalAgi.toFixed(), ohioWithholding: ohioResult.withholding.toFixed(),
      ohioResidentCredit: ohioResult.residentCredit?.toFixed() ?? '0' });
  });

  it('2026 case A: Ohio withholding only; the PA draft has no tax and no refund', () => {
    const { ohio, pa } = ohioResidentPennsylvaniaCommuterPair2026('0');
    const ohioResult = calculateOhio2026ReturnDraftFromSources({ taxInput: ohio.input, sources: ohio.sources as unknown });
    const paResult = pa2026(pa);
    expect(ohioResult.refund.toFixed()).toBe('81');
    expect(paResult.pa40.taxLiability.toFixed()).toBe('0');
    expect(paResult.pa40.netOverpayment.toFixed()).toBe('0');
    reconcile(pa.input, ohio.input, { ...paClaimed(paResult), ohioWages: ohioResult.federalAgi.toFixed(), ohioWithholding: ohioResult.withholding.toFixed(),
      ohioResidentCredit: ohioResult.residentCredit?.toFixed() ?? '0' });
  });
});

describe('Scenario 5: mover from Ohio to PA on July 1 with the same employer, all services in Ohio', () => {
  it('2026: Ohio part-year draft refunds the PA-period withholding and the PA-40 taxes the PA period', () => {
    const ohio = ohioToPennsylvaniaMover2026('50000', '25000');
    const ohioResult = calculateOhio2026ReturnDraftFromSources({ taxInput: ohio.input, sources: ohio.sources as unknown });
    // Ohio: AGI 75000 less 25000 reciprocity wages = 50000; exemption 2150 (40001-80000 tier); tax 332 + 2.75% x 21800 = 931.50,
    // reported 932; withholding 1000 (800 Ohio period, 200 PA period); refund 68. 75000 clears the PA 2026 draft EIC phase-out proof.
    expect(ohioResult.federalAgi.toFixed()).toBe('75000');
    expect(ohioResult.ohioAgi.toFixed()).toBe('50000');
    expect(ohioResult.incomeTax.toFixed()).toBe('932');
    expect(ohioResult.withholding.toFixed()).toBe('1000');
    expect(ohioResult.refund.toFixed()).toBe('68');
    const pa = paMoverFromOriginals(federalOriginals(ohio.input), ohioResult.refund.toFixed(), '50000', '25000');
    const paResult = pa2026(pa);
    // PA: part-year resident compensation 25000; tax 767.50 reported 768; PA row 767.50 reported 768; nothing due.
    expect(paResult.residencyStatus).toBe('part_year');
    expect(paResult.pa40.compensation.toFixed()).toBe('25000');
    expect(paResult.pa40.taxLiability.toFixed()).toBe('768');
    expect(paResult.pa40.stateWithholding.toFixed()).toBe('768');
    expect(paResult.pa40.totalAmountDue.toFixed()).toBe('0');
    expect(paResult.reciprocalOhioRefund?.ohioReciprocityWages.toFixed()).toBe('25000');
    expect(paResult.reciprocalOhioRefund?.expectedOhioRefund.toFixed()).toBe('68');
    expect(paResult.reciprocalOhioRefund?.ohioTax.toFixed()).toBe('932');
    reconcile(pa.input, ohio.input, { ...paClaimed(paResult), ohioWages: ohioResult.federalAgi.toFixed(), ohioWithholding: ohioResult.withholding.toFixed(),
      ohioResidentCredit: ohioResult.residentCredit?.toFixed() ?? '0' });
    // The PA proof must agree with the Ohio return it summarises.
    const wrong = paMoverFromOriginals(federalOriginals(ohio.input), '68', '50000', '25000');
    const proof = wrong.sources.otherStateTaxes.reciprocalOhioRefundSources;
    if (!proof) throw new Error('Fictional proof required');
    proof.ohioRefundClaim.refundRequested = '1001';
    expect(() => pa2026(wrong)).toThrow(/cannot exceed the actual Ohio withholding/);
    const deducted = paMoverFromOriginals(federalOriginals(ohio.input), '68', '50000', '25000');
    const deductedProof = deducted.sources.otherStateTaxes.reciprocalOhioRefundSources;
    if (!deductedProof) throw new Error('Fictional proof required');
    deductedProof.ohioRefundClaim.reciprocityWagesDeducted = '50000';
    expect(() => pa2026(deducted)).toThrow(/compensation paid while a PA resident/);
    const history = paMoverFromOriginals(federalOriginals(ohio.input), '68', '50000', '25000');
    const [row] = history.sources.otherStateTaxes.jurisdictions;
    if (!row) throw new Error('Fictional history required');
    row.taxPaid = '0';
    expect(() => pa2026(history)).toThrow(/Ohio tax kept after the part-year refund/);
  });
});

describe('Scenario 5, 2025: Ohio-to-PA mover on August 1 with one employer (Ohio lane mover-out dates)', () => {
  it('2025: the job moves to a PA worksite with the home', () => {
    // Work location (stated fact): Ohio worksite 1/1-7/31 while an Ohio resident; PA worksite 8/1-12/31 while a PA resident.
    const ohio = ohioToPennsylvaniaMover2025('workMovesToPA');
    const ohioResult = ohio2025(ohio);
    expect(ohioResult.it1040.line1_federalAgi.toFixed()).toBe('62150');
    expect(ohioResult.it1040.line3_ohioAgi.toFixed()).toBe('62150');
    expect(ohioResult.it1040.line4_exemptions.toFixed()).toBe('2150');
    expect(ohioResult.it1040.line8c_totalTax.toFixed()).toBe('1276');
    expect(ohioResult.nonresidentCreditResult?.line18.toFixed()).toBe('24860');
    expect(ohioResult.nonresidentCreditResult?.line19.toFixed()).toBe('0.4');
    expect(ohioResult.nonresidentCreditResult?.line20.toFixed()).toBe('510');
    expect(ohioResult.it1040.line10_taxAfterCredits.toFixed()).toBe('766');
    expect(ohioResult.it1040.line14_ohioWithholding.toFixed()).toBe('700');
    expect(ohioResult.it1040.line22_totalAmountDue.toFixed()).toBe('66');
    const pa = paOhioToPennsylvaniaMover2025(federalOriginals(ohio), 'workMovesToPA', { refund: '0', taxPaid: '766', withheld: '700' });
    const paResult = pa2025(pa);
    expect(paResult.residencyStatus).toBe('part_year');
    expect(paResult.pa40.compensation.toFixed()).toBe('24860');
    expect(paResult.pa40.taxLiability.toFixed()).toBe('763');
    expect(paResult.pa40.stateWithholding.toFixed()).toBe('763');
    expect(paResult.pa40.residentCredit.toFixed()).toBe('0');
    expect(paResult.pa40.totalAmountDue.toFixed()).toBe('0');
    expect(paResult.reciprocalOhioRefund).toBeUndefined();
    reconcile(pa.input, ohio, { ...paClaimed(paResult), ohioWages: ohioResult.it1040.line1_federalAgi.toFixed(),
      ohioWithholding: ohioResult.it1040.line14_ohioWithholding.toFixed(), ohioResidentCredit: '0' });
  });

  it('2025: the job stays in Ohio after the move', () => {
    // Work location (stated fact): Ohio worksite all year; the home moves to PA on 8/1 and Ohio withholding continues.
    const ohio = ohioToPennsylvaniaMover2025('workStaysInOhio');
    // Ohio by hand (Ohio lane, spec state/oh-mover-reciprocity.yaml): Schedule of Adjustments line 14 24860 (booklet p.20,
    // Ohio pay earned while a PA resident); Ohio AGI 62150 - 24860 = 37290; exemption 2400; taxable 34890;
    // tax 342 + 0.0275 x 8840 = 585.10 -> 585; IT NRC column B leaves out line 14 pay (p.35), so line 18 is 0 and no
    // credit; withholding 1200; refund 615.
    const ohioResult = ohio2025(ohio);
    expect([ohioResult.it1040.line1_federalAgi, ohioResult.scheduleOfAdjustments.line14_reciprocityWages, ohioResult.it1040.line3_ohioAgi,
      ohioResult.it1040.line4_exemptions, ohioResult.it1040.line5_ohioTaxableIncome, ohioResult.it1040.line8c_totalTax,
      ohioResult.nonresidentCreditResult?.line18, ohioResult.nonresidentCreditResult?.line20, ohioResult.it1040.line14_ohioWithholding,
      ohioResult.it1040.line26_refund].map(value => value?.toFixed())).toEqual(['62150', '24860', '37290', '2400', '34890', '585', '0', '0', '1200', '615']);
    const pa = paOhioToPennsylvaniaMover2025(federalOriginals(ohio), 'workStaysInOhio', { refund: '615', taxPaid: '585', withheld: '1200' });
    const paResult = pa2025(pa);
    expect(paResult.pa40.compensation.toFixed()).toBe('24860');
    expect(paResult.pa40.taxLiability.toFixed()).toBe('763');
    expect(paResult.pa40.stateWithholding.toFixed()).toBe('763');
    expect(paResult.pa40.residentCredit.toFixed()).toBe('0');
    expect(paResult.pa40.totalAmountDue.toFixed()).toBe('0');
    expect(paResult.reciprocalOhioRefund?.ohioReciprocityWages.toFixed()).toBe('24860');
    expect(paResult.reciprocalOhioRefund?.expectedOhioRefund.toFixed()).toBe('615');
    expect(paResult.reciprocalOhioRefund?.ohioTax.toFixed()).toBe('585');
  });

  it('2025: an Ohio row covering PA-period pay needs the reciprocal refund method', () => {
    const ohio = ohioToPennsylvaniaMover2025('workStaysInOhio');
    const pa = paOhioToPennsylvaniaMover2025(federalOriginals(ohio), 'workMovesToPA', { refund: '0', taxPaid: '585', withheld: '1200' });
    expect(() => pa2025(pa)).toThrow('PA ordinary return composition sources: a part-year prior-home W-2 row may cover only pay for the non-PA domicile period; Ohio withholding on PA-period pay needs the reciprocal refund method');
  });
});

describe('Scenario 6: conflicting facts and unknown versus zero withholding in a pair', () => {
  it('rejects a PA history that disagrees with the Ohio resident home-state withholding', () => {
    for (const recorded of ['0', '600.01', '']) {
      const { pa } = ohioResidentPennsylvaniaCommuter2025();
      const [row] = pa.sources.otherStateTaxes.jurisdictions;
      if (!row) throw new Error('Fictional Ohio history required');
      row.incomeTaxWithheld = recorded;
      expect(() => pa2025(pa), recorded).toThrow(recorded === '' ? /unknown/ : /home-state W-2 withholding must equal the actual home-state account withholding exactly/);
    }
  });

  it('rejects an Ohio-domiciled PA-40 whose reciprocal proof is missing even when Ohio rows are exact', () => {
    const { pa } = ohioResidentPennsylvaniaCommuter2025();
    const { paReciprocitySources: _proof, ...input } = pa.input;
    const bare = { ...pa, input: input as TaxYearInput };
    expect(() => pa2025(bare)).toThrow(/reciprocal compensation requires actual employee and owner exception sources/);
  });
});
