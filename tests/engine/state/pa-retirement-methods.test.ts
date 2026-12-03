/**
 * Spec: spec/state/pa-retirement-sources.yaml. Every expected amount was derived by hand
 * from the 2025 PA-40 instructions (rev 04-25) before any product output was observed.
 */
import {expect, it} from 'vitest';
import {calculatePAOrdinaryReturn} from '@/engine/state/pa-ordinary-return.js';
import {calculatePAResidencySources} from '@/engine/state/pa-residency-sources.js';
import {calculatePARetirementSources} from '@/engine/state/pa-retirement-sources.js';
import type {PAResidencyStatus} from '@/models/pa-residency.js';
import {guidedPARetirementSourceFixture} from '../../fixtures/guided-pa-bridge-complete.js';
import {paOrdinaryEmployeeReturnFixture} from '../../fixtures/pa-ordinary-employee-sources.js';
import {paMoverNonresidentFixture, paResidentBaseFixture} from '../../fixtures/pa-ordinary-movers-nonresidents.js';
import {paOrdinaryReturnFixture} from '../../fixtures/pa-ordinary-return.js';
import {rebindPAMover} from '../../fixtures/pa-ordinary-movers-nonresidents.js';
import {dayNumber, earlyRow, retirementPacket, withRefund, withRetirementRows, type PARetirementRowSpec} from '../../fixtures/pa-retirement-methods.js';

type Fixture = ReturnType<typeof paOrdinaryReturnFixture>;
const nyFormer = {name: 'Fictional Albany Printing Company', ein: '32-0000003'};
const inboundPAPeriod = [{from: dayNumber('2025-07-15'), through: dayNumber('2025-12-31')}];

function resident(rows: PARetirementRowSpec[], dateOfBirth?: string): Fixture {
  const f = paOrdinaryReturnFixture('resident', 2025);
  if (dateOfBirth) f.input.taxpayer.primary.dateOfBirth = dateOfBirth;
  return withRetirementRows(f, rows);
}
function run(f: Fixture, status: PAResidencyStatus = 'resident', residentPeriods?: Array<{from: number; through: number}>) {
  return calculatePARetirementSources(f.input, retirementPacket(f), {status, ...(residentPeriods ? {residentPeriods} : {})});
}
const money = (r: ReturnType<typeof run>) => ({
  compensation: r.paTaxableCompensation.toFixed(2), eligible: r.excludedEligibleRetirement.toFixed(2),
  nonPA: r.excludedNonPARetirement.toFixed(2), withheld: r.paWithholding.toFixed(2),
});
function lines(f: {input: Fixture['input']; facts: unknown; sources?: unknown; completion?: unknown}) {
  const r = calculatePAOrdinaryReturn(f.input, f.facts, f.sources ?? f.completion), p = r.pa40;
  return {'SP eligibility': r.scheduleSP.eligibilityIncome.toFixed(),
    '1a': p.compensation.toFixed(), '2': p.interest.toFixed(), '9': p.totalPATaxableIncome.toFixed(), '11': p.adjustedPATaxableIncome.toFixed(),
    '12': p.taxLiability.toFixed(), '13': p.stateWithholding.toFixed(), '24': p.totalPaymentsAndCredits.toFixed(),
    '26': p.taxDue.toFixed(), '29': p.netOverpayment.toFixed(),
  };
}

// Item 3: resident Code 1 and Code 2 cost recovery (PA-40 IN 2025 p.12-13 "Code 1 & 2", p.13 Filing Tip 1).
it.each(['1', '2'] as const)('resident code %s early employer distribution is PA compensation by cost recovery', code => {
  // 8000.00 Box 1 - 3250.40 adjusted basis = 4749.60 PA compensation; nothing excluded.
  const r = run(resident([earlyRow({code, paWithheld: '150.00'})]));
  expect(money(r)).toEqual({compensation: '4749.60', eligible: '0.00', nonPA: '0.00', withheld: '150.00'});
});

it('cost recovery adjusted basis subtracts previous distributions and unrepaid loans and never goes below zero', () => {
  const cases: Array<[Partial<PARetirementRowSpec>, string]> = [
    [{contributions: '3250.40', previous: '1250.40'}, '6000.00'], // basis 2000.00; 8000.00 - 2000.00
    [{contributions: '1000.00', previous: '1500.00'}, '8000.00'], // basis max(0, -500.00) = 0
    [{gross: '2000.00', contributions: '3250.40', previous: '0'}, '0.00'], // max(0, 2000.00 - 3250.40)
  ];
  for (const [overrides, expected] of cases) expect(run(resident([earlyRow(overrides)])).paTaxableCompensation.toFixed(2), JSON.stringify(overrides)).toBe(expected);
});

it('cost recovery basis must be an explicit confirmed source amount', () => {
  for (const contributions of ['', 'unknown', '-1']) expect(() => run(resident([earlyRow({contributions})])), contributions).toThrow(/unknown is not zero/);
  for (const previous of ['', '1,000']) expect(() => run(resident([earlyRow({previous})])), previous).toThrow(/unknown is not zero/);
  for (const value of [null, false]) {
    const f = resident([earlyRow()]);
    (retirementPacket(f).statements[0].qualification as Record<string, unknown>).allEmployeeContributionsKnownConfirmed = value;
    expect(() => run(f), String(value)).toThrow(/allEmployeeContributionsKnownConfirmed/);
  }
});

it('reviewer 7B amounts give 9750 of PA compensation by cost recovery', () => {
  // Box 1 24000.00, separated 2024-11-30 before plan age 62, contributions 14250.00, no previous distributions or loans.
  const r = run(resident([earlyRow({gross: '24000.00', distributionDate: '2025-03-18', contributions: '14250.00', previous: '0'})], '1972-02-10'));
  expect(money(r)).toEqual({compensation: '9750.00', eligible: '0.00', nonPA: '0.00', withheld: '0.00'});
});

it('early distribution contradictions and unsupported shapes reject', () => {
  // Separated 2022-06-30, after the 2020-04-22 plan-age-62 birthday, yet answered "conditions not met".
  expect(() => run(resident([earlyRow({separationDate: '2022-06-30'})], '1958-04-22'))).toThrow(/contradicts/);
  expect(() => run(resident([earlyRow({separationDate: '2025-06-01', distributionDate: '2025-05-20'})]))).toThrow(/chronology/);
  expect(() => run(resident([earlyRow({conditionsMet: null})]))).toThrow(/retirementAgeAndServiceConditionsMetConfirmed/);
  expect(() => run(resident([earlyRow({code: '7'})]))).toThrow(/Code 7 cost recovery/);
  expect(() => run(resident([earlyRow({conditionsMet: true, separationDate: '2022-06-30'})], '1958-04-22'))).toThrow(/eligible Code 1 or 2 exclusion/);
  const ira = resident([earlyRow()]), [original] = ira.input.form1099R ?? [];
  if (!original) throw Error('Fictional original missing');
  original.iraSepSimple = true;
  retirementPacket(ira).statements[0].original = structuredClone(original);
  expect(() => run(ira)).toThrow(/iraSepSimple/);
  const unknownPlan = resident([earlyRow()]);
  retirementPacket(unknownPlan).statements[0].qualification.planType = '';
  expect(() => run(unknownPlan)).toThrow(/other actual plan/);
});

it('PA ordinary return composes a resident code 1 cost recovery distribution on line 1a', () => {
  // W-2 50000.00 + 4749.60 = 54749.60 -> 54750; + interest 120 = 54870; x 0.0307 = 1684.509 -> 1685; 1539 + 150 = 1689; refund 4.
  const f = withRefund(withRetirementRows(paResidentBaseFixture(2025), [earlyRow({paWithheld: '150.00'})]), '4');
  expect(lines(f)).toEqual({'1a': '54750', '2': '120', '9': '54870', '11': '54870', '12': '1685', '13': '1689', '24': '1689', '26': '0', '29': '4', 'SP eligibility': '54870'});
});

it('cost recovery compensation with Schedule UE employee sources rejects', () => {
  // Schedule UE reconciles printed line 1a per employer; a retirement addition to line 1a needs its own reconciliation.
  const f = withRetirementRows(paOrdinaryEmployeeReturnFixture('resident'), [earlyRow()]);
  expect(() => calculatePAResidencySources(f.input, f.input.paResidencySources)).toThrow(/Schedule UE employee sources requires its separate method/);
});

// Item 4: reviewer 7A shape, defined-benefit plan with normal retirement age 62 (PA-40 IN 2025 p.13 "Code 7").
function definedBenefit(retired = '2024-06-30', age: number | null = 62) {
  const f = guidedPARetirementSourceFixture();
  for (const packet of [f.source, f.input.paResidencySources.retirementSources]) {
    if (!packet) throw Error('Fictional pension packet missing');
    Object.assign(packet.statements[0].qualification, {planType: 'employer_401a_defined_benefit', normalRetirementAge: age, actualRetirementDate: retired});
  }
  return f;
}

it('eligible defined benefit pension after retiring past plan age 62 is excluded', () => {
  // Born 1960-02-15: plan age 62 reached 2022-02-15; retired 2024-06-30 at 64; Code 7 5000.00 excluded, 500.00 PA withheld.
  const f = definedBenefit();
  const r = calculatePARetirementSources(f.input, f.source, {status: 'resident'});
  expect([r.excludedEligibleRetirement, r.paTaxableCompensation, r.paWithholding].map(v => v.toFixed(2))).toEqual(['5000.00', '0.00', '500.00']);
  for (const [retired, age] of [['2022-02-14', 62], ['2024-06-30', null]] as const) {
    const g = definedBenefit(retired, age);
    expect(() => calculatePARetirementSources(g.input, g.source, {status: 'resident'}), retired + String(age)).toThrow();
  }
});

it('PA ordinary return composes a defined benefit retiree with the pension excluded', () => {
  // Line 1a 60000 (W-2 only; the eligible pension is not SP eligibility income, PA-40 SP 2025 p.5); 60000 x 0.0307 = 1842; withholding 2000 + 500 = 2500; overpayment 658.
  expect(lines(definedBenefit())).toEqual({'1a': '60000', '2': '0', '9': '60000', '11': '60000', '12': '1842', '13': '2500', '24': '2500', '26': '0', '29': '658', 'SP eligibility': '60000'});
});

function retireeRefundFixture() {
  const f = resident([earlyRow({ code: '7', gross: '31000.00', paWithheld: '100.23', planType: 'employer_401a_defined_benefit',
    separationDate: '2024-06-30', distributionDate: '2025-12-31', conditionsMet: true, contributions: '0' })], '1960-02-15');
  const {input} = f;
  input.w2s = [];
  input.paResidencySources.wages = [];
  input.form1099Int = [];
  input.paResidencySources.interest = [];
  const {firstName, lastName} = input.taxpayer.primary;
  const ss = { sourceTaxYear: 2025, accountHolder: 'primary' as const, recipient: `${firstName} ${lastName}`, netBenefits: '18000', federalWithheld: '0' };
  input.formSSA1099 = [ss];
  input.socialSecurityFacts = { sourceFactsConfirmed: true, puertoRicoIncomeExclusion: '0', americanSamoaIncomeExclusion: '0' };
  input.paResidencySources.socialSecurityRetirement = { ownCurrentYearRetirementBenefitConfirmed: true, original: structuredClone(ss) };
  rebindPAMover(f);
  withRefund(f, '100');
  return f;
}

it('composes a refund from just the excluded retiree pension and Social Security', () => {
  const f = retireeRefundFixture();
  const {input} = f;
  expect(lines(f)).toMatchObject({'1a': '0', '9': '0', '11': '0', '12': '0', '13': '100', '24': '100', '26': '0', '29': '100'});
  expect(calculatePAOrdinaryReturn(input, f.facts, f.sources).refundDisposition.refund.toFixed()).toBe('100');
  retirementPacket(f).statements[0].withholding!.notRefundedTransferredOrCreditedElsewhereConfirmed = false;
  expect(() => calculatePAOrdinaryReturn(input, f.facts, f.sources)).toThrow(/withholding|source/i);
});

it('admits a late voluntary pension refund only with current proof and no filing requirement', () => {
  const f = retireeRefundFixture();
  f.facts.timing.date = '2026-12-03';
  f.facts.timing.asOfDate = f.facts.timing.date;
  f.sources.otherStateTaxes.jurisdictions[0].completeThroughDate = f.facts.timing.asOfDate;
  const voluntaryRetireeRefund = {
    recordsReference: 'Fictional corrected-document and refund account history', reviewedThrough: f.facts.timing.asOfDate,
    noOtherFilingRequirement: true, noPriorClaimOrReturn: true, noWithholdingCorrection: true,
  };
  expect(() => calculatePAOrdinaryReturn(f.input, f.facts, f.sources)).toThrow(/voluntary or low-income/);
  const result = calculatePAOrdinaryReturn(f.input, {...f.facts, voluntaryRetireeRefund}, f.sources);
  expect(result.pa40.penaltiesAndInterest.toFixed()).toBe('0');
  expect(result.refundDisposition.refund.toFixed()).toBe('100');
  for (const incomplete of [{noPriorClaimOrReturn: false}, {reviewedThrough: '2026-12-02'}, {noWithholdingCorrection: false}]) {
    expect(() => calculatePAOrdinaryReturn(f.input, {...f.facts, voluntaryRetireeRefund: {...voluntaryRetireeRefund, ...incomplete}}, f.sources))
      .toThrow(/voluntary|return|withholding/i);
  }
});

it('holds a filed, expired or sub-dollar use-tax retiree refund claim', () => {
  const f = retireeRefundFixture();
  const observation = '2026-12-03';
  f.facts.timing = { ...f.facts.timing, kind: 'expected', date: observation, asOfDate: observation };
  f.sources.otherStateTaxes.jurisdictions[0].completeThroughDate = observation;
  f.facts.voluntaryRetireeRefund = {
    recordsReference: 'Fictional original payment and claim records', reviewedThrough: observation,
    noOtherFilingRequirement: true, noPriorClaimOrReturn: true, noWithholdingCorrection: true,
  };
  const invalidScenarios = [
    () => calculatePAOrdinaryReturn(f.input, { ...f.facts, timing: { ...f.facts.timing, kind: 'filed' } }, f.sources),
    () => calculatePAOrdinaryReturn(f.input, {
      ...f.facts,
      useTax: { status: 'itemized', sourceReference: 'Fictional original receipt', locality: 'remainder_of_pa', classificationConfirmed: true,
        purchases: [{ sourceReference: 'Fictional $7 taxable purchase', date: '2025-05-01', kind: 'goods',
          taxableAmount: '7', allowableTaxPaid: '0', original: { date: '2025-05-01', amount: '7', taxPaid: '0', receiptNumber: 'R-1' } }] },
    }, f.sources),
    () => {
      const expired = '2028-01-01';
      const sources = structuredClone(f.sources);
      sources.otherStateTaxes.jurisdictions[0].completeThroughDate = expired;
      return calculatePAOrdinaryReturn(f.input, {
        ...f.facts, timing: { ...f.facts.timing, date: expired, asOfDate: expired },
        voluntaryRetireeRefund: { ...f.facts.voluntaryRetireeRefund!, reviewedThrough: expired },
      }, sources);
    },
  ];
  for (const calculate of invalidScenarios) expect.soft(calculate).toThrow(/voluntary|use tax|claim period/);
});

it('admits documented no local return for a Pennsylvania pension refund', () => {
  const f = retireeRefundFixture();
  const local = { status: 'no_return_required' as const, sourceReference: 'Fictional collector guidance',
    allResidentAndWorkJurisdictionsReviewedConfirmed: true,
    jurisdictions: [{ name: 'Fictional residence jurisdiction', sourceReference: 'Fictional pension-only collector decision', returnRequired: false }] };
  const result = calculatePAOrdinaryReturn(f.input, f.facts, { ...f.sources, local });
  expect(result.localBoundary).toMatchObject({ status: 'no_return_required', jurisdictions: [{ returnRequired: false }] });
  expect(result.refundDisposition.refund.toFixed()).toBe('100');
  expect(() => calculatePAOrdinaryReturn(f.input, f.facts, { ...f.sources, local: { ...local, jurisdictions: [] } })).toThrow(/local/i);
  const inconsistent = { ...local, jurisdictions: [{ ...local.jurisdictions[0], returnRequired: true }] };
  expect(() => calculatePAOrdinaryReturn(f.input, f.facts, { ...f.sources, local: inconsistent })).toThrow(/local/i);
  const other = paOrdinaryReturnFixture('resident');
  expect(() => calculatePAOrdinaryReturn(other.input, other.facts, { ...other.sources, local })).toThrow(/local/i);
});

// Item 1: nonresidents (PA-40 IN 2025 p.42; TRC 301(k); PA PIT Guide "Retirement Income").
it.each([
  ['an eligible code 7 defined benefit pension',
    earlyRow({code: '7', gross: '24000.00', planType: 'employer_401a_defined_benefit', separationDate: '2022-06-30', distributionDate: '2025-12-31', conditionsMet: true, contributions: '0', former: nyFormer}),
    {compensation: '0.00', eligible: '24000.00', nonPA: '0.00', withheld: '0.00'}, '1958-04-22'],
  ['a code 1 early distribution with no PA services or PA-resident contributions',
    earlyRow({gross: '10000.00', contributions: '2000.00', paWithheld: '100.00', former: nyFormer, nonresidentSourcing: {noPAServices: true, noResidentContributions: true, sepp: null}}),
    {compensation: '0.00', eligible: '0.00', nonPA: '8000.00', withheld: '100.00'}, undefined],
  ['a code 2 distribution paid in substantially equal periodic payments',
    earlyRow({code: '2', gross: '10000.00', contributions: '2000.00', former: nyFormer, nonresidentSourcing: {noPAServices: false, noResidentContributions: false, sepp: true}}),
    {compensation: '0.00', eligible: '0.00', nonPA: '8000.00', withheld: '0.00'}, undefined],
] as const)('nonresident %s is excluded from PA income', (_name, row, expected, dateOfBirth) => {
  expect(money(run(resident([row], dateOfBirth), 'nonresident'))).toEqual(expected);
});

it('nonresident early distribution tied to PA services or PA-resident contributions rejects', () => {
  const answers: Array<PARetirementRowSpec['nonresidentSourcing']> = [undefined, {noPAServices: false, noResidentContributions: true, sepp: null},
    {noPAServices: true, noResidentContributions: false, sepp: false}, {noPAServices: null, noResidentContributions: null, sepp: null}, {noPAServices: true, noResidentContributions: true, sepp: false}];
  for (const [index, nonresidentSourcing] of answers.entries()) {
    const f = resident([earlyRow({gross: '10000.00', contributions: '2000.00', nonresidentSourcing})]);
    if (index === answers.length - 1) {
      expect(money(run(f, 'nonresident')).nonPA).toBe('8000.00'); // both nexus answers true is enough without periodic payments
      continue;
    }
    expect(() => run(f, 'nonresident'), JSON.stringify(nonresidentSourcing)).toThrow(/PA-source allocation method/);
  }
  const blank = resident([earlyRow({nonresidentSourcing: {noPAServices: true, noResidentContributions: true, sepp: null}})]);
  const sourcing = retirementPacket(blank).statements[0].nonresidentSourcing;
  if (sourcing) sourcing.sourceReference = ' ';
  expect(() => run(blank, 'nonresident')).toThrow(/actual source reference is required/);
});

it('PA ordinary return composes a nonresident excluded code 1 distribution with its PA withholding on line 13', () => {
  // NY commuter, SP eligibility 52000 + 8000 non-PA = 60000: line 1a 52000; 52000 x 0.0307 = 1596.40 -> 1596; withholding 1596.40 + 100.00 = 1696.40 -> 1696; refund 100.
  const f = withRefund(withRetirementRows(paMoverNonresidentFixture('nonresident-ny', 2025), [
    earlyRow({gross: '10000.00', contributions: '2000.00', paWithheld: '100.00', former: nyFormer, nonresidentSourcing: {noPAServices: true, noResidentContributions: true, sepp: null}}),
  ]), '100');
  expect(lines(f)).toEqual({'1a': '52000', '2': '0', '9': '52000', '11': '52000', '12': '1596', '13': '1696', '24': '1696', '26': '0', '29': '100', 'SP eligibility': '60000'});
});

// Item 2: part-year residents split by the actual distribution date (PA-40 IN 2025 p.42).
const partYearRows = () => [
  earlyRow({account: 'Fictional-Albany-Printing-401k', payer: 'Fictional Albany Printing 401(k) Plan', payerTin: '32-0000004', gross: '6000.00', contributions: '1000.00',
    distributionDate: '2025-03-10', former: nyFormer, nonresidentSourcing: {noPAServices: true, noResidentContributions: true, sepp: null}}),
  earlyRow({gross: '4000.00', contributions: '500.00', distributionDate: '2025-09-15', paWithheld: '107.20'}),
];

it('part-year distributions follow the domicile period on the distribution date', () => {
  // March 10 (New York period): 6000.00 - 1000.00 = 5000.00 non-PA. September 15 (PA period): 4000.00 - 500.00 = 3500.00 PA compensation.
  expect(money(run(resident(partYearRows()), 'part_year', inboundPAPeriod))).toEqual({compensation: '3500.00', eligible: '0.00', nonPA: '5000.00', withheld: '107.20'});
  // The same March distribution with no PA-source answers rejects only because it falls in the nonresident period.
  const rows = partYearRows();
  delete rows[0].nonresidentSourcing;
  expect(() => run(resident(rows), 'part_year', inboundPAPeriod)).toThrow(/PA-source allocation method/);
  rows[0].distributionDate = '2025-08-10';
  expect(money(run(resident(rows), 'part_year', inboundPAPeriod)).compensation).toBe('8500.00');
});

it('part-year distribution without an actual distribution date rejects', () => {
  for (const distributionDate of ['', '2025-02-30', 'March 10']) {
    const rows = partYearRows();
    rows[0].distributionDate = distributionDate;
    expect(() => run(resident(rows), 'part_year', inboundPAPeriod), distributionDate).toThrow(/date/);
  }
  expect(() => run(resident(partYearRows()), 'part_year')).toThrow(/resident periods/);
});

it('PA ordinary return composes a part-year resident with one excluded and one taxable distribution', () => {
  // 24000 + 3500 = 27500; x 0.0307 = 844.25 -> 844; withholding 736.80 + 107.20 = 844.00; nothing due or refunded.
  // Schedule SP line 6 non-PA income 5000 (PA-40 SP 2025 p.5): eligibility 27500 + 5000 = 32500.
  const f = withRetirementRows(paMoverNonresidentFixture('inbound', 2025), partYearRows());
  expect(lines(f)).toEqual({'1a': '27500', '2': '0', '9': '27500', '11': '27500', '12': '844', '13': '844', '24': '844', '26': '0', '29': '0', 'SP eligibility': '32500'});
});
