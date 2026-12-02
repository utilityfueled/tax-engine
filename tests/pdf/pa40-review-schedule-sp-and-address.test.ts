/**
 * Spec: state/pa-40.yaml (review-schedule-sp-lines-only-when-claimed, review-address-lines).
 * Expected values come from the official PA-40 2025 page 2 headings and PA-40 IN 2025 page 5, fixed before the product change.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { join } from 'node:path';
import Decimal from 'decimal.js';
import { PDFName, type PDFDocument } from 'pdf-lib';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { fillPA40, PA_40_FIELDS as F, projectPA40DiagnosticFields } from '@/pdf/mappings/2025/fill-pa-40.js';
import { preparePAOrdinaryReturnReview } from '@/pdf/pa-ordinary-return-review-context.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { loadReviewTemplate } from '@/pdf/pdf-utils.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { ohioResidentPennsylvaniaCommuter2025 } from '../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

const blank = join(process.cwd(), 'forms/blank/2025/pa-40.pdf');
const text = (doc: PDFDocument, name: string) => (doc.getForm().getTextField(name).getText() ?? '').replaceAll(',', '');
const oval = (doc: PDFDocument, name: string) => doc.getForm().getField(name).acroField.dict.get(PDFName.of('V'))?.toString() ?? '';

/** The Ohio resident with PA withheld in error (pair 2B): $35,000 of reciprocal wages, no Schedule SP claim. */
function commuter() {
  const { pa } = ohioResidentPennsylvaniaCommuter2025();
  const input = Object.assign(pa.input, { paOrdinaryReturnFacts: pa.facts, paOrdinaryReturnCompletionSources: pa.sources }) as TaxYearInput;
  const ordinary = calculatePAOrdinaryReturn(input, pa.facts, pa.sources);
  const result = calculateFederalTax(input);
  result.stateReturns = { pennsylvania: ordinary };
  return { input, ordinary, result };
}

/** Field-map projection of the commuter's return with the Schedule SP figures and address replaced. */
async function project(sp: { eligibility: string; credit: string; dependents: number }, address?: { street: string; apt?: string }) {
  const { input, ordinary } = commuter();
  const taxpayer = structuredClone(input.taxpayer);
  if (address) taxpayer.address = { ...taxpayer.address, street: address.street, ...(address.apt ? { apt: address.apt } : {}) };
  if (address && !address.apt) delete taxpayer.address.apt;
  const pa40 = { ...ordinary.pa40, taxForgivenessEligibilityIncome: new Decimal(sp.eligibility), taxForgivenessCredit: new Decimal(sp.credit) };
  const scheduleSP = { ...ordinary.scheduleSP, eligibilityIncome: new Decimal(sp.eligibility), taxForgivenessCredit: new Decimal(sp.credit), dependents: sp.dependents };
  const doc = await loadReviewTemplate(blank, 2025);
  return projectPA40DiagnosticFields(doc, taxpayer, { pa40, scheduleSP }, { dependentChildren: sp.dependents });
}

it('PA-40 review leaves lines 19a to 21 blank for an Ohio resident who claims no Schedule SP', async () => {
  const { input, ordinary, result } = commuter();
  expect(ordinary.scheduleSP.taxForgivenessCredit.isZero()).toBe(true);
  // The engine still knows the eligibility income; the form must not print it without the schedule.
  expect(ordinary.pa40.taxForgivenessEligibilityIncome.toFixed(0)).toBe('35000');
  const doc = await fillPA40(redactReviewIdentifiers(input), result, blank, undefined, preparePAOrdinaryReturnReview(input));
  expect(text(doc, F.dependents)).toBe('');
  expect(text(doc, F.line20)).toBe('');
  expect(text(doc, F.line21)).toBe('');
  expect(['', '/Off']).toContain(oval(doc, F.taxForgiveness));
  // The return lines themselves are unchanged (spec pair-2b-2025-paper-review).
  expect(text(doc, F.line13)).toBe('1075');
  expect(text(doc, F.line30)).toBe('1075');
});

it('PA-40 review prints lines 19a to 21 unchanged for a Schedule SP claimant with dependents', async () => {
  const doc = await project({ eligibility: '15000', credit: '461', dependents: 2 });
  expect(text(doc, F.dependents)).toBe('2');
  expect(text(doc, F.line20)).toBe('15000');
  expect(text(doc, F.line21)).toBe('461');
  expect(oval(doc, F.taxForgiveness)).toBe('/1');
});

it('PA-40 review leaves the dependents line blank for a filer with children and no Schedule SP', async () => {
  const doc = await project({ eligibility: '35000', credit: '0', dependents: 2 });
  expect(text(doc, F.dependents)).toBe('');
  expect(text(doc, F.line20)).toBe('');
  expect(text(doc, F.line21)).toBe('');
});

it('PA-40 review prints the apartment on the first address line and the street on the second', async () => {
  const doc = await project({ eligibility: '0', credit: '0', dependents: 0 }, { street: '41 Fictional Court', apt: 'Apt 4B' });
  expect(text(doc, F.addressLine1)).toBe('APT 4B');
  expect(text(doc, F.addressLine2)).toBe('41 FICTIONAL COURT');
});

it('PA-40 review prints the street alone on the first address line', async () => {
  const doc = await project({ eligibility: '0', credit: '0', dependents: 0 }, { street: '41 Fictional Court' });
  expect(text(doc, F.addressLine1)).toBe('41 FICTIONAL COURT');
  expect(text(doc, F.addressLine2)).toBe('');
});
