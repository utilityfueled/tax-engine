/** Spec: state/pa-local-eit-final-return.yaml#workspace-export. Adversarial F1: the web export prepares the local review from
 * the actual originals, so a saved local return prints beside the federal and PA-40 review pages instead of failing the packet.
 * Fictional Cheltenham (460301, 1.5%) resident, Abington work site: Box 16 30,000 x 1.5% = 450; Box 19 475; refund 25.
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { confirmGuidedPALocalEITSources, emptyGuidedPALocalEITDraft, guidedPALocalEITRowsFromW2s } from '@/lib/guided-pa-local-eit-sources';
import { buildWorkspaceFilledReturnDownload } from '@/lib/workspace-filled-return';
import * as rendering from '@/pdf/fill-return';
import { guidedPAW2Complete } from '../../fixtures/guided-pa-w2-complete';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
vi.mock('server-only', () => ({}));

function cheltenhamWorkspace() {
  const f = guidedPAW2Complete('PA', { locality: 'ABINGTON TWP', wages: '30000', withheld: '475.00' });
  const draft = emptyGuidedPALocalEITDraft(2025);
  Object.assign(draft, { sourceReference: 'Fictional complete local records', overpaymentDisposition: 'refund', timing: { kind: 'expected', date: '2026-04-15' } });
  draft.residence = { sourceReference: 'Fictional residence calendar', periods: [{ from: '2025-01-01', through: '2025-12-31', psdCode: '460301', municipalityName: 'CHELTENHAM TWP', addressSourceReference: 'Fictional lease' }] };
  draft.income = { sourceReference: 'Fictional income scope', ordinaryW2CompensationOnlyConfirmed: true, noUnreimbursedEmployeeExpensesConfirmed: true,
    noOtherEarnedIncomeConfirmed: true, noNetProfitsOrLossesConfirmed: true, noOutOfStateOrAct172CreditConfirmed: true };
  draft.w2LocalRows = guidedPALocalEITRowsFromW2s(f.input).map(row => ({ ...row, classification: 'act32_eit', workPsdCode: '460101', sourceReference: 'Fictional work-site letter' }));
  draft.payments = { sourceReference: 'Fictional collector account', allPaymentsIncludedConfirmed: true, estimatedPayments: [], priorYearCredits: [] };
  const data = f.state.sectionData['state-return'];
  if (!data) throw new Error('Fictional state section required');
  data.paLocalEITSources = confirmGuidedPALocalEITSources(f.input, draft);
  return f;
}

it('PA local workspace export prints the local review beside the federal and PA-40 pages', async () => {
  const f = cheltenhamWorkspace(), renderer = vi.spyOn(rendering, 'fillReturn');
  try {
    const download = await buildWorkspaceFilledReturnDownload(stateOriginalsReviewWorkspace(), f.state);
    expect(Reflect.get(renderer.mock.calls[0]?.[2] ?? {}, 'paLocalEITReview')).toBeTruthy();
    expect(download.includedForms).toContain('pa-40-filled.pdf');
    expect(download.includedForms).toContain('pa-local-eit-final-return-review.pdf');
    const directory = await mkdtemp(join(tmpdir(), 'pa-local-workspace-'));
    try {
      const file = join(directory, 'packet.pdf');
      await writeFile(file, download.contents);
      const text = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', 'import sys\nfrom pypdf import PdfReader\nprint("\\n".join(p.extract_text() or "" for p in PdfReader(sys.argv[1]).pages))', file], { encoding: 'utf8' });
      expect(text).toContain('Resident PSD code: 460301');
      expect(text).toContain('14. Refund\n25');
      const ssn = f.state.sectionData['personal-info']?.ssn ?? 'missing';
      expect(text).not.toContain(ssn);
      expect(text).not.toContain(ssn.replace(/\D/gu, ''));
    } finally { await rm(directory, { recursive: true, force: true }); }
  } finally { renderer.mockRestore(); }
}, 120_000);
