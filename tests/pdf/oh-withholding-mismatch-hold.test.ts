/** Spec: spec/state/oh-cents-source-rounding.yaml#withholding-mismatch-hold. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { ohioMoverWithHeader, residentTwoEmployers } from '../fixtures/oh-mover-official-review.js';

// Simulate a reporting defect: line 14 one dollar above the printed Schedule of Withholding rows.
const skew = vi.hoisted(() => ({ on: false }));
vi.mock('@/engine/state/oh-input-adapter.js', async importOriginal => {
  const actual = await importOriginal<typeof import('@/engine/state/oh-input-adapter.js')>();
  const { Decimal } = await import('decimal.js');
  return { ...actual, buildOhioResidentReturnInput: (...args: Parameters<typeof actual.buildOhioResidentReturnInput>) => {
    const adapted = actual.buildOhioResidentReturnInput(...args);
    return skew.on ? { ...adapted, ohioWithholding: new Decimal(adapted.ohioWithholding).plus(1).toFixed() } : adapted;
  } };
});
vi.setConfig({ testTimeout: 30_000 });

it('OH official review holds with a message when Schedule of Withholding rows differ from line 14', async () => {
  const input = ohioMoverWithHeader(residentTwoEmployers), federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-withholding-hold-'));
  try {
    skew.on = false;
    const printed = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
    expect(printed.filledForms.some(file => file.endsWith('oh-it-1040-review.pdf'))).toBe(true);
    await rm(dir, { recursive: true, force: true });
    skew.on = true;
    await expect(fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input)))
      .rejects.toThrow('Ohio official review: Schedule of Withholding rows do not total IT 1040 line 14');
    expect(await readdir(dir).catch(() => [])).not.toContain('oh-it-1040-review.pdf');
  } finally { skew.on = false; await rm(dir, { recursive: true, force: true }); }
});
