// Spec: spec/state/oh-retiree-social-security-official-review.yaml (guided-save-reopen).
import { expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildWorkspaceFilledReturnDownload } from '@/lib/workspace-filled-return';
import { buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { confirmGuidedOhioResidencyFacts } from '@/lib/guided-ohio-residency-facts';
import { confirmGuidedOhioPaymentFacts } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioReturnHeaderSources } from '@/lib/guided-ohio-return-header-sources';
import { loadGuidedFlowState, saveGuidedFlowState, type GuidedFlowState } from '@/lib/guided-interview-flow';
import { TaxYearInputSchema } from '@/models/inputs';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
import { enteredOhioHeaderDraft } from '../../fixtures/oh-return-header-sources';
import { required } from '../../fixtures/guided-oh-resident-credit-complete';
import { retireeWithSocialSecurity } from '../../fixtures/oh-retiree-official-review';
import { completeRetirementSource, completeSocialSecuritySource, completeSocialSecurityTreatment, startCompleteInterview } from '../../guided-interview/complete-facts';
vi.mock('server-only', () => ({}));
vi.setConfig({ testTimeout: 60_000 });

/** Enter reviewer TP7 (pension and Social Security, no W-2) through the guided interview data the web app saves. */
function guidedRetiree(): GuidedFlowState {
  const actual = retireeWithSocialSecurity(), taxpayer = actual.taxpayer;
  const state = startCompleteInterview({ filingStatus: 'single', lifeEvents: [], stateCode: 'OH', incomeTypes: ['retirement', 'social-security'] });
  const personal = required(state.sectionData['personal-info']);
  Object.assign(personal, { ...taxpayer.primary, stateResidency: 'full-year',
    addressLine1: taxpayer.address.street, addressLine2: '', city: taxpayer.address.city, state: taxpayer.address.state, zip: taxpayer.address.zip });
  state.sectionData['income-w2'] = { entries: [] };
  const pension = required(actual.form1099R?.[0]);
  state.sectionData['income-retirement'] = { entries: [{ ...completeRetirementSource, payer: pension.payer, payerTin: required(pension.payerTin),
    accountReference: 'PRIVATE-FICTIONAL-PENSION-ACCOUNT', grossDistribution: pension.grossDistribution, taxableAmount: required(pension.taxableAmount),
    federalWithheld: required(pension.federalWithheld), stateTaxReporting: 'single' as const, state: 'OH', stateWithheld: required(pension.stateWithheld),
    stateDistribution: required(pension.stateDistribution) }] };
  // The actual Ohio 1099-R withholding is not deducted on any federal schedule.
  Object.assign(required(state.sectionData.deductions), { nonW2IncomeTaxesDeductedElsewhere: '0' });
  const benefits = required(actual.formSSA1099?.[0]);
  state.sectionData['income-social-security'] = { entries: [{ ...completeSocialSecuritySource, accountReference: 'PRIVATE-FICTIONAL-SSA-STATEMENT',
    recipient: `${taxpayer.primary.firstName} ${taxpayer.primary.lastName}`, beneficiaryTaxIdLast4: taxpayer.primary.ssn.replace(/\D/gu, '').slice(-4),
    benefitsPaid: benefits.netBenefits, netBenefits: benefits.netBenefits }], netBenefits: benefits.netBenefits, federalWithheld: '0', ...completeSocialSecurityTreatment };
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
  expect(saveGuidedFlowState(storage, 'ohio-retiree-review', state)).toBe(true);
  return required(loadGuidedFlowState(storage, 'ohio-retiree-review'));
}

function pdfWords(bytes: Uint8Array): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'oh-retiree-packet-'));
  try {
    const path = join(dir, 'packet.pdf');
    writeFileSync(path, bytes, { mode: 0o600 });
    const text = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c',
      'from pypdf import PdfReader\nimport sys\nprint("\\n".join(p.extract_text() or "" for p in PdfReader(sys.argv[1],strict=True).pages))', path], { encoding: 'utf8' });
    return text.replaceAll(',', '').split(/\s+/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

it('OH retiree with Social Security prints the reviewer TP7 pages after save and reopen', async () => {
  const state = guidedRetiree();
  const printed = ['2503', 'FRAN', '76618', '24480', '52138', '2150', '49988', '1000', '200', '50', '250', '750', '540', '210', '4800'];
  const first = await buildWorkspaceFilledReturnDownload(stateOriginalsReviewWorkspace(), state);
  for (const name of ['oh-it-1040-review.pdf', 'oh-schedule-adjustments-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']) expect(first.includedForms).toContain(name);
  const words = pdfWords(first.contents);
  for (const value of printed) expect(words, value).toContain(value);
  expect(words).not.toContain(required(state.sectionData['personal-info']).ssn);
  const reopened = reopen(state);
  // Loading normalizes the saved shape (absent keys, the IRA confirmation default); the entered originals survive unchanged.
  expect(reopened.sectionData['income-social-security']).toEqual(state.sectionData['income-social-security']);
  expect(reopened.sectionData['income-retirement']?.entries.map(entry => [entry.grossDistribution, entry.taxableAmount, entry.federalWithheld, entry.stateWithheld]))
    .toEqual([['52137.84', '52137.84', '4800.00', '540.00']]);
  expect(reopened.sectionData['state-return']).toEqual(state.sectionData['state-return']);
  const again = await buildWorkspaceFilledReturnDownload(stateOriginalsReviewWorkspace(), reopened);
  expect(again.includedForms).toEqual(first.includedForms);
  expect(pdfWords(again.contents).filter(word => printed.includes(word)).sort()).toEqual(words.filter(word => printed.includes(word)).sort());
});
