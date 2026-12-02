/** Spec: state/oh-2026-sd100-draft.yaml. Expected lines hand-derived from the DRAFT 2026 SD 100 and Rev. 3/26 before running. */
import { describe, expect, it } from 'vitest';
import { calculateOhio2026SD100Draft } from '@/engine/state/oh-2026-sd100-draft.js';
import { ohio2026SchoolFixture, rebindOhio2026School } from '../../fixtures/ohio-2026-school.js';

function required<T>(value: T | null | undefined): T {
  if (value === undefined || value === null) throw Error('Complete fictional original required');
  return value;
}
const payments = { sourceReference: 'PRIVATE-SD-ACCOUNT', noEstimatedPaymentsPriorCreditOrCarryforwardConfirmed: true, overpaymentDisposition: 'refund' };

/** Talawanda 0909 traditional, one W-2 coded 0909. */
function talawanda(wages: string, withheld: string) {
  const packet = ohio2026SchoolFixture(wages, withheld);
  const { input, sources } = packet;
  sources.residence.districtCode = '0909';
  Object.assign(sources.residence.finder, { districtCode: '0909', districtName: 'Talawanda CSD', taxBase: 'traditional', rate: '0.0100' });
  const w2 = required(input.w2s[0]);
  w2.localityName = '0909 Talawanda CSD';
  required(w2.stateLocalSources?.localRows[0]).localityName = w2.localityName;
  required(sources.w2Sources[0]?.localRows[0]).districtCode = '0909';
  rebindOhio2026School(packet);
  return { input, raw: { methodId: 'oh-2026-sd100-provisional-draft-v1', residence: 'traditional_full_year', payments,
    traditional: { methodId: 'oh-2026-traditional-school-employee-levy-draft-v1', schoolSources: sources, levyCoverageSourceReference: 'PRIVATE-ANNUAL-LEVY-COVERAGE',
      levyInEffectAllYearConfirmed: true, roundingElection: 'whole_dollars', roundingElectionConfirmed: true } } };
}
/** Wooster 8510 non-taxing residence, Box 19 coded 0302 Hillsdale. */
function wooster(edit?: (nonTaxing: Record<string, unknown> & { residence: { finder: Record<string, unknown> }; w2Sources: Array<{ localRows: Array<Record<string, unknown>> }> }) => void) {
  const packet = ohio2026SchoolFixture('50000', '625.25');
  const { input, sources } = packet;
  const nonTaxing = { taxYear: 2026, sourceReference: 'PRIVATE-COMPLETE-SCHOOL-SOURCE', sourceFactsConfirmed: true, originalTaxInput: sources.originalTaxInput, owner: sources.owner,
    residence: { sourceReference: 'PRIVATE-ACTUAL-RESIDENCE', originalAddress: sources.residence.originalAddress, from: '2026-01-01', through: '2026-12-31',
      finder: { sourceReference: 'PRIVATE-ACTUAL-FINDER-RESULT', taxYear: 2026, lookupDate: '2026-11-05', originalAddress: sources.residence.finder.originalAddress,
        districtCode: '8510', districtName: 'Wooster CSD', taxBase: 'none', officialResultMatchedConfirmed: true } },
    w2Sources: [{ w2Index: 0, sourceReference: 'PRIVATE-COMPLETE-LOCAL-SOURCE', localRows: [{ printedRow: 1, sourceReference: 'PRIVATE-LOCAL-CLASSIFICATION-1', classification: 'school_district', districtCode: '0302' }] }] };
  edit?.(nonTaxing);
  return { input, raw: { methodId: 'oh-2026-sd100-provisional-draft-v1', residence: 'non_taxing_full_year', payments, nonTaxing } };
}
const lines = (r: ReturnType<typeof calculateOhio2026SD100Draft>) => Object.fromEntries(Object.entries(r.lines).map(([k, v]) => [k, v.toFixed()]));

describe('OH 2026 SD 100 provisional draft', () => {
  it('OH 2026 SD 100 draft full-year traditional Talawanda', () => {
    const refund = talawanda('80000', '820.40');
    const r = calculateOhio2026SD100Draft(refund.input, refund.raw);
    expect(r).toMatchObject({ taxYear: 2026, filingQualified: false, calculationStatus: 'provisional', form: { status: 'DRAFT', sha256: '52e08566b85c964497caf46f74b25176c4447c7a7dd25a48cdeb93d8938e2f98' },
      rates: { revision: '3/26' }, residenceDistrict: { code: '0909', name: 'Talawanda CSD', taxBase: 'traditional' } });
    expect(lines(r)).toEqual({ line4: '80000', line5: '2150', line6: '77850', line7: '779', line8: '0', line9: '779', line11: '779', line12: '820', line14: '820', line16: '820',
      line17: '0', line19: '0', line20: '41', line21: '0', line22: '41', line23: '77850', line24: '77850', line25: '0.01', line26: '779', line27: '0', line28: '779', line29: '779' });
    expect(r.title).toBe('DRAFT 2026 SD 100 (provisional, not for filing)');
    const due = talawanda('80000', '700.00');
    expect(lines(calculateOhio2026SD100Draft(due.input, due.raw))).toMatchObject({ line12: '700', line17: '79', line19: '79', line20: '0', line22: '0' });
  });

  it('OH 2026 SD 100 draft non-taxing Wooster refunds Hillsdale withholding', () => {
    const p = wooster();
    const r = calculateOhio2026SD100Draft(p.input, p.raw);
    expect(r).toMatchObject({ filingQualified: false, calculationStatus: 'provisional', residenceDistrict: { code: '8510', name: 'Wooster CSD', taxBase: 'none' } });
    expect(lines(r)).toEqual({ line7: '0', line8: '0', line9: '0', line11: '0', line12: '625', line14: '625', line16: '625', line17: '0', line19: '0', line20: '625', line21: '0', line22: '625' });
    expect(r.withholdingRows).toEqual([{ w2Index: 0, printedRow: 1, districtCode: '0302', withheld: '625.25', reported: '625' }]);
  });

  const holds: Array<[string, () => { input: unknown; raw: unknown }, RegExp]> = [
    ['a residence on the 2026 taxing list', () => wooster(n => Object.assign(n.residence.finder, { districtCode: '0909', districtName: 'Talawanda CSD' })), /0909 is on the Rev\. 3\/26 taxing list/],
    ['an unknown residence code', () => wooster(n => Object.assign(n.residence.finder, { districtCode: '9998', districtName: 'Fictional CSD' })), /9998 is not a verified district; an unknown district is never non-taxing/],
    ['a residence name differing from the table', () => wooster(n => Object.assign(n.residence.finder, { districtName: 'Wooster City' })), /name differs from the table/],
    ['withholding for a district not on the 2026 list', () => wooster(n => { const row = n.w2Sources[0]?.localRows[0]; if (row) row.districtCode = '2516'; }), /2516 is not on the Rev\. 3\/26 taxing list/],
    ['a printed locality that does not identify the withholding district', () => wooster(n => { const row = n.w2Sources[0]?.localRows[0]; if (row) row.districtCode = '0502'; }), /printed locality does not identify district 0502/],
    ['an unclassified printed row', () => wooster(n => { const w = n.w2Sources[0]; if (w) w.localRows = []; }), /every printed W-2 local row needs one school classification/],
    ['a part-year residence', () => wooster(n => Object.assign(n.residence, { from: '2026-03-01' })), /full-year 2026 residence/],
    ['payments not confirmed none', () => { const p = wooster(); return { ...p, raw: { ...p.raw, payments: { ...payments, noEstimatedPaymentsPriorCreditOrCarryforwardConfirmed: null } } }; }, /complete confirmed draft facts/],
    ['a changed original after confirmation', () => { const p = wooster(); const w = required(p.input.w2s[0]); w.federalWithheld = '1'; return p; }, /current original input or owner differs/],
  ];
  it.each(holds)('OH 2026 SD 100 draft holds %s', (_label, build, message) => {
    const { input, raw } = build();
    expect(() => calculateOhio2026SD100Draft(input as Parameters<typeof calculateOhio2026SD100Draft>[0], raw)).toThrow(message);
  });
});
