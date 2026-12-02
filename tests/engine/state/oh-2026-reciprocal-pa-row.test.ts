/** Spec: spec/state/pa-oh-reciprocal-pairs.yaml#oh-2026-separate-pa-row. Amounts fixed before product. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import { ohio2026PaReciprocalFixture } from '../../fixtures/oh-2026-pa-reciprocal-return.js';
import { addPennsylvaniaRowToOhio2026Reciprocal } from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

it('keeps a separate PA row out of the 2026 Ohio reciprocal refund', () => {
  const packet = ohio2026PaReciprocalFixture('1000');
  addPennsylvaniaRowToOhio2026Reciprocal(packet, '50000', '1535');
  const result = calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
  expect(result.federalAgi.toFixed()).toBe('50000');
  expect(result.ohioAgi.toFixed()).toBe('0');
  expect(result.incomeTax.toFixed()).toBe('0');
  expect(result.withholding.toFixed()).toBe('1000');
  expect(result.refund.toFixed()).toBe('1000');
  expect(result.residentCredit?.toFixed()).toBe('0');
  expect(result.filingQualified).toBe(false);

  for (const [wages, withheld, message] of [
    ['49999', '1535', /finite actual OH wage row/],
    ['50000', '1535.001', /finite actual OH wage row|cent|invalid|original/i],
  ] as const) {
    const bad = ohio2026PaReciprocalFixture('1000');
    try { addPennsylvaniaRowToOhio2026Reciprocal(bad, wages, withheld); } catch (error) { expect(String(error)).toMatch(message); continue; }
    expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: bad.input, sources: bad.sources })).toThrow(message);
  }
  const second = ohio2026PaReciprocalFixture('1000');
  addPennsylvaniaRowToOhio2026Reciprocal(second, '50000', '1535');
  const rows = second.input.w2s[0]?.stateLocalSources?.stateRows;
  rows?.push({ ...structuredClone(rows[1]), printedRow: 3, sourceReference: 'FICTIONAL-SECOND-PA-ROW', employerStateID: 'FICTIONAL-PA-ID-2' });
  rebindOhio2026Ordinary(second);
  expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: second.input, sources: second.sources })).toThrow(/finite actual OH wage row|original|differ/i);
});
