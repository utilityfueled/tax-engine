// @vitest-environment jsdom
/** Spec: state/oh-sd-100-district-register.yaml#guided-new-cohorts. Round three item e.
 * The round-two and round-three cohorts entered through the ordinary guided interview (W-2, 1099-INT and 1099-R income sections),
 * saved as JSON, reopened, recalculated and shown on the state section and the review page. Amounts are the engine-pinned
 * values of tests/engine/state/oh-sd-100-reviewer-crosscheck.test.ts and oh-sd-100-non-wage-income.test.ts.
 */
import { formatGuidedCurrency } from '@/lib/guided-currency';
import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return';
import { SectionReview } from '@/components/guided-interview/section-review';
import { OhioSchoolDistrictDetails } from '@/components/guided-interview/ohio-school-district-details';
import type { OhioSchoolDistrictDraft } from '@/lib/guided-ohio-school-district-facts';
import { parseGuidedFlowState } from '@/lib/guided-interview-flow';
import { buildGuidedStateOriginals } from '@/lib/guided-state-engine-inputs';
import { computeGuidedPreview } from '@/lib/guided-preview-compute';
import { b4a, payroll } from '../../fixtures/oh-sd-100-reviewer';
import { withSpecificPayroll, woosterNonTaxingErroneous } from '../../fixtures/oh-sd-100-district-register';
import { retireeTalawanda, talawandaWithInterest } from '../../fixtures/oh-sd-100-non-wage-income';
import { talawandaCouple } from '../../fixtures/oh-sd-100-married';
import { guidedOhioCohort } from '../../fixtures/guided-oh-sd-100-district-register';
import { readSchoolDraft, required, sdConfirmLabel } from '../../fixtures/guided-oh-school-district-complete';
import { mountGuidedPanel } from './guided-panel-dom';

// [L6, L7, L10, L11, L16, L21] and the preview [district, base, earned/tax base, tax, withholding, refund, owed].
const cohorts = [
  { kind: 'in-Ohio move with dated pay records (B4a)', build: () => withSpecificPayroll(b4a(), payroll('2812.20')), lines: ['477', '0', '477', '466', '11', '0'], district: 'Wyoming CSD (3122)' },
  { kind: 'non-taxing Wooster with Hillsdale withholding', build: woosterNonTaxingErroneous, lines: ['0', '0', '0', '1100', '0', '1100'], district: 'Wooster CSD (8510)' },
  { kind: 'Talawanda with bank interest', build: talawandaWithInterest, lines: ['794', '0', '794', '800', '0', '6'], district: 'Talawanda CSD (0909)' },
  { kind: 'married filing jointly Talawanda couple', build: talawandaCouple, lines: ['757', '0', '757', '800', '0', '43'], district: 'Talawanda CSD (0909)' },
  { kind: 'retiree Talawanda with a code 7 pension', build: retireeTalawanda, lines: ['400', '0', '400', '0', '400', '0'], district: 'Talawanda CSD (0909)' },
] as const;

describe('OH SD guided new cohorts', () => {
  it.each(cohorts)('OH SD guided cohort saves, reopens and recalculates: $kind', ({ build, lines }) => {
    const f = guidedOhioCohort(build());
    const saved = parseGuidedFlowState(JSON.stringify(f.state));
    if (!saved) throw new Error('Saved guided state must reopen');
    const reopened = buildGuidedStateOriginals(f.original, saved);
    expect(reopened.ohioSchoolDistrict).toEqual(f.facts);
    const s = calculateOhioResidentReturn(buildOhioResidentReturnInput(reopened, calculateFederalTax(f.original))).sd100;
    if (!s) throw new Error('Expected SD 100 after reopen');
    expect([s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line10_totalLiability, s.line11_sdWithholding, s.line16_taxDue, s.line21_refund].map(v => v.toFixed(0))).toEqual(lines);
    const school = computeGuidedPreview(saved)?.state?.schoolDistrict;
    expect(school && [school.tax, school.withholding, school.refund, school.amountOwed]).toEqual([lines[2], lines[3], lines[5], lines[4]]);
  });
  it.each(cohorts)('OH SD guided cohort shows the school return on the reopened review page: $kind', async ({ build, lines, district }) => {
    const f = guidedOhioCohort(build());
    const saved = parseGuidedFlowState(JSON.stringify(f.state));
    if (!saved) throw new Error('Saved guided state must reopen');
    const dom = await mountGuidedPanel(<SectionReview state={saved} preview={computeGuidedPreview(saved)} onJumpToSection={() => undefined} />);
    try {
      const page = dom.container.querySelector('[aria-label="School district final review"]')?.textContent ?? '';
      expect(page).toContain(`SD100 — ${district}`);
      expect(page).toContain(`School tax${formatGuidedCurrency(lines[2])}`);
      expect(page).toContain(`School withholding${formatGuidedCurrency(lines[3])}`);
      expect(page).toContain(`Calculated school refund${formatGuidedCurrency(lines[5])}`);
      expect(page).toContain(`School balance due${formatGuidedCurrency(lines[4])}`);
    } finally { await dom.dispose(); }
  });

  // Spec #guided-new-controls: the new facts are entered through the section's own controls, and unanswered stays unknown.
  async function section(f: ReturnType<typeof guidedOhioCohort>, edit: (draft: OhioSchoolDistrictDraft) => void) {
    const data = required(f.state.sectionData['state-return']), draft = structuredClone(readSchoolDraft(data)) as unknown as OhioSchoolDistrictDraft;
    draft.sourceFactsConfirmed = null; edit(draft);
    let latest: OhioSchoolDistrictDraft | undefined = draft;
    function Harness() {
      const [value, set] = useState<OhioSchoolDistrictDraft | undefined>(draft);
      return <OhioSchoolDistrictDetails originalInput={f.original} ohioResidency={data.ohioResidency} ohioPayments={data.ohioPayments} data={value} taxYear={2025}
        onChange={next => { latest = next; set(next); }} />;
    }
    const dom = await mountGuidedPanel(<Harness />);
    const alert = () => dom.container.querySelector('[role="alert"]')?.textContent ?? '';
    return { dom, alert, latest: () => required(latest) };
  }
  it('OH SD guided interest and pension confirmations are entered in the section and unknown holds', async () => {
    for (const [build, label, key] of [
      [talawandaWithInterest, 'Every actual 1099-INT is ordinary bank interest (no penalty, bond, foreign or tax-exempt amounts)', 'ordinaryInterest1099IntConfirmed'],
      [retireeTalawanda, 'Every actual 1099-R is a code 7 normal pension distribution', 'retirement1099RCodeSevenConfirmed'],
    ] as const) {
      const h = await section(guidedOhioCohort(build()), draft => { Reflect.set(draft.income, key, null); });
      try {
        await h.dom.click(sdConfirmLabel);
        expect(h.latest().sourceFactsConfirmed).toBeNull();
        expect(h.alert()).toMatch(/1099-(?:INT|R)/u);
        await h.dom.change(label, 'true');
        await h.dom.click(sdConfirmLabel);
        expect(h.alert()).toBe('');
        expect(h.latest().sourceFactsConfirmed).toBe(true);
        expect(Reflect.get(h.latest().income, key)).toBe(true);
      } finally { await h.dom.dispose(); }
    }
  });
  it('OH SD guided earlier home and a dated pay record are entered in the section', async () => {
    const f = guidedOhioCohort(withSpecificPayroll(b4a(), payroll('2812.20')));
    const move = required(f.facts.inOhioMove), last = move.method === 'specific_payroll' ? required(move.payrollOriginals.at(-1)) : undefined;
    if (!last) throw new Error('Fictional pay records required');
    const h = await section(f, draft => { draft.inOhioMove?.payrollOriginals?.pop(); if (draft.inOhioMove) draft.inOhioMove.allOriginalPayrollIncludedConfirmed = null; });
    try {
      expect((h.dom.control('Earlier home Finder district code') as HTMLInputElement).value).toBe(move.priorHome.lookup.districtCode);
      await h.dom.click(sdConfirmLabel);
      expect(h.latest().sourceFactsConfirmed).toBeNull();
      expect(h.alert()).toContain('inOhioMove.allOriginalPayrollIncludedConfirmed');
      await h.dom.change('All actual pay records of every W2 are included', 'true');
      await h.dom.click(sdConfirmLabel);
      expect(h.latest().sourceFactsConfirmed).toBeNull();
      const n = move.payrollOriginals.length;
      await h.dom.click('Add actual pay record');
      for (const [label, value] of [[`Pay record ${n} current W2 original`, '0'], [`Pay record ${n} source reference`, last.sourceReference], [`Pay record ${n} payroll ID`, last.payrollId],
        [`Pay record ${n} employer name`, last.employer.name], [`Pay record ${n} employer EIN`, last.employer.ein], [`Pay record ${n} paid on`, last.paidOn]] as const) await h.dom.change(label, value);
      // A blank gross amount is unknown, never zero.
      await h.dom.click(sdConfirmLabel);
      expect(h.latest().sourceFactsConfirmed).toBeNull();
      await h.dom.change(`Pay record ${n} gross wages`, last.grossWages);
      await h.dom.click(sdConfirmLabel);
      expect(h.alert()).toBe('');
      expect(h.latest().sourceFactsConfirmed).toBe(true);
      expect(h.latest().inOhioMove?.payrollOriginals?.at(-1)).toEqual({ ...last });
    } finally { await h.dom.dispose(); }
  });
  it('OH SD guided county is entered in the section; blank stays omitted', async () => {
    const f = guidedOhioCohort(talawandaWithInterest());
    const h = await section(f, () => undefined);
    try {
      await h.dom.click(sdConfirmLabel);
      expect(h.latest().sourceFactsConfirmed).toBe(true);
      expect(h.latest().residence.county).toBeUndefined();
      // Spec #county-blank-note: Talawanda 0909 is listed in Butler and Preble.
      const note = 'School district 0909 lies in Butler and Preble counties. Enter the county you lived in for most of the year; left blank, the SD 100 county box prints blank and the county must be entered before filing.';
      expect(h.dom.container.textContent).toContain(note);
      await h.dom.change('School county lived in most of the year', 'Butler');
      expect(h.dom.container.textContent).not.toContain(note);
      await h.dom.change('School county source reference', 'Fictional county record');
      await h.dom.click(sdConfirmLabel);
      expect(h.alert()).toBe('');
      expect(h.latest().residence.county).toEqual({ countyName: 'Butler', sourceReference: 'Fictional county record' });
    } finally { await h.dom.dispose(); }
  });
  it('OH SD guided joint spouse is entered in the section and a missing spouse holds', async () => {
    const f = guidedOhioCohort(talawandaCouple()), spouse = required(f.facts.spouse);
    const h = await section(f, draft => { delete draft.spouse; });
    try {
      await h.dom.click(sdConfirmLabel);
      expect(h.latest().sourceFactsConfirmed).toBeNull();
      expect(h.alert()).toContain('a joint return needs the spouse identity source');
      await h.dom.click('Add actual spouse for the joint SD 100');
      for (const [label, value] of [['School spouse first name', spouse.originalTaxpayer.firstName], ['School spouse last name', spouse.originalTaxpayer.lastName],
        ['School spouse SSN', spouse.originalTaxpayer.ssn], ['School spouse birth date', spouse.originalTaxpayer.dateOfBirth], ['School spouse source reference', spouse.sourceReference]] as const) await h.dom.change(label, value);
      await h.dom.click(sdConfirmLabel);
      expect(h.latest().sourceFactsConfirmed).toBeNull();
      await h.dom.change('My spouse lived in the same home on the same dates all year', 'true');
      await h.dom.click(sdConfirmLabel);
      expect(h.alert()).toBe('');
      expect(h.latest().sourceFactsConfirmed).toBe(true);
      expect(h.latest().spouse).toEqual(spouse);
    } finally { await h.dom.dispose(); }
  });
});
