/** Spec: state/pa-oh-reciprocal-pairs.yaml (employer-entity-2025, ohio-row-only-2025, non-ohio-w2-2025, reciprocal-limits-2026)
 * and state/oh-pa-reciprocal-withholding-refund.yaml#ohio-balance-due-2026. Each lead of the independent adversarial review
 * is run with the reviewer's inputs. Fictional taxpayers; expected amounts are derived by hand in the spec. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { explicitlyReplaceReciprocalW2, rebindReciprocalOuter } from '../../fixtures/oh-reciprocal-wage-sources.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import {
  federalOriginals, ohio2026PaReciprocalCommuter, ohioResidentPennsylvaniaCommuter2026, ohioToPennsylvaniaMover2026, paOhioResidentFromOriginals,
  paResidentFromOriginals, paResidentOhioCommuter2025,
} from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 3, 16, 12)));
afterEach(() => vi.useRealTimers());

type W2 = TaxYearInput['w2s'][number];
const ohio2025 = (input: TaxYearInput) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
/** Ohio line 1, Schedule of Adjustments total deductions (line 14 only here), Ohio AGI, tax, withholding, refund. */
const ohioLines = (input: TaxYearInput) => {
  const r = ohio2025(input);
  return [r.it1040.line1_federalAgi, r.scheduleOfAdjustments.line47_totalDeductions, r.it1040.line3_ohioAgi, r.it1040.line8c_totalTax,
    r.it1040.line14_ohioWithholding, r.it1040.line26_refund].map(value => value.toFixed());
};
const ohio2026 = (p: { input: TaxYearInput; sources: unknown }) => calculateOhio2026ReturnDraftFromSources({ taxInput: p.input, sources: p.sources });
/** 1B Ohio packet with the employer entity original patched; undefined removes a key. */
function withEntity(patch: Record<string, unknown>) {
  const { ohio } = paResidentOhioCommuter2025();
  const entity = ohio.facts.reciprocalWageSources.employerEntityOriginal as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) if (value === undefined) delete entity[key]; else entity[key] = value;
  return ohio;
}
/** Keep only the W-2's OH row, as an employer that never registered for PA withholding prints it. */
function ohioRowOnly(w2: W2) {
  const rows = w2.stateLocalSources;
  if (!rows) throw new Error('Fictional W-2 rows required');
  Object.assign(w2, { state: 'OH', stateWages: w2.wages, stateTaxWithheld: rows.stateRows.find(row => row.state === 'OH')?.withheld });
  Object.assign(rows, { stateReporting: 'single', stateRows: rows.stateRows.filter(row => row.state === 'OH').map(row => ({ ...row, printedRow: 1 })) });
}

describe('F3: Ohio line 14 follows the employee ownership, not the employer legal form (2025)', () => {
  it('admits an ordinary employee of an LLC taxed as a partnership, and of a government employer, on the 1B refund claim', () => {
    // Spec employer-entity-2025: same arithmetic as pair-1b-2025. Line 1 60000, line 14 60000, Ohio AGI 0, tax 0, withholding 2001, refund 2001.
    const llc = withEntity({ entityType: 'pass_through_entity', notPassThroughOrPEOConfirmed: undefined, notPEOConfirmed: true, employeeOwnership: 'not_owner' });
    expect(ohioLines(llc.input)).toEqual(['60000', '60000', '0', '0', '2001', '2001']);
    const minority = withEntity({ entityType: 'pass_through_entity', notPassThroughOrPEOConfirmed: undefined, notPEOConfirmed: true, employeeOwnership: 'owner_below_20_percent' });
    expect(ohioLines(minority.input)).toEqual(['60000', '60000', '0', '0', '2001', '2001']);
    const government = withEntity({ entityType: 'government', notPassThroughOrPEOConfirmed: undefined, notPEOConfirmed: true, employeeOwnership: 'not_owner' });
    expect(ohioLines(government.input)).toEqual(['60000', '60000', '0', '0', '2001', '2001']);
    // The PA side of the same pair already keys on ownership (not_pass_through_owner): PA tax 1842, due 1919.
    const { pa } = paResidentOhioCommuter2025();
    expect(calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources).pa40.totalAmountDue.toFixed()).toBe('1919');
  });

  it('rejects a 20%-or-more owner of a pass-through employer and an employer without ownership or PEO facts', () => {
    const owner = 'compensation of a 20 percent or more owner of a pass-through employer is not reciprocity compensation on Schedule of Adjustments line 14';
    expect(() => ohioLines(withEntity({ entityType: 'pass_through_entity', notPassThroughOrPEOConfirmed: undefined, notPEOConfirmed: true,
      employeeOwnership: 'owner_20_percent_or_more' }).input)).toThrow(owner);
    expect(() => ohioLines(withEntity({ entityType: 'pass_through_20_percent_owner' }).input)).toThrow(owner);
    expect(() => ohioLines(withEntity({ entityType: 'pass_through_entity' }).input)).toThrow('confirm the employee ownership of the employer and that the W2 employer is not a PEO');
    expect(() => ohioLines(withEntity({ entityType: 'government', notPassThroughOrPEOConfirmed: undefined, notPEOConfirmed: true,
      employeeOwnership: 'owner_below_20_percent' }).input)).toThrow('a government or tax-exempt employer has no owners');
    expect(() => ohioLines(withEntity({ notPassThroughOrPEOConfirmed: undefined }).input)).toThrow('confirm that the C corporation W2 employer is not a PEO');
  });

  it('2026: the Ohio employee methods admit any employer form and hold a 20% pass-through owner (Ohio lane, spec state/oh-employee-entity.yaml)', () => {
    const reciprocal = ohio2026PaReciprocalCommuter('75000', '1000');
    for (const holder of [reciprocal.sources.reciprocalWageSources, reciprocal.input.ohioResidency?.reciprocalWageSources])
      Object.assign(holder?.employerEntityOriginal ?? {}, { entityType: 'pass_through_20_percent_owner' });
    expect(() => ohio2026(reciprocal)).toThrow('compensation of a 20 percent or more owner of a pass-through employer does not qualify for the reciprocity wage deduction and needs the pass-through owner method');
    const refund = ohioResidentPennsylvaniaCommuter2026();
    Object.assign(refund.sources.employmentOriginals[0] ?? {}, { entityType: 'pass_through_entity' });
    expect(() => ohio2026(refund)).toThrow('confirm the employee ownership of the employer and that the W-2 employer is not a PEO');
  });
});

describe('F2 and F7: the 2025 Ohio refund claim needs only the Ohio row', () => {
  it('computes both returns from a W-2 that prints only the Ohio row', () => {
    const { ohio } = paResidentOhioCommuter2025();
    const w2 = ohio.input.w2s[0];
    if (!w2) throw new Error('Fictional W-2 required');
    ohioRowOnly(w2);
    explicitlyReplaceReciprocalW2(ohio);
    // Spec ohio-row-only-2025: pair-1b-2025 amounts. Ohio 60000 / 60000 / 0 / 0 / 2001 / 2001.
    expect(ohioLines(ohio.input)).toEqual(['60000', '60000', '0', '0', '2001', '2001']);
    const pa = paResidentFromOriginals(federalOriginals(ohio.input), { remainingTax: '1842', otherState: 'ohio_reciprocal_refund' });
    const r = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    // PA 60000.25 -> 60000 x 3.07% = 1842; no PA withholding; REV-1630 77; due 1919. The Ohio claim is line 14 60000, refund 2001.
    expect([r.pa40.compensation, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.residentCredit, r.pa40.totalAmountDue].map(value => value.toFixed()))
      .toEqual(['60000', '1842', '0', '0', '1919']);
    expect([r.reciprocalOhioRefund?.ohioReciprocityWages.toFixed(), r.reciprocalOhioRefund?.expectedOhioRefund.toFixed()]).toEqual(['60000', '2001']);
    expect(pa.input.w2s[0]).toEqual(ohio.input.w2s[0]);
  });

  it('reads a printed PA row as PA compensation: Box 1 plus Box 12 elective deferrals', () => {
    const build = (paRowWages: string) => {
      const { ohio } = paResidentOhioCommuter2025();
      const w2 = ohio.input.w2s[0], rows = w2?.stateLocalSources;
      const paRow = rows?.stateRows.find(row => row.state === 'PA');
      if (!w2 || !paRow) throw new Error('Fictional W-2 rows required');
      // Box 1 60000.25 after a 3000.00 401(k) deferral; Box 3 and 5 63000.25.
      Object.assign(w2, { box12CodeD: '3000.00', socialSecurityWages: '63000.25', medicareWages: '63000.25', stateWages: paRowWages });
      paRow.wages = paRowWages;
      explicitlyReplaceReciprocalW2(ohio);
      return ohio;
    };
    // Line 1 and line 14 stay Box 1 (60000); refund 2001.
    expect(ohioLines(build('63000.25').input)).toEqual(['60000', '60000', '0', '0', '2001', '2001']);
    expect(() => ohioLines(build('60000.25').input)).toThrow('at most one PA row equal to Box 1 plus Box 12 elective deferrals');
  });

  it('2026: a PA row printed at Box 1 plus deferrals is admitted by the Ohio reciprocal method (Ohio lane, spec state/oh-employee-entity.yaml)', () => {
    const p = ohio2026PaReciprocalCommuter('75000', '1000');
    const w2 = p.input.w2s[0];
    if (!w2?.stateLocalSources) throw new Error('Fictional W-2 rows required');
    Object.assign(w2, { box12CodeD: '3000', socialSecurityWages: '78000', medicareWages: '78000' });
    w2.stateLocalSources.stateReporting = 'multiple';
    w2.stateLocalSources.stateRows.push({ printedRow: 2, sourceReference: 'FICTIONAL-2026-PA-ROW', state: 'PA', employerStateIDStatus: 'reported',
      employerStateID: 'FICTIONAL-PA-ID', wages: '78000', withheld: '2394.60' });
    const { stateLocalSources: _rows, ...record } = w2;
    w2.stateLocalSources.originalW2 = structuredClone(record);
    for (const holder of [p.sources.reciprocalWageSources, p.input.ohioResidency?.reciprocalWageSources]) if (holder) holder.originalW2 = structuredClone(w2);
    rebindOhio2026Ordinary(p as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
    const r = ohio2026(p);
    expect([r.federalAgi, r.ohioAgi, r.incomeTax, r.refund].map(value => value.toFixed())).toEqual(['75000', '0', '0', '1000']);
  });
});

it('F4: a second W-2 for PA work is refused on the 2025 Ohio claim with a message naming the W-2, not residency', () => {
  const { ohio } = paResidentOhioCommuter2025();
  const first = ohio.input.w2s[0];
  if (!first?.stateLocalSources) throw new Error('Fictional W-2 required');
  const { stateLocalSources: rows, ...record } = structuredClone(first);
  const second: W2 = { ...record, employer: { name: 'Fictional Keystone Only Corporation', ein: '90-7000613' }, wages: '8000.00', federalWithheld: '500.00',
    socialSecurityWages: '8000.00', socialSecurityWithheld: '496.00', medicareWages: '8000.00', medicareWithheld: '116.00', state: 'PA', stateWages: '8000.00', stateTaxWithheld: '245.60' };
  second.stateLocalSources = { ...rows, sourceReference: 'FICTIONAL-PA-ONLY-W2', originalW2: structuredClone(second), stateReporting: 'single',
    stateRows: [{ printedRow: 1, sourceReference: 'FICTIONAL-PA-ONLY-ROW', state: 'PA', employerStateIDStatus: 'reported', employerStateID: 'FICTIONAL-PA-613', wages: '8000.00', withheld: '245.60' }] };
  ohio.input.w2s.push(second);
  rebindReciprocalOuter(ohio);
  // Ohio lane (spec state/oh-pa-reciprocal-outside-w2.yaml): the W-2 is admitted when listed in outsideOhioW2s; unlisted it holds.
  expect(() => ohio2025(ohio.input)).toThrow('a W2 with no Ohio row (pay for work outside Ohio) must be listed with its work state');
});

describe('F1: 2026 Ohio resident whose employer withheld PA tax instead of enough Ohio tax', () => {
  const withBalancePaid = (ohioWithheld: string, due: string) => {
    const p = ohioResidentPennsylvaniaCommuter2026('2302.50', '75000', ohioWithheld);
    const person = p.input.taxpayer.primary, payments = p.input.ohioPayments;
    if (!payments) throw new Error('Fictional Ohio payment facts required');
    payments.currentTiming = { kind: 'filed', filedDate: '2027-04-15', asOfDate: '2027-04-15' };
    payments.remainingTaxPayment = { status: 'actual_payment', sourceReference: 'FICTIONAL-2026-OHIO-BALANCE-RECEIPT', sourceFactsConfirmed: true, date: '2027-04-15',
      amountAppliedToTax: due, accountHolder: 'primary', original: { accountName: `${person.firstName} ${person.lastName}`, accountSsn: person.ssn, taxYear: 2026,
        returnType: 'it1040', kind: 'balance', date: '2027-04-15', amount: due, confirmationNumber: 'FICTIONAL-CONFIRMATION-419' } };
    rebindOhio2026Ordinary(p as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
    return p;
  };

  it('pays an Ohio balance of at most 500 with the return; the PA-40 still refunds the PA withholding', () => {
    // Spec ohio-balance-due-2026: Ohio AGI 75000 - 2150 = 72850; 332 + 2.75% x 46800 = 1619; withholding 1200; balance 419 paid on time.
    const ohio = withBalancePaid('1200', '419');
    const r = ohio2026(ohio);
    expect([r.incomeTax, r.withholding, r.amountDue, r.refund, r.underpaymentPenalty].map(value => value.toFixed())).toEqual(['1619', '1200', '419', '0', '0']);
    expect(r.filingQualified).toBe(false);
    // PA-40 nonresident: line 1a 0, PA withholding 2302.50 -> 2303, refunded in full; Ohio tax kept 1619.
    const pa = paOhioResidentFromOriginals(federalOriginals(ohio.input), '1619');
    const paResult = calculatePA2026OrdinaryDraft(pa.input, pa.facts, pa.sources).pa;
    expect([paResult.pa40.compensation, paResult.pa40.taxLiability, paResult.pa40.stateWithholding, paResult.refundDisposition.refund].map(value => value.toFixed()))
      .toEqual(['0', '0', '2303', '2303']);
  });

  it('rejects an unpaid balance and a balance over 500, which needs the IT/SD 2210 installment method (Ohio lane)', () => {
    expect(() => ohio2026(ohioResidentPennsylvaniaCommuter2026('2302.50', '75000', '0'))).toThrow('actual withholding coverage requires its separate payment method');
    expect(() => ohio2026(withBalancePaid('1000', '619'))).toThrow('an Ohio 2026 balance above $500 needs the IT/SD 2210 interest penalty method');
  });
});

describe('F5 and F6: honest refusals that need other lanes', () => {
  it('F5: 2026 mover whose Ohio-period paycheck is paid after the move date', () => {
    const p = ohioToPennsylvaniaMover2026('50000', '25000');
    const row = p.sources.employmentOriginals[0]?.serviceRows[0], payroll = p.sources.partYearReciprocalWageSources.payrollRows[0];
    if (!row || !payroll) throw new Error('Fictional payroll required');
    row.paymentDate = payroll.paymentDate = '2026-07-03';
    rebindOhio2026Ordinary(p as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
    expect(() => ohio2026(p)).toThrow('compensation whose service or payment crosses a move from or to a reciprocity state (IN, KY, MI, PA, WV) needs its separate reciprocal timing method (reciprocity follows where the pay was earned)');
  });

  it('F6: bank interest on the 2026 Ohio-resident PA refund draft and on the 2025 PA-resident Ohio refund claim', () => {
    const bank = { taxYear: 2026, payer: 'Fictional Mahoning Savings', payerTin: '31-0000101', accountReference: 'fictional-savings', accountHolder: 'primary' as const,
      interestIncome: '141.48', earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0', federalWithheld: '0', foreignTaxPaid: '0', taxExemptInterest: '0',
      privateActivityBondInterest: '0', paDirectObligationInterest: '0', state: 'OH', stateWithheld: '0' };
    const refund = ohioResidentPennsylvaniaCommuter2026();
    refund.input.form1099Int = [bank];
    rebindOhio2026Ordinary(refund as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
    // Ohio lane (spec state/oh-pa-reciprocal-bank-interest.yaml): the combined method is built; without the bank-interest
    // original (Form 1099-INT boxes and dated credits) it still holds by name.
    expect(() => ohio2026(refund)).toThrow('bank interest (1099-INT) beside the PA reciprocal or PA withholding refund method needs its bank-interest original');
    const { ohio } = paResidentOhioCommuter2025();
    ohio.input.form1099Int = [{ ...bank, taxYear: 2025, state: 'PA' }];
    rebindReciprocalOuter(ohio);
    // The 2025 claim now admits Box 1 bank interest listed in the owner interest category; this packet leaves it out.
    expect(() => ohio2025(ohio.input)).toThrow('bank interest (1099-INT) on the 2025 PA reciprocal claim must be listed in the owner interest and dividend category');
  });
});
