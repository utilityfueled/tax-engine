/** Spec: spec/state/oh-pa-reciprocal-withholding-refund.yaml. Expected amounts derived before product. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { ohioOrdinaryResidentOneW2Fixture } from '../../fixtures/oh-ordinary-official-review.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import { ohioResidentPennsylvaniaCommuter2026 } from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

type Packet = ReturnType<typeof ohioResidentPennsylvaniaCommuter2026>;
const run = (p: Packet) => calculateOhio2026ReturnDraftFromSources({ taxInput: p.input, sources: p.sources as unknown });
const proof = (p: Packet) => p.sources as Packet['sources'] & { paRefundOriginals: Array<Record<string, unknown>>; paRefundClaim: Record<string, unknown> };
const rebind = (p: Packet) => rebindOhio2026Ordinary(p as Parameters<typeof rebindOhio2026Ordinary>[0]);

describe('Full-year Ohio resident with PA tax withheld from reciprocal wages', () => {
  it('taxes all wages of the Ohio resident and leaves the PA withholding to the PA refund', () => {
    const packet = ohioResidentPennsylvaniaCommuter2026();
    const before = JSON.stringify(packet);
    const result = run(packet);
    expect(result.federalAgi.toFixed()).toBe('75000');
    expect(result.ohioAgi.toFixed()).toBe('75000');
    expect(result.exemptions.toFixed()).toBe('2150');
    expect(result.incomeTax.toFixed()).toBe('1619');
    expect(result.withholding.toFixed()).toBe('1700');
    expect(result.refund.toFixed()).toBe('81');
    expect(result.residentCredit?.toFixed() ?? '0').toBe('0');
    expect(result.nonresidentCredit.toFixed()).toBe('0');
    expect(result.ruleVersion).toBe('oh-2026-pa-withholding-refund-resident-draft-v1');
    expect(result.filingQualified).toBe(false);
    expect(result.limitations.join(' ')).toMatch(/refunded by Pennsylvania/);
    expect(JSON.stringify(packet)).toBe(before);
    // Without the PA row the ordinary method gives the same Ohio return.
    const control = run(ohioResidentPennsylvaniaCommuter2026('0'));
    expect(control.incomeTax.toFixed()).toBe('1619');
    expect(control.refund.toFixed()).toBe('81');
  });

  it('rejects incomplete or contradictory PA refund proof', () => {
    const ordinary = ohioResidentPennsylvaniaCommuter2026();
    const { methodId: _m, paRefundOriginals: _o, paRefundClaim: _c, ...plain } = proof(ordinary);
    expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: ordinary.input, sources: plain })).toThrow(/other-state tax source requires its separate method/);
    const cases: Array<[string, (p: Packet) => void, RegExp]> = [
      ['cents', p => { proof(p).paRefundOriginals[0].paWithheld = '2302.99'; }, /PA Box 17 rows in cents/],
      ['missing', p => { proof(p).paRefundOriginals = []; }, /complete confirmed|exactly one proof|needs its proof/],
      ['duplicate', p => { proof(p).paRefundOriginals.push({ ...proof(p).paRefundOriginals[0], sourceReference: 'OTHER' }); }, /exactly one proof/],
      ['status', p => { proof(p).paRefundClaim.status = ''; }, /claim status is unknown|complete confirmed/],
      ['refund', p => { proof(p).paRefundClaim.refundRequested = '2302'; }, /PA withholding in whole dollars/],
      ['owner', p => { (proof(p).paRefundClaim.owner as Record<string, string>).ssn = '900-70-0999'; }, /owner/],
      ['services', p => { const row = p.sources.employmentOriginals[0]?.serviceRows[0]; if (row) row.serviceState = 'OH'; }, /PA services/],
      ['statement', p => { proof(p).paRefundClaim.reciprocalResidenceStatementSourceReference = ' '; }, /source reference/],
      ['year', p => { proof(p).paRefundClaim.sourceTaxYear = 2025; }, /same-year PA-40|complete confirmed/],
    ];
    for (const [label, edit, message] of cases) {
      const packet = ohioResidentPennsylvaniaCommuter2026();
      edit(packet);
      rebind(packet);
      expect(() => run(packet), label).toThrow(message);
    }
    const partYear = ohioResidentPennsylvaniaCommuter2026();
    const owner = partYear.input.ohioResidency?.owners[0];
    if (!owner) throw new Error('Fictional owner required');
    owner.status = 'part_year_resident';
    rebind(partYear);
    expect(() => run(partYear)).toThrow(/full-year Ohio resident/);
  });

  it('2025 control counts only the Ohio row and claims no resident credit', () => {
    const input = ohioOrdinaryResidentOneW2Fixture();
    const w2 = input.w2s[0];
    const reporting = w2?.stateLocalSources;
    if (!w2 || !reporting) throw new Error('Fictional W-2 rows required');
    reporting.stateReporting = 'multiple';
    reporting.stateRows.push({ printedRow: 2, sourceReference: 'FICTIONAL-PA-ROW', state: 'PA', employerStateIDStatus: 'reported', employerStateID: 'FICTIONAL-PA-ID', wages: '35000', withheld: '1074.50' });
    const { ohioResidency, ohioPayments, ohioReturnHeaderSources, ...original } = input;
    ohioResidency.originalFederalSources = structuredClone(original);
    ohioPayments.originalFederalSources = structuredClone(original);
    Object.assign(ohioReturnHeaderSources, { originalFederalSources: structuredClone(original), originalOhioResidencySources: structuredClone(ohioResidency), originalOhioPaymentSources: structuredClone(ohioPayments) });
    const ohio = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
    expect(ohio.it1040.line8c_totalTax.toFixed()).toBe('522');
    expect(ohio.it1040.line14_ohioWithholding.toFixed()).toBe('600');
    expect(ohio.it1040.line26_refund.toFixed()).toBe('78');
    expect(ohio.scheduleOfCredits.line39_residentCredit?.toFixed() ?? '0').toBe('0');
  });
});
