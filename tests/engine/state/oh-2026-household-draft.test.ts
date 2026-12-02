// Spec: spec/state/oh-2026-household-draft.yaml. Hand-derived amounts live in the spec; every result stays a non-filing draft.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateOhio2026Baseline } from '@/engine/state/oh-2026-baseline.js';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { OHIO_2026_BASELINE } from '@/models/ohio-2026-baseline.js';
import { Form1099DivSchema } from '@/models/inputs.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import { ohio2026HouseholdFixture, tp1Shape, tp2Shape, tp5Dependents, tp5Shape, tp6Shape, type HouseholdShape } from '../../fixtures/oh-2026-household-draft.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 3, 16, 12)));
afterEach(() => vi.useRealTimers());

type Packet = ReturnType<typeof ohio2026HouseholdFixture>;
const run = (packet: Packet) => calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
const summary = (packet: Packet) => {
  const r = run(packet);
  return { federalAgi: r.federalAgi.toFixed(), ohioAgi: r.ohioAgi.toFixed(), exemptions: r.exemptions.toFixed(), tax: r.taxBeforeCredits.toFixed(),
    exemptionCredit: r.personalExemptionCredit.toFixed(), joint: r.jointFilingCredit.toFixed(), nrc: r.nonresidentCredit.toFixed(), incomeTax: r.incomeTax.toFixed(),
    withholding: r.withholding.toFixed(), due: r.amountDue.toFixed(), refund: r.refund.toFixed(), status: r.calculationStatus, filingQualified: r.filingQualified };
};
const draft = (fields: Partial<ReturnType<typeof summary>>) => ({ ohioAgi: fields.federalAgi, exemptionCredit: '0', joint: '0', nrc: '0', due: '0', refund: '0',
  status: 'incomplete', filingQualified: false, ...fields });

it('pins the enrolled H.B. 96 2026 rate exemption and joint credit constants', () => {
  const amounts = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
  expect(amounts({ threshold: OHIO_2026_BASELINE.nonbusinessThreshold, base: OHIO_2026_BASELINE.nonbusinessBaseTax, rate: OHIO_2026_BASELINE.nonbusinessRate,
    business: OHIO_2026_BASELINE.businessRate, exemptionLimit: OHIO_2026_BASELINE.exemptionMagiLimit, tiers: OHIO_2026_BASELINE.exemptionTiers,
    jointLimit: OHIO_2026_BASELINE.jointMagiLimit, jointMinimum: OHIO_2026_BASELINE.jointMinimumQualifyingIncome, jointCap: OHIO_2026_BASELINE.jointCreditMaximum,
    jointTiers: OHIO_2026_BASELINE.jointCreditTiers })).toEqual({ threshold: '26050', base: '332', rate: '0.0275', business: '0.03', exemptionLimit: '500000',
    tiers: [{ maximumMagi: '40000', amount: '2400' }, { maximumMagi: '80000', amount: '2150' }, { maximumMagi: null, amount: '1900' }],
    jointLimit: '500000', jointMinimum: '500', jointCap: '650',
    jointTiers: [{ maximumMagiLessExemptions: '25000', rate: '0.2' }, { maximumMagiLessExemptions: '50000', rate: '0.15' },
      { maximumMagiLessExemptions: '75000', rate: '0.1' }, { maximumMagiLessExemptions: null, rate: '0.05' }] });
  const at = (magi: string) => calculateOhio2026Baseline({ taxYear: 2026, filingStatus: 'married_filing_jointly', ohioAdjustedGrossIncome: magi, businessIncomeDeduction: '0',
    qualifyingCapitalGainsAndPayrollDeduction: '0', taxableBusinessIncome: '0', eligibleExemptions: 2, precedingCredits: '0', primaryQualifyingIncome: '1000', spouseQualifyingIncome: '1000' });
  expect([at('499999').exemptions.toFixed(), at('499999').jointFilingCredit.gt(0), at('500000').exemptions.toFixed(), at('500000').jointFilingCredit.toFixed()])
    .toEqual(['3800', true, '0', '0']);
});

describe('joint and dependent households', () => {
  it.each([
    ['TP5', { federalAgi: '99592', exemptions: '7600', tax: '2145', joint: '107', incomeTax: '2038', withholding: '1740', due: '298' }],
    ['TP5-B80000', { federalAgi: '80000', exemptions: '8600', tax: '1579', joint: '158', incomeTax: '1421', withholding: '1325', due: '96' }],
    ['TP5-B80001', { federalAgi: '80001', exemptions: '7600', tax: '1607', joint: '161', incomeTax: '1446', withholding: '1325', due: '121' }],
    ['TP5-HIGH', { federalAgi: '600011', exemptions: '0', tax: '16116', joint: '0', incomeTax: '16116', withholding: '17400', refund: '1284' }],
  ] as const)('drafts the reviewer %s joint household with two dependents', (variant, expected) => {
    expect(summary(ohio2026HouseholdFixture(tp5Shape(variant)))).toEqual(draft(expected));
  });

  it("adds one exemption for a single filer's federal dependent", () => {
    const shape: HouseholdShape = { status: 'full_year_resident', periods: [{ from: '2026-01-01', to: '2026-12-31', domicileState: 'OH' }], dependents: [tp5Dependents[0]!],
      w2s: [{ employer: 'FICTIONAL SINGLE PARENT EMPLOYER INC', ein: '31-2222222', wages: '70000.00', holder: 'primary', rows: [{ state: 'OH', wages: '70000.00', withheld: '1500.00' }], service: [['2026-01-01', '2026-12-31', 'OH', '70000.00']] }] };
    expect(summary(ohio2026HouseholdFixture(shape))).toEqual(draft({ federalAgi: '70000', exemptions: '4300', tax: '1422', incomeTax: '1422', withholding: '1500', refund: '78' }));
  });

  const dependent = (p: Packet) => p.input.taxpayer.dependents[1]!;
  const neighbors: Array<[string, (p: Packet) => void, RegExp]> = [
    ['without the federal dependent review', p => { Reflect.deleteProperty(p.sources, 'federalDependentReview'); }, /confirmed federal dependent review/],
    ['repeating an owner SSN', p => { dependent(p).ssn = p.input.taxpayer.spouse!.ssn; rebindOhio2026Ordinary(p); }, /actual current2026 taxpayer and source year required/],
    ['repeating another dependent SSN', p => { dependent(p).ssn = p.input.taxpayer.dependents[0]!.ssn; rebindOhio2026Ordinary(p); }, /actual current2026 taxpayer and source year required/],
    ['with an incomplete SSN', p => { dependent(p).ssn = '987-65-43'; rebindOhio2026Ordinary(p); }, /distinct actual dependent identities/],
    ['born after 2026', p => { dependent(p).dateOfBirth = '2027-01-02'; rebindOhio2026Ordinary(p); }, /dependent born by the end of 2026/],
    ['not claimed as a federal dependent', p => { Object.assign(dependent(p), { qualifiesForCTC: false, qualifiesForODC: false }); rebindOhio2026Ordinary(p); }, /claimed federal dependent/],
    ['below the three-child EITC phaseout', p => {
      for (const [index, w2] of p.input.w2s.entries()) {
        const wages = index === 0 ? '40000.00' : '30000.00';
        for (const target of [w2, w2.stateLocalSources!.originalW2!]) Object.assign(target, { wages, socialSecurityWages: wages, medicareWages: wages, stateWages: wages });
        w2.stateLocalSources!.stateRows[0]!.wages = wages;
        (p.sources.employmentOriginals as Array<{ serviceRows: Array<{ wages: string }> }>)[index]!.serviceRows[0]!.wages = wages;
        p.input.ohioResidency!.owners[index]!.amounts!.wages.federalAmount = wages;
        p.input.ohioResidency!.owners[index]!.amounts!.wages.residentAmount = wages;
      }
      rebindOhio2026Ordinary(p);
    }, /dependents with federal AGI below the completed 2026 EITC phaseout for three or more children need the separate EIC method/],
    ['with a third-state withholding row', p => {
      const proof = p.input.w2s[0]!.stateLocalSources!;
      proof.stateReporting = 'multiple';
      proof.stateRows.push({ printedRow: 2, sourceReference: 'PRIVATE-ROW-KY', state: 'KY', employerStateIDStatus: 'reported', employerStateID: 'PRIVATE-ID-KY', wages: '1000.00', withheld: '40.00' });
      rebindOhio2026Ordinary(p);
    }, /other-state tax source requires its separate method/],
  ];
  it.each(neighbors)('holds the dependent household neighbor %s', (_label, edit, message) => {
    const packet = ohio2026HouseholdFixture(tp5Shape('TP5'));
    edit(packet);
    expect(() => run(packet)).toThrow(message);
  });

  it('holds the dependent household neighbor on the bank interest method', () => {
    const packet = ohio2026HouseholdFixture({ ...tp6Shape, dependents: [tp5Dependents[0]!] });
    expect(() => run(packet)).toThrow(/dependents require the ordinary employee method/);
  });
});

describe('bank interest with an actual balance payment', () => {
  it.each([
    ['TP6', tp6Shape, { federalAgi: '48115', exemptions: '2150', tax: '880', incomeTax: '880', withholding: '865', due: '15' }],
    ['TP2', tp2Shape, { federalAgi: '81445', exemptions: '1900', tax: '1803', nrc: '887', incomeTax: '916', withholding: '736', due: '180' }],
  ] as const)('drafts the reviewer %s bank interest return with an actual balance payment', (_label, shape, expected) => {
    const packet = ohio2026HouseholdFixture(shape);
    expect(summary(packet)).toEqual(draft(expected));
    expect(run(packet).actualBalancePayment?.outstandingTaxBalance.toFixed()).toBe('0');
  });

  it('drafts the reviewer TP1 midyear-move wage return with an actual balance payment', () => {
    expect(summary(ohio2026HouseholdFixture(tp1Shape))).toEqual(draft({ federalAgi: '72593', exemptions: '2150', tax: '1553', nrc: '822', incomeTax: '731', withholding: '612', due: '119' }));
  });

  const neighbors: Array<[string, HouseholdShape, (p: Packet) => void, RegExp]> = [
    ['with cash dividends', tp6Shape, p => {
      const form = Form1099DivSchema.parse({ taxYear: 2026, payer: 'FICTIONAL DOMESTIC CORPORATION', payerTin: '55-5555513', accountReference: 'PRIVATE-SHARES-001', accountHolder: 'primary',
        ordinaryDividends: '100', qualifiedDividends: '0', totalCapitalGainDistributions: '0', section1250Gain: '0', section1202Gain: '0', collectiblesGain: '0', nondividendDistributions: '0',
        federalWithheld: '0', section199ADividends: '0', foreignTaxPaid: '0', exemptInterestDividends: '0', specifiedPrivateActivityBondInterest: '0', stateWithheld: '0' });
      p.input.form1099Div = [form];
      const { firstName, lastName, ssn } = p.input.taxpayer.primary;
      p.sources.methodId = 'oh-2026-full-year-bank-interest-and-cash-dividend-employee-draft-v1';
      p.sources.cashDividendOriginal = { sourceTaxYear: 2026, sourceReference: 'PRIVATE-DIV-FORM', payerName: form.payer, payerTin: form.payerTin, accountReference: 'PRIVATE-SHARES-001',
        recipient: { accountHolder: 'primary', firstName, lastName, ssn }, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true, noOtherOriginalReportingConfirmed: true,
        completeAccountReferenceConfirmed: true, cashMethodOrdinaryDirectDomesticHoldingConfirmed: true, completeActualCashDistributionsConfirmed: true,
        credits: [{ sourceReference: 'PRIVATE-DIV-CREDIT', accountReference: 'PRIVATE-SHARES-001', creditedOn: '2026-12-15', amount: '100', availableOnCreditDateConfirmed: true, domicileStateAtCredit: 'OH' }] };
      const interest = p.input.ohioResidency!.owners[0]!.amounts!.interestDividends;
      interest.federalAmount = interest.residentAmount = '1384.67';
      rebindOhio2026Ordinary(p);
    }, /actual small balance payment needs the ordinary employee method/],
    ['above the statutory threshold', { ...tp6Shape, balancePaid: '515', w2s: [{ ...tp6Shape.w2s[0]!, rows: [{ state: 'OH', wages: '46830.12', withheld: '365.00' }] }] }, () => {},
      /balance above \$500 needs the IT\/SD 2210 interest penalty method/],
    ['with a payment that differs from the balance', { ...tp6Shape, balancePaid: '16' }, () => {}, /must equal fresh remaining tax/],
  ];
  it.each(neighbors)('holds the bank interest balance neighbor %s', (_label, shape, edit, message) => {
    const packet = ohio2026HouseholdFixture(shape);
    edit(packet);
    expect(() => run(packet)).toThrow(message);
  });
});
