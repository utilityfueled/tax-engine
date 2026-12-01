// Spec: spec/state/oh-2026-business-draft.yaml. Independent literal examples, not engine-derived expectations.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { calculateOhioCanonicalBusinessSource, readOhioCanonicalBusinessSource } from '@/engine/state/oh-business-source.js';
import { calculateFederalTax } from '@/engine/federal.js';
import { OHIO_TAX_CONSTANTS, TAX_CONSTANTS } from '@/models/constants.js';
import { OhioCanonicalBusinessSourcesSchema } from '@/models/ohio-canonical-business-sources.js';
import { ohio2026BusinessDraftFixture, rebindOhio2026BusinessDraft } from '../../fixtures/oh-2026-business-draft.js';
import { canonicalOhioBusinessFixture } from '../../fixtures/oh-canonical-business-sources.js';
import { ohioResidentCreditFixture } from '../../fixtures/oh-resident-credit-sources.js';
import { reciprocalOhioWageFixture } from '../../fixtures/oh-reciprocal-wage-sources.js';

beforeEach(() => {
  // The fixtures include documentary settlement observed in April 2027.
  vi.useFakeTimers({toFake: ['Date']});
  vi.setSystemTime(new Date(2027, 3, 16, 12));
});
afterEach(() => vi.useRealTimers());

const examples = [
  ['100000','7065','92935','92935','0','1900','0','0.0000','0','0'],
  ['400000','16796','383204','250000','133204','1900','3939','1.0000','3939','0'],
  ['1000000','24830','975170','250000','725170','0','21755','0.9138','19880','1875'],
] as const;
const declarations = [
  { status: 'nonresident', matching: 'nonresident', conflicting: 'part-year', partBLines: [] },
  { status: 'part_year_resident', matching: 'part-year', conflicting: 'full-year', partBLines: ['10', '11', '12', '13', '14', '15'] },
] as const;

describe('source-bound Ohio2026 ordinary business draft dispatch', () => {
  it.each(examples.flatMap(row => (['nonresident','part_year_resident'] as const).map(status => ({row,status}))))('dispatches actual current $row.0 $status originals', ({row,status}) => {
    const p=ohio2026BusinessDraftFixture(row[0],status), before=JSON.stringify(p);
    const v=calculateOhio2026ReturnDraftFromSources({taxInput:p.input,sources:p.sources});
    expect(v.ruleVersion).toBe('oh-2026-canonical-business-draft-v1');
    expect(v.federalAgi.toFixed()).toBe(row[2]); expect(v.ohioAgi.toFixed()).toBe(row[4]);
    expect(v.deductibleHalfSelfEmploymentTax.toFixed()).toBe(row[1]); expect(v.businessIncomeDeduction.toFixed()).toBe(row[3]);
    expect(v.modifiedAdjustedGrossIncome.toFixed()).toBe(row[2]); expect(v.ohioApportionmentRatio.toFixed()).toBe('0.3125');
    expect(v.residentFederalDeductions.toFixed()).toBe('0');
    expect(v.exemptions.toFixed()).toBe(row[5]); expect(v.taxBeforeCredits.toFixed()).toBe(row[6]);
    expect(v.nonresidentRatio.toFixed(4)).toBe(row[7]); expect(v.nonresidentCredit.toFixed()).toBe(row[8]); expect(v.incomeTax.toFixed()).toBe(row[9]);
    const nrcLines = v.lines.filter(line => line.form === 'OH-IT-NRC').map(line => line.line);
    if (status === 'nonresident') expect(nrcLines).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '16', '17', '18', '19', '20']);
    if (status === 'part_year_resident') expect(nrcLines.slice(9, 15)).toEqual(['10', '11', '12', '13', '14', '15']);
    expect(v.lines.find(line => line.form === 'OH-IT-NRC-II' && line.line === '23')?.value.toFixed()).toBe(row[3]);
    expect(v.lines.find(line => line.form === 'OH-IT-NRC-III' && line.line === '1:15')?.value.toFixed()).toBe(v.ohioApportionedBusinessIncome.toFixed());
    expect(v.calculationStatus).toBe('incomplete'); expect(v.filingQualified).toBe(false);
    expect(v.withholding).toBeNull(); expect(v.amountDue).toBeNull(); expect(v.refund).toBeNull();
    expect(JSON.stringify(p)).toBe(before); expect(TAX_CONSTANTS[2026]).toBeUndefined(); expect(OHIO_TAX_CONSTANTS[2026]).toBeUndefined();
    expect(()=>calculateFederalTax(p.input)).toThrow(/incomplete; calculation is unavailable/);
  });

  it.each(declarations)('holds an Ohio business draft with a conflicting $status declaration', ({ status, conflicting }) => {
    const p = ohio2026BusinessDraftFixture('1000000', status);
    p.input.taxpayer.stateResidency = conflicting;
    rebindOhio2026BusinessDraft(p);
    expect(owner(p).status).toBe(status);
    expect(() => run(p)).toThrow(/^Ohio actual residency sources: declared Ohio residency conflicts with the primary taxpayer's confirmed domicile records$/);
  });

  it.each(declarations)('preserves qualified $status allocations with a matching or omitted declaration', ({ status, matching, partBLines }) => {
    for (const declaration of [matching, undefined]) {
      const p = ohio2026BusinessDraftFixture('1000000', status);
      if (declaration !== undefined) p.input.taxpayer.stateResidency = declaration;
      rebindOhio2026BusinessDraft(p);
      const before = JSON.stringify(p);
      const result = run(p);
      expect(result.ohioApportionmentRatio.toFixed()).toBe('0.3125');
      expect(result.ohioApportionedBusinessIncome.toFixed()).toBe('312500');
      expect(result.ohioBusinessIncomeAfterDeduction.toFixed()).toBe('62500');
      expect(result.nonresidentRatio.toFixed(4)).toBe('0.9138');
      expect(result.nonresidentCredit.toFixed()).toBe('19880');
      expect(result.incomeTax.toFixed()).toBe('1875');
      expect(result.lines.filter(line => line.form === 'OH-IT-NRC' && /^1[0-5]$/.test(line.line)).map(line => line.line)).toEqual(partBLines);
      expect(result.filingQualified).toBe(false);
      expect(JSON.stringify(p)).toBe(before);
    }
  });
});

it('does not infer an absent expense classification as known zero', () => {
  const p=ohio2026BusinessDraftFixture();
  if (!p.input.scheduleC?.expenses) throw new Error('Fictional expense originals missing');
  delete (p.input.scheduleC.expenses as Partial<typeof p.input.scheduleC.expenses>).advertising;
  rebindOhio2026BusinessDraft(p);
  expect(()=>calculateOhio2026ReturnDraftFromSources({taxInput:p.input,sources:p.sources})).toThrow(/expense/);
});

function known<T>(value: T | undefined | null): T { if (value === undefined || value === null) throw new Error('Explicit fictional original missing'); return value; }
type Packet = ReturnType<typeof ohio2026BusinessDraftFixture>;
const run = (p: Packet) => calculateOhio2026ReturnDraftFromSources({taxInput:p.input,sources:p.sources});
const businessSourceDates = [
  {kind: 'cash receipt', move: (p: Packet, date: string) => { known(p.sources.residencyFacts.businessSources.receiptOriginals[0]).date = date; }},
  {kind: 'half-SE deduction', move: (p: Packet, date: string) => { known(p.sources.residencyFacts.businessSources.federalDeductionSources[0]).original.date = date; }},
] as const;
const observedBusinessStatuses = ['nonresident', 'part_year_resident'] as const;

function observedBusinessFixture(status: typeof observedBusinessStatuses[number]): Packet {
  vi.setSystemTime(new Date(2026, 11, 1, 12));
  const packet = ohio2026BusinessDraftFixture('1000000', status);
  for (const source of businessSourceDates) source.move(packet, '2026-12-01');
  return packet;
}

function reopenBusiness(packet: Packet): Packet {
  return JSON.parse(JSON.stringify(packet)) as Packet;
}

it.each(observedBusinessStatuses.flatMap(status => businessSourceDates.map(source => ({status, ...source}))))(
  'holds a future $kind original on reopened $status business drafts',
  ({status, move}) => {
    const packet = observedBusinessFixture(status);
    move(packet, '2026-12-02');
    expect(() => run(reopenBusiness(packet))).toThrow(/original date is later than the current local observation/);
  },
);

it.each(observedBusinessStatuses.map(status => ({status})))('admits same-day originals on reopened $status business drafts', ({status}) => {
  const result = run(reopenBusiness(observedBusinessFixture(status)));
  expect(result.federalAgi.toFixed()).toBe('975170');
  expect(result.ohioApportionedBusinessIncome.toFixed()).toBe('312500');
  expect(result.residentFederalDeductions.toFixed()).toBe('0');
  expect(result.incomeTax.toFixed()).toBe('1875');
  expect(result.filingQualified).toBe(false);
});

it('holds a positive cash receipt on the last Ohio domicile day of a reopened part-year business draft', () => {
  const packet = observedBusinessFixture('part_year_resident');
  const receipt = known(packet.sources.residencyFacts.businessSources.receiptOriginals[0]);
  receipt.date = '2026-07-01';
  const nonresidentPeriod = run(reopenBusiness(packet));
  expect(nonresidentPeriod.ohioApportionedBusinessIncome.toFixed()).toBe('312500');
  expect(nonresidentPeriod.nonresidentCredit.toFixed()).toBe('19880');
  expect(nonresidentPeriod.incomeTax.toFixed()).toBe('1875');
  expect(nonresidentPeriod.filingQualified).toBe(false);
  receipt.date = '2026-06-30';
  expect(() => run(reopenBusiness(packet))).toThrow(/positive cash receipt during Ohio domicile requires a separate part-year business income allocation/);
});

it('admits a same-date positive cash receipt for a full-year nonresident business draft', () => {
  const packet = observedBusinessFixture('nonresident');
  known(packet.sources.residencyFacts.businessSources.receiptOriginals[0]).date = '2026-06-30';
  expect(run(reopenBusiness(packet)).incomeTax.toFixed()).toBe('1875');
});

it('admits a zero receipt on the last Ohio domicile day alongside nonresident income', () => {
  const packet = observedBusinessFixture('part_year_resident');
  const business = packet.sources.residencyFacts.businessSources;
  const sales = row(packet).sales.rows;
  const zeroReceipt = { ...known(sales[0]), receiptId: 'fictional-zero-receipt', grossReceipt: '0', ohioBenefitReceipt: '0' };
  sales.push(zeroReceipt);
  business.receiptOriginals.push({ ...known(business.receiptOriginals[0]), ...zeroReceipt, date: '2026-06-30', originalDocumentId: 'fictional-zero-receipt-original' });
  expect(run(reopenBusiness(packet)).incomeTax.toFixed()).toBe('1875');
});

function documentedCashReceipt(invoice: Packet['sources']['residencyFacts']['businessSources']['receiptOriginals'][number], options: {
  businessSourceId: string; serviceFrom: string; serviceThrough: string; receivedOn: string;
}) {
  const { businessSourceId, serviceFrom, serviceThrough, receivedOn } = options;
  return {
    businessSourceId, receiptId: invoice.receiptId, invoiceDocumentId: invoice.originalDocumentId,
    serviceFrom, serviceThrough, serviceDatesFromWorkOriginalConfirmed: true,
    bankCredit: {
      documentType: 'direct_bank_credit_record', documentId: `fictional-bank-document-${invoice.receiptId}`,
      transactionId: `fictional-bank-transfer-${invoice.receiptId}`, sourceReference: `fictional bank original for ${invoice.receiptId}`,
      remittanceReceiptId: invoice.receiptId,
      accountHolder: 'primary', sourceTaxYear: 2026, amount: invoice.grossReceipt, firstUnrestrictedOn: receivedOn,
      finalUnreversedCreditConfirmed: true, noEarlierReceiptOrCollectionAgentConfirmed: true,
    },
  };
}

function documentedCashFixture(mixed = true, status: typeof observedBusinessStatuses[number] = 'part_year_resident') {
  const packet = observedBusinessFixture(status);
  const business = packet.sources.residencyFacts.businessSources;
  const factors = row(packet);
  const residentInvoice = known(business.receiptOriginals[0]);
  residentInvoice.date = '2026-06-30';
  if (mixed) {
    const nonresidentSale = { ...known(factors.sales.rows[0]), receiptId: 'fictional-july-sale', grossReceipt: '600000', ohioBenefitReceipt: '150000' };
    factors.sales.rows.push(nonresidentSale);
    business.receiptOriginals.push({ ...residentInvoice, ...nonresidentSale, date: '2026-07-01', originalDocumentId: 'fictional-july-original' });
    Object.assign(known(factors.sales.rows[0]), {grossReceipt: '400000', ohioBenefitReceipt: '100000'});
    Object.assign(residentInvoice, {grossReceipt: '400000', ohioBenefitReceipt: '100000'});
  }
  const receipts = [documentedCashReceipt(residentInvoice, {
    businessSourceId: factors.businessSourceId, serviceFrom: '2026-06-15', serviceThrough: '2026-06-29', receivedOn: '2026-06-30',
  })];
  if (mixed) receipts.push(documentedCashReceipt(known(business.receiptOriginals[1]), {
    businessSourceId: factors.businessSourceId, serviceFrom: '2026-07-01', serviceThrough: '2026-07-01', receivedOn: '2026-07-01',
  }));
  const proof = { allPositiveReceiptsIncludedConfirmed: true, receipts };
  Object.assign(business, {partYearCashReceiptProof: proof});
  return {packet, proof};
}

it.each([
  {label: 'outside Ohio', date: '2026-12-01', amount: '0', line17: '337500', ratio: '0.5345', credit: '11628', tax: '10127'},
  {label: 'during Ohio domicile', date: '2026-06-30', amount: '24830', line17: '312670', ratio: '0.5688', credit: '12374', tax: '9381'},
])('allocates mixed documented cash receipts with $label half-SE', ({date, amount, line17, ratio, credit, tax}) => {
  const {packet} = documentedCashFixture();
  known(packet.sources.residencyFacts.businessSources.federalDeductionSources[0]).original.date = date;
  owner(packet).amounts.federalAdjustments.residentAmount = amount;
  const result = run(reopenBusiness(packet));
  const line = (form: string, id: string) => result.lines.find(entry => entry.form === form && entry.line === id)?.value.toFixed();
  expect(result.federalAgi.toFixed()).toBe('975170');
  expect(result.ohioApportionmentRatio.toFixed()).toBe('0.3125');
  expect(line('OH-IT-NRC-III', '1:15')).toBe('587500');
  expect(line('OH-IT-NRC-II', '24')).toBe('337500');
  expect(line('OH-IT-NRC', '14')).toBe(amount);
  expect(line('OH-IT-NRC', '17')).toBe(line17);
  expect(result.nonresidentRatio.toFixed(4)).toBe(ratio);
  expect(result.nonresidentCredit.toFixed()).toBe(credit);
  expect(result.incomeTax.toFixed()).toBe(tax);
  expect(result.amountDue).toBeNull();
  expect(result.filingQualified).toBe(false);
});

it('includes the full documented cash receipt on the final Ohio domicile day', () => {
  const {packet} = documentedCashFixture(false);
  const result = run(reopenBusiness(packet));
  expect(result.ohioApportionedBusinessIncome.toFixed()).toBe('1000000');
  expect(result.nonresidentCredit.toFixed()).toBe('0');
  expect(result.incomeTax.toFixed()).toBe('21755');
  expect(result.filingQualified).toBe(false);
});

it('holds a May invoice date supplied as the date of documented June cash', () => {
  const {packet} = documentedCashFixture(false);
  const periods = owner(packet).periods;
  known(periods[0]).from = '2026-06-01';
  periods.unshift({from: '2026-01-01', to: '2026-05-31', domicileState: 'VA'});
  known(packet.sources.residencyFacts.businessSources.receiptOriginals[0]).date = '2026-05-31';
  expect(() => run(reopenBusiness(packet))).toThrow(/actual receipt date must match the first unrestricted bank credit date/);
});

it('holds after removing only the bank proof from a reopened Ohio cash receipt', () => {
  const {packet} = documentedCashFixture(false);
  const reopened = reopenBusiness(packet);
  expect(run(reopened).ohioApportionedBusinessIncome.toFixed()).toBe('1000000');
  Reflect.deleteProperty(reopened.sources.residencyFacts.businessSources, 'partYearCashReceiptProof');
  expect(() => run(reopenBusiness(reopened))).toThrow(/positive cash receipt during Ohio domicile requires a separate part-year business income allocation/);
});

it('allocates zero resident income with complete documented July receipts', () => {
  const {packet, proof} = documentedCashFixture(false);
  known(packet.sources.residencyFacts.businessSources.receiptOriginals[0]).date = '2026-07-01';
  const receipt = known(proof.receipts[0]);
  Object.assign(receipt, {serviceFrom: '2026-07-01', serviceThrough: '2026-07-01'});
  receipt.bankCredit.firstUnrestrictedOn = '2026-07-01';
  const result = run(reopenBusiness(packet));
  expect(result.ohioApportionedBusinessIncome.toFixed()).toBe('312500');
  expect(result.nonresidentCredit.toFixed()).toBe('19880');
  expect(result.incomeTax.toFixed()).toBe('1875');
});

it('rounds the combined resident and nonresident income once', () => {
  const {packet, proof} = documentedCashFixture();
  const current = packet.sources.residencyFacts.businessSources.receiptOriginals;
  const sales = row(packet).sales.rows;
  for (const [index, amount] of ['400000.55', '599999.45'].entries()) {
    known(current[index]).grossReceipt = amount;
    known(sales[index]).grossReceipt = amount;
    known(proof.receipts[index]).bankCredit.amount = amount;
  }
  // $400,000.55 + $599,999.45 × .3125 = $587,500.378125.
  expect(run(reopenBusiness(packet)).ohioApportionedBusinessIncome.toFixed()).toBe('587500');
});

type DocumentedCashFixture = ReturnType<typeof documentedCashFixture>;
const disputedProofs: Array<{label: string; mutate: (fixture: DocumentedCashFixture) => void; error: RegExp}> = [
  {label: 'incomplete', mutate: ({proof}) => {proof.receipts.pop();}, error: /every positive invoice/},
  {label: 'competing', mutate: ({proof}) => {proof.receipts.push(structuredClone(known(proof.receipts[0])));}, error: /competing actual bank credits/},
  {label: 'duplicate transfer', mutate: ({proof}) => {known(proof.receipts[1]).bankCredit.transactionId = ` ${known(proof.receipts[0]).bankCredit.transactionId.toUpperCase()} `;}, error: /independent and unique/},
  {label: 'invoice reused as bank evidence', mutate: ({proof}) => {known(proof.receipts[0]).bankCredit.documentId = known(proof.receipts[0]).invoiceDocumentId;}, error: /independent and unique/},
  {label: 'wrong invoice', mutate: ({proof}) => {known(proof.receipts[0]).invoiceDocumentId += '-different';}, error: /does not match/},
  {label: 'missing original bank remittance', mutate: ({proof}) => {Reflect.deleteProperty(known(proof.receipts[0]).bankCredit, 'remittanceReceiptId');}, error: /complete current documentary packet/},
  {label: 'wrong remittance invoice despite matching gross', mutate: ({proof}) => {Object.assign(known(proof.receipts[0]).bankCredit, {remittanceReceiptId: known(proof.receipts[1]).receiptId});}, error: /does not match/},
  {label: 'wrong business', mutate: ({proof}) => {known(proof.receipts[0]).businessSourceId += '-different';}, error: /does not match/},
  {label: 'wrong gross cents', mutate: ({proof}) => {known(proof.receipts[0]).bankCredit.amount = '399999.99';}, error: /does not match/},
  {label: 'future', mutate: ({proof}) => {known(proof.receipts[0]).bankCredit.firstUnrestrictedOn = '2026-12-02';}, error: /later than the current local observation/},
  {label: 'before end of services', mutate: ({proof}) => {known(proof.receipts[0]).serviceThrough = '2026-07-01';}, error: /must precede or coincide/},
  {label: 'cross-domicile service', mutate: ({proof}) => {known(proof.receipts[1]).serviceFrom = '2026-06-30';}, error: /same unique domicile interval/},
  {label: 'out of zero-expense scope', mutate: ({packet}) => {known(known(packet.input.scheduleC).expenses).advertising = '0.01'; rebindOhio2026BusinessDraft(packet);}, error: /expense/},
  {label: 'scalar', mutate: ({proof}) => {Object.assign(proof, {residentIncome: '400000'});}, error: /complete current documentary packet/},
];
it.each(disputedProofs)('holds $label documented part-year cash receipt proof', ({mutate, error}) => {
  const fixture = documentedCashFixture();
  mutate(fixture);
  expect(() => run(reopenBusiness(fixture.packet))).toThrow(error);
});

it('holds part-year cash proof attached to full-year nonresident originals', () => {
  const {packet} = documentedCashFixture(false, 'nonresident');
  expect(() => run(reopenBusiness(packet))).toThrow(/only supported for the single part-year 2026 cash draft/);
});

it('holds documented part-year proof in a 2025 source packet', () => {
  const {proof} = documentedCashFixture();
  const business = canonicalOhioBusinessFixture(2025, '1000000', 'part_year_resident').facts.businessSources;
  expect(OhioCanonicalBusinessSourcesSchema.safeParse(business).success).toBe(true);
  const result = OhioCanonicalBusinessSourcesSchema.safeParse({...business, partYearCashReceiptProof: proof});
  expect(result.success ? null : result.error.issues[0]?.path).toEqual(['partYearCashReceiptProof']);
});

it('binds private documented receipts on reopen and rejects stale or forged canonical context', () => {
  const {packet, proof} = documentedCashFixture();
  const first = run(reopenBusiness(packet));
  const bank = known(proof.receipts[0]).bankCredit;
  const audit = JSON.stringify(first);
  for (const privateValue of [bank.sourceReference, bank.documentId, bank.transactionId]) expect(audit).not.toContain(privateValue);
  const context = calculateOhioCanonicalBusinessSource({taxInput: packet.input, residencyFacts: packet.sources.residencyFacts, draft2026: true});
  bank.transactionId += '-independent-replacement';
  const reopened = reopenBusiness(packet);
  expect(() => readOhioCanonicalBusinessSource(context, reopened.sources.residencyFacts, first.federalAgi)).toThrow(/stale or mismatched/);
  expect(() => readOhioCanonicalBusinessSource({...context}, reopened.sources.residencyFacts, first.federalAgi)).toThrow(/stale or mismatched/);
  const next = run(reopened);
  expect(next.incomeTax.toFixed()).toBe(first.incomeTax.toFixed());
  expect(next.sourceCommitment).not.toBe(first.sourceCommitment);
});

function row(p: Packet) {
  const b=p.sources.residencyFacts.businessSources.facts.businesses[0];
  if(!b) throw new Error('Fictional business missing'); return b;
}
function owner(p: Packet) {
  const o=p.sources.residencyFacts.owners[0]; if(!o) throw new Error('Fictional owner missing'); return o;
}
const rejectSources: Array<[string,(p:Packet)=>void]> = [
  ['missing confirmation', p=>{delete (p.sources as Partial<Packet['sources']>).noOtherOhioCreditSourcesConfirmed;}],
  ['false confirmation', p=>{(p.sources as unknown as Record<string,unknown>).noQualifyingCapitalGainsOrPayrollDeductionConfirmed=false;}],
  ['unknown A34', p=>{(p.sources as unknown as Record<string,unknown>).noQualifyingCapitalGainsOrPayrollDeductionConfirmed=null;}],
  ['caller exemption scalar', p=>{Object.assign(p.sources,{eligibleExemptions:1});}],
  ['caller saved tax', p=>{Object.assign(p.sources,{taxBeforeCredits:'21755'});}],
  ['fake full federal result', p=>{Object.assign(p.sources,{federalResult:{taxYear:2026}});}],
  ['stale same-cash source reference', p=>{known(row(p).sales.rows[0]).sourceReference+=' changed';}],
  ['invoice original mismatch', p=>{known(p.sources.residencyFacts.businessSources.receiptOriginals[0]).grossReceipt='999999';}],
  ['invalid original invoice date', p=>{known(p.sources.residencyFacts.businessSources.receiptOriginals[0]).date='2026-02-30';}],
  ['duplicate original receipt', p=>{p.sources.residencyFacts.businessSources.receiptOriginals.push(structuredClone(known(p.sources.residencyFacts.businessSources.receiptOriginals[0])));}],
  ['unknown half-SE deduction', p=>{p.sources.residencyFacts.businessSources.federalDeductionSources=[];}],
  ['inconsistent resident deduction', p=>{owner(p).amounts.federalAdjustments.residentAmount='1';}],
  ['stale private original identity', p=>{p.input.taxpayer.primary.firstName='Changed';}],
  ['wrong current year', p=>{p.input.taxpayer.taxYear=2025;rebindOhio2026BusinessDraft(p);}],
  ['missing actual exemption eligibility', p=>{delete known(p.input.standardDeductionFacts).primaryCanBeClaimedAsDependent;rebindOhio2026BusinessDraft(p);}],
  ['dependent claimable', p=>{known(p.input.standardDeductionFacts).primaryCanBeClaimedAsDependent=true;rebindOhio2026BusinessDraft(p);}],
  ['unknown death date', p=>{delete known(p.input.standardDeductionFacts).primaryDeathDate;rebindOhio2026BusinessDraft(p);}],
  ['invalid actual birth date', p=>{p.input.taxpayer.primary.dateOfBirth='1990-02-30';rebindOhio2026BusinessDraft(p);}],
  ['age credit cohort', p=>{p.input.taxpayer.primary.dateOfBirth='1960-01-01';rebindOhio2026BusinessDraft(p);}],
  ['unhandled retained zero adjustment', p=>{Object.assign(p.input,{adjustments:{otherTaxesPaid:'0'}});rebindOhio2026BusinessDraft(p);}],
  ['unhandled retained election', p=>{Object.assign(p.input,{form4562:{}});rebindOhio2026BusinessDraft(p);}],
  ['noncash accounting', p=>{known(p.input.scheduleC).accountingMethod='accrual';rebindOhio2026BusinessDraft(p);}],
  ['actual positive expense needs successor', p=>{known(known(p.input.scheduleC).expenses).advertising='1';rebindOhio2026BusinessDraft(p);}],
  ['unhandled C facts', p=>{known(p.input.scheduleC).qbiMateriallyParticipated=true;rebindOhio2026BusinessDraft(p);}],
  ['full-year owner', p=>{Object.assign(owner(p),{status:'full_year_resident'});}],
  ['wrong primary factor owner', p=>{Object.assign(row(p),{accountHolder:'spouse'});}],
  ['unapproved alternative allocation', p=>{Object.assign(row(p),{noSpecialIndustryOrAlternativeAllocationConfirmed:false});}],
  ['foreign/missing calendar', p=>{owner(p).periods=[];}],
  ['nonterminating factor', p=>{row(p).property.ownedBeginning={ohio:'1',everywhere:'3'};row(p).property.ownedEnd={ohio:'1',everywhere:'3'};}],
];
it.each(rejectSources)('rejects %s before returning a projected tax', (_label,mutate)=>{
  const p=ohio2026BusinessDraftFixture(); mutate(p); const original=JSON.stringify(p); expect(()=>run(p)).toThrow(); expect(JSON.stringify(p)).toBe(original);
});
it('fresh same-cash source originals are recomputed and produce a new commitment',()=>{
  const p=ohio2026BusinessDraftFixture(), before=run(p); p.sources.sourceReference+=' distinct reviewed record';
  const next=run(p); expect(next.incomeTax.toFixed()).toBe('1875'); expect(next.sourceCommitment).not.toBe(before.sourceCommitment);
  const safe=JSON.stringify(next); expect(safe).not.toContain(p.input.taxpayer.primary.ssn); expect(safe).not.toContain(p.sources.sourceReference);
  expect(safe).not.toContain(p.input.taxpayer.primary.lastName);
});
it('allocates an actual PY personal deduction from its original domicile date',()=>{
  const p=ohio2026BusinessDraftFixture('1000000','part_year_resident');
  known(p.sources.residencyFacts.businessSources.federalDeductionSources[0]).original.date='2026-06-30';
  owner(p).amounts.federalAdjustments.residentAmount='24830';
  const v=run(p); expect(v.residentFederalDeductions.toFixed()).toBe('24830'); expect(v.nonresidentRatio.toFixed(4)).toBe('0.9480');
  expect(v.nonresidentCredit.toFixed()).toBe('20624'); expect(v.incomeTax.toFixed()).toBe('1131');
  expect(v.lines.find(line => line.form === 'OH-IT-NRC' && line.line === '14')?.value.toFixed()).toBe('24830');
});
it('never treats a source-complete zero-profit original as a completed EIC method',()=>{
  const p=ohio2026BusinessDraftFixture('100000'); known(p.input.scheduleC).grossReceipts='0';
  known(row(p).sales.rows[0]).grossReceipt='0';known(row(p).sales.rows[0]).ohioBenefitReceipt='0';
  const b=p.sources.residencyFacts.businessSources; known(b.receiptOriginals[0]).grossReceipt='0';known(b.receiptOriginals[0]).ohioBenefitReceipt='0';
  Object.assign(known(b.federalDeductionSources[0]).original,{amount:'0'});owner(p).amounts.federalAdjustments.federalAmount='0';rebindOhio2026BusinessDraft(p);
  expect(()=>run(p)).toThrow(/current complete primary SE ownership/);
});
it('keeps every unimplemented financial field null, never zero',()=>{
  const v=run(ohio2026BusinessDraftFixture());
  for(const key of ['withholding','payments','schoolDistrictTax','underpaymentPenalty','latePaymentInterest','amountDue','refund'] as const) expect(v[key]).toBeNull();
});

it('retains low positive income EIC as unsupported even with complete business originals',()=>{
  const p=ohio2026BusinessDraftFixture('100000'); known(p.input.scheduleC).grossReceipts='10000';
  known(row(p).sales.rows[0]).grossReceipt='10000';known(row(p).sales.rows[0]).ohioBenefitReceipt='2500';
  const b=p.sources.residencyFacts.businessSources; known(b.receiptOriginals[0]).grossReceipt='10000';known(b.receiptOriginals[0]).ohioBenefitReceipt='2500';
  // Independently rounded: .9235*10000*.124=1145; *.029=268; SE1413/2 rounds707.
  Object.assign(known(b.federalDeductionSources[0]).original,{amount:'707'});owner(p).amounts.federalAdjustments.federalAmount='707';rebindOhio2026BusinessDraft(p);
  expect(()=>run(p)).toThrow(/EIC/);
});

it('rejects opposing nonexistent federal source categories even when their total cancels',()=>{
  const p=ohio2026BusinessDraftFixture();
  Object.assign(owner(p).amounts.wages,{federalAmount:'10000',nonresidentOhioAmount:'10000'});
  Object.assign(owner(p).amounts.capitalGains,{federalAmount:'-10000'});
  expect(()=>run(p)).toThrow(/original/);
});
it('rejects offsetting cents and unsupported resident categories before NRC dollar rounding',()=>{
  const p=ohio2026BusinessDraftFixture('1000000','part_year_resident');
  Object.assign(owner(p).amounts.wages,{federalAmount:'0.01',residentAmount:'0.01'});
  Object.assign(owner(p).amounts.capitalGains,{federalAmount:'-0.01'});
  expect(()=>run(p)).toThrow(/original/);
});

// Spec: actual-payment-* rows in spec/state/oh-2026-business-draft.yaml.
// Independent example: equal .26 property/sales factors => Ohio business260000,
// less BID250000 =>10000; NRC trunc4((725170-10000)/725170)=.9862;
// round(21755*.9862)=21455; unchanged return tax300, separately settled300.
function paidBusiness(status: 'nonresident' | 'part_year_resident' = 'nonresident', factor: 'small' | 'limit' | 'large' | 'zero' = 'small') {
  const p = ohio2026BusinessDraftFixture('1000000', status);
  const property = factor === 'small' ? '5200' : factor === 'limit' ? '5332.96' : factor === 'large' ? '5400' : '5000';
  const sales = factor === 'small' ? '260000' : factor === 'limit' ? '266648' : factor === 'large' ? '270000' : '250000';
  row(p).property.ownedBeginning.ohio = property; row(p).property.ownedEnd.ohio = property;
  known(row(p).sales.rows[0]).ohioBenefitReceipt = sales;
  known(p.sources.residencyFacts.businessSources.receiptOriginals[0]).ohioBenefitReceipt = sales;
  const person = p.input.taxpayer.primary;
  p.input.ohioPayments = {
    taxYear: 2026, sourceReference: 'PRIVATE-BUSINESS-PAYMENT-REVIEW', sourceFactsConfirmed: true,
    originalFederalSources: structuredClone(p.input), calendarYearConfirmed: true,
    allPaymentsIncludedConfirmed: true, withholdingTreatment: 'equal_quarters', paymentRows: [],
    priorReturn: {status: 'no_return', sourceReference: 'PRIVATE-NO-PRIOR-RETURN'},
    priorCreditCarryforward: {status: 'none', sourceReference: 'PRIVATE-NO-PRIOR-CARRY'},
    remainingTaxPayment: {status: 'actual_payment', sourceReference: 'PRIVATE-BUSINESS-BALANCE', sourceFactsConfirmed: true,
      date: '2027-04-15', amountAppliedToTax: '300', accountHolder: 'primary', original: {
        accountName: person.firstName + ' ' + person.lastName, accountSsn: person.ssn, taxYear: 2026,
        returnType: 'it1040', kind: 'balance', date: '2027-04-15', amount: '300', confirmationNumber: 'PRIVATE-BUSINESS-RECEIPT-001',
      }},
    currentTiming: {kind: 'filed', filedDate: '2027-04-15', asOfDate: '2027-04-15'},
    filingExtension: {kind: 'none'}, paymentExtension: {kind: 'none'}, returnKind: 'original', specialMethod: 'regular',
    balanceFacts: {sourceReference: 'PRIVATE-COMPLETE-BALANCE-REVIEW', useTax: '0', outgoingCarryforward: '0', donations: '0'},
  };
  return p;
}
const paymentFacts = (p: Packet) => known(p.input.ohioPayments);
function balanceReceipt(p: Packet) {
  const pay = paymentFacts(p).remainingTaxPayment;
  if (pay.status !== 'actual_payment') throw new Error('Fictional actual receipt required');
  return pay;
}
it.each((['nonresident', 'part_year_resident'] as const).map(status => ({status})))('settles a source-confirmed business balance for $status without changing return due', ({status}) => {
  const p = paidBusiness(status), original = JSON.stringify(p), v = run(p);
  expect(v.ohioApportionmentRatio.toFixed()).toBe('0.26');
  expect(v.ohioBusinessIncomeAfterDeduction.toFixed()).toBe('10000');
  expect(v.nonresidentRatio.toFixed(4)).toBe('0.9862'); expect(v.nonresidentCredit.toFixed()).toBe('21455');
  expect(v.incomeTax.toFixed()).toBe('300'); expect(v.amountDue?.toFixed()).toBe('300');
  expect(v.actualBalancePayment?.actualBalancePaymentApplied.toFixed()).toBe('300');
  expect(v.actualBalancePayment?.outstandingTaxBalance.toFixed()).toBe('0');
  expect(v.actualBalancePayment?.actualPaymentDate).toBe('2027-04-15');
  for (const key of ['withholding', 'payments', 'underpaymentPenalty', 'latePaymentInterest', 'refund'] as const) expect(v[key]?.toFixed()).toBe('0');
  expect(v.schoolDistrictTax).toBeNull(); expect(v.calculationStatus).toBe('incomplete');
  expect(v.reviewStatus).toBe('independent-review-pending'); expect(v.filingQualified).toBe(false);
  expect(v.lines.find(line => line.line === 'amount-due')?.value.toFixed()).toBe('300');
  expect(v.lines.find(line => line.line === 'actual-balance-payment')?.value.toFixed()).toBe('300');
  expect(v.lines.find(line => line.line === 'outstanding-tax-balance')?.value.toFixed()).toBe('0');
  const safe = JSON.stringify(v);
  for (const secret of [p.input.taxpayer.primary.ssn, p.input.taxpayer.primary.lastName, paymentFacts(p).sourceReference, balanceReceipt(p).original.confirmationNumber]) expect(safe).not.toContain(secret);
  expect(JSON.stringify(p)).toBe(original);
  const other = structuredClone(p); balanceReceipt(other).original.confirmationNumber += '-same-cash';
  expect(run(other).sourceCommitment).not.toBe(v.sourceCommitment);
  expect(() => calculateFederalTax(p.input)).toThrow(/incomplete; calculation is unavailable/);
});
it('holds actual business settlement before the saved observation date', () => {
  const fixture = paidBusiness();
  vi.setSystemTime(new Date(2027, 3, 14, 12));
  expect(() => run(fixture)).toThrow(/observation.*future/i);
  vi.setSystemTime(new Date(2027, 3, 15, 12));
  expect(run(fixture).actualBalancePayment?.actualBalancePaymentApplied.toFixed()).toBe('300');
});

it.each(['nonresident', 'part_year_resident'] as const)('replays a timely filed and paid business balance after the deadline for %s', status => {
  const p = paidBusiness(status);
  const onDeadline = run(p);
  paymentFacts(p).currentTiming.asOfDate = '2027-04-16';
  const result = run(p);

  expect(result.sourceCommitment).not.toBe(onDeadline.sourceCommitment);
  expect(result.amountDue?.toFixed()).toBe('300');
  expect(result.actualBalancePayment).toEqual(onDeadline.actualBalancePayment);
  expect(result.latePaymentInterest?.toFixed()).toBe('0');
  expect(result.filingQualified).toBe(false);
});
const rejectedBusinessPayments: Array<{label: string; mutate: (p: Packet) => void}> = [
  {label: 'unknown school residency', mutate: p => {delete (p.sources.residencyFacts as Partial<typeof p.sources.residencyFacts>).schoolDistrictStatus;}},
  {label: 'taxing school residency', mutate: p => {p.sources.residencyFacts.schoolDistrictStatus = 'actual_district_sources_required';}},
  {label: 'wrong owner name', mutate: p => {balanceReceipt(p).original.accountName = 'OTHER PRIVATE OWNER';}},
  {label: 'wrong owner SSN', mutate: p => {balanceReceipt(p).original.accountSsn = '000-00-0001';}},
  {label: 'wrong payment owner', mutate: p => {balanceReceipt(p).accountHolder = 'spouse';}},
  {label: 'wrong receipt year', mutate: p => {balanceReceipt(p).original.taxYear = 2025;}},
  {label: 'wrong inventory year', mutate: p => {paymentFacts(p).taxYear = 2025;}},
  {label: 'wrong return', mutate: p => {Object.assign(balanceReceipt(p).original, {returnType: 'sd100'});}},
  {label: 'estimated receipt', mutate: p => {Object.assign(balanceReceipt(p).original, {kind: 'estimated'});}},
  {label: 'late payment', mutate: p => {balanceReceipt(p).date = '2027-04-16'; balanceReceipt(p).original.date = '2027-04-16';}},
  {label: 'receipt after observation', mutate: p => {paymentFacts(p).currentTiming.asOfDate = '2027-04-14';}},
  {label: 'late filed return', mutate: p => {paymentFacts(p).currentTiming = {kind: 'filed', filedDate: '2027-04-16', asOfDate: '2027-04-16'};}},
  {label: 'expected payment', mutate: p => {paymentFacts(p).remainingTaxPayment = {status: 'expected_payment', sourceReference: 'PRIVATE-EXPECTED', sourceFactsConfirmed: true, date: '2027-04-15', amountAppliedToTax: '300'};}},
  {label: 'no actual payment', mutate: p => {paymentFacts(p).remainingTaxPayment = {status: 'no_remaining_tax', sourceReference: 'PRIVATE-NONE', sourceFactsConfirmed: true};}},
  {label: 'partial receipt', mutate: p => {balanceReceipt(p).amountAppliedToTax = '299'; balanceReceipt(p).original.amount = '299';}},
  {label: 'overpayment receipt', mutate: p => {balanceReceipt(p).amountAppliedToTax = '301'; balanceReceipt(p).original.amount = '301';}},
  {label: 'receipt cash rounds to balance', mutate: p => {balanceReceipt(p).amountAppliedToTax = '300.01'; balanceReceipt(p).original.amount = '300.01';}},
  {label: 'receipt differs from applied', mutate: p => {balanceReceipt(p).original.amount = '299';}},
  {label: 'balance above500', mutate: p => {Object.assign(p, paidBusiness('nonresident', 'large')); balanceReceipt(p).amountAppliedToTax = '600'; balanceReceipt(p).original.amount = '600';}},
  {label: 'zero balance', mutate: p => {Object.assign(p, paidBusiness('nonresident', 'zero'));}},
  {label: 'estimated payment inventory', mutate: p => {const original = balanceReceipt(p).original; paymentFacts(p).paymentRows.push({sourceId: 'PRIVATE-ESTIMATE', sourceReference: 'PRIVATE-ESTIMATE', accountHolder: 'primary', taxYear: 2026, returnType: 'it1040', kind: 'estimated', date: '2026-04-15', amount: '1', appliedToThisReturnConfirmed: true, original: {...original, kind: 'estimated', date: '2026-04-15', amount: '1'}});}},
  {label: 'prior credit', mutate: p => {paymentFacts(p).priorCreditCarryforward = {status: 'actual_credit', sourceReference: 'PRIVATE-PRIOR', electedAmount: '1', availableForThisReturn: '1', accountHolder: 'primary', accountSsn: p.input.taxpayer.primary.ssn, appliedToThisReturnConfirmed: true};}},
  {label: 'balance election', mutate: p => {paymentFacts(p).balanceFacts.donations = '1';}},
  {label: 'unconfirmed payment inventory', mutate: p => {Object.assign(paymentFacts(p), {allPaymentsIncludedConfirmed: false});}},
  {label: 'unconfirmed income inventory', mutate: p => {p.sources.residencyFacts.allFederalSourcesIncludedConfirmed = false;}},
  {label: 'stale payment federal snapshot', mutate: p => {paymentFacts(p).originalFederalSources = {...paymentFacts(p).originalFederalSources, wages: '0'};}},
  {label: 'additional retained withholding', mutate: p => {Object.assign(p.input, {stateTaxWithheld: '0'});}},
];
it.each(rejectedBusinessPayments)('rejects actual business payment $label', ({mutate}) => {
  const p = paidBusiness(); mutate(p); const before = JSON.stringify(p);
  expect(() => run(p)).toThrow(); expect(JSON.stringify(p)).toBe(before);
});

const competingCredit = { residentCreditSources: ohioResidentCreditFixture().facts.residentCreditSources };
const competingWages = { reciprocalWageSources: reciprocalOhioWageFixture().facts.reciprocalWageSources };
it.each([
  { label: 'resident credit', sources: competingCredit },
  { label: 'reciprocal wages', sources: competingWages },
  { label: 'both packets', sources: { ...competingCredit, ...competingWages } },
])('rejects competing residency facts for a settled business draft: $label', ({sources}) => {
  const p = paidBusiness('part_year_resident');
  Object.assign(p.sources.residencyFacts, sources);
  expect(() => run(p)).toThrow(/separate resident credit or reciprocal wage packet/);
});

it.each(['nonresident', 'part_year_resident'] as const)('admits exact500 but retains zero and above500 balances outside the payment method for %s', status => {
  // Equal .266648 factors =>Ohio16648 after BID; trunc4(708522/725170)=.9770;
  // round(21755*.9770)=21255, tax500. Equal .27 factors =>tax600.
  const p = paidBusiness(status, 'limit');
  balanceReceipt(p).amountAppliedToTax = '500'; balanceReceipt(p).original.amount = '500';
  const v = run(p);
  expect(v.incomeTax.toFixed()).toBe('500'); expect(v.amountDue?.toFixed()).toBe('500');
  expect(v.actualBalancePayment?.actualBalancePaymentApplied.toFixed()).toBe('500');
  expect(v.actualBalancePayment?.outstandingTaxBalance.toFixed()).toBe('0');
  for (const [factor, tax] of [['large', '600'], ['zero', '0']] as const) {
    const other = paidBusiness(status, factor);
    delete other.input.ohioPayments;
    expect(run(other).incomeTax.toFixed()).toBe(tax);
    const paid = paidBusiness(status, factor);
    balanceReceipt(paid).amountAppliedToTax = tax; balanceReceipt(paid).original.amount = tax;
    expect(() => run(paid)).toThrow(/positive|500/);
  }
});
