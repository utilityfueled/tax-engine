// Spec: spec/state/pa-oh-reciprocal-pairs.yaml browser-2b-2025. An Ohio resident whose PA employer withheld PA tax (1,074.50)
// enters the PA reciprocity refund proof in the ordinary PA panel, confirms both packets, reviews, saves and reopens.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { GuidedFlowState } from '../src/lib/guided-interview-flow';
import { ohioResidentPARefundBrowserState } from '../../../tests/fixtures/pa-oh-reciprocal-browser';

const required = <T,>(value: T | null | undefined): T => { if (value == null) throw new Error('Fictional source required'); return value; };
function control(page: Page, label: string): Locator { return page.locator('label').filter({ has: page.getByText(label, { exact: true }) }).locator('input,select'); }
async function enter(page: Page, label: string, value: string) {
  const field = control(page, label);
  if (await field.evaluate(node => node.tagName) === 'SELECT') await field.selectOption(value);
  else { await field.fill(value); await field.press('Tab'); }
}
async function saved(page: Page, id: string): Promise<GuidedFlowState> {
  return page.evaluate(id => { const value = localStorage.getItem(`tax-engine.guided-flow-state.v1:${id}`); if (!value) throw Error('Saved guided state required'); return JSON.parse(value) as GuidedFlowState; }, id);
}
const stateReturn = async (page: Page, id: string) => required((await saved(page, id)).sectionData['state-return']);
async function clickProgress(page: Page, name: RegExp) {
  const target = page.locator('.guided-progress-step').filter({ hasText: name });
  await target.evaluate(node => node.scrollIntoView({ block: 'center', inline: 'center' }));
  await target.click();
}
function paSummary(page: Page) { return page.locator('.guided-section-transition .guided-ticker-breakdown').filter({ has: page.getByText('Pennsylvania (PA)', { exact: true }) }); }

const proof = [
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
] as const;

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) test.describe(`Ohio resident PA refund (2B) at ${viewport.width}px`, () => {
  test('enters the PA reciprocity refund proof, confirms, reviews, saves and reopens', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-03-02T12:00:00'));
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/returns/new');
    await expect(page).toHaveURL(/\/returns\/(?!new(?:[/?#]|$))[a-z0-9-]+(?:\?create=1)?$/i);
    const id = required(new URL(page.url()).pathname.split('/').at(-1));
    await expect.poll(() => page.evaluate(id => Boolean(JSON.parse(localStorage.getItem('tax-engine.return-workspaces.v1') ?? '{}').workspaces?.[id]), id)).toBe(true);
    const state = ohioResidentPARefundBrowserState();
    await page.evaluate(({ id, state }) => { localStorage.setItem(`tax-engine:guided-mode:${id}`, 'true'); localStorage.setItem(`tax-engine.guided-flow-state.v1:${id}`, JSON.stringify(state)); }, { id, state });
    await page.reload();

    await page.getByRole('button', { name: 'Add reciprocal employee sources', exact: true }).click();
    await page.getByRole('button', { name: 'Add covered reciprocal W-2 original', exact: true }).click();
    await page.getByRole('button', { name: 'Add actual reciprocal employee segment', exact: true }).click();
    for (const [label, value] of proof) await enter(page, label, value);
    await page.getByRole('button', { name: 'Confirm both actual PA and reciprocal source packets', exact: true }).click();
    await expect(page.getByText('Both actual source packets confirmed after the last edit.', { exact: true })).toBeVisible();
    await expect.poll(async () => (await stateReturn(page, id)).paReciprocitySources?.sourceFactsConfirmed).toBe(true);
    // Confirming the residency and reciprocity packets reopens the dependent return facts and completion records; reconfirm them in order.
    await page.getByRole('button', { name: 'Confirm all actual PA return sources after the last edit', exact: true }).click();
    await expect.poll(async () => (await stateReturn(page, id)).paOrdinaryReturnFacts?.sourceFactsConfirmed).toBe(true);
    await page.getByRole('button', { name: 'Confirm actual PA completion sources after the last edit', exact: true }).click();
    await expect.poll(async () => (await stateReturn(page, id)).paOrdinaryReturnCompletionSources?.sourceFactsConfirmed).toBe(true);
    const confirmed = await stateReturn(page, id);
    expect(confirmed.paResidencySources?.sourceFactsConfirmed).toBe(true);
    expect(required(confirmed.paReciprocitySources).originals.map(row => [row.originalIndex, row.actualPAWithheld, row.refundRequested])).toEqual([[0, '1074.50', true]]);
    // pair-2b-2025: PA-40 nonresident, line 1a 0, tax 0, line 13 1,074.50 -> 1,075, refund 1,075.
    const summary = paSummary(page);
    await expect(summary).toHaveCount(1);
    await expect(summary).toContainText('$1,075');

    await page.locator('.guided-nav').getByRole('button', { name: 'Continue', exact: true }).click();
    await clickProgress(page, /^Review & Summary$/);
    const review = page.locator('.guided-review-card').filter({ has: page.getByText('Pennsylvania (PA)', { exact: true }) });
    await expect(review).toHaveCount(1);
    await expect(review).toContainText('$1,075');

    await clickProgress(page, /^State Return$/);
    await page.reload();
    expect((await stateReturn(page, id)).paReciprocitySources).toEqual(confirmed.paReciprocitySources);
    await expect(control(page, 'Original 1 actual PA withholding, including known zero')).toHaveValue('1074.50');
    await page.goto('/');
    await page.goto(`/returns/${id}`);
    const reopened = await stateReturn(page, id);
    expect([reopened.paResidencySources, reopened.paReciprocitySources]).toEqual([confirmed.paResidencySources, confirmed.paReciprocitySources]);
    await expect(paSummary(page)).toContainText('$1,075');
    expect(errors).toEqual([]);
  });
});
