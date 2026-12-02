// @vitest-environment jsdom
// Spec: state/pa-oh-reciprocal-pairs.yaml guided-2b-2025. Ohio resident whose employer withheld PA tax in error (2025): the
// PA-40 refund proof is the PA reciprocity packet. Entered through the PA lane's reciprocity panel, confirmed, saved,
// reopened from the saved-interview schema and calculated; the Ohio IT 1040 from the same W-2 needs no proof.
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PAReciprocityDetails } from '@/components/guided-interview/pa-reciprocity-details';
import { calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return';
import { calculateFederalTax } from '@/engine/federal';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine';
import { loadGuidedFlowState, saveGuidedFlowState } from '@/lib/guided-interview-flow';
import { buildGuidedPAReciprocitySources } from '@/lib/guided-pa-reciprocity-facts';
import type { PAReciprocitySources } from '@/models/pa-reciprocity';
import type { PAResidencySources } from '@/models/pa-residency';
import type { TaxYearInput } from '@/models/inputs';
import { ohioResidentPennsylvaniaCommuter2025 } from '../../fixtures/pa-oh-reciprocal-pairs';
import { startCompleteInterview } from '../../guided-interview/complete-facts';

beforeEach(() => vi.setSystemTime(new Date(2026, 2, 2, 12)));
afterEach(() => { window.localStorage.clear(); vi.useRealTimers(); });

function setControl(el: HTMLElement, label: string, value: string) {
  const found = [...el.querySelectorAll('label')].find(l => l.querySelector('.guided-field-label')?.textContent === label);
  const input = found?.querySelector('input,select');
  if (!input) throw new Error('Missing control ' + label);
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}
function button(el: HTMLElement, text: string) {
  const found = [...el.querySelectorAll('button')].find(b => b.textContent === text);
  if (!found) throw new Error('Missing button ' + text);
  return found;
}

it('enters, confirms, saves, reopens and calculates the 2025 Ohio resident PA withholding refund (2B)', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const { ohio, pa } = ohioResidentPennsylvaniaCommuter2025();
  const { paReciprocitySources: _fixtureProof, ...withoutProof } = pa.input as TaxYearInput & { paReciprocitySources?: PAReciprocitySources };
  const originalInput = withoutProof as TaxYearInput;
  const residencySources = { ...(pa.input.paResidencySources as PAResidencySources), sourceFactsConfirmed: null } as unknown as PAResidencySources;
  let latest: { residencySources: PAResidencySources; reciprocitySources?: PAReciprocitySources } = { residencySources };
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  function Harness() {
    const [state, set] = useState(latest);
    return <PAReciprocityDetails originalInput={originalInput} residencySources={state.residencySources} data={state.reciprocitySources}
      onChange={next => { latest = next; set(next); }} />;
  }
  await act(async () => root.render(<Harness />));
  try {
    await act(async () => button(el, 'Add reciprocal employee sources').click());
    await act(async () => button(el, 'Add covered reciprocal W-2 original').click());
    await act(async () => button(el, 'Add actual reciprocal employee segment').click());
    for (const [label, value] of [
      ['Reciprocal source tax year', '2025'], ['Reciprocal employee source reference', 'Fictional reciprocal legal originals'], ['Actual reciprocal source owner', 'primary'],
      ['Covered original 1 entered W-2', '0'], ['Covered original 1 actual year', '2025'], ['Covered original 1 reference', 'Fictional W-2 reciprocal copy'],
      ['Original 1: Actual original facts checked', 'true'], ['Original 1: The actual original has zero or one state row', 'false'],
      ['Original 1: No additional PA state row is retained on another copy or continuation', 'true'],
      ['Original 1 actual PA withholding status', 'reported_PA_box17'], ['Original 1 actual PA withholding, including known zero', '1074.50'],
      ['Original 1: Refund of PA withholding requested', 'true'], ['Original 1 retained W-2 copy reference', 'Fictional retained W-2 copy'],
      ['Original 1 residency statement reference', 'Fictional statement of Ohio residence'], ['Original 1 resident-return actual year', '2025'],
      ['Original 1 resident-return actual state', 'OH'], ['Original 1 resident-return copy reference', 'Fictional Ohio IT 1040 copy'],
      ['Original 1: Actual resident return has been filed', 'true'], ['Original 1: Actual refund-support copies and same owner checked', 'true'],
      ['Employee segment 1 entered W-2', '0'], ['Employee segment 1 actual payroll segment', '0'],
      ['Employee segment 1 actual classification reference', 'Fictional employee classification and period'], ['Employee segment 1 actual reciprocal resident state', 'OH'],
      ['Employee segment 1: Actual source facts checked', 'true'], ['Employee segment 1: Actual employee compensation only', 'true'],
      ['Employee segment 1: Compensation legally subject to employer withholding, regardless of amount withheld', 'true'],
      ['Employee segment 1: Earned while actually resident in the selected reciprocal state', 'true'],
      ['Employee segment 1: No deferred compensation earned during PA residency', 'true'],
      ['Employee segment 1: Actual employer is a PA S corporation (required for Ohio)', 'false'],
      ['Employee segment 1: Actual employee is a shareholder-employee (required for Ohio PA S corporation)', 'false'],
    ] as const) await act(async () => setControl(el, label, value));
    await act(async () => button(el, 'Confirm both actual PA and reciprocal source packets').click());
    expect(el.textContent).toContain('Both actual source packets confirmed after the last edit.');
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
  expect(latest.reciprocitySources?.sourceFactsConfirmed).toBe(true);

  // Save through the saved-interview schema and reopen.
  const state = startCompleteInterview({ filingStatus: 'single', stateCode: 'PA', incomeTypes: ['w2-wages'], lifeEvents: [] }, 2025);
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '', paResidencySources: latest.residencySources,
    paReciprocitySources: latest.reciprocitySources, paOrdinaryReturnFacts: pa.facts, paOrdinaryReturnCompletionSources: pa.sources } as never;
  expect(saveGuidedFlowState(window.localStorage, 'fictional-2b-2025', state)).toBe(true);
  const reopened = loadGuidedFlowState(window.localStorage, 'fictional-2b-2025')?.sectionData['state-return'];
  const bound = buildGuidedPAReciprocitySources(originalInput, reopened?.paResidencySources, reopened?.paReciprocitySources);
  const r = calculatePAOrdinaryReturn({ ...originalInput, paResidencySources: bound.residencySources, paReciprocitySources: bound.reciprocitySources } as TaxYearInput,
    reopened?.paOrdinaryReturnFacts, reopened?.paOrdinaryReturnCompletionSources);
  // pair-2b-2025: PA-40 nonresident, 1a 0, tax 0, line 13 1074.50 -> 1075, overpayment 1075 refunded.
  expect([r.pa40.compensation, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.netOverpayment, r.refundDisposition.refund].map(v => v.toFixed()))
    .toEqual(['0', '0', '1075', '1075', '1075']);
  expect(r.readiness.filingEligible).toBe(false);
  // The Ohio IT 1040 of the same W-2: tax 522, withholding 600, refund 78, no IT RC (the PA tax is refunded).
  const o = calculateOhioResidentReturnFromFederal({ taxInput: ohio, federalResult: calculateFederalTax(ohio) }).it1040;
  expect([o.line8c_totalTax, o.line14_ohioWithholding, o.line26_refund].map(v => v.toFixed())).toEqual(['522', '600', '78']);
});

it('accepts the PA withholding as the currency field displays it after blur (1,074.50)', async () => {
  // Spec: state/pa-oh-reciprocal-pairs.yaml guided-2b-grouped-amount. Found by the 2B browser journey: CurrencyField
  // regroups 1074.50 as 1,074.50 on blur; the residency panel already ungroups its payroll amounts the same way.
  const { confirmGuidedPAReciprocitySources } = await import('@/lib/guided-pa-reciprocity-facts');
  const { pa } = ohioResidentPennsylvaniaCommuter2025();
  const proof = structuredClone(pa.input.paReciprocitySources as PAReciprocitySources);
  const [original] = proof.originals;
  if (!original) throw new Error('Fictional covered original required');
  original.actualPAWithheld = '1,074.50';
  const { paReciprocitySources: _proof, ...input } = pa.input as TaxYearInput & { paReciprocitySources?: PAReciprocitySources };
  const confirmed = confirmGuidedPAReciprocitySources(input as TaxYearInput, { ...(pa.input.paResidencySources as PAResidencySources), sourceFactsConfirmed: null },
    { ...proof, sourceFactsConfirmed: null });
  expect(confirmed.reciprocitySources.originals.map(row => row.actualPAWithheld)).toEqual(['1074.50']);
  expect(confirmed.residencySources.sourceFactsConfirmed).toBe(true);
});

it('confirms the reciprocity proof when the PA payroll amounts are displayed grouped after blur (35,000)', async () => {
  // Spec: state/pa-oh-reciprocal-pairs.yaml guided-2b-grouped-payroll. Found by the keyboard-only 2B journey: tabbing past a
  // payroll amount saves 35,000; the residency confirmation ungroups it, so the reciprocity segment must carry the same amounts.
  const { confirmGuidedPAReciprocitySources } = await import('@/lib/guided-pa-reciprocity-facts');
  const { pa } = ohioResidentPennsylvaniaCommuter2025();
  const residency = structuredClone(pa.input.paResidencySources as PAResidencySources);
  for (const wage of residency.wages) for (const period of wage.payroll) Object.assign(period, { grossCompensation: '35,000', paServicesCompensation: '35,000' });
  const { paReciprocitySources: proof, ...input } = pa.input as TaxYearInput & { paReciprocitySources: PAReciprocitySources };
  const confirmed = confirmGuidedPAReciprocitySources(input as TaxYearInput, { ...residency, sourceFactsConfirmed: null }, { ...proof, sourceFactsConfirmed: null });
  const payroll = (rows: Array<{ grossCompensation: string; paServicesCompensation: string; outsidePAServicesCompensation: string } | undefined>) =>
    rows.map(row => [row?.grossCompensation, row?.paServicesCompensation, row?.outsidePAServicesCompensation]);
  expect(payroll(confirmed.reciprocitySources.segments.map(segment => segment.actualPayroll))).toEqual([['35000', '35000', '0']]);
  expect(payroll(confirmed.residencySources.wages.flatMap(wage => wage.payroll))).toEqual([['35000', '35000', '0']]);
  // pair-2b-2025: line 13 1,074.50 -> 1,075 refunded.
  const result = calculatePAOrdinaryReturn({ ...input, paResidencySources: confirmed.residencySources, paReciprocitySources: confirmed.reciprocitySources } as TaxYearInput,
    pa.facts, pa.sources);
  expect([result.pa40.stateWithholding, result.pa40.netOverpayment].map(value => value.toFixed())).toEqual(['1075', '1075']);
});
