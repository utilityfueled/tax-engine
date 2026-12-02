/** Spec: state/pa-local-eit-final-return.yaml#ordinary-integration. The PA-40 and the Act 32 return share the same W-2 originals. */
import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculatePALocalEITFinalReturns } from '@/engine/state/pa-local-eit-final-return.js';
import { calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import type { PALocalEITSources } from '@/models/pa-local-eit-sources.js';
import { fillPALocalEITFinalReturnReview, preparePALocalEITFinalReturnReview } from '@/pdf/fill-pa-local-eit-final-return.js';
import { fillReturn } from '@/pdf/fill-return.js';
import { preparePAOrdinaryReturnReview } from '@/pdf/pa-ordinary-return-review-context.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { paOrdinaryLocalW2Fixture, refreshPAOrdinaryLocalW2 } from '../fixtures/pa-ordinary-local-w2.js';

function cheltenhamOrdinary() {
  const f = paOrdinaryLocalW2Fixture('resident'), w = f.input.w2s[0], row = f.rows.localRows[0];
  if (!w || !row || !f.rows.originalW2) throw new Error('Fictional ordinary local W-2 missing');
  // Act 32 employers print the work-location PSD code in Box 20.
  w.localityName = '460301'; row.localityName = '460301'; f.rows.originalW2.localityName = '460301';
  f.sources.local.jurisdictions = [{ name: '460301', sourceReference: 'Private actual Cheltenham residence and work obligation', returnRequired: true }];
  refreshPAOrdinaryLocalW2(f);
  const p = f.input.taxpayer.primary;
  const local: PALocalEITSources = {
    taxYear: 2025, sourceReference: 'Private complete local records', sourceFactsConfirmed: true,
    owner: { accountHolder: 'primary', originalTaxpayer: { firstName: p.firstName, lastName: p.lastName, ssn: p.ssn } },
    residence: { sourceReference: 'Private residence calendar', periods: [{ from: '2025-01-01', through: '2025-12-31', psdCode: '460301', municipalityName: 'CHELTENHAM TWP', addressSourceReference: 'Private Cheltenham lease', registerLookupConfirmed: true }] },
    income: { sourceReference: 'Private income scope', ordinaryW2CompensationOnlyConfirmed: true, noUnreimbursedEmployeeExpensesConfirmed: true, noOtherEarnedIncomeConfirmed: true, noNetProfitsOrLossesConfirmed: true, noOutOfStateOrAct172CreditConfirmed: true },
    w2LocalRows: [{ w2Index: 0, printedRow: 1, sourceReference: 'Private Box 20 classification', classification: 'act32_eit', workPsdCode: '460301' }],
    payments: { sourceReference: 'Private collector account', allPaymentsIncludedConfirmed: true, estimatedPayments: [], priorYearCredits: [] },
    overpaymentDisposition: 'refund', timing: { kind: 'expected', date: '2026-04-15', returnKind: 'original' },
  };
  Object.assign(f.input, { paOrdinaryReturnFacts: f.facts, paOrdinaryReturnCompletionSources: f.sources, paLocalEITSources: local });
  return f;
}

it('PA ordinary return and the Act 32 return reconcile the same W-2 and both print', async () => {
  const f = cheltenhamOrdinary();
  const ordinary = calculatePAOrdinaryReturn(f.input, f.facts, f.sources);
  // Hand-derived: Box 16 50000 x 1.5% = 750; Box 19 500.25 rounds to 500; balance due 250.
  expect(ordinary.pa40.compensation.toFixed(0)).toBe('50000');
  expect(ordinary.localBoundary.reportedW2LocalRows?.[0]?.withheld.toFixed(2)).toBe('500.25');
  const local = calculatePALocalEITFinalReturns(f.input, f.input.paLocalEITSources).returns[0];
  expect([local?.line1, local?.line9, local?.line10, local?.line16, local?.line19].map(v => v?.toFixed(0))).toEqual(['50000', '750', '500', '250', '250']);
  expect(ordinary.pa40.stateWithholding.toFixed(0)).toBe('1539');

  const result = { ...calculateFederalTax(f.input), stateReturns: { pennsylvania: ordinary } };
  const token = preparePAOrdinaryReturnReview(f.input), localReview = preparePALocalEITFinalReturnReview(f.input), directory = await mkdtemp(join(tmpdir(), 'pa-local-ordinary-'));
  try {
    const packet = await fillReturn(redactReviewIdentifiers(f.input), result, { blankFormsDir: join(process.cwd(), 'forms/blank/2025'), outputDir: directory, paOrdinaryReview: token, paLocalEITReview: localReview });
    const path = packet.filledForms.find(name => basename(name) === 'pa-local-eit-final-return-review.pdf');
    expect(path).toBeDefined();
    const text = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', 'import sys\nfrom pypdf import PdfReader\nprint("".join(p.extract_text() for p in PdfReader(sys.argv[1]).pages))', path ?? ''], { encoding: 'utf8' });
    expect(text).toContain('Resident PSD code: 460301');
    expect(text).toContain('19. Total amount due\n250');
    expect(text).not.toContain(f.input.taxpayer.primary.ssn);
    // Without the prepared actual originals, the redacted packet cannot establish ownership and rejects.
    await expect(fillReturn(redactReviewIdentifiers(f.input), result, { blankFormsDir: join(process.cwd(), 'forms/blank/2025'), outputDir: join(directory, 'unprepared'), paOrdinaryReview: token })).rejects.toThrow(/owner identity/);
    const changed = redactReviewIdentifiers(f.input);
    if (changed.paLocalEITSources) changed.paLocalEITSources.overpaymentDisposition = 'credit_next_year';
    await expect(fillPALocalEITFinalReturnReview(changed, join(directory, 'changed'), localReview)).rejects.toThrow(/differs from the prepared actual originals/);
    await expect(fillPALocalEITFinalReturnReview(redactReviewIdentifiers(f.input), join(directory, 'forged'), Object.freeze({}) as typeof localReview)).rejects.toThrow(/context is invalid/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
