// @vitest-environment jsdom
/** Spec: state/pa-local-eit-final-return.yaml#guided-interview. Native controls and real React state; no handler mocks.
 * Fictional Cheltenham (460301, 1.5%) resident, Abington work site: line 9 450, line 10 475, a 50 estimated payment on line 11
 * (spec #guided-payments), line 13 525, refund 75.
 */
import React, { useState } from 'react';
import { expect, it } from 'vitest';
import { SectionReview } from '@/components/guided-interview/section-review';
import { SectionStateReturn } from '@/components/guided-interview/section-state-return';
import { buildGuidedPAOrdinarySourceInput, parseGuidedFlowState, updateSectionData } from '@/lib/guided-interview-flow';
import { computeGuidedPreview } from '@/lib/guided-preview-compute';
import { guidedPAW2Complete } from '../../fixtures/guided-pa-w2-complete';
import { mountGuidedPanel } from './guided-panel-dom';

it('PA local guided panel collects the register municipality, dates and Boxes 18-20, confirms and shows the review page', async () => {
  const f = guidedPAW2Complete('PA', { locality: 'ABINGTON TWP', wages: '30000', withheld: '475.00' });
  let latest = f.state;
  function Harness() {
    const [state, setState] = useState(f.state);
    return <SectionStateReturn originalInput={f.input} ordinaryOriginalInput={buildGuidedPAOrdinarySourceInput(state)}
      stateCode="PA" taxYear={2025} filingStatus="single" data={state.sectionData['state-return']} guidedPreview={computeGuidedPreview(state)}
      onDataChange={next => { latest = updateSectionData(state, 'state-return', next); setState(latest); }} />;
  }
  const dom = await mountGuidedPanel(<Harness />);
  const draft = () => latest.sectionData['state-return']?.paLocalEITSources;
  try {
    await dom.click('Add local earned income tax records');
    await dom.click('Add residence');
    const options = [...dom.control('Residence 1 municipality (PSD code)').querySelectorAll('option')].map(o => o.value).filter(Boolean);
    expect(options).toContain('460301');
    expect(options).not.toContain('510101');
    for (const [label, value] of Object.entries({
      'Local records reference': 'Fictional complete local records',
      'Residence calendar reference': 'Fictional residence calendar',
      'Residence 1 municipality (PSD code)': '460301',
      'Residence 1 lived there from': '2025-01-01',
      'Residence 1 lived there through': '2025-12-31',
      'Residence 1 address record reference': 'Fictional lease',
    })) await dom.change(label, value);
    expect(draft()?.residence.periods[0]?.municipalityName).toBe('CHELTENHAM TWP');
    await dom.click('Copy local rows from my W-2s');
    expect(draft()?.w2LocalRows[0]).toMatchObject({ box18: '30000', box19: '475.00', box20: 'ABINGTON TWP', classification: '' });
    const w2 = 'W-2 1 (Fictional Complete W2 Employer) row 1';
    // Unknown is kept distinct from zero.
    await dom.change(`${w2} Box 19 local tax withheld`, '');
    for (const [label, value] of Object.entries({
      [`${w2} tax type`]: 'act32_eit',
      [`${w2} work location (PSD code)`]: '460101',
      [`${w2} classification reference`]: 'Fictional work-site letter',
      'Income scope reference': 'Fictional income scope',
      'My only earned income is W-2 compensation': 'true',
      'I have no unreimbursed employee business expenses': 'true',
      'I have no other earned income (tips not on a W-2, 1099-MISC, Form 8919)': 'true',
      'I have no business net profits or losses (Schedule C, F, 1099-NEC, K-1)': 'true',
      'I paid no out-of-state local tax and claim no Act 172 credit': 'true',
      'Collector account reference': 'Fictional collector account',
      'I listed every local payment and credit from the collector account': 'true',
      'If I overpaid': 'refund',
      'Return status': 'expected',
      'Filing date': '2026-04-15',
    })) await dom.change(label, value);
    await dom.click('Confirm local earned income tax records');
    expect(draft()?.sourceFactsConfirmed).toBeNull();
    expect(dom.container.textContent).toContain('Box 19 is unknown; enter 0 only when the W-2 prints 0');
    await dom.change(`${w2} Box 19 local tax withheld`, '0');
    await dom.click('Confirm local earned income tax records');
    expect(dom.container.textContent).toContain('Box 19 differs from the W-2 entered in Wages');
    await dom.change(`${w2} Box 19 local tax withheld`, '475.00');
    // Spec #guided-payments: the payments question unanswered is unknown, not none.
    await dom.click('Confirm local earned income tax records');
    expect(draft()?.sourceFactsConfirmed).toBeNull();
    expect(dom.container.textContent).toContain('unknown is not none');
    await dom.change('Local estimated payments or prior-year credit', 'some');
    await dom.click('Add estimated payment');
    for (const [label, value] of Object.entries({
      'Estimated payment 1 municipality': '460301',
      'Estimated payment 1 date': '2025-04-15',
      'Estimated payment 1 confirmation or check number': 'Fictional EST-1',
    })) await dom.change(label, value);
    await dom.click('Confirm local earned income tax records');
    expect(dom.container.textContent).toContain('Estimated payment 1 amount is unknown');
    await dom.change('Estimated payment 1 amount', '50');
    await dom.click('Confirm local earned income tax records');
    expect(draft()?.sourceFactsConfirmed).toBe(true);
    expect(draft()?.payments).toMatchObject({ status: 'some', estimatedPayments: [{ psdCode: '460301', date: '2025-04-15', amount: '50', confirmationNumber: 'Fictional EST-1' }] });
    const review = dom.container.querySelector('[aria-label="Local return CHELTENHAM TWP"]')?.textContent ?? '';
    expect(review).toContain('File with Berkheimer Tax Administrator');
    expect(review).toMatch(/Local tax \(line 9\)\$450/);
    expect(review).toMatch(/Allowed withholding \(line 10\)\$475/);
    expect(review).toMatch(/Total payments and credits \(line 13\)\$525/);
    expect(review).toMatch(/Refund \(line 14\)\$75/);
    // Save and reopen through the saved guided-state parser, then the review page.
    const reopened = parseGuidedFlowState(JSON.stringify(latest));
    if (!reopened) throw new Error('Saved guided state must reopen');
    await dom.render(<SectionReview state={reopened} preview={computeGuidedPreview(reopened)} onJumpToSection={() => undefined} />);
    const page = dom.container.querySelector('[aria-label="Local earned income tax final review"]')?.textContent ?? '';
    expect(page).toContain('CHELTENHAM TWP (460301), 2025-01-01 through 2025-12-31 — Berkheimer Tax Administrator');
    expect(page).toMatch(/Local tax\$450/);
    expect(page).toMatch(/Local refund\$75/);
  } finally {
    await dom.dispose();
  }
});
