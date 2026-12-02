/** Spec: spec/state/oh-mover-reciprocity.yaml. Amounts derived from the 2025 booklet before the product run. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { ohioMoverWithHeader } from '../fixtures/oh-mover-official-review.js';
import { ohioToPennsylvaniaMover2025Shapes } from '../fixtures/pa-oh-reciprocal-pairs.js';

vi.setConfig({ testTimeout: 60_000 });
const python = process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3';
const words = (path: string) => execFileSync(python, ['-c', `from pypdf import PdfReader
import sys
reader=PdfReader(sys.argv[1],strict=True)
assert not reader.get_fields()
for page in reader.pages:
 text=page.extract_text() or ''
 assert 'FOR REVIEW ONLY - NOT FOR FILING' in text
 print(text)
`, path], { encoding: 'utf8' }).replaceAll(',', '').split(/\s+/u);

it('OH 2025 Ohio-to-PA mover who keeps working in Ohio prints line 14 and no IT NRC credit', async () => {
  // Ohio worksite all year; home moves to PA Aug 1. Line 1 62,150; Schedule of Adjustments line 14 24,860 (booklet
  // p.20: Ohio pay earned while a PA resident); Ohio AGI 37,290; exemption 2,400 (MAGI at most 40,000); taxable 34,890;
  // tax 342 + 0.0275 x 8,840 = 585.10 -> 585. IT NRC column B leaves out line 14 pay (p.35): line 1b 37,290 = Ohio AGI,
  // line 18 0, ratio .0000, credit 0. Withholding 1,200; refund 615.
  const input = ohioMoverWithHeader(ohioToPennsylvaniaMover2025Shapes.workStaysInOhio);
  const dir = await mkdtemp(join(tmpdir(), 'oh-mover-reciprocity-'));
  try {
    const packet = await fillOhioReferenceForms(redactReviewIdentifiers(input), calculateFederalTax(input), dir, {}, prepareOhioResidencyReview(input));
    expect(packet.officialReviewHold).toBeUndefined();
    expect(packet.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort()).toEqual([
      'oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-adjustments-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    const it1040 = words(join(dir, 'oh-it-1040-review.pdf'));
    for (const value of ['62150', '24860', '37290', '2400', '34890', '585', '1200', '615', 'PA']) expect(it1040, value).toContain(value);
    const adjustments = words(join(dir, 'oh-schedule-adjustments-review.pdf'));
    expect(adjustments.filter(value => value === '24860').length).toBeGreaterThanOrEqual(2);
    const nrc = words(join(dir, 'oh-it-nrc-review.pdf'));
    for (const value of ['62150', '37290', '.0000']) expect(nrc, value).toContain(value);
    expect(nrc).not.toContain('24860');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('OH 2025 Ohio-to-PA mover whose job moves to PA prints the IT NRC credit with no line 14', async () => {
  // Cross lane's derivation (spec pa-oh-reciprocal-pairs.yaml mover-2025-job-moves): line 1 62,150; exemption 2,150; taxable
  // 60,000; tax 342 + 0.0275 x 33,950 = 1,275.63 -> 1,276; IT NRC line 18 24,860, ratio .4000, credit 510.40 -> 510; tax 766;
  // withholding 700; balance due 66. No PA-period Ohio pay, so no Schedule of Adjustments.
  const input = ohioMoverWithHeader(ohioToPennsylvaniaMover2025Shapes.workMovesToPA);
  const dir = await mkdtemp(join(tmpdir(), 'oh-mover-reciprocity-'));
  try {
    const packet = await fillOhioReferenceForms(redactReviewIdentifiers(input), calculateFederalTax(input), dir, {}, prepareOhioResidencyReview(input));
    expect(packet.officialReviewHold).toBeUndefined();
    expect(packet.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort()).toEqual([
      'oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    const it1040 = words(join(dir, 'oh-it-1040-review.pdf'));
    for (const value of ['62150', '2150', '60000', '1276', '766', '700', '66', 'PA']) expect(it1040, value).toContain(value);
    const nrc = words(join(dir, 'oh-it-nrc-review.pdf'));
    for (const value of ['62150', '37290', '24860', '.4000', '510']) expect(nrc, value).toContain(value);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('OH 2025 reviewer taxpayer 5 (Ohio home to Jul 11, PA from Jul 12, Youngstown job all year) prints line 14 and the interest credit', async () => {
  // Same originals as tests/engine/state/pa-oh-reviewer-comparison.test.ts (cross lane). By hand: line 1 74,880 + 354.36 =
  // 75,234; line 14 36,675.38 -> 36,675; Ohio AGI 38,559; exemption 2,400; taxable 36,159; tax 342 + 0.0275 x 10,109 =
  // 620.00 -> 620; IT NRC 1b 38,205 (Ohio-period wages 38,204.62), 10a 354, 10b 128 (interest while an Ohio resident),
  // line 17 38,333, line 18 226, ratio .0058 (truncated), credit 3.60 -> 4; tax 616; withholding 1,688; refund 1,072.
  const input = ohioMoverWithHeader({ status: 'part_year_resident',
    periods: [{ from: '2025-01-01', to: '2025-07-11', domicileState: 'OH' }, { from: '2025-07-12', to: '2025-12-31', domicileState: 'PA' }],
    wages: '74880', rows: [{ state: 'OH', wages: '74880', withheld: '1688.12' }], residentWages: '38204.62', nonresidentOhioWages: '36675.38',
    interest: { amount: '354.36', residentAmount: '128.11' }, box12: { box12CodeD: '3000' },
    mailing: { street: '2715 FICTIONAL LAMOR RD', city: 'Hermitage', state: 'PA', zip: '16148' } });
  const dir = await mkdtemp(join(tmpdir(), 'oh-mover-reciprocity-'));
  try {
    const packet = await fillOhioReferenceForms(redactReviewIdentifiers(input), calculateFederalTax(input), dir, {}, prepareOhioResidencyReview(input));
    expect(packet.officialReviewHold).toBeUndefined();
    expect(packet.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort()).toEqual([
      'oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-adjustments-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    const it1040 = words(join(dir, 'oh-it-1040-review.pdf'));
    for (const value of ['75234', '36675', '38559', '2400', '36159', '620', '4', '616', '1688', '1072', 'PA']) expect(it1040, value).toContain(value);
    expect(words(join(dir, 'oh-schedule-adjustments-review.pdf')).filter(value => value === '36675').length).toBeGreaterThanOrEqual(2);
    const nrc = words(join(dir, 'oh-it-nrc-review.pdf'));
    for (const value of ['07', '11', '354', '128', '38205', '38333', '226', '.0058', '4']) expect(nrc, value).toContain(value);
    expect(words(join(dir, 'oh-schedule-of-withholding-review.pdf'))).toEqual(expect.arrayContaining(['74880', '1688']));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
