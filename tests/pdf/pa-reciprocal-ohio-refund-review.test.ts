/** Spec: spec/state/pa-reciprocal-ohio-refund.yaml#pa-paper-review. Printed values fixed before product. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { fillPA40, PA_40_FIELDS as F } from '@/pdf/mappings/2025/fill-pa-40.js';
import { preparePAOrdinaryReturnReview } from '@/pdf/pa-ordinary-return-review-context.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { ohioResidentPennsylvaniaCommuter2025, paResidentOhioCommuter2025 } from '../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

const blank = join(process.cwd(), 'forms/blank/2025/pa-40.pdf');
const field = (doc: PDFDocument, name: string) => (doc.getForm().getTextField(name).getText() ?? '').replaceAll(',', '');

it('prints the PA resident return without Ohio withholding or a resident credit', async () => {
  const { pa } = paResidentOhioCommuter2025();
  const input = Object.assign(pa.input, { paOrdinaryReturnFacts: pa.facts, paOrdinaryReturnCompletionSources: pa.sources }) as TaxYearInput;
  const ordinary = calculatePAOrdinaryReturn(input, pa.facts, pa.sources);
  const result = calculateFederalTax(input);
  result.stateReturns = { pennsylvania: ordinary };
  const token = preparePAOrdinaryReturnReview(input);
  const doc = await fillPA40(redactReviewIdentifiers(input), result, blank, undefined, token);
  expect(field(doc, F.line1a)).toBe('60000');
  expect(field(doc, F.line11)).toBe('60000');
  expect(field(doc, F.line12)).toBe('1842');
  expect(['', '0']).toContain(field(doc, F.line13));
  expect(['', '0']).toContain(field(doc, F.line22));
  expect(field(doc, F.line26)).toBe('1842');
  expect(field(doc, F.line27)).toBe('77');
  expect(field(doc, F.line28)).toBe('1919');
  // The 2000.60 Ohio withholding and its 2001 refund never print on the PA-40.
  const printed = doc.getForm().getFields().map(f => { try { return doc.getForm().getTextField(f.getName()).getText() ?? ''; } catch { return ''; } }).join('|');
  expect(printed).not.toMatch(/2000\.60|2,000|2001|2,001/);
});

it('prints the PA-40 nonresident refund claim of an Ohio resident with PA withheld in error', async () => {
  const { pa } = ohioResidentPennsylvaniaCommuter2025();
  const input = Object.assign(pa.input, { paOrdinaryReturnFacts: pa.facts, paOrdinaryReturnCompletionSources: pa.sources }) as TaxYearInput;
  const ordinary = calculatePAOrdinaryReturn(input, pa.facts, pa.sources);
  const result = calculateFederalTax(input);
  result.stateReturns = { pennsylvania: ordinary };
  const token = preparePAOrdinaryReturnReview(input);
  const doc = await fillPA40(redactReviewIdentifiers(input), result, blank, undefined, token);
  // PA DOR Gross Compensation guide: line 1a 0, line 13 the PA withholding (1074.50 reported 1075), all refunded.
  expect(['', '0']).toContain(field(doc, F.line1a));
  expect(['', '0']).toContain(field(doc, F.line12));
  expect(field(doc, F.line13)).toBe('1075');
  expect(field(doc, F.line29)).toBe('1075');
  expect(field(doc, F.line30)).toBe('1075');
  expect(['', '0']).toContain(field(doc, F.line22));
  // The Ohio resident's own 600 Ohio withholding never prints on the PA-40. The 35000 is Schedule SP eligibility income, and
  // with no Schedule SP claimed lines 19b to 21 stay blank (spec pa-40.yaml review-schedule-sp-lines-only-when-claimed).
  const offending = doc.getForm().getFields().flatMap(f => { try { const v = doc.getForm().getTextField(f.getName()).getText() ?? ''; return /^(600|35,?000)$/.test(v) ? [`${f.getName()}=${v}`] : []; } catch { return []; } });
  // PA-40 IN 2025 p.37 (SHA-256 e8996504...c172), Nonresidents and Part-Year Residents: eligibility income includes all income
  // whether earned within or outside Pennsylvania, including compensation not taxable to a reciprocal-state resident.
  expect(ordinary.pa40.taxForgivenessEligibilityIncome.toFixed(0)).toBe('35000');
  expect(offending).toEqual([]);
});
