/** Spec: state/pa-local-eit-final-return.yaml. Expected lines hand-derived from DCED CLGS-32-1 before running. */
import { describe, expect, it } from 'vitest';
import { calculatePALocalEITFinalReturns, type PALocalEITFinalReturn } from '@/engine/state/pa-local-eit-final-return.js';
import { lookupPALocalEITRegister } from '@/engine/state/pa-local-eit-register.js';
import { TaxYearInputSchema } from '@/models/inputs.js';
import { abingtonToCheltenham, bindPALocalW2s, cheltenhamFullYear, cheltenhamPhiladelphia, harrisburgTwoEmployers,
  lowerMerionHarrisburg, upperDarby2026, type PALocalFixture } from '../../fixtures/pa-local-eit-final-return.js';

const run = (f: PALocalFixture) => calculatePALocalEITFinalReturns(f.input, f.sources);
const lines = (r: PALocalEITFinalReturn | undefined) => {
  if (!r) throw new Error('Expected a municipality return');
  return { 1: r.line1, 4: r.line4, 8: r.line8, 9: r.line9, 10: r.line10, 11: r.line11, 12: r.line12, 13: r.line13, 14: r.line14, 15: r.line15, 16: r.line16, 19: r.line19 };
};
const text = (values: Record<number, { toFixed: (d: number) => string }>) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.toFixed(0)]));

describe('PA local register', () => {
  it('PA local register returns only verified year-keyed rows', () => {
    const cheltenham = lookupPALocalEITRegister(2025, '460301');
    expect(cheltenham?.residentRate.toString()).toBe('0.015');
    expect(cheltenham?.nonresidentRate.toString()).toBe('0.01');
    expect(cheltenham?.collector).toBe('Berkheimer Tax Administrator');
    expect(cheltenham?.taxCollectionDistrict).toBe('MONTGOMERY TAX COLLECTION DISTRICT');
    expect(lookupPALocalEITRegister(2025, '220401')?.collector).toBe('Keystone Collections Group');
    expect(lookupPALocalEITRegister(2025, '231303')?.residentRate.toString()).toBe('0');
    expect(lookupPALocalEITRegister(2026, '231303')?.residentRate.toString()).toBe('0.01');
    expect(lookupPALocalEITRegister(2026, '231303')?.municipalLowIncomeExemption.toString()).toBe('12000');
    expect(lookupPALocalEITRegister(2025, '460701')?.residentRate.toString()).toBe('0');
    // Lancaster City: the collector's 2025 rate table (1.60) settles the January/July 2025 export conflict.
    for (const year of [2025, 2026]) expect(lookupPALocalEITRegister(year, '361001')).toMatchObject({ municipality: 'LANCASTER CITY', collector: 'Lancaster County Tax Collection Bureau' });
    expect(lookupPALocalEITRegister(2025, '361001')?.residentRate.toString()).toBe('0.016');
    expect(lookupPALocalEITRegister(2026, '461902')?.collector).toBe('Berkheimer Tax Administrator');
    for (const code of ['360399', '510101', '999999']) expect(lookupPALocalEITRegister(2025, code)).toBeUndefined();
    expect(lookupPALocalEITRegister(2024, '460301')).toBeUndefined();
  });
});

describe('PA local final returns', () => {
  it('PA local full-year Cheltenham resident return matches the hand-derived lines', () => {
    const result = run(cheltenhamFullYear());
    expect(result.status).toBe('actual_2025_review_only');
    expect(result.filingEligible).toBe(false);
    expect(result.returns).toHaveLength(1);
    const r = result.returns[0];
    expect(r?.psdCode).toBe('460301');
    expect(r?.collector).toBe('Berkheimer Tax Administrator');
    expect(text(lines(r))).toEqual({ 1: '60000', 4: '60000', 8: '60000', 9: '900', 10: '950', 11: '0', 12: '0', 13: '950', 14: '50', 15: '0', 16: '0', 19: '0' });
  });

  it('PA local zero-rate residence disallows the work-location nonresident tax', () => {
    const r = run(lowerMerionHarrisburg()).returns[0];
    expect(text(lines(r))).toEqual({ 1: '60000', 4: '60000', 8: '60000', 9: '0', 10: '0', 11: '0', 12: '0', 13: '0', 14: '0', 15: '0', 16: '0', 19: '0' });
    expect(r?.w2Rows[0]?.disallowed.toFixed(2)).toBe('600.00');
  });

  it('PA local mid-year move prorates by full months into one return per municipality', () => {
    const result = run(abingtonToCheltenham());
    expect(result.returns.map(r => [r.psdCode, r.from, r.through, r.months])).toEqual([['460101', '2025-01-01', '2025-06-30', 6], ['460301', '2025-07-01', '2025-12-31', 6]]);
    expect(text(lines(result.returns[0]))).toEqual({ 1: '30000', 4: '30000', 8: '30000', 9: '300', 10: '375', 11: '0', 12: '0', 13: '375', 14: '75', 15: '0', 16: '0', 19: '0' });
    expect(text(lines(result.returns[1]))).toEqual({ 1: '30000', 4: '30000', 8: '30000', 9: '450', 10: '375', 11: '0', 12: '0', 13: '375', 14: '0', 15: '0', 16: '75', 19: '75' });
    expect(result.returns.every(r => r.taxCollectionDistrict === 'MONTGOMERY TAX COLLECTION DISTRICT')).toBe(true);
  });

  it('PA local Philadelphia wage tax credit is limited to the resident liability', () => {
    const r = run(cheltenhamPhiladelphia()).returns[0];
    expect(text(lines(r))).toEqual({ 1: '60000', 4: '60000', 8: '60000', 9: '900', 10: '0', 11: '0', 12: '900', 13: '900', 14: '0', 15: '0', 16: '0', 19: '0' });
  });

  it('PA local multiple employers use Box 16 wages and exclude the LST row', () => {
    const r = run(harrisburgTwoEmployers()).returns[0];
    expect(text(lines(r))).toEqual({ 1: '60000', 4: '60000', 8: '60000', 9: '1200', 10: '1190', 11: '0', 12: '0', 13: '1190', 14: '0', 15: '0', 16: '10', 19: '10' });
    expect(r?.w2Rows.map(row => [row.classification, row.allowed.toFixed(2)])).toEqual([['act32_eit', '800.00'], ['act32_eit', '390.00'], ['local_services_tax', '0.00']]);
  });

  it('PA local 2026 is provisional and year-keyed', () => {
    const cheltenham = run(cheltenhamFullYear(2026));
    expect(cheltenham.status).toBe('provisional_2026_review_only');
    expect(cheltenham.returns[0]?.line9.toFixed(0)).toBe('900');
    expect(cheltenham.limitations.join(' ')).toMatch(/January 2026 DCED register/);
    const upper = run(upperDarby2026()).returns[0];
    expect(text(lines(upper))).toEqual({ 1: '60000', 4: '60000', 8: '60000', 9: '600', 10: '600', 11: '0', 12: '0', 13: '600', 14: '0', 15: '0', 16: '0', 19: '0' });
  });

  it('PA local estimated payments and credit election follow the actual account', () => {
    const f = cheltenhamFullYear();
    f.sources.payments.estimatedPayments = [{ psdCode: '460301', date: '2025-04-15', amount: '100', confirmationNumber: 'PRIVATE-EST-1' }];
    f.sources.overpaymentDisposition = 'credit_next_year';
    const r = run(f).returns[0];
    expect([r?.line11, r?.line13, r?.line14, r?.line15].map(v => v?.toFixed(0))).toEqual(['100', '1050', '0', '150']);
  });

  // No guided-interview section exists for the Act 32 return yet; this is the persisted TaxYearInput shape only.
  it.each([['Cheltenham', () => cheltenhamFullYear()], ['mover', abingtonToCheltenham], ['Philadelphia', cheltenhamPhiladelphia], ['two employers', harrisburgTwoEmployers], ['Upper Darby 2026', upperDarby2026]] as const)(
    'PA local return survives a saved input JSON round trip: %s', (_label, build) => {
      const f = build(), input = { ...f.input, paLocalEITSources: f.sources };
      const reopened = TaxYearInputSchema.parse(JSON.parse(JSON.stringify(input)));
      expect(reopened.paLocalEITSources).toEqual(f.sources);
      const before = calculatePALocalEITFinalReturns(input, input.paLocalEITSources), after = calculatePALocalEITFinalReturns(reopened, reopened.paLocalEITSources);
      expect(after.returns.map(lines).map(text)).toEqual(before.returns.map(lines).map(text));
    });

  const rejections: Array<[string, () => PALocalFixture, RegExp]> = [
    ['a Philadelphia residence', () => { const f = cheltenhamFullYear(); Object.assign(f.sources.residence.periods[0] ?? {}, { psdCode: '510101', municipalityName: 'PHILADELPHIA CITY' }); return f; }, /outside Act 32/],
    ['an unverified PSD code', () => { const f = cheltenhamFullYear(); Object.assign(f.sources.residence.periods[0] ?? {}, { psdCode: '360399', municipalityName: 'LANCASTER CITY ANNEX' }); return f; }, /not in the verified 2025 register/],
    ['two moves in one month', () => { const f = abingtonToCheltenham(); Object.assign(f.sources.residence.periods[0] ?? {}, { through: '2025-06-09' }); Object.assign(f.sources.residence.periods[1] ?? {}, { from: '2025-06-20' }); f.sources.residence.periods.splice(1, 0, { from: '2025-06-10', through: '2025-06-19', psdCode: '460403', municipalityName: 'WHITEMARSH TWP', addressSourceReference: 'PRIVATE-ADDRESS-460403', registerLookupConfirmed: true }); return f; }, /more than one move in a calendar month/],
    ['a calendar gap', () => { const f = abingtonToCheltenham(); Object.assign(f.sources.residence.periods[1] ?? {}, { from: '2025-08-01' }); return f; }, /whole year/],
    ['an unclassified local row', () => { const f = harrisburgTwoEmployers(); f.sources.w2LocalRows.pop(); return f; }, /needs a classification/],
    ['a duplicate classification', () => { const f = cheltenhamFullYear(); const row = f.sources.w2LocalRows[0]; if (row) f.sources.w2LocalRows.push({ ...row }); return f; }, /duplicate local row/],
    ['an Act 32 row without a registered work PSD', () => { const f = cheltenhamFullYear(); delete f.sources.w2LocalRows[0]?.workPsdCode; return f; }, /verified work-location PSD/],
    ['a printed locality naming neither the work location nor a residence', () => { const f = lowerMerionHarrisburg(); const row = f.sources.w2LocalRows[0]; if (row) row.workPsdCode = '461801'; return f; }, /does not identify the declared work location or a residence/],
    ['wages reported to another state', () => { const f = cheltenhamFullYear(); const row = f.input.w2s[0]?.stateLocalSources?.stateRows[0]; if (row) row.state = 'NJ'; const w = f.input.w2s[0]; if (w) w.state = 'NJ'; bindPALocalW2s(f.input); return f; }, /another state/],
    ['a spouse W-2', () => { const f = cheltenhamFullYear(); const w = f.input.w2s[0]; if (w) w.accountHolder = 'spouse'; return f; }, /spouse/],
    ['an unconfirmed income scope', () => { const f = cheltenhamFullYear(); Object.assign(f.sources.income, { noNetProfitsOrLossesConfirmed: null }); return f; }, /complete confirmed actual local sources/],
    ['a late return', () => { const f = cheltenhamFullYear(); f.sources.timing.date = '2026-04-16'; return f; }, /late or early return/],
    ['a changed original after confirmation', () => { const f = cheltenhamFullYear(); const w = f.input.w2s[0]; if (w) w.localTaxWithheld = '951.00'; return f; }, /original|snapshot|source|scalar|differ/i],
    ['earned income at or below a low-income exemption', () => { const f = upperDarby2026(); for (const w of f.input.w2s) { Object.assign(w, { wages: '11000', socialSecurityWages: '11000', medicareWages: '11000', stateWages: '11000', localWages: '11000', localTaxWithheld: '110.00' }); const p = w.stateLocalSources; if (p?.stateRows[0] && p.localRows[0]) { p.stateRows[0].wages = '11000'; p.localRows[0].wages = '11000'; p.localRows[0].withheld = '110.00'; } } bindPALocalW2s(f.input); return f; }, /low-income exemption/],
    ['Philadelphia credit for a part-year resident', () => { const f = abingtonToCheltenham(); const row = f.sources.w2LocalRows[0]; if (row) { row.classification = 'philadelphia_wage_tax'; delete row.workPsdCode; } const w = f.input.w2s[0]; const local = w?.stateLocalSources?.localRows[0]; if (w && local) { local.localityName = 'PHILADELPHIA'; w.localityName = 'PHILADELPHIA'; } bindPALocalW2s(f.input); return f; }, /part-year return with Philadelphia/],
  ];
  it.each(rejections)('PA local final return rejects %s', (_label, build, message) => {
    expect(() => run(build())).toThrow(message);
  });
});
