// Spec: spec/state/oh-mover-nonresident-official-review.yaml (guided-packet).
import { expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildWorkspaceFilledReturnDownload } from '@/lib/workspace-filled-return';
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { W2_SOURCE_BOX12_FIELDS } from '@/lib/guided-w2-facts';
import { confirmGuidedOhioResidencyFacts } from '@/lib/guided-ohio-residency-facts';
import { confirmGuidedOhioPaymentFacts } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioReturnHeaderSources } from '@/lib/guided-ohio-return-header-sources';
import { loadGuidedFlowState, saveGuidedFlowState, type GuidedFlowState } from '@/lib/guided-interview-flow';
import { TaxYearInputSchema } from '@/models/inputs';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
import { enteredOhioHeaderDraft } from '../../fixtures/oh-return-header-sources';
import { required } from '../../fixtures/guided-oh-resident-credit-complete';
import { moverIntoOhio, moverIntoOhioTwoEmployers, moverOutOfOhio, newYorkNonresident, ohioMoverFixture, residentTwoEmployers, type OhioMoverShape } from '../../fixtures/oh-mover-official-review';
import { completeInterestSource, completeRetirementSource, completeW2Entry, startCompleteInterview } from '../../guided-interview/complete-facts';
vi.mock('server-only', () => ({}));

/** Enter the same fictional originals through the guided interview data the web app saves. */
function guidedMover(shape: OhioMoverShape): GuidedFlowState {
  const actual = ohioMoverFixture(shape), taxpayer = actual.taxpayer;
  const state = startCompleteInterview({ filingStatus: 'single', lifeEvents: [], stateCode: 'OH',
    incomeTypes: ['w2-wages', ...(shape.interest ? ['investments'] : []), ...(shape.pension ? ['retirement'] : [])] });
  const personal = required(state.sectionData['personal-info']);
  Object.assign(personal, { ...taxpayer.primary, stateResidency: { full_year_resident: 'full-year', part_year_resident: 'part-year', nonresident: 'nonresident' }[shape.status],
    addressLine1: taxpayer.address.street, addressLine2: '', city: taxpayer.address.city, state: taxpayer.address.state, zip: taxpayer.address.zip });
  const entries = actual.w2s.map(w2 => {
    const rows = required(w2.stateLocalSources).stateRows, first = required(rows[0]);
    const entry = { ...structuredClone(completeW2Entry), employerName: w2.employer.name, employerEin: w2.employer.ein, accountHolder: 'primary' as const,
      sourceTaxYear: '2025', wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages,
      socialSecurityWithheld: w2.socialSecurityWithheld, medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld,
      stateTaxReporting: rows.length === 1 ? 'single' as const : 'multiple' as const, state: first.state, stateWages: first.wages, stateWithheld: first.withheld,
      localWages: '0', localTaxWithheld: '0', localityName: '', stateLocalSources: required(w2.stateLocalSources) };
    for (const key of [...W2_SOURCE_BOX12_FIELDS, 'allocatedTips', 'socialSecurityTips', 'box10DependentCareBenefits'] as const) entry[key] = required(w2[key]);
    return entry;
  });
  state.sectionData['income-w2'] = { entries };
  // Spec: spec/state/oh-ordinary-interest-retirement-official-review.yaml (guided-packet).
  const interest = actual.form1099Int[0], pension = actual.form1099R?.[0];
  if (interest) state.sectionData['income-investments'] = { dividendEntries: [], brokerageEntries: [], interestEntries: [{ ...completeInterestSource,
    payer: interest.payer, payerTin: required(interest.payerTin), accountReference: required(interest.accountReference), interestIncome: interest.interestIncome }] };
  if (pension) state.sectionData['income-retirement'] = { entries: [{ ...completeRetirementSource, payer: pension.payer, payerTin: required(pension.payerTin),
    accountReference: 'PRIVATE-FICTIONAL-PENSION-ACCOUNT', grossDistribution: pension.grossDistribution, taxableAmount: required(pension.taxableAmount),
    federalWithheld: required(pension.federalWithheld), stateTaxReporting: 'single' as const, state: 'OH', stateWithheld: required(pension.stateWithheld),
    stateDistribution: required(pension.stateDistribution) }] };
  // The actual Ohio 1099-R withholding is not deducted on any federal schedule.
  if (pension) Object.assign(required(state.sectionData.deductions), { nonW2IncomeTaxesDeductedElsewhere: '0' });
  for (const [index, entry] of entries.entries()) entry.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), index, entry.stateLocalSources);
  const original = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  const data = { stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(original, { ...structuredClone(actual.ohioResidency), taxYear: '2025' }),
    ohioPayments: confirmGuidedOhioPaymentFacts(original, { ...structuredClone(actual.ohioPayments), taxYear: '2025',
      specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' } }) };
  state.sectionData['state-return'] = data;
  const ohio = shape.periods.find(period => period.domicileState === 'OH');
  if (ohio) {
    const header = enteredOhioHeaderDraft();
    const { firstName, lastName, ssn, dateOfBirth } = taxpayer.primary;
    Object.assign(header, { owner: { accountHolder: 'primary', originalTaxpayer: { firstName, lastName, ssn, dateOfBirth } },
      residence: { ...header.residence, periods: [{ from: ohio.from, through: ohio.to, sourceReference: 'PRIVATE-FICTIONAL-OHIO-RESIDENCE-PERIOD' }] } });
    Object.assign(data, { ohioReturnHeaderSources: confirmGuidedOhioReturnHeaderSources(original, header, data.ohioResidency, data.ohioPayments) });
  }
  return state;
}

function reopen(state: GuidedFlowState): GuidedFlowState {
  const values = new Map<string, string>();
  const storage: Storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); },
    removeItem: key => { values.delete(key); }, clear: () => values.clear(), key: index => [...values.keys()][index] ?? null, get length() { return values.size; } };
  expect(saveGuidedFlowState(storage, 'ohio-mover-review', state)).toBe(true);
  return required(loadGuidedFlowState(storage, 'ohio-mover-review'));
}

function pdfWords(bytes: Uint8Array): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'oh-mover-packet-'));
  try {
    const path = join(dir, 'packet.pdf');
    writeFileSync(path, bytes, { mode: 0o600 });
    const text = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c',
      'from pypdf import PdfReader\nimport sys\nprint("\\n".join(p.extract_text() or "" for p in PdfReader(sys.argv[1],strict=True).pages))', path], { encoding: 'utf8' });
    return text.replaceAll(',', '').split(/\s+/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const official = ['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf'];
const residentForms = ['oh-it-1040-review.pdf', 'oh-schedule-of-withholding-review.pdf'];
it.each([
  ['mover into Ohio', moverIntoOhio, official, ['2503', 'FRAN', 'VA', '36600', '.4000', '1244', '498', '746', '800', '54']],
  ['mover out of Ohio', moverOutOfOhio, official, ['2503', 'FRAN', 'NC', '37290', '.4000', '1276', '510', '766', '700', '66']],
  ['New York nonresident', newYorkNonresident, official, ['9999', 'NY', '14040', '.8000', '1497', '1198', '299', '350', '51']],
  // Spec: spec/state/oh-ordinary-multiple-w2-official-review.yaml (guided-packet).
  ['two-employer resident', residentTwoEmployers, residentForms, ['2503', 'FRAN', '50200', '48050', '947', '1000', '53', '35000', '600', '15200', '400']],
  ['two-employer mover', moverIntoOhioTwoEmployers, official, ['2503', 'FRAN', 'VA', '36600', '.4000', '1244', '498', '746', '800', '54']],
  // Spec: spec/state/oh-ordinary-interest-retirement-official-review.yaml (guided-packet).
  ['interest mover', { ...moverIntoOhio, interest: { amount: '400', residentAmount: '200' } }, official, ['VA', '61400', '1255', '.4006', '503', '752', '48']],
  ['retiree', { ...residentTwoEmployers, wages: '35000', residentWages: '35000', statements: residentTwoEmployers.statements?.slice(0, 1),
    dateOfBirth: '1958-03-01', pension: { gross: '12000', federalWithheld: '1000', ohioWithheld: '300' } },
  [...residentForms, 'oh-schedule-credits-review.pdf'], ['47000', '859', '200', '50', '250', '609', '900', '291', '12000', '300']],
  // Spec: spec/state/oh-pension-nonresident-official-review.yaml (mover-pension, nonresident-pension).
  ['pension mover', { ...moverIntoOhio, dateOfBirth: '1958-03-01', pension: { gross: '12000', federalWithheld: '1000', ohioWithheld: '0', residentAmount: '6000' } },
    official, ['VA', '73000', '70850', '1574', '6000', '.4164', '551', '801', '773', '800', '27']],
  ['pension nonresident', { ...newYorkNonresident, dateOfBirth: '1958-03-01', pension: { gross: '12000', federalWithheld: '1000', ohioWithheld: '0', residentAmount: '0' } },
    official, ['NY', '82200', '80300', '1834', '.8291', '1313', '1563', '271', '350', '79']],
] as const)('exports the guided %s review packet after save and reopen', async (_label, shape, forms, printed) => {
  const state = guidedMover(shape);
  const first = await buildWorkspaceFilledReturnDownload(stateOriginalsReviewWorkspace(), state);
  for (const name of forms) expect(first.includedForms).toContain(name);
  expect(first.includedForms).not.toContain('oh-sd-100-review.pdf');
  const words = pdfWords(first.contents);
  for (const value of printed) expect(words, value).toContain(value);
  expect(words).not.toContain(required(state.sectionData['personal-info']).ssn);
  const reopened = await buildWorkspaceFilledReturnDownload(stateOriginalsReviewWorkspace(), reopen(state));
  expect(reopened.includedForms).toEqual(first.includedForms);
  expect(pdfWords(reopened.contents).filter(word => printed.includes(word as never)).sort()).toEqual(words.filter(word => printed.includes(word as never)).sort());
}, 30_000);
