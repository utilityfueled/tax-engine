import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { ohio2026ActualBalanceFixture } from '../../fixtures/oh-2026-actual-balance-payment.js';
import { Form1099DivSchema, Form1099IntSchema } from '@/models/inputs.js';
import { ohio2026OrdinaryFixture, rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';

// Spec: state/oh-2026-return-draft.yaml#full-year-and-nonresident-ordinary-interest-and-dividends


// Completed annual payroll in these fixtures is observed during the 2027 filing season.
beforeEach(() => vi.setSystemTime(new Date(2027, 2, 1, 12)));
afterEach(() => vi.useRealTimers());

const scenarios = {
  full_year_resident: { method: 'full-year', declaration: 'full-year', ohioWages: '50000', allocation: '4000', ratio: '0.0000', credit: '0', tax: '1042', refund: '208' },
  part_year_resident: { method: 'part-year', declaration: 'part-year', ohioWages: '30000', allocation: '1000', ratio: '0.4259', credit: '444', tax: '598', refund: '402' },
  nonresident: { method: 'nonresident', declaration: 'nonresident', ohioWages: '10000', allocation: '0', ratio: '0.8148', credit: '849', tax: '193', refund: '807' },
} as const;

type Status = keyof typeof scenarios;

function dividendFixture(status: Status = 'part_year_resident') {
  const scenario = scenarios[status];
  const { input, sources } = ohio2026OrdinaryFixture(status, '50000', scenario.ohioWages);
  input.taxpayer.stateResidency = scenario.declaration;
  const [w2] = input.w2s;
  const stateLocal = w2?.stateLocalSources;
  const stateRow = stateLocal?.stateRows[0];
  const allocation = input.ohioResidency?.owners[0]?.amounts.interestDividends;
  if (!w2 || !stateLocal || !stateRow || !allocation) throw new Error('Complete Ohio wage originals required');
  if (status === 'full_year_resident') {
    w2.stateTaxWithheld = stateLocal.originalW2.stateTaxWithheld = stateRow.withheld = '1250';
  } else if (status === 'nonresident') {
    w2.stateWages = stateLocal.originalW2.stateWages = stateRow.wages = '10000';
  }
  const accountReference = 'PRIVATE-ACCT-009';
  const payer = 'Fictional Domestic Corporation';
  const payerTin = '55-5555512';
  const form = Form1099DivSchema.parse({
    taxYear: 2026, payer, payerTin, accountReference, accountHolder: 'primary', ordinaryDividends: '4000',
    qualifiedDividends: '0', totalCapitalGainDistributions: '0', section1250Gain: '0', section1202Gain: '0',
    collectiblesGain: '0', nondividendDistributions: '0', federalWithheld: '0', section199ADividends: '0',
    foreignTaxPaid: '0', exemptInterestDividends: '0', specifiedPrivateActivityBondInterest: '0', stateWithheld: '0',
  });
  input.form1099Div = [form];
  allocation.federalAmount = '4000';
  allocation.residentAmount = scenario.allocation;
  const { firstName, lastName, ssn } = input.taxpayer.primary;
  const juneDomicile = status === 'full_year_resident' ? 'OH' : 'VA';
  const julyDomicile = status === 'nonresident' ? 'VA' : 'OH';
  const original = {
    sourceTaxYear: 2026, sourceReference: 'PRIVATE-2026-DIV-STATEMENT', payerName: payer, payerTin, accountReference,
    recipient: { accountHolder: 'primary', firstName, lastName, ssn },
    currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    noOtherOriginalReportingConfirmed: true, completeAccountReferenceConfirmed: true,
    cashMethodOrdinaryDirectDomesticHoldingConfirmed: true,
    completeActualCashDistributionsConfirmed: true,
    credits: [
      { sourceReference: 'PRIVATE-DIV-JUNE', accountReference, creditedOn: '2026-06-30', amount: '3000', domicileStateAtCredit: juneDomicile, availableOnCreditDateConfirmed: true },
      { sourceReference: 'PRIVATE-DIV-JULY', accountReference, creditedOn: '2026-07-01', amount: '1000', domicileStateAtCredit: julyDomicile, availableOnCreditDateConfirmed: true },
    ],
  };
  const packet = { input, sources: { ...sources, methodId: `oh-2026-${scenario.method}-cash-dividend-employee-draft-v1`, cashDividendOriginal: original }, form, allocation, original };
  rebindOhio2026Ordinary(packet);
  return packet;
}

type Packet = ReturnType<typeof dividendFixture>;
const run = ({ input, sources }: Pick<Packet, 'input' | 'sources'>) => calculateOhio2026ReturnDraftFromSources({ taxInput: input, sources });

function combinedInvestmentFixture(status: Status = 'part_year_resident') {
  const packet = dividendFixture(status);
  const accountReference = 'PRIVATE-BANK-011';
  const payer = 'Fictional Domestic Bank';
  const payerTin = '55-5555513';
  const bankForm = Form1099IntSchema.parse({
    taxYear: 2026, payer, payerTin, accountReference, accountHolder: 'primary', interestIncome: '4000',
    earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0', federalWithheld: '0',
    foreignTaxPaid: '0', taxExemptInterest: '0', privateActivityBondInterest: '0', stateWithheld: '0',
  });
  const bankInterestOriginal = {
    sourceTaxYear: 2026, sourceReference: 'PRIVATE-2026-INT-STATEMENT', payerName: payer, payerTin, accountReference,
    recipient: { ...packet.original.recipient }, currentUncorrectedNonvoidOriginalConfirmed: true,
    allOriginalBoxesKnownConfirmed: true, noOtherOriginalReportingConfirmed: true,
    otherBoxAmounts: {
      earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0', federalWithheld: '0',
      foreignTaxPaid: '0', taxExemptInterest: '0', privateActivityBondInterest: '0', stateWithheld: '0',
    },
    cashMethodOrdinaryDomesticDepositConfirmed: true, completeActualBankCreditsConfirmed: true,
    credits: [
      { sourceReference: 'PRIVATE-INT-JUNE', accountReference, creditedOn: '2026-06-30', amount: '3000', availableOnCreditDateConfirmed: true },
      { sourceReference: 'PRIVATE-INT-JULY', accountReference, creditedOn: '2026-07-01', amount: '1000', availableOnCreditDateConfirmed: true },
    ],
  };
  packet.input.form1099Int = [bankForm];
  packet.allocation.federalAmount = '8000';
  packet.allocation.residentAmount = { full_year_resident: '8000', part_year_resident: '2000', nonresident: '0' }[status];
  const sources = {
    ...packet.sources, methodId: 'oh-2026-part-year-bank-interest-and-cash-dividend-employee-draft-v1', bankInterestOriginal,
  };
  const combined = { ...packet, sources, bankForm };
  rebindOhio2026Ordinary(combined);
  return combined;
}

function matchAccountReferences(packet: Packet, accountReference: string) {
  packet.form.accountReference = packet.original.accountReference = accountReference;
  for (const credit of packet.original.credits) credit.accountReference = accountReference;
  rebindOhio2026Ordinary(packet);
}

it('holds future cash dividend and combined investment packets', () => {
  const dividend = dividendFixture();
  const mixedFutureBank = combinedInvestmentFixture();
  const mixedFutureDividend = combinedInvestmentFixture();
  dividend.original.credits[1].creditedOn = '2026-12-31';
  mixedFutureBank.sources.bankInterestOriginal.credits[1].creditedOn = '2026-12-31';
  mixedFutureDividend.original.credits[1].creditedOn = '2026-12-31';

  vi.setSystemTime(new Date(2026, 11, 30, 12));
  expect(() => run(dividend)).toThrow(/cash dividend credit.*future/i);
  expect(() => run(mixedFutureBank)).toThrow(/bank credit.*future/i);
  expect(() => run(mixedFutureDividend)).toThrow(/cash dividend credit.*future/i);
  vi.setSystemTime(new Date(2027, 2, 1, 12));
  expect(run(dividend).federalAgi.toFixed()).toBe('54000');
  expect(run(mixedFutureBank).federalAgi.toFixed()).toBe('58000');
  expect(run(mixedFutureDividend).federalAgi.toFixed()).toBe('58000');
});

describe('Ohio 2026 private ordinary cash dividend draft', () => {
  it.each([
    ['cash dividend', dividendFixture, '54000'],
    ['combined bank interest and dividend', combinedInvestmentFixture, '58000'],
  ] as const)('holds unobserved accounts and actual Ohio filing in the %s method', (_label, fixture, agi) => {
    const p = fixture();
    const payments = p.input.ohioPayments;
    if (!payments) throw new Error('Complete Ohio payment originals required');
    try {
      vi.setSystemTime(new Date(2026, 11, 31, 12));
      expect.soft(() => run(p)).toThrow(/actual Ohio payment observation dated no later than today/);
      vi.setSystemTime(new Date(2027, 2, 1, 12));
      expect(run(p).federalAgi.toFixed()).toBe(agi);
      payments.currentTiming = { kind: 'filed', filedDate: '2027-03-01', asOfDate: '2027-03-01' };
      vi.setSystemTime(new Date(2027, 1, 28, 12));
      expect.soft(() => run(p)).toThrow(/actual filed return date.*observation/i);
      vi.setSystemTime(new Date(2027, 2, 1, 12));
      expect(run(p)).toMatchObject({ calculationStatus: 'incomplete', filingQualified: false });
    } finally {
      vi.useRealTimers();
    }
  });

  const fullYearCombinedScenarios = [
    ['full_year_resident', '0.0000', '0', '1152', '98'],
    // IT NRC truncates $48,001 outside Ohio / $58,001 to four decimal places.
    ['nonresident', '0.8275', '953', '199', '801'],
  ] as const;

  it.each(fullYearCombinedScenarios)('calculates both exact ordinary investment originals for %s', (status, ratio, credit, tax, refund) => {
    const packet = combinedInvestmentFixture(status);
    packet.sources.methodId = `oh-2026-${scenarios[status].method}-bank-interest-and-cash-dividend-employee-draft-v1`;
    packet.form.ordinaryDividends = packet.bankForm.interestIncome = '4000.25';
    packet.original.credits[1].amount = packet.sources.bankInterestOriginal.credits[1].amount = '1000.25';
    packet.allocation.federalAmount = '8000.50';
    packet.allocation.residentAmount = status === 'full_year_resident' ? '8000.50' : '0';
    rebindOhio2026Ordinary(packet);
    const before = JSON.stringify(packet);
    const result = run(packet);
    expect(result).toMatchObject({ ruleVersion: packet.sources.methodId, calculationStatus: 'incomplete', reviewStatus: 'independent-review-pending', filingQualified: false });
    expect(result.federalAgi.toFixed()).toBe('58001');
    expect(result.ohioAgi.toFixed()).toBe('58001');
    for (const lineId of ['ohio-bank-interest', 'ohio-ordinary-cash-dividends']) {
      expect(result.lines.find(({ line }) => line === lineId)?.value.toFixed()).toBe(status === 'full_year_resident' ? '4000.25' : '0');
    }
    const nrcLines = result.lines.filter(({ form }) => form === 'OH-IT-NRC');
    expect(nrcLines.some(({ line }) => line === '20')).toBe(status === 'nonresident');
    expect(nrcLines.some(({ line }) => /^1[0-5]$/.test(line))).toBe(false);
    expect(result.nonresidentRatio.toFixed(4)).toBe(ratio);
    expect(result.nonresidentCredit.toFixed()).toBe(credit);
    expect(result.incomeTax.toFixed()).toBe(tax);
    expect(result.refund.toFixed()).toBe(refund);
    expect(JSON.stringify(packet)).toBe(before);
  });

  it.each(['full_year_resident', 'nonresident'] as const)('rejects conflicting combined residency, ownership or income evidence for %s', (status) => {
    const conflicting = combinedInvestmentFixture('part_year_resident');
    conflicting.sources.methodId = `oh-2026-${scenarios[status].method}-bank-interest-and-cash-dividend-employee-draft-v1`;
    expect(() => run(conflicting)).toThrow(/method and confirmed primary domicile differ/);

    const packet = combinedInvestmentFixture(status);
    packet.sources.methodId = conflicting.sources.methodId;
    const ownerSsn = packet.original.recipient.ssn;
    packet.original.recipient.ssn = '987-65-4321';
    expect(() => run(packet)).toThrow(/actual Form 1099-DIV recipient, payer or account differs/);
    packet.original.recipient.ssn = ownerSsn;
    packet.input.scheduleC = { businessName: 'Actual Ohio business', grossReceipts: '100.25' };
    rebindOhio2026Ordinary(packet);
    expect(() => run(packet)).toThrow(/retained other originals require their separate actual method/);
  });

  it('combines independently matched bank interest and cash dividends on the part-year Ohio draft', () => {
    const packet = combinedInvestmentFixture();
    const before = JSON.stringify(packet);
    const result = run(packet);
    expect(result).toMatchObject({ ruleVersion: packet.sources.methodId, calculationStatus: 'incomplete',
      reviewStatus: 'independent-review-pending', filingQualified: false });
    expect(result.federalAgi.toFixed()).toBe('58000');
    expect(result.ohioAgi.toFixed()).toBe('58000');
    expect(result.lines.find(line => line.form === 'OH-IT-NRC' && line.line === '10')?.value.toFixed()).toBe('2000');
    expect(result.lines.find(line => line.line === 'ohio-bank-interest')?.value.toFixed()).toBe('1000');
    expect(result.lines.find(line => line.line === 'ohio-ordinary-cash-dividends')?.value.toFixed()).toBe('1000');
    expect(result.nonresidentRatio.toFixed(4)).toBe('0.4482');
    expect(result.nonresidentCredit.toFixed()).toBe('516');
    expect(result.incomeTax.toFixed()).toBe('636');
    expect(result.refund.toFixed()).toBe('364');
    expect(JSON.stringify(packet)).toBe(before);
  });

  it('rounds the combined Ohio investment totals only after adding both originals', () => {
    const packet = combinedInvestmentFixture();
    packet.form.ordinaryDividends = packet.bankForm.interestIncome = '4000.25';
    packet.original.credits[1].amount = packet.sources.bankInterestOriginal.credits[1].amount = '1000.25';
    packet.allocation.federalAmount = '8000.50';
    packet.allocation.residentAmount = '2000.50';
    rebindOhio2026Ordinary(packet);
    const result = run(packet);
    expect(result.federalAgi.toFixed()).toBe('58001');
    expect(result.ohioAgi.toFixed()).toBe('58001');
    expect(result.lines.find(line => line.form === 'OH-IT-NRC' && line.line === '10')?.value.toFixed()).toBe('2001');
  });

  it.each(['bank', 'dividend'] as const)('holds the combined investment method if the %s original does not reconcile', kind => {
    const packet = combinedInvestmentFixture();
    const credits = kind === 'bank' ? packet.sources.bankInterestOriginal.credits : packet.original.credits;
    credits[0].amount = '2999.99';
    rebindOhio2026Ordinary(packet);
    expect(() => run(packet)).toThrow(kind === 'bank' ? /bank credits do not reconcile to Box 1$/ : /dividend credits do not reconcile to Box 1a$/);
  });

  it('holds the combined investment method outside part-year residency', () => {
    expect(() => run(combinedInvestmentFixture('full_year_resident'))).toThrow(/method and confirmed primary domicile differ/);
  });

  it('holds combined investments with an unknown original bank reporting box', () => {
    const packet = combinedInvestmentFixture();
    Reflect.deleteProperty(packet.bankForm, 'federalWithheld');
    rebindOhio2026Ordinary(packet);
    expect(() => run(packet)).toThrow(/unknown original boxes/i);
  });

  it.each(Object.keys(scenarios) as Status[])('holds the combined investment draft with a matching bank account mask for %s', status => {
    const packet = combinedInvestmentFixture(status);
    packet.sources.methodId = `oh-2026-${scenarios[status].method}-bank-interest-and-cash-dividend-employee-draft-v1`;
    const reference = 'BANK:XXXX:1234';
    packet.bankForm.accountReference = packet.sources.bankInterestOriginal.accountReference = reference;
    for (const credit of packet.sources.bankInterestOriginal.credits) credit.accountReference = reference;
    rebindOhio2026Ordinary(packet);
    const saved: ReturnType<typeof combinedInvestmentFixture> = JSON.parse(JSON.stringify(packet));
    expect(() => run(saved)).toThrow(/stable account reference.*Form 1099-INT/i);
  });

  it.each(Object.entries(scenarios) as [Status, (typeof scenarios)[Status]][])('allocates verified ordinary cash dividends for %s', (status, expected) => {
    const saved: Packet = JSON.parse(JSON.stringify(dividendFixture(status)));
    const before = JSON.stringify(saved);
    const result = run(saved);
    expect(result).toMatchObject({
      ruleVersion: saved.sources.methodId, taxYear: 2026, calculationStatus: 'incomplete',
      reviewStatus: 'independent-review-pending', filingQualified: false,
    });
    expect(result.federalAgi.toFixed()).toBe('54000');
    expect(result.ohioAgi.toFixed()).toBe('54000');
    // 332 + (54000 - 2150 - 26050) * .0275 = 1041.50 before whole-dollar rounding.
    expect(result.taxBeforeCredits.toFixed()).toBe('1042');
    expect(result.nonresidentRatio.toFixed(4)).toBe(expected.ratio);
    expect(result.nonresidentCredit.toFixed()).toBe(expected.credit);
    expect(result.incomeTax.toFixed()).toBe(expected.tax);
    expect(result.refund.toFixed()).toBe(expected.refund);
    expect(result.lines.find(line => line.line === 'ohio-ordinary-cash-dividends')?.value.toFixed()).toBe(expected.allocation);
    const nrc = result.lines.filter(line => line.form === 'OH-IT-NRC');
    if (status === 'full_year_resident') expect(nrc).toHaveLength(0);
    if (status === 'part_year_resident') expect(nrc.find(line => line.line === '10')?.value.toFixed()).toBe('1000');
    if (status === 'nonresident') {
      expect(nrc.some(line => /^1[0-5]$/.test(line.line))).toBe(false);
      expect(nrc.find(line => line.line === '18')?.value.toFixed()).toBe('44000');
    }
    expect(JSON.stringify(saved)).toBe(before);
    const audit = JSON.stringify(result.lines);
    for (const fact of [saved.original.recipient.ssn, saved.original.payerTin, saved.original.accountReference, saved.original.credits[0].sourceReference]) {
      expect(audit).not.toContain(fact);
    }
  });

  it('reconciles exact cents before rounding combined wages and dividends', () => {
    const packet = dividendFixture();
    packet.form.ordinaryDividends = packet.allocation.federalAmount = '4000.50';
    packet.original.credits[0].amount = '3000.25';
    packet.original.credits[1].amount = packet.allocation.residentAmount = '1000.25';
    rebindOhio2026Ordinary(packet);
    const result = run(packet);
    expect(result.federalAgi.toFixed()).toBe('54001');
    expect(result.ohioAgi.toFixed()).toBe('54001');
    expect(result.lines.find(line => line.line === 'ohio-ordinary-cash-dividends')?.value.toFixed()).toBe('1000.25');
  });

  it.each(['BROKER-XXXX-1234', 'XXXX-XXXX-1234', 'BROKER****1234'])('holds repeated masked references on matched dividend originals (%s)', reference => {
    const packet = dividendFixture();
    matchAccountReferences(packet, reference);
    expect(() => run(packet)).toThrow(/stable account reference/);
  });

  it.each(['BROKER-AXXXX-1234', 'BROKER-XXXXA-1234', 'BROKER-X7XX-1234', 'BROKER-XXXX-ALPHA-1234', 'ＢＲＯＫＥＲ－Ｘ７ＸＸ－１２３４'])('accepts matching literal account references containing X characters (%s)', reference => {
    const packet = dividendFixture();
    matchAccountReferences(packet, reference);
    expect(run(packet).incomeTax.toFixed()).toBe('598');
  });

  it.each(['BROKER:XXXX:1234', 'XXXX-XX-1234', 'ＢＲＯＫＥＲ－ＸＸＸＸ－１２３４'])('holds alternate cash dividend masks across residency statuses (%s)', reference => {
    for (const status of Object.keys(scenarios) as Status[]) {
      const packet = dividendFixture(status);
      matchAccountReferences(packet, reference);
      expect(() => run(packet), status).toThrow(/stable account reference/);
    }
  });

  it('still matches nonmasked dividend references literally', () => {
    const packet = dividendFixture();
    matchAccountReferences(packet, 'ＢＲＯＫＥＲ－Ｘ７ＸＸ－１２３４');
    packet.original.credits[0].accountReference = 'BROKER-X7XX-1234';
    expect(() => run(packet)).toThrow(/account differs/);
  });

  it.each<[string, (p: Packet) => void, RegExp]>([
    ['prior-year original', p => { p.form.taxYear = 2025; }, /current original Form 1099-DIV/],
    ['different account', p => { p.original.credits[1].accountReference = 'PRIVATE-ACCT-010'; }, /account differs/],
    ['masked matching account', p => {
      p.form.accountReference = p.original.accountReference = '****1234';
      for (const credit of p.original.credits) credit.accountReference = p.original.accountReference;
    }, /stable account reference/],
    ['unconfirmed complete account', p => { p.original.completeAccountReferenceConfirmed = false; }, /complete confirmed current source packets/],
    ['different payer', p => { p.original.payerTin = '55-5555513'; }, /recipient, payer or account differs/],
    ['different recipient', p => { p.original.recipient.ssn = '555-55-5513'; }, /recipient, payer or account differs/],
    ['qualified subset', p => { p.form.qualifiedDividends = '1'; }, /other dividend reporting/],
    ['unknown primary box', p => { Reflect.deleteProperty(p.form, 'ordinaryDividends'); }, /current original Form 1099-DIV/],
    ['unknown secondary box', p => { Reflect.deleteProperty(p.form, 'qualifiedDividends'); }, /unknown original boxes/],
    ['nonpositive primary box', p => { p.form.ordinaryDividends = '0'; }, /positive Box 1a/],
    ['duplicate original receipt', p => { p.original.credits[1].sourceReference = p.original.credits[0].sourceReference; }, /distinct original/],
    ['prior-year credit', p => { p.original.credits[0].creditedOn = '2025-12-31'; }, /current calendar 2026/],
    ['unavailable credit', p => { p.original.credits[0].availableOnCreditDateConfirmed = false; }, /complete confirmed current source packets/],
    ['conflicting move-day receipt', p => { p.original.credits[1].domicileStateAtCredit = 'VA'; }, /domicile at payment differs/],
    ['inexact box reconciliation', p => { p.form.ordinaryDividends = '4000.01'; }, /do not reconcile to Box 1a/],
    ['inexact residency allocation', p => { p.allocation.residentAmount = '1000.01'; }, /actual source categories and service allocation differ/],
    ['wrong residency method', p => { p.sources.methodId = 'oh-2026-full-year-cash-dividend-employee-draft-v1'; }, /confirmed primary domicile differ/],
  ])('holds unsupported or contradictory cash dividend facts (%s)', (_label, mutate, error) => {
    const packet = dividendFixture();
    mutate(packet);
    rebindOhio2026Ordinary(packet);
    expect(() => run(packet)).toThrow(error);
  });

  it('holds changed originals without rebinding and keeps the wage method separate', () => {
    const packet = dividendFixture();
    packet.form.ordinaryDividends = '4001';
    expect(() => run(packet)).toThrow(/original.*(changed|differ)|unchanged|bound/i);
    const { sources } = ohio2026OrdinaryFixture('part_year_resident', '50000', '30000');
    const wages = { input: packet.input, sources };
    rebindOhio2026Ordinary(wages);
    expect(() => run(wages)).toThrow(/separate actual method/);
  });
});

it('reconciles a timely payment on the ordinary cash-dividend draft', () => {
  vi.setSystemTime(new Date(2027, 3, 15, 12));
  for (const [status, withheld, paid] of [
    ['full_year_resident', '1000', '42'], ['part_year_resident', '550', '48'], ['nonresident', '150', '43'],
  ] as const) {
    const packet = dividendFixture(status);
    const actual = ohio2026ActualBalanceFixture(status, withheld, paid).input.ohioPayments;
    const payments = packet.input.ohioPayments, w2 = packet.input.w2s[0], row = w2?.stateLocalSources?.stateRows[0];
    if (!actual || !payments || !w2?.stateLocalSources || !row) throw new Error('Dividend and payment originals required');
    w2.stateTaxWithheld = w2.stateLocalSources.originalW2.stateTaxWithheld = row.withheld = withheld;
    payments.remainingTaxPayment = actual.remainingTaxPayment;
    payments.currentTiming = actual.currentTiming;
    rebindOhio2026Ordinary(packet);
    const result = run(packet);
    expect(result.incomeTax.toFixed()).toBe(scenarios[status].tax);
    expect(result.amountDue.toFixed()).toBe(paid);
    expect(result.actualBalancePayment?.actualBalancePaymentApplied.toFixed()).toBe(paid);
    expect(result.actualBalancePayment?.outstandingTaxBalance.toFixed()).toBe('0');
    expect(result.filingQualified).toBe(false);
    const receipt = payments.remainingTaxPayment;
    if (receipt.status !== 'actual_payment') throw new Error('Actual cash receipt required');
    receipt.amountAppliedToTax = receipt.original.amount = '1';
    rebindOhio2026Ordinary(packet);
    expect(() => run(packet)).toThrow(/full payment must equal fresh remaining tax/i);
  }
});
