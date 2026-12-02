/** Spec: spec/state/oh-pa-reciprocal-bank-interest.yaml. Fictional taxpayers; every expected amount is derived by hand in
 * the spec (and repeated beside each test) before the engine was changed. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import { rebindReciprocalOuter } from '../../fixtures/oh-reciprocal-wage-sources.js';
import {
  ohioResidentPennsylvaniaCommuter2026, ohioToPennsylvaniaMover2026, paResidentOhioCommuter2025, paResidentOhioCommuter2026,
} from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 3, 16, 12)));
afterEach(() => vi.useRealTimers());

type Packet2026 = { input: TaxYearInput; sources: Record<string, unknown> };
const draft = (p: Packet2026) => calculateOhio2026ReturnDraftFromSources({ taxInput: p.input, sources: p.sources });
const nrcLine = (result: ReturnType<typeof draft>, line: string) => result.lines.find(row => row.form === 'OH-IT-NRC' && row.line === line)?.value.toFixed();

function bankForm(taxYear: number, interest: string) {
  return { taxYear, payer: 'Fictional Allegheny Savings Bank', payerTin: '25-0000417', accountReference: 'FICTIONAL-SAVINGS-0417',
    accountHolder: 'primary' as const, interestIncome: interest, earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0', federalWithheld: '0',
    foreignTaxPaid: '0', taxExemptInterest: '0', privateActivityBondInterest: '0', stateWithheld: '0' };
}

/** One 2026 Form 1099-INT, its two equal dated credits, and the owner interest category (Ohio share by domicile). */
function addBankInterest2026(packet: Packet2026, interest: string, half: string, withOriginal = true) {
  const form = bankForm(2026, interest);
  packet.input.form1099Int = [form];
  const owner = packet.input.ohioResidency?.owners[0];
  if (!owner?.amounts) throw new Error('Fictional owner categories required');
  const ohioDomicile = owner.periods.every(period => period.domicileState === 'OH');
  Object.assign(owner.amounts.interestDividends, { federalAmount: interest, residentAmount: ohioDomicile ? interest : '0', nonresidentOhioAmount: '0' });
  const { firstName, lastName, ssn } = packet.input.taxpayer.primary;
  if (withOriginal) packet.sources.bankInterestOriginal = {
    sourceTaxYear: 2026, sourceReference: 'FICTIONAL-2026-1099-INT-0417', payerName: form.payer, payerTin: form.payerTin,
    accountReference: form.accountReference, recipient: { accountHolder: 'primary', firstName, lastName, ssn },
    currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true, noOtherOriginalReportingConfirmed: true,
    otherBoxAmounts: { earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0', federalWithheld: '0', foreignTaxPaid: '0',
      taxExemptInterest: '0', privateActivityBondInterest: '0', stateWithheld: '0' },
    cashMethodOrdinaryDomesticDepositConfirmed: true, completeActualBankCreditsConfirmed: true,
    credits: [
      { sourceReference: 'FICTIONAL-CREDIT-JUNE', accountReference: form.accountReference, creditedOn: '2026-06-30', amount: half, availableOnCreditDateConfirmed: true },
      { sourceReference: 'FICTIONAL-CREDIT-DECEMBER', accountReference: form.accountReference, creditedOn: '2026-12-31', amount: half, availableOnCreditDateConfirmed: true },
    ],
  };
  rebindOhio2026Ordinary(packet as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
  return packet;
}

const reciprocal2026 = () => paResidentOhioCommuter2026().ohio as unknown as Packet2026;

it('OH 2026 PA reciprocal with bank interest deducts only the Ohio wages on line 14 and credits the interest on the IT NRC', () => {
  // Federal AGI round(75,141.48) = 75,141; line 14 75,000; Ohio AGI 141; exemption 2,400; tax 0; IT NRC 141/141 = 1.0000;
  // credit 0; Ohio tax 0; withholding 1,000; refund 1,000.
  const result = draft(addBankInterest2026(reciprocal2026(), '141.48', '70.74'));
  expect([result.federalAgi, result.reciprocalWageExclusion, result.ohioAgi, result.exemptions, result.taxBeforeCredits, result.nonresidentCredit,
    result.incomeTax, result.withholding, result.refund].map(value => value?.toFixed())).toEqual(['75141', '75000', '141', '2400', '0', '0', '0', '1000', '1000']);
  expect(result.nonresidentRatio.toFixed(4)).toBe('1.0000');
  expect(['1', '9', '16', '17', '18'].map(line => nrcLine(result, line))).toEqual(['0', '0', '141', '0', '141']);
  expect(result.lines.find(row => row.line === 'ohio-bank-interest')?.value.toFixed()).toBe('0');
  expect(result).toMatchObject({ ruleVersion: 'oh-2026-pa-reciprocal-employee-draft-v1', filingQualified: false });
});

it('OH 2026 PA reciprocal with 30000.40 of bank interest owes 355 before the nonresident credit, which takes all of it', () => {
  // Federal AGI 105,000; line 14 75,000; Ohio AGI 30,000; exemption 2,400; taxable 27,600; tax round(332 + 42.625) = 375;
  // exemption credit 20; tax after credits 355; IT NRC 30,000/30,000 = 1.0000; credit 355; Ohio tax 0; refund 1,000.
  const result = draft(addBankInterest2026(reciprocal2026(), '30000.40', '15000.20'));
  expect([result.federalAgi, result.reciprocalWageExclusion, result.ohioAgi, result.taxBeforeCredits, result.personalExemptionCredit,
    result.nonresidentCredit, result.incomeTax, result.withholding, result.refund].map(value => value?.toFixed()))
    .toEqual(['105000', '75000', '30000', '375', '20', '355', '0', '1000', '1000']);
  expect(result.nonresidentRatio.toFixed(4)).toBe('1.0000');
  expect(['1', '16', '18', '20'].map(line => nrcLine(result, line))).toEqual(['0', '30000', '30000', '355']);
});

it('OH 2026 PA methods hold a 1099-INT without its bank-interest original and the part-year reciprocal method holds bank interest', () => {
  const missing = 'bank interest (1099-INT) beside the PA reciprocal or PA withholding refund method needs its bank-interest original';
  expect(() => draft(addBankInterest2026(reciprocal2026(), '141.48', '70.74', false))).toThrow(missing);
  expect(() => draft(addBankInterest2026(ohioResidentPennsylvaniaCommuter2026() as unknown as Packet2026, '141.48', '70.74', false))).toThrow(missing);
  const mover = ohioToPennsylvaniaMover2026() as unknown as Packet2026;
  mover.input.form1099Int = [bankForm(2026, '141.48')];
  rebindOhio2026Ordinary(mover as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
  expect(() => draft(mover)).toThrow('bank interest (1099-INT) beside the part-year PA reciprocal method needs the move-date allocation of the bank credits');
});

it('OH 2026 Ohio resident with PA withholding refunded taxes the bank interest as resident income', () => {
  // Ohio AGI round(75,141.48) = 75,141; exemption 2,150; taxable 72,991; tax round(332 + 0.0275 x 46,941) = 1,623;
  // no exemption credit; no IT NRC; withholding 1,700; refund 77.
  const result = draft(addBankInterest2026(ohioResidentPennsylvaniaCommuter2026() as unknown as Packet2026, '141.48', '70.74'));
  expect([result.federalAgi, result.ohioAgi, result.exemptions, result.taxBeforeCredits, result.nonresidentCredit, result.incomeTax,
    result.withholding, result.refund].map(value => value.toFixed())).toEqual(['75141', '75141', '2150', '1623', '0', '1623', '1700', '77']);
  expect(result.lines.find(row => row.line === 'ohio-bank-interest')?.value.toFixed()).toBe('141.48');
  expect(result).toMatchObject({ ruleVersion: 'oh-2026-pa-withholding-refund-resident-draft-v1', filingQualified: false });
});

/** The 2025 PA-resident claim (Box 1 60,000.25, OH row withheld 2,000.60) with one Form 1099-INT. */
function reciprocal2025(interest: string, category = interest) {
  const { ohio } = paResidentOhioCommuter2025();
  ohio.input.form1099Int = [bankForm(2025, interest)];
  const owner = ohio.facts.owners[0];
  if (!owner?.amounts) throw new Error('Fictional owner categories required');
  Object.assign(owner.amounts.interestDividends, { federalAmount: category, residentAmount: '0', nonresidentOhioAmount: '0' });
  rebindReciprocalOuter(ohio);
  return ohio;
}
const ohio2025 = (input: TaxYearInput) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });

it('OH 2025 PA reciprocal claim with bank interest refunds all Ohio withholding', () => {
  // Federal AGI round(60,141.73) = 60,142; line 14 60,000; Ohio AGI 142; tax 0; IT NRC 1.0000; withholding 2,001; refund 2,001.
  const r = ohio2025(reciprocal2025('141.48').input);
  expect([r.it1040.line1_federalAgi, r.scheduleOfAdjustments.line47_totalDeductions, r.it1040.line3_ohioAgi, r.it1040.line8c_totalTax,
    r.it1040.line14_ohioWithholding, r.it1040.line26_refund].map(value => value.toFixed())).toEqual(['60142', '60000', '142', '0', '2001', '2001']);
  expect(r.nonresidentCreditResult?.line19.toFixed(4)).toBe('1.0000');
});

it('OH 2025 PA reciprocal claim with 30000.40 of bank interest has tax 385 and a nonresident credit of 365', () => {
  // Federal AGI round(90,000.65) = 90,001; line 14 60,000; Ohio AGI 30,001; exemption 2,400; tax round(342 + 0.0275 x 1,551) = 385;
  // exemption credit 20; Schedule of Credits line 37 365; IT NRC 1.0000 -> 365; Ohio tax 0; withholding 2,001; refund 2,001.
  const r = ohio2025(reciprocal2025('30000.40').input);
  expect([r.it1040.line1_federalAgi, r.scheduleOfAdjustments.line47_totalDeductions, r.it1040.line3_ohioAgi, r.it1040.line8c_totalTax,
    r.it1040.line13_totalLiability, r.it1040.line14_ohioWithholding, r.it1040.line26_refund].map(value => value.toFixed()))
    .toEqual(['90001', '60000', '30001', '385', '0', '2001', '2001']);
  expect([r.nonresidentCreditResult?.line19.toFixed(4), r.nonresidentCreditResult?.line20.toFixed()]).toEqual(['1.0000', '365']);
});

it('OH 2025 PA reciprocal claim holds a 1099-INT box other than Box 1 and an interest category that does not match', () => {
  const bond = reciprocal2025('141.48');
  const [form] = bond.input.form1099Int ?? [];
  if (!form) throw new Error('Fictional 1099-INT required');
  // Box 6 foreign tax paid needs the foreign tax method; savings bond interest (box 3) is an Ohio deduction and holds earlier
  // as another state adjustment.
  form.foreignTaxPaid = '10';
  rebindReciprocalOuter(bond);
  expect(() => ohio2025(bond.input)).toThrow('a 1099-INT on the 2025 PA reciprocal claim admits Box 1 bank interest only');
  form.foreignTaxPaid = '0';
  form.usSavingsBondInterest = '10';
  rebindReciprocalOuter(bond);
  expect(() => ohio2025(bond.input)).toThrow('reciprocal wages cannot override or suppress other actual state adjustments');
  expect(() => ohio2025(reciprocal2025('141.48', '0').input)).toThrow('bank interest (1099-INT) on the 2025 PA reciprocal claim must be listed in the owner interest and dividend category');
});
