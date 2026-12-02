/** Spec: state/pa-local-eit-final-return.yaml#guided-interview. Native drafts are private source records, never scalar overrides. */
import Decimal from 'decimal.js';
import { calculatePALocalEITFinalReturns, type PALocalEITFinalReturnsResult } from '@/engine/state/pa-local-eit-final-return';
import { listPALocalEITRegister, lookupPALocalEITRegister, paLocalEITCollectorToContact, PHILADELPHIA_PSD_CODE } from '@/engine/state/pa-local-eit-register';
import type { TaxYearInput } from '@/models/inputs';
import { PALocalEITSourcesSchema, type PALocalEITSources } from '@/models/pa-local-eit-sources';

type Confirmation = boolean | null;
type Classification = PALocalEITSources['w2LocalRows'][number]['classification'];

export interface GuidedPALocalEITPeriodDraft { from: string; through: string; psdCode: string; municipalityName: string; addressSourceReference: string }
/** Boxes 18-20 as read from the W-2 in this section: '' is unknown and never zero. */
export interface GuidedPALocalEITW2RowDraft {
  w2Index: number | null; printedRow: number | null; sourceReference: string;
  box18: string; box19: string; box20: string; classification: '' | Classification; workPsdCode: string;
}
export interface GuidedPALocalEITDraft {
  taxYear: string; sourceReference: string; sourceFactsConfirmed: Confirmation;
  residence: { sourceReference: string; periods: GuidedPALocalEITPeriodDraft[] };
  income: { sourceReference: string; ordinaryW2CompensationOnlyConfirmed: Confirmation; noUnreimbursedEmployeeExpensesConfirmed: Confirmation;
    noOtherEarnedIncomeConfirmed: Confirmation; noNetProfitsOrLossesConfirmed: Confirmation; noOutOfStateOrAct172CreditConfirmed: Confirmation };
  w2LocalRows: GuidedPALocalEITW2RowDraft[];
  /** Spec #guided-payments. `status` '' is unknown (never none); 'none' requires empty lists; 'some' requires at least one row.
   * Amounts '' are unknown and never zero. Drafts saved before the question have no `status`. */
  payments: { sourceReference: string; allPaymentsIncludedConfirmed: Confirmation; status?: '' | 'none' | 'some';
    estimatedPayments: GuidedPALocalEITEstimatedPaymentDraft[];
    priorYearCredits: GuidedPALocalEITPriorCreditDraft[] };
  overpaymentDisposition: '' | 'refund' | 'credit_next_year';
  timing: { kind: '' | 'expected' | 'filed'; date: string };
  /** Captured only by the explicit confirmation: the owner and the printed W-2 local rows it was checked against. */
  confirmedOriginals?: { owner: { firstName: string; lastName: string; ssn: string }; w2LocalRows: GuidedPALocalEITW2Original[] };
}
export interface GuidedPALocalEITEstimatedPaymentDraft { psdCode: string; date: string; amount: string; confirmationNumber: string }
export interface GuidedPALocalEITPriorCreditDraft { psdCode: string; amount: string; sourceReference: string }
export const emptyGuidedPALocalEITEstimatedPayment = (): GuidedPALocalEITEstimatedPaymentDraft => ({ psdCode: '', date: '', amount: '', confirmationNumber: '' });
export const emptyGuidedPALocalEITPriorCredit = (): GuidedPALocalEITPriorCreditDraft => ({ psdCode: '', amount: '', sourceReference: '' });
export interface GuidedPALocalEITW2Original { w2Index: number; printedRow: number; employer: string; box18: string; box19: string; box20: string }

function fail(message: string): never { throw new Error(`Pennsylvania local earned income tax: ${message}`); }

export function emptyGuidedPALocalEITPeriod(): GuidedPALocalEITPeriodDraft { return { from: '', through: '', psdCode: '', municipalityName: '', addressSourceReference: '' }; }
export function emptyGuidedPALocalEITDraft(taxYear: number | null | undefined): GuidedPALocalEITDraft {
  return { taxYear: taxYear ? String(taxYear) : '', sourceReference: '', sourceFactsConfirmed: null,
    residence: { sourceReference: '', periods: [] },
    income: { sourceReference: '', ordinaryW2CompensationOnlyConfirmed: null, noUnreimbursedEmployeeExpensesConfirmed: null,
      noOtherEarnedIncomeConfirmed: null, noNetProfitsOrLossesConfirmed: null, noOutOfStateOrAct172CreditConfirmed: null },
    w2LocalRows: [], payments: { sourceReference: '', allPaymentsIncludedConfirmed: null, status: '', estimatedPayments: [], priorYearCredits: [] },
    overpaymentDisposition: '', timing: { kind: '', date: '' } };
}

/** Register choices only: the municipality name always comes from the chosen PSD row. */
export function guidedPALocalEITMunicipalities(taxYear: number) {
  return listPALocalEITRegister(taxYear).filter(row => row.psdCode !== PHILADELPHIA_PSD_CODE)
    .map(row => ({ psdCode: row.psdCode, municipality: row.municipality, county: row.county, schoolDistrict: row.schoolDistrict, collector: row.collector }));
}

/** The printed local rows on the current W-2 originals (W-2 section). A W-2 without its state/local original is unknown. */
export function guidedPALocalEITW2Originals(input: TaxYearInput): GuidedPALocalEITW2Original[] {
  return input.w2s.flatMap((w2, w2Index) => {
    const packet = w2.stateLocalSources;
    if (!packet) fail(`W-2 ${w2Index + 1} (${w2.employer.name}) has no confirmed Boxes 15-20 original; complete it in Wages so its local rows are known, including none`);
    return packet.localRows.map(row => {
      if (row.printedRow === null) fail(`W-2 ${w2Index + 1} (${w2.employer.name}) has a local row without its printed position`);
      return { w2Index, printedRow: row.printedRow, employer: w2.employer.name, box18: row.wages, box19: row.withheld, box20: row.localityName };
    });
  });
}

/** Prefill helper: copies the printed rows, leaving any unknown box blank. Classification is never prefilled. */
export function guidedPALocalEITRowsFromW2s(input: TaxYearInput): GuidedPALocalEITW2RowDraft[] {
  return guidedPALocalEITW2Originals(input).map(row => ({ w2Index: row.w2Index, printedRow: row.printedRow, sourceReference: '',
    box18: row.box18, box19: row.box19, box20: row.box20, classification: '', workPsdCode: '' }));
}

const box = (value: string) => value.trim().replaceAll(',', '');
function sameAmount(entered: string, printed: string): boolean {
  const a = box(entered), b = box(printed);
  return /^\d+(?:\.\d{1,2})?$/u.test(a) && /^\d+(?:\.\d{1,2})?$/u.test(b) && new Decimal(a).eq(b);
}

/** Pure read of the draft against the current originals; nothing is refreshed here. */
export function buildGuidedPALocalEITSources(input: TaxYearInput, draft: GuidedPALocalEITDraft | undefined): PALocalEITSources {
  if (!draft) fail('the local earned income tax records are required');
  const year = Number(draft.taxYear);
  if (year !== input.taxpayer.taxYear) fail('the local records are for another tax year');
  if (year !== 2025 && year !== 2026) fail('only 2025 and provisional 2026 local returns are available');

  // Residence: register rows only. Anything else is held with the collector to contact.
  const periods = draft.residence.periods.map((period, index) => {
    const psd = period.psdCode.trim();
    if (!/^\d{6}$/u.test(psd)) fail(`residence ${index + 1} needs its six-digit PSD code from the register`);
    if (psd === PHILADELPHIA_PSD_CODE) fail(`residence ${index + 1} is Philadelphia, which is outside Act 32; contact ${paLocalEITCollectorToContact(year, psd)}`);
    const row = lookupPALocalEITRegister(year, psd);
    if (!row) fail(`PSD ${psd} is not in the qualified ${year} register this product supports; contact ${paLocalEITCollectorToContact(year, psd)} to file this municipality's return`);
    if (period.municipalityName.trim().toUpperCase() !== row.municipality) fail(`residence ${index + 1} names a municipality other than the register row for PSD ${psd} (${row.municipality})`);
    if (!period.from || !period.through) fail(`residence ${index + 1} needs its actual move-in and move-out dates`);
    return { from: period.from, through: period.through, psdCode: psd, municipalityName: row.municipality,
      addressSourceReference: period.addressSourceReference, registerLookupConfirmed: true as const };
  });

  // Boxes 18-20: each printed row is transcribed here; unknown is never zero and must match the W-2 original.
  const printed = guidedPALocalEITW2Originals(input);
  const key = (w2Index: number | null, printedRow: number | null) => `${w2Index}:${printedRow}`;
  const entered = new Map(draft.w2LocalRows.map(row => [key(row.w2Index, row.printedRow), row]));
  if (entered.size !== draft.w2LocalRows.length) fail('a W-2 local row is entered twice');
  for (const row of draft.w2LocalRows) {
    if (!printed.some(p => p.w2Index === row.w2Index && p.printedRow === row.printedRow)) fail(`W-2 ${row.w2Index === null ? '?' : row.w2Index + 1} local row ${row.printedRow ?? '?'} is not printed on the current W-2 originals`);
  }
  const w2LocalRows = printed.map(p => {
    const label = `W-2 ${p.w2Index + 1} (${p.employer}) local row ${p.printedRow}`;
    const row = entered.get(key(p.w2Index, p.printedRow));
    if (!row) fail(`${label} needs Boxes 18-20 and a classification`);
    for (const [name, value, original] of [['Box 18', row.box18, p.box18], ['Box 19', row.box19, p.box19]] as const) {
      if (box(original) === '') fail(`${label} ${name} is unknown on the W-2 entered in Wages; enter it there, using 0 only when the W-2 prints 0`);
      if (box(value) === '') fail(`${label} ${name} is unknown; enter 0 only when the W-2 prints 0`);
      if (!sameAmount(value, original)) fail(`${label} ${name} differs from the W-2 entered in Wages`);
    }
    if (row.box20.trim() === '') fail(`${label} Box 20 is unknown; enter the locality exactly as printed`);
    if (row.box20.trim().toUpperCase() !== p.box20.trim().toUpperCase()) fail(`${label} Box 20 differs from the W-2 entered in Wages`);
    if (!row.classification) fail(`${label} needs a classification (Act 32 earned income tax, Philadelphia wage tax or Local Services Tax)`);
    if (!row.sourceReference.trim()) fail(`${label} needs the source of its classification`);
    let workPsdCode: string | undefined;
    if (row.classification === 'act32_eit') {
      const work = row.workPsdCode.trim();
      if (!lookupPALocalEITRegister(year, work) || work === PHILADELPHIA_PSD_CODE) fail(`${label} work location PSD ${work || '(blank)'} is not in the qualified ${year} register; contact ${paLocalEITCollectorToContact(year, work)}`);
      workPsdCode = work;
    } else if (row.workPsdCode.trim()) fail(`${label} names a work PSD, which applies only to Act 32 rows`);
    return { w2Index: p.w2Index, printedRow: p.printedRow, sourceReference: row.sourceReference, classification: row.classification, ...(workPsdCode ? { workPsdCode } : {}) };
  });

  const payments = guidedPayments(draft, periods.map(p => p.psdCode));

  const confirmed = draft.confirmedOriginals;
  if (draft.sourceFactsConfirmed !== true || !confirmed) fail('confirm the local records after the last edit');
  const person = input.taxpayer.primary;
  if (JSON.stringify(confirmed.owner) !== JSON.stringify({ firstName: person.firstName, lastName: person.lastName, ssn: person.ssn })
      || JSON.stringify(confirmed.w2LocalRows) !== JSON.stringify(printed)) fail('the W-2s or taxpayer changed after the local records were confirmed; review and confirm them again');

  const raw = {
    taxYear: year, sourceReference: draft.sourceReference, sourceFactsConfirmed: true,
    owner: { accountHolder: 'primary', originalTaxpayer: confirmed.owner },
    residence: { sourceReference: draft.residence.sourceReference, periods },
    income: draft.income, w2LocalRows, payments,
    overpaymentDisposition: draft.overpaymentDisposition || undefined,
    timing: { kind: draft.timing.kind || undefined, date: draft.timing.date, returnKind: 'original' },
  };
  const parsed = PALocalEITSourcesSchema.safeParse(raw);
  if (!parsed.success) fail(`complete and confirm every local fact (${parsed.error.issues.map(issue => issue.path.join('.')).join('; ')})`);
  return parsed.data;
}

/** Spec #guided-payments. Quarterly estimates and prior-year credit as actual payments to a residence municipality. */
function guidedPayments(draft: GuidedPALocalEITDraft, residencePsds: string[]): Record<string, unknown> {
  const p = draft.payments, money = (value: string) => value.trim().replaceAll(',', '');
  // A draft saved before the question confirmed "I made no local estimated payments and have no prior-year local credit".
  const status = p.status ?? (p.allPaymentsIncludedConfirmed === true && !p.estimatedPayments.length && !p.priorYearCredits.length ? 'none' : '');
  if (status === '') fail('answer whether you made local estimated payments or have a prior-year local credit; unknown is not none');
  if (status === 'none' && (p.estimatedPayments.length || p.priorYearCredits.length)) fail('you answered no local payments but listed some; remove them or change the answer');
  if (status === 'some' && !p.estimatedPayments.length && !p.priorYearCredits.length) fail('list each local estimated payment or prior-year credit from the collector account');
  const psd = (value: string, label: string) => {
    const code = value.trim();
    if (!residencePsds.includes(code)) fail(`${label} must name one of your residence municipalities`);
    return code;
  };
  const amount = (value: string, label: string) => {
    const v = money(value);
    if (v === '') fail(`${label} amount is unknown; enter it from the collector account (0 is not assumed)`);
    if (!/^\d+(?:\.\d{1,2})?$/u.test(v) || new Decimal(v).lte(0)) fail(`${label} amount must be a positive dollar amount`);
    return v;
  };
  return { sourceReference: p.sourceReference, allPaymentsIncludedConfirmed: p.allPaymentsIncludedConfirmed,
    estimatedPayments: p.estimatedPayments.map((row, index) => {
      const label = `Estimated payment ${index + 1}`;
      if (!row.date) fail(`${label} needs its payment date`);
      if (!row.confirmationNumber.trim()) fail(`${label} needs its confirmation or check number`);
      return { psdCode: psd(row.psdCode, label), date: row.date, amount: amount(row.amount, label), confirmationNumber: row.confirmationNumber.trim() };
    }),
    priorYearCredits: p.priorYearCredits.map((row, index) => {
      const label = `Prior-year credit ${index + 1}`;
      if (!row.sourceReference.trim()) fail(`${label} needs the prior return or collector notice it comes from`);
      return { psdCode: psd(row.psdCode, label), amount: amount(row.amount, label), sourceReference: row.sourceReference.trim() };
    }) };
}

/** Builds and calculates; throws the hold message. */
export function calculateGuidedPALocalEIT(input: TaxYearInput, draft: GuidedPALocalEITDraft | undefined): PALocalEITFinalReturnsResult {
  const sources = buildGuidedPALocalEITSources(input, draft);
  return calculatePALocalEITFinalReturns({ ...input, paLocalEITSources: sources }, sources);
}

/** Explicit user action is the only authority to capture the current owner and printed W-2 local rows. */
export function confirmGuidedPALocalEITSources(input: TaxYearInput, draft: GuidedPALocalEITDraft): GuidedPALocalEITDraft {
  const person = input.taxpayer.primary;
  const candidate: GuidedPALocalEITDraft = { ...structuredClone(draft), sourceFactsConfirmed: true,
    confirmedOriginals: { owner: { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn }, w2LocalRows: guidedPALocalEITW2Originals(input) } };
  calculateGuidedPALocalEIT(input, candidate);
  return candidate;
}

/** Any edit drops the confirmation. */
export function updateGuidedPALocalEITDraft(draft: GuidedPALocalEITDraft, patch: Partial<GuidedPALocalEITDraft>): GuidedPALocalEITDraft {
  return { ...draft, ...patch, sourceFactsConfirmed: null };
}
