// Spec: spec/state/oh-w2-box12-retirement-codes.yaml. Box 1 already excludes deferrals, so amounts match the base cases.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { mover2026Into, newYork2026Nonresident, ohio2026MoverFixture, resident2026TwoEmployers, type Ohio2026MoverShape } from '../../fixtures/oh-2026-mover-draft.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 3, 16, 12)));
afterEach(() => vi.useRealTimers());
const draft = (shape: Ohio2026MoverShape) => { const p = ohio2026MoverFixture(shape); return calculateOhio2026ReturnDraftFromSources({ taxInput: p.input, sources: p.sources }); };

it.each([
  ['mover', { ...mover2026Into, box12: { box12CodeD: '3000', box12CodeAA: '500' } }, '740', '60'],
  ['New York nonresident', { ...newYork2026Nonresident, box12: { box12CodeE: '2000', box12CodeG: '1000', box12CodeS: '500', box12CodeBB: '400' } }, '297', '53'],
  ['two-employer resident', { ...resident2026TwoEmployers, box12: { box12CodeD: '5000' } }, '937', '13'],
] as const)('admits 2026 W-2 elective deferral and Roth codes for the %s', (_label, shape, tax, refund) => {
  const result = draft(shape);
  expect({ tax: result.incomeTax.toFixed(), refund: result.refund.toFixed(), filingQualified: result.filingQualified }).toEqual({ tax, refund, filingQualified: false });
});

it('rejects 2026 W-2 box 12 code W with the HSA message', () => {
  expect(() => draft({ ...mover2026Into, box12: { box12CodeW: '1000' } })).toThrow(/box 12 code W employer HSA contributions need the separate Form 8889 method: federal AGI includes any code W amount above the Form 8889 Part I HDHP coverage limit/);
});
