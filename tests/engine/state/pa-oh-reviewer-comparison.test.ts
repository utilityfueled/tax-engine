/** Spec: spec/state/pa-oh-reciprocal-pairs.yaml#reviewer-*. Independent reviewer amounts (derived from official
 * forms without reading the engine) entered where the product admits the facts. Reviewer figures are quoted in the
 * expectations; the engine is never the source of an expected value here. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { calculatePAReciprocalCompensation } from '@/engine/state/pa-reciprocity.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { snapshotPAOrdinaryReturnOriginals } from '@/engine/state/pa-ordinary-return-facts.js';
import { explicitlyReplaceReciprocalW2, reciprocalOhioWageFixture } from '../../fixtures/oh-reciprocal-wage-sources.js';
import { ohioMoverFixture } from '../../fixtures/oh-mover-official-review.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import {
  federalOriginals, ohio2026PaReciprocalCommuter, ohioResidentPennsylvaniaCommuter2026, ohioResidentWageEarner2025, ohioToPennsylvaniaMover2026,
  paMoverFromOriginals, paOhioResidentFromOriginals, paResidentFromOriginals, rebindPAResident,
} from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

const ohio2025 = (input: TaxYearInput) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
/** Box 12 D on a 2026 packet's W-2, re-bound to every original snapshot that holds the W-2. */
function withBox12D<T extends { input: TaxYearInput; sources: unknown }>(packet: T, amount: string): T {
  const w2 = packet.input.w2s[0];
  if (!w2) throw new Error('Fictional W-2 required');
  w2.box12CodeD = amount;
  const { stateLocalSources, ...record } = w2;
  if (stateLocalSources) stateLocalSources.originalW2 = structuredClone(record);
  for (const value of Object.values(packet.sources as Record<string, unknown>))
    if (value && typeof value === 'object' && 'originalW2' in value) Object.assign(value, { originalW2: structuredClone(w2) });
  const reciprocal = packet.input.ohioResidency?.reciprocalWageSources;
  if (reciprocal && 'originalW2' in reciprocal) Object.assign(reciprocal, { originalW2: structuredClone(w2) });
  rebindOhio2026Ordinary(packet as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
  return packet;
}
/** The 2025 reciprocal fixture spreads 2,000.60 of Ohio withholding over payroll; reviewer taxpayer 1 has 1,312.44 = 12 x 109.37. */
function reviewerTaxpayer1Ohio() {
  const t1 = reciprocalOhioWageFixture('68412.37', '1312.44');
  for (const row of t1.facts.reciprocalWageSources.payrollRows) row.ohioWithheld = '109.37';
  return t1;
}
function addPayToW2(input: TaxYearInput, box12CodeD: string) {
  const w2 = input.w2s[0], reporting = w2?.stateLocalSources;
  if (!w2 || !reporting) throw new Error('Fictional W-2 required');
  w2.box12CodeD = box12CodeD;
  const { stateLocalSources: _rows, ...record } = w2;
  reporting.originalW2 = structuredClone(record);
}

/** Reviewer taxpayer 1, 2025 PA side, exact facts: Box 1 68,412.37, Box 2 6,104.00, Box 3 and 5 72,012.37, Box 12 D 3,600,
 * one OH row 68,412.37 / 1,312.44, 1099-INT 211.84. PA payroll pays Box 5 for Ohio services. */
function reviewerTaxpayer1PA() {
  const originals = federalOriginals(reciprocalOhioWageFixture('68412.37', '1312.44').input);
  const w2 = originals.w2s[0], rows = w2?.stateLocalSources, ohioRow = rows?.stateRows.find(row => row.state === 'OH');
  if (!w2 || !rows || !ohioRow) throw new Error('Fictional W-2 required');
  Object.assign(w2, { federalWithheld: '6104.00', socialSecurityWages: '72012.37', socialSecurityWithheld: '4464.77', medicareWages: '72012.37',
    medicareWithheld: '1044.18', box12CodeD: '3600.00', state: 'OH', stateWages: '68412.37', stateTaxWithheld: '1312.44' });
  const { stateLocalSources: _rows, ...record } = w2;
  Object.assign(rows, { originalW2: structuredClone(record), stateReporting: 'single', stateRows: [{ ...ohioRow, printedRow: 1 }] });
  const bank = { taxYear: 2025, payer: 'Fictional Keystone Savings Bank', payerTin: '25-0000101', accountReference: 'fictional-t1-savings', accountHolder: 'primary' as const,
    interestIncome: '211.84', earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0', federalWithheld: '0', foreignTaxPaid: '0', taxExemptInterest: '0',
    privateActivityBondInterest: '0', paDirectObligationInterest: '0', state: 'PA', stateWithheld: '0' };
  originals.form1099Int = [bank];
  const pa = paResidentFromOriginals(originals, { remainingTax: '2217', otherState: 'ohio_reciprocal_refund' });
  const residency = pa.input.paResidencySources as { wages: Array<{ payroll: Array<Record<string, string>> }>; interest: unknown[] };
  Object.assign(residency.wages[0]?.payroll[0] ?? {}, { grossCompensation: '72012.37', outsidePAServicesCompensation: '72012.37' });
  residency.interest = [{ originalIndex: 0, sourceTaxYear: 2025, sourceReference: 'Fictional Keystone 1099-INT', sourceFactsConfirmed: true, original: structuredClone(bank),
    ordinaryPersonalBankInterestConfirmed: true, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    credits: [{ creditedOn: '2025-12-31', amount: '211.84', sourceReference: 'Fictional year-end savings credit' }] }];
  pa.facts.originalFederalSources = snapshotPAOrdinaryReturnOriginals(pa.input);
  pa.sources.originalFederalSources = snapshotPAOrdinaryReturnOriginals(pa.input);
  return pa;
}

type W2Row = NonNullable<TaxYearInput['w2s'][number]['stateLocalSources']>['stateRows'][number];
/** Set reviewer W-2 boxes on federal originals and rebind the W-2 state-row snapshot; rows replace the printed state rows. */
function setW2(originals: TaxYearInput, boxes: Record<string, string>, rows?: (current: W2Row[]) => W2Row[]) {
  const w2 = originals.w2s[0], reporting = w2?.stateLocalSources;
  if (!w2 || !reporting) throw new Error('Fictional W-2 required');
  Object.assign(w2, boxes);
  const { stateLocalSources: _rows, ...record } = w2;
  reporting.originalW2 = structuredClone(record);
  if (rows) {
    reporting.stateRows = rows(reporting.stateRows).map((row, index) => ({ ...row, printedRow: index + 1 }));
    reporting.stateReporting = reporting.stateRows.length > 1 ? 'multiple' : 'single';
  }
  return originals;
}
type PAPacket = { input: TaxYearInput & Record<string, unknown>; facts: { originalFederalSources: unknown }; sources: { originalFederalSources: unknown } };
/** One bank 1099-INT on the PA residency source with its dated credits, then rebind the PA snapshots. */
function withPAInterest<T extends PAPacket>(pa: T, credits: Array<[string, string]>): T {
  const [bank] = pa.input.form1099Int;
  if (!bank) throw new Error('Fictional 1099-INT required');
  (pa.input.paResidencySources as { interest: unknown[] }).interest = [{ originalIndex: 0, sourceTaxYear: pa.input.taxpayer.taxYear,
    sourceReference: 'Fictional bank 1099-INT', sourceFactsConfirmed: true, original: structuredClone(bank), ordinaryPersonalBankInterestConfirmed: true,
    currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    credits: credits.map(([creditedOn, amount], index) => ({ creditedOn, amount, sourceReference: `Fictional bank credit ${index + 1}` })) }];
  pa.facts.originalFederalSources = snapshotPAOrdinaryReturnOriginals(pa.input);
  pa.sources.originalFederalSources = snapshotPAOrdinaryReturnOriginals(pa.input);
  return pa;
}
const withoutHeader = (input: TaxYearInput) => {
  const { ohioReturnHeaderSources: _header, ...rest } = input as TaxYearInput & { ohioReturnHeaderSources?: unknown };
  return federalOriginals(rest as TaxYearInput);
};
/** Reviewer taxpayer 3 Ohio originals (Boardman resident, Hermitage PA job; prior 2024 IT 1040 liability 1,032). */
function reviewerTaxpayer3Ohio() {
  const input = ohioMoverFixture({ status: 'full_year_resident', periods: [{ from: '2025-01-01', to: '2025-12-31', domicileState: 'OH' }],
    wages: '57840.92', rows: [{ state: 'PA', wages: '60240.92', withheld: '1849.40' }], residentWages: '57840.92', nonresidentOhioWages: '0',
    interest: { amount: '141.48', residentAmount: '141.48' }, box12: { box12CodeD: '2400' },
    mailing: { street: '7340 FICTIONAL GLENWOOD AVE', city: 'Boardman', state: 'OH', zip: '44512' }, balanceDue: '1213' });
  const t = input.taxpayer.primary;
  Object.assign(input.ohioPayments, { priorReturn: { status: 'filed_return', taxYear: 2024, returnType: 'it1040', periodStart: '2024-01-01', periodEnd: '2024-12-31',
    filingStatus: 'single', owners: [{ accountHolder: 'primary', name: `${t.firstName} ${t.lastName}`, ssn: t.ssn }], returnKind: 'original',
    filedDate: '2025-04-15', filingExtension: { kind: 'none' }, line10: '1032', line16: '0', electedCreditCarryforward: '0', sourceReference: 'Fictional 2024 IT 1040' } });
  return input;
}
/** Reviewer taxpayer 5 Ohio originals (Poland OH through 7/11, Hermitage PA from 7/12, Youngstown job all year). */
const reviewerTaxpayer5Ohio = (box12: Record<string, string>) => ohioMoverFixture({ status: 'part_year_resident',
  periods: [{ from: '2025-01-01', to: '2025-07-11', domicileState: 'OH' }, { from: '2025-07-12', to: '2025-12-31', domicileState: 'PA' }],
  wages: '74880', rows: [{ state: 'OH', wages: '74880', withheld: '1688.12' }], residentWages: '38204.62', nonresidentOhioWages: '36675.38',
  interest: { amount: '354.36', residentAmount: '128.11' }, box12, mailing: { street: '2715 FICTIONAL LAMOR RD', city: 'Hermitage', state: 'PA', zip: '16148' } });

describe('Reviewer taxpayer 4: Ohio resident working in PA, correct Ohio withholding', () => {
  it('2025 Ohio IT 1040 matches the reviewer: tax 922, withholding 941, refund 19; PA-40 has no PA income', () => {
    const ohio = ohioResidentWageEarner2025('49300.80', '941.27');
    const result = ohio2025(ohio);
    // Line 1 is the cents federal AGI rounded once (spec: state/oh-cents-source-rounding.yaml), the reviewer's printed figure.
    expect(result.it1040.line1_federalAgi.toFixed()).toBe('49301');
    expect(result.it1040.line1_federalAgi.toDecimalPlaces(0).toFixed()).toBe('49301');
    expect(result.it1040.line3_ohioAgi.toDecimalPlaces(0).toFixed()).toBe('49301');
    expect(result.it1040.line4_exemptions?.toFixed() ?? '2150').toBe('2150');
    expect(result.it1040.line8c_totalTax.toFixed()).toBe('922');
    expect(result.it1040.line14_ohioWithholding.toFixed()).toBe('941');
    expect(result.it1040.line26_refund.toFixed()).toBe('19');
    expect(result.scheduleOfCredits.line39_residentCredit.toFixed()).toBe('0');
    // Reviewer: PA-40 not required (PA taxable income 0). The product, if asked, prints 0 tax and no refund.
    const { ohioReturnHeaderSources: _header, ...withoutHeader } = ohio;
    const pa = paOhioResidentFromOriginals(federalOriginals(withoutHeader as TaxYearInput), '922');
    const paResult = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    expect(paResult.pa40.compensation.toFixed()).toBe('0');
    expect(paResult.pa40.taxLiability.toFixed()).toBe('0');
    expect(paResult.pa40.netOverpayment.toFixed()).toBe('0');
  });

  it('2026 Ohio draft matches the reviewer: tax 912, withholding 941, refund 29', () => {
    const ohio = ohioResidentPennsylvaniaCommuter2026('0', '49300.80', '941.27');
    const result = calculateOhio2026ReturnDraftFromSources({ taxInput: ohio.input, sources: ohio.sources as unknown });
    expect(result.ohioAgi.toFixed()).toBe('49301');
    expect(result.exemptions.toFixed()).toBe('2150');
    expect(result.incomeTax.toFixed()).toBe('912');
    expect(result.withholding.toFixed()).toBe('941');
    expect(result.refund.toFixed()).toBe('29');
  });
});

describe('Reviewer taxpayers 1, 2, 3 and 5 with Box 12 D admitted on both sides', () => {
  it('matches the reviewer 2025 PA-40 for taxpayer 1 with Box 12 D: 1a 72012, interest 212, tax 2217, REV-1630 93, due 2310', () => {
    const pa = reviewerTaxpayer1PA();
    const r = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    // Reviewer: 1a = Box 5 72,012.37 -> 72012; line 2 211.84 -> 212; line 9 and 11 72224; line 12 72224 x 3.07% = 2217.2768 -> 2217;
    // line 13 0; line 22 G-L 0; line 26 2217; REV-1630 per-installment 499 x days x 0.000192 -> 93; line 28 2310.
    expect([r.pa40.compensation, r.pa40.interest, r.pa40.totalPATaxableIncome, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.residentCredit,
      r.pa40.taxDue, r.rev1630.totalInterest, r.pa40.totalAmountDue].map(value => value.toFixed()))
      .toEqual(['72012', '212', '72224', '2217', '0', '0', '2217', '93', '2310']);
    // The Ohio claim the PA proof binds: Schedule of Adjustments line 14 is Box 1 (68,412), not Box 5; refund 1,312.
    expect([r.reciprocalOhioRefund?.ohioReciprocityWages.toFixed(), r.reciprocalOhioRefund?.expectedOhioRefund.toFixed()]).toEqual(['68412', '1312']);
  });

  it('matches the reviewer 2025 Ohio refund for taxpayer 1 from its exact OH-row-only W-2; the interest stays outside the reciprocal method', () => {
    // The reviewer's exact W-2: one OH row 68,412.37 / 1,312.44 and Box 12 D 3,600 (admitted, spec oh-w2-box12-retirement-codes.yaml#reciprocal-2025:
    // Box 1 already excludes it, so line 1 and line 14 stay Box 1). No PA row is needed (spec pa-oh-reciprocal-pairs.yaml#ohio-row-only-2025).
    const exact = reviewerTaxpayer1Ohio();
    addPayToW2(exact.input, '3600');
    const rows = exact.input.w2s[0]?.stateLocalSources;
    if (!rows) throw new Error('Fictional rows required');
    Object.assign(exact.input.w2s[0] ?? {}, { state: 'OH', stateWages: '68412.37', stateTaxWithheld: '1312.44' });
    Object.assign(rows, { stateReporting: 'single', stateRows: rows.stateRows.filter(row => row.state === 'OH').map(row => ({ ...row, printedRow: 1 })) });
    explicitlyReplaceReciprocalW2(exact);
    const result = ohio2025(exact.input);
    // Reviewer: line 14 68,412, withholding 1,312, tax 0, refund 1,312. Its line 1 68,624 and line 3 212 include the 211.84 interest,
    // which the reciprocal method refuses (pa-oh-adversarial-triage.test.ts F6), so this run carries wages only.
    expect([result.it1040.line1_federalAgi, result.scheduleOfAdjustments.line47_totalDeductions, result.it1040.line3_ohioAgi, result.it1040.line8c_totalTax,
      result.it1040.line14_ohioWithholding, result.it1040.line26_refund].map(value => value.toFixed())).toEqual(['68412', '68412', '0', '0', '1312', '1312']);
    // A PA row printed at Box 1 beside Box 12 D contradicts PA compensation (Box 1 plus deferrals) and is refused.
    const fixtureShape = reviewerTaxpayer1Ohio();
    addPayToW2(fixtureShape.input, '3600');
    explicitlyReplaceReciprocalW2(fixtureShape);
    expect(() => ohio2025(fixtureShape.input)).toThrow('at most one PA row equal to Box 1 plus Box 12 elective deferrals');
  });

  it('matches the reviewer 2025 Ohio IT 1040 for taxpayer 3 with Box 12 D: tax 1161, IT/SD 2210 interest 52, due 1213', () => {
    // Taxpayer 3: Ohio resident, Hermitage PA job. Box 1 57,840.92, Box 12 D 2,400, PA row 60,240.92 / 1,849.40 (no Ohio row),
    // 1099-INT 141.48, federal AGI 57,982.40. Prior 2024 IT 1040 line 10 - line 16 = 1,032, filed on time.
    const input = reviewerTaxpayer3Ohio();
    const result = ohio2025(input).it1040;
    // Line 1 is the cents federal AGI rounded once (spec state/oh-cents-source-rounding.yaml), as the reviewer prints it.
    expect(result.line1_federalAgi.toFixed()).toBe('57982');
    expect(result.line3_ohioAgi.toFixed()).toBe('57982');
    expect(result.line4_exemptions.toFixed()).toBe('2150');
    expect(result.line8c_totalTax.toFixed()).toBe('1161');
    expect(result.line10_taxAfterCredits.toFixed()).toBe('1161');
    expect(result.line11_underpaymentPenalty.toFixed()).toBe('52');
    expect(result.line14_ohioWithholding.toFixed()).toBe('0');
    expect(result.line22_totalAmountDue.toFixed()).toBe('1213');
    expect(result.line26_refund.toFixed()).toBe('0');
  });

  it('matches the reviewer 2025 PA-40 for taxpayer 2 with Box 12 D: 1a 86406, interest 95, tax 2656, withholding 2653, due 3', () => {
    // Taxpayer 2: Sharon PA resident, Warren OH job, PA withheld correctly. Box 1 81,906.15, Box 5 and PA Box 16 86,406.15, D 4,500,
    // PA Box 17 2,652.67, no Ohio row; 1099-INT 95.10. No Ohio return (booklet p. 12 filing exception).
    const originals = setW2(federalOriginals(reciprocalOhioWageFixture('81906.15', '0').input), { socialSecurityWages: '86406.15', socialSecurityWithheld: '5357.18',
      medicareWages: '86406.15', medicareWithheld: '1252.89', box12CodeD: '4500.00', state: 'PA', stateWages: '86406.15', stateTaxWithheld: '2652.67' },
    rows => rows.filter(row => row.state === 'PA').map(row => ({ ...row, wages: '86406.15', withheld: '2652.67' })));
    originals.form1099Int = [{ ...structuredClone(reviewerTaxpayer3Ohio().form1099Int[0]), payer: 'Fictional Shenango Valley FCU', interestIncome: '95.10',
      state: 'PA', paDirectObligationInterest: '0' } as TaxYearInput['form1099Int'][number]];
    const pa = withPAInterest(paResidentFromOriginals(originals, { remainingTax: '3', otherState: 'none_paid' }), [['2025-12-31', '95.10']]);
    Object.assign((pa.input.paResidencySources as { wages: Array<{ payroll: Array<Record<string, string>> }> }).wages[0]?.payroll[0] ?? {},
      { grossCompensation: '86406.15', outsidePAServicesCompensation: '86406.15' });
    rebindPAResident(pa);
    const r = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    // Reviewer: 1a 86,406; 2 95; 9 and 11 86,501; 12 86,501 x 3.07% = 2655.5807 -> 2,656; 13 2,653; 26 3; 27 blank; 28 3.
    expect([r.pa40.compensation, r.pa40.interest, r.pa40.totalPATaxableIncome, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.residentCredit,
      r.pa40.taxDue, r.rev1630.totalInterest, r.pa40.totalAmountDue].map(value => value.toFixed()))
      .toEqual(['86406', '95', '86501', '2656', '2653', '0', '3', '0', '3']);
  });

  it('matches the reviewer 2025 PA-40 for taxpayer 3 with Box 12 D: nonresident, 1a 0, withholding 1849 refunded', () => {
    // PA copy carries the reviewer Box 3 and 5 (60,240.92); the Ohio return reads Box 1 only.
    const originals = setW2(withoutHeader(reviewerTaxpayer3Ohio()), { socialSecurityWages: '60240.92', medicareWages: '60240.92' });
    const pa = paOhioResidentFromOriginals(originals, '1161');
    const residency = pa.input.paResidencySources as { wages: Array<{ payroll: Array<Record<string, string>> }> };
    const reciprocity = pa.input.paReciprocitySources as { segments: Array<{ actualPayroll: Record<string, string> }> };
    const box5 = { grossCompensation: '60240.92', paServicesCompensation: '60240.92' };
    Object.assign(residency.wages[0]?.payroll[0] ?? {}, box5);
    Object.assign(reciprocity.segments[0]?.actualPayroll ?? {}, box5);
    withPAInterest(pa, [['2025-12-31', '141.48']]);
    const r = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    // Reviewer: N / 99999; 1a 0 (reciprocal); 2 0 (Ohio-resident interest is not PA-source); 12 0; 13 1,849; 29 and 30 1,849.
    expect([r.residencyStatus, ...[r.pa40.compensation, r.pa40.interest, r.pa40.taxLiability, r.pa40.stateWithholding, r.refundDisposition.refund].map(value => value.toFixed())])
      .toEqual(['nonresident', '0', '0', '0', '1849', '1849']);
    expect(calculatePAReciprocalCompensation(pa.input, pa.input.paResidencySources, pa.input.paReciprocitySources).totalExcludedPACompensation.toFixed()).toBe('60240.92');
  });

  it('matches the reviewer 2025 PA-40 for taxpayer 5 with Box 12 D through line 12 (1a 38145, tax 1178) and keeps four REV-1630 installments (48, due 1226)', () => {
    // PA-period pay on the Box 5 basis: 36,675.38 + 1,470 = 38,145.38; Ohio period 38,204.62 + 1,530 = 39,734.62. Interest 128.11 to 7/11, 226.25 after.
    const originals = setW2(withoutHeader(reviewerTaxpayer5Ohio({ box12CodeD: '3000' })), { socialSecurityWages: '77880.00', medicareWages: '77880.00' });
    const pa = withPAInterest(paMoverFromOriginals(originals, '1072', '39734.62', '38145.38', { ohThrough: '2025-07-11' }),
      [['2025-07-11', '128.11'], ['2025-12-31', '226.25']]);
    const proof = pa.sources.otherStateTaxes.reciprocalOhioRefundSources;
    if (!proof?.originals[0]) throw new Error('Fictional proof required');
    pa.facts.timing.remainingTaxPayment = { status: 'expected_payment', date: '2026-04-15', amountAppliedToTax: '1178', sourceReference: 'Fictional planned PA balance payment' };
    // Ohio line 14 deducts Box 1 wages paid while a PA resident (36,675.38 -> 36,675), not the PA payroll that includes the deferral.
    expect(() => calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources)).toThrow('a mover whose W-2 has Box 12 elective deferrals needs the Box 1 wages paid while a PA resident');
    proof.ohioRefundClaim.reciprocityWagesDeducted = '36675';
    // Bounded by the PA-period payroll and that payroll less all of the year's deferrals (38,145.38 - 3,000 = 35,145.38).
    for (const outside of ['35145.37', '38145.39']) {
      Object.assign(proof.originals[0], { paPeriodFederalWages: outside });
      expect(() => calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources)).toThrow('less no more than the W-2 Box 12 elective deferrals');
    }
    Object.assign(proof.originals[0], { paPeriodFederalWages: '36675.38' });
    const r = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    // Reviewer: P 2025/07/12-12/31; 1a 38,145; 2 226; 9 and 11 38,371; 12 38,371 x 3.07% = 1177.9897 -> 1,178; 13 0; 22 0. Agree.
    // REV-1630 disagrees: the reviewer used two installments (columns c and d, 530 each) -> 31, due 1,209. The 2025 REV-1630
    // instructions (SHA256 49438a97...0112) say "Divide Line 4 by 4 and enter the amount in each of the four Columns a through d";
    // fewer periods apply only under the special exception, which needs a PA-40 ES (I) and the full payment in the first required
    // period. Taxpayer 5 made none, so four columns: 1,178 x 0.90 / 4 = 265; 265 x 0.000192 x (260, 105 | 198, 105 | 107, 105 | 90)
    // days, each rounded as the reviewer does = 13 + 5 + 10 + 5 + 5 + 5 + 5 = 48; due 1,178 + 48 = 1,226.
    // Ohio claim: line 14 36,675, refund 1,072, Ohio tax kept 1,688 - 1,072 = 616 (reviewer IT 1040 line 10 616, line 26 1,072).
    expect([r.residencyStatus, ...[r.pa40.compensation, r.pa40.interest, r.pa40.totalPATaxableIncome, r.pa40.taxLiability, r.pa40.stateWithholding,
      r.pa40.residentCredit, r.rev1630.totalInterest, r.pa40.totalAmountDue].map(value => value.toFixed())])
      .toEqual(['part_year', '38145', '226', '38371', '1178', '0', '0', '48', '1226']);
    expect([r.reciprocalOhioRefund?.ohioReciprocityWages, r.reciprocalOhioRefund?.expectedOhioRefund, r.reciprocalOhioRefund?.ohioTax].map(value => value?.toFixed()))
      .toEqual(['36675', '1072', '616']);
  });

  it('calculates reviewer taxpayer 5 in 2025 with line 14 for the PA period, with and without Box 12 D', () => {
    // Taxpayer 5: Ohio home through 7/11, PA from 7/12, Youngstown job all year; Box 1 74,880, Box 12 D 3,000, OH row 74,880 / 1,688.12.
    const build = reviewerTaxpayer5Ohio;
    for (const box12 of [{ box12CodeD: '3000' }, {}]) {
      // Ohio lane (spec state/oh-mover-reciprocity.yaml), by hand: line 1 75,234; line 14 = Ohio pay earned while a PA
      // resident 36,675.38 -> 36,675 (booklet p.20); Ohio AGI 38,559; exemption 2,400; taxable 36,159; tax 342 + 0.0275 x
      // 10,109 = 620.00 -> 620; IT NRC line 17 38,333 (Ohio-period wages and interest), line 18 226, ratio 226 / 38,559 =
      // .0058 (four places, truncated), credit 620 x .0058 = 3.60 -> 4; tax 616; withholding 1,688; refund 1,072 (reviewer: line 14 36,675, line 10 616,
      // line 26 1,072).
      const o = ohio2025(build(box12));
      expect([o.it1040.line1_federalAgi, o.scheduleOfAdjustments.line14_reciprocityWages, o.it1040.line3_ohioAgi, o.it1040.line4_exemptions,
        o.it1040.line5_ohioTaxableIncome, o.it1040.line8c_totalTax, o.nonresidentCreditResult?.line17, o.nonresidentCreditResult?.line18,
        o.nonresidentCreditResult?.line20, o.it1040.line10_taxAfterCredits, o.it1040.line14_ohioWithholding, o.it1040.line26_refund].map(value => value?.toFixed()))
        .toEqual(['75234', '36675', '38559', '2400', '36159', '620', '38333', '226', '4', '616', '1688', '1072']);
    }
  });

  it('admits Box 12 D on the 2026 Ohio drafts for reviewer taxpayers 1 and 5 and holds taxpayer 3 for its balance due', () => {
    // Taxpayer 1 wages only (the fixture has no 1099-INT): Ohio AGI 0, tax 0, withholding 1,312, refund 1,312 as the reviewer.
    const t1 = withBox12D(ohio2026PaReciprocalCommuter('68412.37', '1312.44'), '3600');
    const r1 = calculateOhio2026ReturnDraftFromSources({ taxInput: t1.input, sources: t1.sources as unknown });
    expect([r1.ohioAgi.toFixed(), r1.incomeTax.toFixed(), r1.withholding.toFixed(), r1.refund.toFixed()]).toEqual(['0', '0', '1312', '1312']);
    // Taxpayer 5 wages only, on the fixture's 800 / 200 Ohio withholding: Box 12 D changes nothing (Box 1 already excludes it).
    const base = ohioToPennsylvaniaMover2026('38204.62', '36675.38', '0');
    const t5 = withBox12D(ohioToPennsylvaniaMover2026('38204.62', '36675.38', '0'), '3000');
    const plain = calculateOhio2026ReturnDraftFromSources({ taxInput: base.input, sources: base.sources as unknown });
    const deferred = calculateOhio2026ReturnDraftFromSources({ taxInput: t5.input, sources: t5.sources as unknown });
    // Ohio AGI 74,880 - 36,675.38 = 38,204.62 (38,205); exemption 2,400; 332 + 2.75% x (35,804.62 - 26,050) = 600.25, reported 600.
    expect([deferred.ohioAgi.toFixed(), deferred.exemptions.toFixed(), deferred.incomeTax.toFixed()]).toEqual(['38205', '2400', '600']);
    expect(deferred.incomeTax.toFixed()).toBe(plain.incomeTax.toFixed());
    // Taxpayer 3 (PA withheld, no Ohio withholding, balance 1,151 + 2210 interest 48) needs a 2026 payment method.
    const t3 = withBox12D(ohioResidentPennsylvaniaCommuter2026('1849.40', '57840.92', '0'), '2400');
    expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: t3.input, sources: t3.sources as unknown }))
      .toThrow('Ohio2026 ordinary actual sources: actual withholding coverage requires its separate payment method');
  });
});

describe('Ohio IT 1040 line 1 rounding (booklet p.7: round all figures; exemption bands on p.17 are whole-dollar MAGI)', () => {
  it('rounds a cents federal AGI once on line 1 so 40,000.40 takes the 2,400 exemption tier', () => {
    // The Ohio lane's round two (abaf2034, spec state/oh-cents-source-rounding.yaml) rounds line 1 once, which settles the
    // disagreement recorded earlier (aea07797 kept cents and gave exemption 2,150, tax 667, refund 33).
    // Hand-derived: line 1 40,000; MAGI 40,000 <= 40,000, exemption 2,400; 342 + 2.75% x (37,600 - 26,050) = 659.625, reported 660; refund 700 - 660 = 40.
    const input = ohioResidentWageEarner2025('40000.40', '700');
    const result = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
    expect(result.it1040.line1_federalAgi.toFixed()).toBe('40000');
    expect(result.it1040.line4_exemptions.toFixed()).toBe('2400');
    expect(result.it1040.line8c_totalTax.toFixed()).toBe('660');
    expect(result.it1040.line26_refund.toFixed()).toBe('40');
  });
});
