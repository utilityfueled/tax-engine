// Spec: spec/state/oh-joint-dependents-official-review.yaml (guided-save-reopen).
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
import { reviewerTp5 } from '../../fixtures/oh-cents-source-rounding';
import { completeDependent, completeW2Entry, startCompleteInterview } from '../../guided-interview/complete-facts';
vi.mock('server-only', () => ({}));
vi.setConfig({ testTimeout: 60_000 });

/** Enter reviewer TP5 (joint, two dependents) through the guided interview data the web app saves. */
function guidedJointHousehold(): GuidedFlowState {
  const actual = reviewerTp5('58214.90', '41377.25', '1050.00', '690.40', '4900.00', '2700.00', '307'), taxpayer = actual.taxpayer;
  const state = startCompleteInterview({ filingStatus: 'mfj', lifeEvents: [], stateCode: 'OH', incomeTypes: ['w2-wages'] });
  const personal = required(state.sectionData['personal-info']);
  const spouse = required(taxpayer.spouse);
  Object.assign(personal, { ...taxpayer.primary, stateResidency: 'full-year',
    addressLine1: taxpayer.address.street, addressLine2: '', city: taxpayer.address.city, state: taxpayer.address.state, zip: taxpayer.address.zip,
    spouse: { ...personal.spouse, firstName: spouse.firstName, lastName: spouse.lastName, ssn: spouse.ssn, dateOfBirth: spouse.dateOfBirth },
    dependentCount: String(taxpayer.dependents.length), dependentCountConfirmedForYear: 2025,
    dependents: taxpayer.dependents.map(dependent => ({ ...completeDependent, firstName: dependent.firstName, lastName: dependent.lastName, ssn: dependent.ssn,
      dateOfBirth: dependent.dateOfBirth, relationship: dependent.relationship, monthsLivedWithYou: '12', qualifiesForCTC: true, qualifiesForODC: false, qualifiesForEIC: false,
      ctcSsnEligible: true })) });
  const entries = actual.w2s.map(w2 => {
    const rows = required(w2.stateLocalSources).stateRows, first = required(rows[0]);
    const entry = { ...structuredClone(completeW2Entry), employerName: w2.employer.name, employerEin: w2.employer.ein, accountHolder: w2.accountHolder,
      sourceTaxYear: '2025', wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages,
      socialSecurityWithheld: w2.socialSecurityWithheld, medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld,
      stateTaxReporting: 'single' as const, state: first.state, stateWages: first.wages, stateWithheld: first.withheld,
      localWages: '0', localTaxWithheld: '0', localityName: '', stateLocalSources: required(w2.stateLocalSources) };
    for (const key of [...W2_SOURCE_BOX12_FIELDS, 'allocatedTips', 'socialSecurityTips', 'box10DependentCareBenefits'] as const) entry[key] = required(w2[key]);
    return entry;
  });
  state.sectionData['income-w2'] = { entries };
  for (const [index, entry] of entries.entries()) entry.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), index, entry.stateLocalSources);
  const original = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  const data = { stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(original, { ...structuredClone(actual.ohioResidency), taxYear: '2025' }),
    ohioPayments: confirmGuidedOhioPaymentFacts(original, { ...structuredClone(actual.ohioPayments), taxYear: '2025',
      specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' } }) };
  state.sectionData['state-return'] = data;
  const header = enteredOhioHeaderDraft();
  const { firstName, lastName, ssn, dateOfBirth } = original.taxpayer.primary;
  Object.assign(header, { owner: { accountHolder: 'primary', originalTaxpayer: { firstName, lastName, ssn, dateOfBirth } },
    residence: { ...header.residence, periods: [{ from: '2025-01-01', through: '2025-12-31', sourceReference: 'PRIVATE-FICTIONAL-OHIO-RESIDENCE-PERIOD' }] } });
  Object.assign(data, { ohioReturnHeaderSources: confirmGuidedOhioReturnHeaderSources(original, header, data.ohioResidency, data.ohioPayments) });
  return state;
}

function reopen(state: GuidedFlowState): GuidedFlowState {
  const values = new Map<string, string>();
  const storage: Storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); },
    removeItem: key => { values.delete(key); }, clear: () => values.clear(), key: index => [...values.keys()][index] ?? null, get length() { return values.size; } };
  expect(saveGuidedFlowState(storage, 'ohio-joint-review', state)).toBe(true);
  return required(loadGuidedFlowState(storage, 'ohio-joint-review'));
}

function pdfWords(bytes: Uint8Array): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'oh-joint-packet-'));
  try {
    const path = join(dir, 'packet.pdf');
    writeFileSync(path, bytes, { mode: 0o600 });
    const text = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c',
      'from pypdf import PdfReader\nimport sys\nprint("\\n".join(p.extract_text() or "" for p in PdfReader(sys.argv[1],strict=True).pages))', path], { encoding: 'utf8' });
    return text.replaceAll(',', '').split(/\s+/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

it('OH joint household with two dependents prints the reviewer TP5 pages after save and reopen', async () => {
  const state = guidedJointHousehold(), saved = structuredClone(state);
  const printed = ['2503', 'FRAN', 'DREW', '99592', '7600', '91992', '2155', '108', '2047', '1740', '307', 'EMERY', 'ROWAN', 'DAUGHTER', 'SON', '58215', '1050', '41377', '690'];
  const first = await buildWorkspaceFilledReturnDownload(stateOriginalsReviewWorkspace(), state);
  for (const name of ['oh-it-1040-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-dependents-review.pdf', 'oh-schedule-of-withholding-review.pdf']) expect(first.includedForms).toContain(name);
  const words = pdfWords(first.contents);
  for (const value of printed) expect(words, value).toContain(value);
  const personal = required(state.sectionData['personal-info']);
  for (const ssn of [personal.ssn, personal.spouse.ssn, ...personal.dependents.map(dependent => dependent.ssn)]) expect(words).not.toContain(ssn);
  const reopened = reopen(state);
  expect(reopened).toEqual(saved);
  const again = await buildWorkspaceFilledReturnDownload(stateOriginalsReviewWorkspace(), reopened);
  expect(again.includedForms).toEqual(first.includedForms);
  expect(pdfWords(again.contents).filter(word => printed.includes(word)).sort()).toEqual(words.filter(word => printed.includes(word)).sort());
});
