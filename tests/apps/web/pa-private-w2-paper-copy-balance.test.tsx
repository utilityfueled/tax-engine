// @vitest-environment jsdom
// Spec: spec/state/pa-ordinary-w2-private-paper.yaml.
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { PennsylvaniaW2PaperCopy } from '@/components/pennsylvania-w2-paper-copy';
import { createWorkspaceRecord } from '@/lib/workspace-storage';
import { ordinaryW2Interview } from '../../guided-interview/ordinary-w2-paper';
import { paMoverNonresidentFixture } from '../../fixtures/pa-ordinary-movers-nonresidents';
import { mountGuidedPanel } from './guided-panel-dom';

afterEach(() => vi.useRealTimers());

function savedState(remaining: { status: 'expected_payment' | 'no_remaining_tax'; amountAppliedToTax?: string }) {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = 'PA';
  const { facts } = paMoverNonresidentFixture('inbound');
  facts.timing = { ...facts.timing, kind: 'expected', date: '2026-04-15', asOfDate: '2026-04-10',
    remainingTaxPayment: { ...remaining, sourceReference: 'Fictional planned payment', ...(remaining.amountAppliedToTax ? { date: '2026-04-15' } : {}) } };
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '', paOrdinaryReturnFacts: facts };
  const workspace = createWorkspaceRecord('pa-paper-copy-balance');
  workspace.returnSummary.targetTaxYear = 2025;
  return { state, workspace };
}

it('asks for the separate myPATH balance payment before preparing the private PA-40', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 3, 10, 12));
  const { state, workspace } = savedState({ status: 'expected_payment', amountAppliedToTax: '136' });
  const panel = await mountGuidedPanel(<PennsylvaniaW2PaperCopy state={state} workspace={workspace} cacheWorkspaceId="pa-paper-copy-balance" templateURL="/blank.pdf" />);
  try {
    const text = panel.container.textContent ?? '';
    expect(text).toContain('part-year resident or nonresident of Pennsylvania');
    expect(text).toContain('I will pay the $136 balance due separately through myPATH by April 15, 2026.');
    const button = [...panel.container.querySelectorAll('button')].find(row => row.textContent?.includes('Prepare PA-40'));
    const boxes = [...panel.container.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    expect(boxes).toHaveLength(2);
    // The final print-details confirmation follows every other choice.
    await act(async () => boxes[1]?.click());
    expect(button?.hasAttribute('disabled')).toBe(true);
    await act(async () => boxes[0]?.click());
    expect(button?.hasAttribute('disabled')).toBe(true);
    await act(async () => boxes[1]?.click());
    expect(button?.hasAttribute('disabled')).toBe(false);
  } finally {
    await panel.dispose();
  }
});

it('omits the payment confirmation for a one-dollar or no balance', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 3, 10, 12));
  for (const remaining of [{ status: 'expected_payment' as const, amountAppliedToTax: '1' }, { status: 'no_remaining_tax' as const }]) {
    const { state, workspace } = savedState(remaining);
    const panel = await mountGuidedPanel(<PennsylvaniaW2PaperCopy state={state} workspace={workspace} cacheWorkspaceId="pa-paper-copy-balance" templateURL="/blank.pdf" />);
    try {
      expect(panel.container.textContent).not.toMatch(/balance due separately/);
      expect(panel.container.querySelectorAll('input[type=checkbox]')).toHaveLength(1);
    } finally {
      await panel.dispose();
    }
  }
});

it("keeps a separate myPATH payment out of a late withholding refund", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12));
  const { state, workspace } = savedState({ status: "no_remaining_tax" });
  const facts = state.sectionData["state-return"]?.paOrdinaryReturnFacts;
  if (!facts) throw new Error("Missing test facts");
  Object.assign(facts.timing, { date: "2026-12-03", asOfDate: "2026-12-03" });
  facts.disposition = { kind: "allocation", sourceReference: "Fictional $120 refund request", refundRequested: "120", nextYearCreditRequested: "0", donations: [] };
  const panel = await mountGuidedPanel(<PennsylvaniaW2PaperCopy state={state} workspace={workspace} cacheWorkspaceId={workspace.id} templateURL="/blank.pdf" />);
  try {
    expect(panel.container.textContent).not.toContain("pay the $5 late filing penalty separately");
    expect(panel.container.querySelectorAll("input[type=checkbox]")).toHaveLength(1);
  } finally { await panel.dispose(); }
});
