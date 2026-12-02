/** Spec: spec/state/oh-w2-box12-retirement-codes.yaml. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { moverIntoOhio, newYorkNonresident, ohioMoverFixture, ohioMoverWithHeader, residentTwoEmployers, type OhioMoverShape } from '../fixtures/oh-mover-official-review.js';

vi.setConfig({ testTimeout: 30_000 });
const first = residentTwoEmployers.statements?.[0];
if (!first) throw new Error('Fictional first W-2 required');
const codes = { box12CodeD: '3000', box12CodeE: '3000', box12CodeG: '3000', box12CodeAA: '3000', box12CodeBB: '3000', box12CodeW: '3000' };

it.each([
  ['resident', (box12: OhioMoverShape['box12']) => ohioMoverWithHeader({ ...residentTwoEmployers, wages: '35000', residentWages: '35000', statements: [first], box12 }), '78', 2],
  ['mover', (box12: OhioMoverShape['box12']) => ohioMoverWithHeader({ ...moverIntoOhio, box12 }), '54', 4],
  ['New York nonresident', (box12: OhioMoverShape['box12']) => ohioMoverFixture({ ...newYorkNonresident, box12 }), '51', 4],
] as const)('keeps the 2025 %s review unchanged with W-2 box 12 retirement and HSA codes', async (_label, build, refund, pages) => {
  for (const [key, value] of Object.entries(codes)) {
    const input = build({ [key]: value });
    expect((input.w2s[0] as Record<string, unknown>)[key]).toBe(value);
    const federal = calculateFederalTax(input);
    expect(calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal }).it1040.line26_refund.toFixed(), key).toBe(refund);
    const dir = await mkdtemp(join(tmpdir(), 'oh-box12-'));
    try {
      const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
      expect(out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')), key).toHaveLength(pages);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});
