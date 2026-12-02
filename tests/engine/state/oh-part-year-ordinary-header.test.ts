/** Spec: spec/state/oh-mover-nonresident-official-review.yaml (majority-boundary, held-combinations). */
import { expect, it } from 'vitest';
import { calculateOhioReturnHeaderSource } from '@/engine/state/oh-return-header-source.js';
import { moverIntoOhio, moverOutOfOhio, ohioMoverWithHeader, type OhioMoverShape } from '../../fixtures/oh-mover-official-review.js';

function moveIn(on: string, before: string): OhioMoverShape {
  return { ...moverIntoOhio, periods: [{ from: '2025-01-01', to: before, domicileState: 'VA' }, { from: on, to: '2025-12-31', domicileState: 'OH' }] };
}

it('Ohio part-year ordinary header projects the Ohio residence for movers in both directions', () => {
  for (const [shape, days] of [[moverIntoOhio, 184], [moverOutOfOhio, 212]] as const) {
    const input = ohioMoverWithHeader(shape), before = structuredClone(input);
    const result = calculateOhioReturnHeaderSource(input, input.ohioReturnHeaderSources);
    expect(result.methodVersion).toBe('oh-2025-py-ordinary-header-v1');
    expect(result.header).toEqual({ schoolDistrictNumber: '2503', ohioCounty: 'FRAN', residency: 'part_year_resident' });
    expect(result.residentDays).toBe(days);
    expect(input).toEqual(before);
  }
});

it('Ohio part-year ordinary header accepts 183 Ohio days and rejects 182', () => {
  const accepted = ohioMoverWithHeader(moveIn('2025-07-02', '2025-07-01'));
  expect(calculateOhioReturnHeaderSource(accepted, accepted.ohioReturnHeaderSources).residentDays).toBe(183);
  const held = ohioMoverWithHeader(moveIn('2025-07-03', '2025-07-02'));
  expect(() => calculateOhioReturnHeaderSource(held, held.ohioReturnHeaderSources)).toThrow(/minority of the year.*school district and county/i);
});

it('Ohio part-year ordinary header accepts a move to a reciprocity state (spec oh-mover-reciprocity.yaml)', () => {
  // The header is the Ohio majority-residence district and county; the engine deducts any reciprocal-period Ohio pay on
  // Schedule of Adjustments line 14.
  const input = ohioMoverWithHeader({ ...moverOutOfOhio,
    periods: [{ from: '2025-01-01', to: '2025-07-31', domicileState: 'OH' }, { from: '2025-08-01', to: '2025-12-31', domicileState: 'IN' }],
    rows: [{ state: 'OH', wages: '37290', withheld: '700' }, { state: 'IN', wages: '24860', withheld: '1000' }] });
  const result = calculateOhioReturnHeaderSource(input, input.ohioReturnHeaderSources);
  expect([result.header.residency, result.residentDays]).toEqual(['part_year_resident', 212]);
});

const held: Array<[string, () => ReturnType<typeof ohioMoverWithHeader>, RegExp]> = [
  ['an unrecognized other-state code', () => ohioMoverWithHeader({ ...moverOutOfOhio,
    periods: [{ from: '2025-01-01', to: '2025-07-31', domicileState: 'OH' }, { from: '2025-08-01', to: '2025-12-31', domicileState: 'ZZ' }],
    rows: [{ state: 'OH', wages: '37290', withheld: '700' }] }), /recognized US state/i],
  ['other-state wages overlapping Ohio resident-period wages', () => ohioMoverWithHeader({ ...moverIntoOhio,
    rows: [{ state: 'VA', wages: '61000', withheld: '2900' }, { state: 'OH', wages: '36600', withheld: '800' }] }), /overlap.*resident credit/i],
  ['an Ohio residence period that differs from the domicile period', () => {
    const input = ohioMoverWithHeader(moverIntoOhio), period = input.ohioReturnHeaderSources.residence.periods[0];
    if (!period) throw new Error('Fictional residence period required');
    period.from = '2025-07-15';
    return input;
  }, /residen.*domicile period/i],
  ['a third domicile period', () => ohioMoverWithHeader({ ...moverIntoOhio, periods: [
    { from: '2025-01-01', to: '2025-03-31', domicileState: 'VA' }, { from: '2025-04-01', to: '2025-04-30', domicileState: 'NY' },
    { from: '2025-05-01', to: '2025-12-31', domicileState: 'OH' }] }), /one move/i],
];

it.each(held)('Ohio part-year ordinary header rejects %s', (_label, build, message) => {
  const input = build();
  expect(() => calculateOhioReturnHeaderSource(input, input.ohioReturnHeaderSources)).toThrow(message);
});
