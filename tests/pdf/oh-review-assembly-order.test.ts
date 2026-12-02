/** Spec: state/oh-official-review-hold.yaml#review-assembly-order. Booklet p.5 "Ensure your return is placed in the proper
 * order: 1. Ohio IT 1040 (pages 1 and 2) 2. Ohio Schedule of Adjustments 3. Ohio Schedule of Business Income 4. Ohio
 * Schedule of Credits 5. Ohio Schedule of Dependents 6. Ohio Schedule of Withholding 7. Worksheets and attachments 8. Wage
 * and income statements". The IT NRC is an attachment, so the review pages put it after the Schedule of Withholding. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { moverIntoOhioTwoEmployers, ohioMoverWithHeader } from '../fixtures/oh-mover-official-review.js';

vi.setConfig({ testTimeout: 120_000 });

it('OH review pages follow the booklet assembly order with the IT NRC after the Schedule of Withholding', async () => {
  const input = ohioMoverWithHeader(moverIntoOhioTwoEmployers), federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-review-order-'));
  try {
    const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
    const names = out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf'));
    expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf', 'oh-it-nrc-review.pdf']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
