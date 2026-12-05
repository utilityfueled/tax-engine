// Spec: state/oh-2026-return-draft.yaml#ordinary-unemployment-source.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateOhio2026OrdinarySource, calculateOhio2026UnemploymentEmployeeSource } from '@/engine/state/oh-2026-ordinary-source.js';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { calculateOhio2026ReturnDraft, calculateOhio2026UnemploymentReturnDraft } from '@/engine/state/oh-2026-return-draft.js';
import { Form1099GSchema } from '@/models/inputs.js';
import { buildGovernmentPaymentSourceRecords } from '@/lib/guided-government-payment-inputs';
import { unemploymentSource } from '../../fixtures/guided-government-uc-original.js';
import { ohio2026OrdinaryFixture, rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';


// Completed annual payroll in these fixtures is observed during the 2027 filing season.
beforeEach(() => vi.setSystemTime(new Date(2027, 2, 1, 12)));
afterEach(() => vi.useRealTimers());

function current<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Complete fictional current sources required');
  return value;
}

function unemploymentFixture(status: 'part_year_resident' | 'nonresident' | 'full_year_resident' = 'part_year_resident', joint = false) {
  const packet = ohio2026OrdinaryFixture(status, '50000', status === 'part_year_resident' ? '30000' : status === 'nonresident' ? '10000' : '50000', joint);
  const form = Form1099GSchema.parse({
    payer: 'Fictional Ohio unemployment agency', accountHolder: 'primary', sourceId: 'PRIVATE-UC-2026',
    accountReference: 'PRIVATE-UC-ACCOUNT', taxYear: 2026, sourceFormRevision: '2026-12',
    programType: 'government-unemployment', sourceFactsConfirmed: true, actualReceiptConfirmed: true,
    additionalWorksheetRequired: false, unemploymentCompensation: '1000', stateOrLocalTaxRefund: '0',
    federalWithheld: '100', rtaaPayments: '0', taxableGrants: '0', agriculturePayments: '0', marketGain: '0',
    familyLeaveBenefits: '0', tradeOrBusinessRefund: false, currentYearRepaid: '0', priorYearRepaid: '0',
    unrecoveredAfterTaxContributions: '0', stateTaxReporting: 'none',
  });
  packet.input.form1099G = [form];
  const residency = current(packet.input.ohioResidency);
  const category = current(current(residency.owners[0]).amounts).unemployment;
  category.federalAmount = '1000';
  category.residentAmount = status === 'part_year_resident' ? '400' : status === 'full_year_resident' ? '1000' : '0';
  const schedule = {
    originalSourceId: 'PRIVATE-UC-2026', allPaymentsIncludedConfirmed: true as const,
    payments: [
      { sourceReference: 'PRIVATE-UC-PAY1', paidOrAccruedOn: '2026-06-30', amount: '600' },
      { sourceReference: 'PRIVATE-UC-PAY2', paidOrAccruedOn: '2026-07-01', amount: '400' },
    ],
  };
  residency.unemploymentPaymentSchedule = schedule;
  rebindOhio2026Ordinary(packet);
  const { firstName, lastName, ssn } = packet.input.taxpayer.primary;
  const sources = {
    ...packet.sources, methodId: 'oh-2026-unemployment-employee-draft-v1',
    unemploymentOriginal: {
      sourceId: schedule.originalSourceId, sourceReference: 'PRIVATE-ACTUAL-UC-ORIGINAL',
      recipient: { firstName, lastName, ssn }, currentUncorrectedNonvoidOriginalConfirmed: true,
      allOriginalBoxesKnownConfirmed: true, ordinaryNoncontributoryStateUnemploymentConfirmed: true,
      noStateWithholdingConfirmed: true,
    },
  };
  return { ...packet, sources, form, residency, category, schedule };
}

type Packet = ReturnType<typeof unemploymentFixture>;
function run(p: Packet) {
  return calculateOhio2026UnemploymentReturnDraft(p.input, p.sources);
}

function unemploymentWithholdingFixture(status: NonNullable<Parameters<typeof unemploymentFixture>[0]> = 'full_year_resident', wageWithholding = '1000.25') {
  const packet = unemploymentFixture(status);
  const statePayerId = 'PRIVATE-OH-WITHHOLDING-ACCOUNT';
  Object.assign(packet.form, { stateTaxReporting: 'single', state: 'OH', statePayerId, stateWithheld: '25.25' });
  const w2 = current(packet.input.w2s[0]);
  const w2Original = current(w2.stateLocalSources);
  w2.stateTaxWithheld = wageWithholding;
  w2Original.originalW2.stateTaxWithheld = wageWithholding;
  current(w2Original.stateRows[0]).withheld = wageWithholding;
  rebindOhio2026Ordinary(packet);
  const { noStateWithholdingConfirmed: _noStateWithholding, ...original } = packet.sources.unemploymentOriginal;
  const sources = { ...packet.sources, unemploymentOriginal: {
    ...original, ohioWithholding: { statePayerId, amount: '25.25', sourceFactsConfirmed: true },
  } };
  return { ...packet, sources };
}

describe('Ohio 2026 private ordinary Box 1 unemployment draft', () => {
  it('preserves the existing full-year service rules for the unemployment draft', () => {
    const packet = unemploymentFixture('full_year_resident');
    const draft = () => calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
    expect(draft().federalAgi.toFixed()).toBe('51000');
    const service = current(current(packet.sources.employmentOriginals[0]).serviceRows[0]);
    service.from = '2026-02-01';
    expect(draft).toThrow(/current-year service and payment periods/);
    service.from = '2026-01-01';
    service.to = '2026-11-30';
    expect(draft).toThrow(/service wages differ from original W2/);
  });

  it('holds unobserved accounts and actual Ohio filing in the unemployment method', () => {
    const { input, sources } = unemploymentFixture();
    const draft = () => calculateOhio2026ReturnDraftFromSources({ taxInput: input, sources });
    try {
      vi.setSystemTime(new Date(2026, 11, 31, 12));
      expect.soft(draft).toThrow(/actual Ohio payment observation dated no later than today/);
      vi.setSystemTime(new Date(2027, 2, 1, 12));
      expect(draft().federalAgi.toFixed()).toBe('51000');
      current(input.ohioPayments).currentTiming = { kind: 'filed', filedDate: '2027-03-01', asOfDate: '2027-03-01' };
      vi.setSystemTime(new Date(2027, 1, 28, 12));
      expect.soft(draft).toThrow(/actual filed return date.*observation/i);
      vi.setSystemTime(new Date(2027, 2, 1, 12));
      expect(draft()).toMatchObject({ calculationStatus: 'incomplete', filingQualified: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['full_year_resident', '959'],
    ['part_year_resident', '572'],
    ['nonresident', '188'],
  ] as const)('dispatches the private unemployment packet for %s', (status, tax) => {
    const packet = unemploymentWithholdingFixture(status);
    const result = calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
    expect(result.incomeTax.toFixed()).toBe(tax);
    expect(result.withholding.toFixed()).toBe('1026');
    expect(result).toMatchObject({ filingQualified: false, reviewStatus: 'independent-review-pending' });
    expect(result).toEqual(calculateOhio2026UnemploymentReturnDraft(packet.input, packet.sources));
  });

  it.each(['no state withholding', 'Ohio withholding'] as const)('replays live and reopened canonical unemployment originals with %s', reporting => {
    const withWithholding = reporting === 'Ohio withholding';
    const packet = withWithholding ? unemploymentWithholdingFixture('part_year_resident') : unemploymentFixture();
    const [guided] = buildGovernmentPaymentSourceRecords([{
      ...unemploymentSource, compensation: '1000', federalWithheld: '100',
      sourceTaxYear: '2026', sourceFormRevision: '2026-12', familyLeaveBenefits: '0',
      ...(withWithholding ? {
        stateTaxReporting: 'single' as const, state: 'OH',
        statePayerId: packet.form.statePayerId, stateWithheld: '25.25',
      } : {}),
    }]);
    const original = Form1099GSchema.parse(guided);
    expect(Object.hasOwn(original, 'grantIncomeCategory')).toBe(true);
    expect(original.grantIncomeCategory).toBeUndefined();
    packet.input.form1099G = [original];
    packet.schedule.originalSourceId = current(original.sourceId);
    packet.sources.unemploymentOriginal.sourceId = current(original.sourceId);
    rebindOhio2026Ordinary(packet);
    const live = { taxInput: packet.input, sources: packet.sources };
    const reopened = JSON.parse(JSON.stringify(live)) as typeof live;
    const savedResult = calculateOhio2026UnemploymentReturnDraft(reopened.taxInput, reopened.sources);
    expect(savedResult.incomeTax.toFixed()).toBe('572');
    expect(calculateOhio2026UnemploymentReturnDraft(live.taxInput, live.sources)).toEqual(savedResult);
    expect(calculateOhio2026ReturnDraftFromSources(reopened)).toEqual(savedResult);
    expect(calculateOhio2026ReturnDraftFromSources(live)).toEqual(savedResult);

    original.refundTaxYear = 2025;
    rebindOhio2026Ordinary(packet);
    expect(() => calculateOhio2026ReturnDraftFromSources(live)).toThrow(/one confirmed current government unemployment original/);
  });

  it.each([
    ['full_year_resident', '959', '67'],
    ['part_year_resident', '572', '454'],
    ['nonresident', '188', '838'],
  ] as const)('includes original Ohio unemployment withholding for %s', (status, tax, refund) => {
    const packet = unemploymentWithholdingFixture(status);
    const saved = JSON.stringify({ input: packet.input, sources: packet.sources });
    const reopened = JSON.parse(saved) as Pick<typeof packet, 'input' | 'sources'>;
    const result = calculateOhio2026UnemploymentReturnDraft(reopened.input, reopened.sources);

    expect(result.incomeTax.toFixed()).toBe(tax);
    expect(result.withholding.toFixed()).toBe('1026');
    expect(result.refund.toFixed()).toBe(refund);
    expect(result).toMatchObject({ filingQualified: false, reviewStatus: 'independent-review-pending' });
    expect(result.lines.find(line => line.line === 'unemployment-withholding')?.value.toFixed(2)).toBe('25.25');
    expect(JSON.stringify(result.lines)).not.toContain(packet.form.statePayerId);
    expect(JSON.stringify(reopened)).toBe(saved);
  });

  it('uses Ohio unemployment withholding to cover the remaining annual liability', () => {
    const packet = unemploymentWithholdingFixture('full_year_resident', '939.25');
    const result = calculateOhio2026UnemploymentReturnDraft(packet.input, packet.sources);
    expect(result.incomeTax.toFixed()).toBe('959');
    expect(result.withholding.toFixed()).toBe('965');
    expect(result.refund.toFixed()).toBe('6');
    expect(result.underpaymentPenalty.toFixed()).toBe('0');
    expect(result.lines.find(line => line.line === 'underpayment-penalty')?.formula).toMatch(/annual.*withholding.*covers current liability/i);
  });

  it.each<[string, (packet: ReturnType<typeof unemploymentWithholdingFixture>) => void]>([
    ['unconfirmed original', packet => { packet.sources.unemploymentOriginal.ohioWithholding.sourceFactsConfirmed = false; }],
    ['different amount', packet => { packet.form.stateWithheld = '25.24'; }],
    ['different payer state ID', packet => { packet.form.statePayerId = 'PRIVATE-OTHER-OH-ACCOUNT'; }],
    ['missing payer state ID', packet => { delete packet.form.statePayerId; }],
    ['a non-Ohio reporting row', packet => { packet.form.state = 'VA'; }],
    ['multiple state rows', packet => { packet.form.stateTaxReporting = 'multiple'; }],
    ['state and federal withholding above Box 1', packet => {
      packet.form.stateWithheld = '900.01';
      packet.sources.unemploymentOriginal.ohioWithholding.amount = '900.01';
    }],
  ])('holds unbound Ohio unemployment withholding for %s', (_case, mutate) => {
    const packet = unemploymentWithholdingFixture();
    mutate(packet);
    rebindOhio2026Ordinary(packet);
    expect(() => calculateOhio2026UnemploymentReturnDraft(packet.input, packet.sources)).toThrow(/sources|required|withholding/i);
  });

  it('assigns gross Box 1 to Ohio only when domiciled there on the receipt date', () => {
    const packet = unemploymentFixture();
    const before = JSON.stringify(packet);
    const result = run(packet);
    expect(result.federalAgi.toFixed()).toBe('51000');
    expect(result.ohioAgi.toFixed()).toBe('51000');
    expect(result.nonresidentRatio.toFixed(4)).toBe('0.4039');
    expect(result.taxBeforeCredits.toFixed()).toBe('959');
    expect(result.nonresidentCredit.toFixed()).toBe('387');
    expect(result.incomeTax.toFixed()).toBe('572');
    expect(result.withholding.toFixed()).toBe('1000');
    expect(result.refund.toFixed()).toBe('428');
    expect(result.lines.find(line => line.line === '12' && line.description === 'Resident unemployment')?.value.toFixed()).toBe('400');
    expect(result).toMatchObject({ ruleVersion: packet.sources.methodId, calculationStatus: 'incomplete', reviewStatus: 'independent-review-pending', filingQualified: false });
    expect(JSON.stringify(packet)).toBe(before);
  });

  it('reconciles reused 2026 Ohio unemployment receipt references in the private draft', () => {
    const { input, sources, schedule } = unemploymentFixture();
    const draft = () => calculateOhio2026ReturnDraftFromSources({ taxInput: input, sources });
    const [first, second] = schedule.payments;
    first.sourceReference = 'Agency Payment 42';
    second.sourceReference = ' ＡＧＥＮＣＹ   PAYMENT ４３ ';
    const accepted = draft();
    expect(accepted.incomeTax.toFixed()).toBe('572');
    expect(accepted.filingQualified).toBe(false);

    second.sourceReference = ' ＡＧＥＮＣＹ   PAYMENT ４２ ';
    expect(draft).toThrow(/distinct original receipt references/i);
  });

  it('includes all verified Box 1 unemployment for a full-year Ohio resident', () => {
    const packet = unemploymentFixture('full_year_resident');
    packet.input.taxpayer.stateResidency = 'full-year';
    rebindOhio2026Ordinary(packet);
    const saved = JSON.stringify(packet);
    const reopened: Packet = JSON.parse(saved);
    const result = run(reopened);
    expect(result.federalAgi.toFixed()).toBe('51000');
    expect(result.ohioAgi.toFixed()).toBe('51000');
    expect(result.nonresidentRatio.toFixed()).toBe('0');
    expect(result.nonresidentCredit.toFixed()).toBe('0');
    expect(result.incomeTax.toFixed()).toBe('959');
    expect(result.withholding.toFixed()).toBe('1000');
    expect(result.refund.toFixed()).toBe('41');
    expect(result.lines.some(line => line.form === 'OH-IT-NRC')).toBe(false);
    expect(result).toMatchObject({ ruleVersion: packet.sources.methodId, calculationStatus: 'incomplete', reviewStatus: 'independent-review-pending', filingQualified: false });
    expect(JSON.stringify(reopened)).toBe(saved);
  });

  it('holds contradicted full-year unemployment allocations and incomplete original receipts', () => {
    const misallocated = unemploymentFixture('full_year_resident');
    misallocated.category.residentAmount = '400';
    expect(() => run(misallocated)).toThrow(/actual source categories and service allocation differ/);

    const incomplete = unemploymentFixture('full_year_resident');
    delete incomplete.residency.unemploymentPaymentSchedule;
    expect(() => run(incomplete)).toThrow(/one complete Box 1 receipt proof/);

    const changedReceipt = unemploymentFixture('full_year_resident');
    current(changedReceipt.schedule.payments[0]).amount = '599';
    expect(() => run(changedReceipt)).toThrow(/reconcile to Form 1099-G Box 1/);
  });

  it('uses zero Ohio unemployment for a full-year nonresident paid by an Ohio agency', () => {
    const result = run(unemploymentFixture('nonresident'));
    expect(result.federalAgi.toFixed()).toBe('51000');
    expect(result.nonresidentRatio.toFixed(4)).toBe('0.8039');
    expect(result.nonresidentCredit.toFixed()).toBe('771');
    expect(result.refund.toFixed()).toBe('812');
    expect(result.lines.filter(line => line.form === 'OH-IT-NRC').map(line => line.line))
      .toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '16', '17', '18', '19', '20']);
  });

  // Spec: state/oh-2026-return-draft.yaml#primary-residency-declaration.
  it.each([
    ['full_year_resident', 'full-year', 'part-year', '959'],
    ['part_year_resident', 'part-year', 'nonresident', '572'],
    ['nonresident', 'nonresident', 'full-year', '188'],
  ] as const)('reconciles the primary declaration against the ordinary Ohio unemployment draft for %s', (status, matching, conflicting, expectedTax) => {
    const packet = unemploymentFixture(status);
    expect(run(packet).incomeTax.toFixed()).toBe(expectedTax);

    packet.input.taxpayer.stateResidency = matching;
    rebindOhio2026Ordinary(packet);
    const result = run(packet);
    expect(result.incomeTax.toFixed()).toBe(expectedTax);
    expect(result).toMatchObject({ calculationStatus: 'incomplete', reviewStatus: 'independent-review-pending', filingQualified: false });

    packet.input.taxpayer.stateResidency = conflicting;
    rebindOhio2026Ordinary(packet);
    expect(() => run(packet)).toThrow(/declared Ohio residency conflicts with the primary taxpayer's confirmed domicile records/);
  });

  it('admits one fully documented actual payment instead of a schedule', () => {
    const packet = unemploymentFixture();
    delete packet.residency.unemploymentPaymentSchedule;
    packet.residency.unemploymentPaymentSource = {
      originalSourceId: packet.schedule.originalSourceId, allPaymentsIncludedConfirmed: true,
      sourceReference: 'PRIVATE-UC-ONLY-PAYMENT', paidOrAccruedOn: '2026-07-01', amount: '1000',
    };
    packet.category.residentAmount = '1000';
    expect(run(packet).nonresidentRatio.toFixed(4)).toBe('0.3921');
  });

  it.each<[string, (p: Packet) => void, RegExp]>([
    ['missing receipt proof', p => { delete p.residency.unemploymentPaymentSchedule; }, /one complete Box 1 receipt proof/],
    ['conflicting receipt proofs', p => { p.residency.unemploymentPaymentSource = {
      originalSourceId: p.schedule.originalSourceId, allPaymentsIncludedConfirmed: true,
      sourceReference: 'PRIVATE-UC-ONLY-PAYMENT', paidOrAccruedOn: '2026-07-01', amount: '1000',
    }; }, /one complete Box 1 receipt proof/],
    ['wrong Box 1 link', p => { p.schedule.originalSourceId = 'PRIVATE-OTHER-ACCOUNT'; }, /one complete Box 1 receipt proof/],
    ['duplicate receipt', p => { current(p.schedule.payments[1]).sourceReference = current(p.schedule.payments[0]).sourceReference; }, /distinct original receipt references/],
    ['invalid calendar date', p => { current(p.schedule.payments[0]).paidOrAccruedOn = '2026-06-31'; }, /actual payment dates/],
    ['receipt from another year', p => { current(p.schedule.payments[0]).paidOrAccruedOn = '2025-06-30'; }, /actual payment dates/],
    ['fractional receipt', p => { current(p.schedule.payments[0]).amount = '599.25'; }, /positive whole-dollar amounts/],
    ['Box 1 total mismatch', p => { current(p.schedule.payments[0]).amount = '599'; }, /reconcile to Form 1099-G Box 1/],
    ['false resident allocation', p => { p.category.residentAmount = '1000'; }, /actual source categories and service allocation differ/],
    ['nonresident assignment from an Ohio payer', p => { p.category.nonresidentOhioAmount = '600'; }, /actual source categories and service allocation differ/],
    ['foreign owner', p => { p.form.accountHolder = 'spouse'; }, /one confirmed current government unemployment original/],
    ['earlier form revision', p => { p.form.sourceFormRevision = '2024-03'; }, /one confirmed current government unemployment original/],
    ['earlier source year', p => { p.form.taxYear = 2025; }, /one confirmed current government unemployment original/],
    ['unconfirmed actual income', p => { p.form.actualReceiptConfirmed = false; }, /one confirmed current government unemployment original/],
    ['unresolved original fields', p => { p.form.sourceFactsComplete = false; }, /one confirmed current government unemployment original/],
    ['family leave', p => { p.form.familyLeaveBenefits = '1'; }, /separate Box 1 unemployment method/],
    ['unemployment repayments', p => { p.form.priorYearRepaid = '1'; }, /separate Box 1 unemployment method/],
    ['unrecovered contributions', p => { p.form.unrecoveredAfterTaxContributions = '1'; }, /separate Box 1 unemployment method/],
    ['unqualified state withholding', p => { p.form.stateWithheld = '10'; }, /separate Box 1 unemployment method/],
    ['unconfirmed withholding outside the form', p => { p.sources.unemploymentOriginal.noStateWithholdingConfirmed = false; }, /complete confirmed current source packets/],
    ['different person named as the actual recipient', p => { p.sources.unemploymentOriginal.recipient.ssn = '900-70-0911'; }, /actual original unemployment recipient and reference differ/],
    ['original source reference links to a different form', p => { p.sources.unemploymentOriginal.sourceId = 'PRIVATE-DIFFERENT-FORM'; }, /actual original unemployment recipient and reference differ/],
    ['unsupported tax refund basis', p => { p.form.refundTaxYear = 2025; }, /one confirmed current government unemployment original/],
    ['multiple 1099-G originals', p => { current(p.input.form1099G).push(structuredClone(p.form)); }, /one confirmed current government unemployment original/],
  ])('holds %s', (_description, mutate, match) => {
    const packet = unemploymentFixture();
    mutate(packet);
    rebindOhio2026Ordinary(packet);
    expect(() => run(packet)).toThrow(match);
  });

  it('keeps joint owners and the existing wage-only entry point outside the method', () => {
    const joint = unemploymentFixture('full_year_resident', true);
    expect(() => run(joint)).toThrow(/requires a single primary owner/);
    expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: joint.input, sources: joint.sources })).toThrow(/requires a single primary owner/);
    const { input, sources } = unemploymentFixture('full_year_resident');
    const { methodId: _method, unemploymentOriginal: _original, ...ordinarySources } = sources;
    expect(() => calculateOhio2026OrdinarySource(input, ordinarySources)).toThrow(/retained other originals/);
    expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: input, sources: ordinarySources })).toThrow(/retained other originals/);
    expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: input, sources: { ...sources, methodId: 'unavailable-method' } })).toThrow(/complete confirmed current source packets/);
  });

  it('rejects modified receipt evidence and forged contexts before composing a return', () => {
    const p = unemploymentFixture();
    const context = calculateOhio2026UnemploymentEmployeeSource(p.input, p.sources);
    expect(() => calculateOhio2026ReturnDraft(p.input, p.sources, { ...context })).toThrow(/stale or forged/);
    current(p.schedule.payments[0]).paidOrAccruedOn = '2026-06-29';
    expect(() => calculateOhio2026ReturnDraft(p.input, p.sources, context)).toThrow(/stale or forged/);
  });
});
