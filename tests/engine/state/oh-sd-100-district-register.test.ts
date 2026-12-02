/** Spec: state/oh-sd-100-district-register.yaml. Expected amounts hand-derived from the final 2025 booklet before running. */
import { describe, expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { lookupOhio2025RegisteredDistrict, printedLocalityIdentifiesOhio2025District } from '@/engine/state/oh-sd-100-district-register.js';
import { bindSchoolDistrictFixture, schoolDistrictSourcesFixture, schoolW2, schoolW2Packet, type SchoolDistrictFixtureInput } from '../../fixtures/oh-school-district-sources.js';
import { crestlineEarned, hillsdaleToTalawanda, hillsdaleToWooster, talawandaTraditional, woosterNonTaxingErroneous, woosterToTalawanda } from '../../fixtures/oh-sd-100-district-register.js';

function calculate(input: SchoolDistrictFixtureInput) {
  return calculateOhioResidentReturn(buildOhioResidentReturnInput(input, calculateFederalTax(input), {}));
}
function sd(input: SchoolDistrictFixtureInput) {
  const result = calculate(input).sd100;
  if (!result) throw new Error('Expected SD 100');
  return result;
}
const text = (value: { toFixed: (digits: number) => string }) => value.toFixed(0);

describe('OH SD register', () => {
  it('OH SD register returns only verified 2025 rows', () => {
    expect(lookupOhio2025RegisteredDistrict('0909')).toMatchObject({ name: 'Talawanda CSD', taxing: true, taxType: 'traditional' });
    expect(lookupOhio2025RegisteredDistrict('0909')?.taxing && lookupOhio2025RegisteredDistrict('0909')).toMatchObject({ code: '0909' });
    const crestline = lookupOhio2025RegisteredDistrict('1704');
    expect(crestline?.taxing && crestline.rate.toFixed(4)).toBe('0.0025');
    expect(lookupOhio2025RegisteredDistrict('8510')).toEqual({ code: '8510', name: 'Wooster CSD', taxing: false });
    // Columbus is non-taxing in 2025; a code absent from the register is unknown, not non-taxing.
    expect(lookupOhio2025RegisteredDistrict('2503')?.taxing).toBe(false);
    expect(lookupOhio2025RegisteredDistrict('0501')).toBeUndefined();
    const hillsdale = lookupOhio2025RegisteredDistrict('0302');
    if (!hillsdale) throw new Error('Hillsdale row missing');
    for (const printed of ['HILLSDALE LSD 0302', '0302', 'SD 0302', 'Hillsdale Local', 'hillsdale lsd'])
      expect(printedLocalityIdentifiesOhio2025District(hillsdale, printed)).toBe(true);
    for (const printed of ['R0302', 'TALAWANDA CSD 0909', 'HILLSDALE', '0302 0909', 'ASHLAND'])
      expect(printedLocalityIdentifiesOhio2025District(hillsdale, printed)).toBe(false);
  });
});

describe('OH SD full-year register cohorts', () => {
  it('OH SD traditional full-year Talawanda computes the hand-derived refund', () => {
    const result = calculate(talawandaTraditional()), s = result.sd100;
    if (!s) throw new Error('Expected SD 100');
    expect([s.line1_ohioAgi, s.line2_businessIncomeDeduction, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions].map(text))
      .toEqual(['80000', '0', '80000', '2150', '77850']);
    expect(s.districtDetails).toHaveLength(1);
    const detail = s.districtDetails[0];
    expect(detail?.districtNumber).toBe('0909');
    expect(detail?.taxType).toBe('traditional');
    expect(detail?.taxBase.toFixed(0)).toBe('77850');
    expect(detail?.grossTax.toFixed(0)).toBe('779');
    expect([s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line8_totalTaxAfterCredits, s.line11_sdWithholding, s.line19_overpayment, s.line21_refund].map(text))
      .toEqual(['779', '0', '779', '800', '21', '21']);
    expect(result.it1040.line14_ohioWithholding.toFixed(0)).toBe('3000');
    expect(result.schoolDistrictSource?.district?.districtNumber).toBe('0909');
  });

  it('OH SD earned full-year Crestline computes the hand-derived refund', () => {
    const s = sd(crestlineEarned());
    expect(s.districtDetails.map(row => [row.districtNumber, row.taxType, row.taxBase.toFixed(0), row.grossTax.toFixed(0)]))
      .toEqual([['1704', 'earned_income', '80000', '200']]);
    expect([s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line8_totalTaxAfterCredits, s.line11_sdWithholding, s.line19_overpayment, s.line21_refund].map(text))
      .toEqual(['0', '200', '200', '250', '50', '50']);
  });

  it('OH SD non-taxing resident recovers erroneous district withholding', () => {
    const hillsdale = calculate(schoolDistrictSourcesFixture());
    const result = calculate(woosterNonTaxingErroneous()), s = result.sd100;
    if (!s) throw new Error('Expected SD 100');
    expect(s.districtDetails).toEqual([]);
    expect([s.line1_ohioAgi, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions].map(text)).toEqual(['80000', '80000', '2150', '77850']);
    expect([s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line8_totalTaxAfterCredits, s.line10_totalLiability].map(text)).toEqual(['0', '0', '0', '0']);
    expect([s.line11_sdWithholding, s.line13_totalPayments, s.line15_netPayments, s.line16_taxDue, s.line19_overpayment, s.line21_refund].map(text))
      .toEqual(['1100', '1100', '1100', '0', '1100', '1100']);
    expect(result.schoolDistrictSource?.district).toBeUndefined();
    expect(result.schoolDistrictSource).toBeDefined();
    // The separate IT 1040 account is unchanged by the school residence.
    expect(result.it1040.line14_ohioWithholding.toFixed(0)).toBe('3000');
    expect(result.it1040.line13_totalLiability.toString()).toBe(hillsdale.it1040.line13_totalLiability.toString());
  });

  it('OH SD non-taxing resident keeps municipal withholding out of the school return', () => {
    const input = woosterNonTaxingErroneous(), packet = schoolW2Packet(input), school = packet.localRows[0], coverage = input.ohioSchoolDistrict.w2Sources[0];
    if (!school || !coverage) throw new Error('Fictional rows missing');
    packet.localReporting = 'multiple';
    packet.localRows = [school, { printedRow: 2, sourceReference: 'PRIVATE-ACTUAL-WOOSTER-CITY-ROW', localityNameStatus: 'reported', localityName: 'R8510', wages: '80000', withheld: '50' }];
    coverage.localRows.push({ printedRow: 2, sourceReference: 'PRIVATE-CITY-CLASSIFICATION', classification: 'municipal', municipalityCode: 'R8510' });
    bindSchoolDistrictFixture(input);
    const result = calculate(input);
    expect(result.sd100?.line11_sdWithholding.toFixed(0)).toBe('1100');
    expect(result.sd100?.line21_refund.toFixed(0)).toBe('1100');
    expect(result.it1040.line14_ohioWithholding.toFixed(0)).toBe('3000');
  });

  it('OH SD withholding rounds each Schedule of SD Withholding row before Part A totals them', () => {
    // Two employers, each W-2 Box 19 450.50 for Hillsdale 0302 (Box 1 40,000 each). Per row: 451 + 451 = 902.
    // Rounding the exact total (901.00) instead would give 901. Tax 80,000 x .0125 = 1,000; due 1,000 - 902 = 98.
    const input = schoolDistrictSourcesFixture('450.50');
    const first = schoolW2(input), packet = schoolW2Packet(input), coverage = input.ohioSchoolDistrict.w2Sources[0];
    if (!coverage || !packet.localRows[0] || !packet.stateRows[0]) throw new Error('Fictional rows missing');
    Object.assign(first, { wages: '40000', federalWithheld: '5000', socialSecurityWages: '40000', socialSecurityWithheld: '2480', medicareWages: '40000', medicareWithheld: '580',
      stateWages: '40000', stateTaxWithheld: '1500', localWages: '40000' });
    Object.assign(packet.stateRows[0], { wages: '40000', withheld: '1500' });
    Object.assign(packet.localRows[0], { wages: '40000', withheld: '450.50' });
    const second = structuredClone(first);
    Object.assign(second, { employer: { name: 'FICTIONAL-SD-SECOND-EMPLOYER', ein: '91-0000303' } });
    if (!second.stateLocalSources?.stateRows[0]) throw new Error('Fictional second packet missing');
    second.stateLocalSources.stateRows[0].employerStateID = 'PRIVATE-OH-EMPLOYER-ID-0303';
    input.w2s.push(second);
    input.ohioSchoolDistrict.w2Sources.push({ ...structuredClone(coverage), w2Index: 1, sourceReference: 'PRIVATE-CHECKED-SECOND-W2' });
    Object.assign(input.ohioSchoolDistrict.payments, { remainingTaxPayment: { status: 'unpaid', sourceReference: 'PRIVATE-EXPLICIT-SD-BALANCE-UNPAID', sourceFactsConfirmed: true } });
    Object.assign(input.ohioSchoolDistrict.payments.account, { currentOriginalReturnPaymentCredited: '0' });
    bindSchoolDistrictFixture(input);
    const s = sd(input);
    expect([s.line7_earnedIncomeTax, s.line11_sdWithholding, s.line16_taxDue].map(text)).toEqual(['1000', '902', '98']);
  });

  it('OH SD existing Hillsdale cohort is unchanged', () => {
    const s = sd(schoolDistrictSourcesFixture());
    expect([s.line7_earnedIncomeTax, s.line11_sdWithholding, s.line21_refund].map(text)).toEqual(['1000', '1100', '100']);
  });

  const moves = [
    { kind: 'Hillsdale earned to Wooster non-taxing', build: hillsdaleToWooster, schedule: [['0302', 212, '0.5808'], ['8510', 153, '0.4191']],
      details: [['0302', 'earned_income', '0.5808', '46464', '581']], lines: ['0', '581', '581', '1000', '419', '419'] },
    { kind: 'Wooster non-taxing to Talawanda traditional', build: woosterToTalawanda, schedule: [['8510', 90, '0.2465'], ['0909', 275, '0.7534']],
      details: [['0909', 'traditional', '0.7534', '58652', '587']], lines: ['587', '0', '587', '600', '13', '13'] },
    // Hillsdale 212 days .5808: line 29 = line 32 = round(80,000 x .5808) = 46,464, tax 581. Talawanda 153 days .4191
    // (truncated; rounding would give .4192): line 22 = round(77,850 x .4191 = 32,626.935) = 32,627, tax 326. 907 tax, 1,000 withheld, refund 93.
    { kind: 'Hillsdale earned to Talawanda traditional', build: hillsdaleToTalawanda, schedule: [['0302', 212, '0.5808'], ['0909', 153, '0.4191']],
      details: [['0302', 'earned_income', '0.5808', '46464', '581'], ['0909', 'traditional', '0.4191', '32627', '326']], lines: ['326', '581', '907', '1000', '93', '93'] },
  ];
  it.each(moves)('OH SD in-Ohio move prorates the taxing district by its residency factor: $kind', ({ build, schedule, details, lines }) => {
    const hillsdale = calculate(schoolDistrictSourcesFixture());
    const result = calculate(build()), s = result.sd100;
    if (!s) throw new Error('Expected SD 100');
    expect(result.schoolDistrictSource?.methodVersion).toBe('oh-2025-sd100-in-ohio-move-proration-v1');
    expect(result.schoolDistrictSource?.district).toBeUndefined();
    expect(result.schoolDistrictSource?.residencySchedule?.map(row => [row.district.code, row.residentDays, row.residencyFactor.toFixed(4)])).toEqual(schedule);
    expect(s.districtDetails.map(row => [row.districtNumber, row.taxType, row.residencyFactor.toFixed(4), row.taxBase.toFixed(0), row.grossTax.toFixed(0)])).toEqual(details);
    expect([s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line8_totalTaxAfterCredits, s.line11_sdWithholding, s.line19_overpayment, s.line21_refund].map(text)).toEqual(lines);
    // A full-year Ohio resident: the IT 1040 is the same as the Hillsdale full-year original.
    expect(result.it1040.line13_totalLiability.toString()).toBe(hillsdale.it1040.line13_totalLiability.toString());
  });

  const rejections: Array<[string, () => SchoolDistrictFixtureInput, RegExp]> = [
    ['an unregistered district code', () => { const f = talawandaTraditional(); Object.assign(f.ohioSchoolDistrict.residence.lookup, { districtCode: '0501', districtName: 'Alexander LSD' }); for (const p of f.ohioSchoolDistrict.residence.periods) p.districtCode = '0501'; bindSchoolDistrictFixture(f); return f; }, /official district lookup does not match/],
    ['a lookup name differing from the register', () => { const f = talawandaTraditional(); f.ohioSchoolDistrict.residence.lookup.districtName = 'Talawanda LSD'; bindSchoolDistrictFixture(f); return f; }, /official district lookup does not match/],
    ['a printed code differing from its classification', () => { const f = woosterNonTaxingErroneous(); const c = f.ohioSchoolDistrict.w2Sources[0]?.localRows[0]; if (c) c.districtCode = '0909'; bindSchoolDistrictFixture(f); return f; }, /does not identify the selected district/],
    ['school withholding classified to a non-taxing code', () => { const f = woosterNonTaxingErroneous(); const c = f.ohioSchoolDistrict.w2Sources[0]?.localRows[0]; const row = schoolW2Packet(f).localRows[0]; if (c && row) { c.districtCode = '8510'; row.localityName = 'WOOSTER CSD 8510'; schoolW2(f).localityName = 'WOOSTER CSD 8510'; } bindSchoolDistrictFixture(f); return f; }, /does not identify the selected district/],
    ['a move calendar that leaves a gap', () => { const f = hillsdaleToWooster(); const p = f.ohioSchoolDistrict.residence.periods[1]; if (p) p.from = '2025-08-02'; bindSchoolDistrictFixture(f); return f; }, /earlier home then the current home/],
    ['an earlier home lookup naming another district', () => { const f = hillsdaleToWooster(); const move = Reflect.get(f.ohioSchoolDistrict, 'inOhioMove') as { priorHome: { lookup: { districtName: string } } }; move.priorHome.lookup.districtName = 'Talawanda CSD'; bindSchoolDistrictFixture(f); return f; }, /earlier Ohio home and its official district lookup/],
    ['an earlier home at the current address', () => { const f = hillsdaleToWooster(); const move = Reflect.get(f.ohioSchoolDistrict, 'inOhioMove') as { priorHome: { originalAddress: unknown; lookup: { originalAddress: unknown } } }; move.priorHome.originalAddress = structuredClone(f.taxpayer.address); move.priorHome.lookup.originalAddress = structuredClone(f.taxpayer.address); bindSchoolDistrictFixture(f); return f; }, /earlier Ohio home and its official district lookup/],
    ['a calendar row for a different district', () => { const f = talawandaTraditional(); const p = f.ohioSchoolDistrict.residence.periods[0]; if (p) p.districtCode = '0302'; bindSchoolDistrictFixture(f); return f; }, /different district method/],
  ];
  it.each(rejections)('OH SD register cohorts reject %s', (_label, build, message) => {
    expect(() => calculate(build())).toThrow(message);
  });
});
