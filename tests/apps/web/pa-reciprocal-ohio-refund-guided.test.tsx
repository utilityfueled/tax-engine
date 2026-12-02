// @vitest-environment jsdom
// Spec: state/pa-reciprocal-ohio-refund.yaml guided-intake. A full-year PA resident whose employer withheld Ohio tax in
// error enters the Ohio refund records in the PA completion panel, confirms, saves, reopens and calculates the PA-40.
import Decimal from 'decimal.js';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PAOrdinaryReturnCompletionDetails } from '@/components/guided-interview/pa-ordinary-return-completion-details';
import { calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return';
import { loadGuidedFlowState, saveGuidedFlowState } from '@/lib/guided-interview-flow';
import type { GuidedPAOrdinaryReturnCompletionSources } from '@/lib/guided-pa-ordinary-return-completion';
import { paResidentOhioCommuter2025 } from '../../fixtures/pa-oh-reciprocal-pairs';
import { startCompleteInterview } from '../../guided-interview/complete-facts';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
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
const region = (el: HTMLElement) => el.querySelector('[aria-label="Ohio tax withheld in error"]')?.textContent ?? '';

it('enters, confirms, saves, reopens and calculates the PA resident Ohio refund cohort', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const { pa } = paResidentOhioCommuter2025();
  const { reciprocalOhioRefundSources: fixturePacket, ...otherWithoutPacket } = pa.sources.otherStateTaxes;
  let latest: GuidedPAOrdinaryReturnCompletionSources | undefined = { ...pa.sources, sourceFactsConfirmed: null,
    otherStateTaxes: otherWithoutPacket } as unknown as GuidedPAOrdinaryReturnCompletionSources;
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  function Harness() {
    const [data, set] = useState(latest);
    return <PAOrdinaryReturnCompletionDetails originalInput={pa.input} ordinaryFacts={pa.facts} data={data} onChange={next => { latest = next; set(next); }} />;
  }
  await act(async () => root.render(<Harness />));
  try {
    await act(async () => button(el, 'Add Ohio withholding refund records').click());
    await act(async () => button(el, 'Add Ohio refund W-2').click());
    for (const [label, value] of [
      ['Ohio refund records tax year', '2025'], ['Ohio refund records reference', 'Fictional Ohio reciprocal refund records'],
      ['Ohio refund W-2 1 current W-2', '0'], ['Ohio refund W-2 1 reference', 'Fictional W-2 Ohio row and employer statement'],
      ['Ohio refund W-2 1 Ohio tax withheld', '2,000.60'], ['Ohio refund W-2 1 records checked', 'true'],
      ['Ohio refund W-2 1 employee pay only', 'true'], ['Ohio refund W-2 1 Ohio work while a Pennsylvania resident', 'true'],
      ['Ohio refund W-2 1 employer ownership', 'not_pass_through_owner'], ['Ohio IT 1040 refund claim tax year', '2025'],
      ['Ohio IT 1040 refund claim reference', 'Fictional Ohio IT 1040 nonresident refund return'], ['Ohio refund claim form', 'IT 1040'],
      ['Ohio refund claim residency', 'nonresident'], ['Ohio refund claim status', 'will_file'], ['Ohio refund claim has no other Ohio income', 'true'],
      ['Ohio Schedule of Adjustments line 14 deduction', '60000'], ['Ohio refund requested', '2000'],
    ] as const) await act(async () => setControl(el, label, value));
    // A refund that is not the whole-dollar Ohio withholding (2000.60 -> 2001) is refused with the calculator's message.
    await act(async () => button(el, 'Confirm Ohio refund records').click());
    expect(region(el)).toContain('the Ohio refund must equal the actual Ohio withholding in whole dollars');
    await act(async () => setControl(el, 'Ohio refund requested', '2001'));
    expect(region(el)).toContain('Ohio refund records need confirmation.');
    await act(async () => button(el, 'Confirm Ohio refund records').click());
    expect(region(el)).toContain('Ohio refund records confirmed.');
    await act(async () => button(el, 'Confirm actual PA completion sources after the last edit').click());
    expect(el.textContent).toContain('Actual completion originals confirmed after the last edit.');
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
  // The confirmed records match the reviewed fixture packet for the same facts.
  const packet = latest?.otherStateTaxes.reciprocalOhioRefundSources;
  expect(packet?.originals.map(proof => [proof.originalIndex, new Decimal(proof.ohioWithheld).toFixed(), proof.employerOwnership])).toEqual(
    fixturePacket?.originals.map(proof => [proof.originalIndex, new Decimal(proof.ohioWithheld).toFixed(), proof.employerOwnership]));
  expect(packet?.ohioRefundClaim).toEqual(fixturePacket?.ohioRefundClaim);

  // Save the guided state, reopen it from storage and calculate the PA-40 from the reopened records.
  const state = startCompleteInterview({ filingStatus: 'single', stateCode: 'PA', incomeTypes: ['w2-wages'], lifeEvents: [] }, 2025);
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '', paOrdinaryReturnCompletionSources: latest };
  expect(saveGuidedFlowState(window.localStorage, 'fictional-pa-ohio-refund', state)).toBe(true);
  const reopened = loadGuidedFlowState(window.localStorage, 'fictional-pa-ohio-refund')?.sectionData['state-return']?.paOrdinaryReturnCompletionSources;
  const result = calculatePAOrdinaryReturn(pa.input, pa.facts, reopened);
  // Spec pair-1b-2025: PA tax 1842, no PA withholding or G-L credit, REV-1630 77, due 1919; Ohio line 14 60000 and refund 2001.
  expect([result.pa40.taxLiability, result.pa40.stateWithholding, result.pa40.residentCredit, result.pa40.totalAmountDue].map(value => value.toFixed()))
    .toEqual(['1842', '0', '0', '1919']);
  expect([result.reciprocalOhioRefund?.ohioReciprocityWages.toFixed(), result.reciprocalOhioRefund?.expectedOhioRefund.toFixed()]).toEqual(['60000', '2001']);
  expect(result.readiness.filingEligible).toBe(false);
});
