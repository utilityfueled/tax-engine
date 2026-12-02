// Spec: spec/state/pa-oh-reciprocal-pairs.yaml browser-1b-2025. A full-year PA resident whose employer withheld Ohio tax
// (2,000.60) in error enters the Ohio refund records in the ordinary PA completion panel, confirms, reviews, saves and reopens.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { GuidedFlowState } from '../src/lib/guided-interview-flow';
import { paResidentOhioRefundBrowserState } from '../../../tests/fixtures/pa-oh-reciprocal-browser';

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
const completion = async (page: Page, id: string) => required((await saved(page, id)).sectionData['state-return']?.paOrdinaryReturnCompletionSources);
async function clickProgress(page: Page, name: RegExp) {
  const target = page.locator('.guided-progress-step').filter({ hasText: name });
  await target.evaluate(node => node.scrollIntoView({ block: 'center', inline: 'center' }));
  await target.click();
}
function paSummary(page: Page) { return page.locator('.guided-section-transition .guided-ticker-breakdown').filter({ has: page.getByText('Pennsylvania (PA)', { exact: true }) }); }

const records = [
  ['Ohio refund records tax year', '2025'], ['Ohio refund records reference', 'Fictional Ohio reciprocal refund records'],
  ['Ohio refund W-2 1 current W-2', '0'], ['Ohio refund W-2 1 reference', 'Fictional W-2 Ohio row and employer statement'],
  ['Ohio refund W-2 1 Ohio tax withheld', '2,000.60'], ['Ohio refund W-2 1 records checked', 'true'],
  ['Ohio refund W-2 1 employee pay only', 'true'], ['Ohio refund W-2 1 Ohio work while a Pennsylvania resident', 'true'],
  ['Ohio refund W-2 1 employer ownership', 'not_pass_through_owner'], ['Ohio IT 1040 refund claim tax year', '2025'],
  ['Ohio IT 1040 refund claim reference', 'Fictional Ohio IT 1040 nonresident refund return'], ['Ohio refund claim form', 'IT 1040'],
  ['Ohio refund claim residency', 'nonresident'], ['Ohio refund claim status', 'will_file'], ['Ohio refund claim has no other Ohio income', 'true'],
  ['Ohio Schedule of Adjustments line 14 deduction', '60000'], ['Ohio refund requested', '2001'],
] as const;

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) test.describe(`PA resident Ohio refund (1B) at ${viewport.width}px`, () => {
  test('enters the Ohio refund records, confirms, reviews, saves and reopens', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-03-02T12:00:00'));
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/returns/new');
    await expect(page).toHaveURL(/\/returns\/(?!new(?:[/?#]|$))[a-z0-9-]+(?:\?create=1)?$/i);
    const id = required(new URL(page.url()).pathname.split('/').at(-1));
    await expect.poll(() => page.evaluate(id => Boolean(JSON.parse(localStorage.getItem('tax-engine.return-workspaces.v1') ?? '{}').workspaces?.[id]), id)).toBe(true);
    const state = paResidentOhioRefundBrowserState();
    await page.evaluate(({ id, state }) => { localStorage.setItem(`tax-engine:guided-mode:${id}`, 'true'); localStorage.setItem(`tax-engine.guided-flow-state.v1:${id}`, JSON.stringify(state)); }, { id, state });
    await page.reload();

    const region = page.getByRole('group', { name: 'Ohio tax withheld in error' }).or(page.locator('[aria-label="Ohio tax withheld in error"]'));
    await page.getByRole('button', { name: 'Add Ohio withholding refund records', exact: true }).click();
    await page.getByRole('button', { name: 'Add Ohio refund W-2', exact: true }).click();
    for (const [label, value] of records) await enter(page, label, value);
    await page.getByRole('button', { name: 'Confirm Ohio refund records', exact: true }).click();
    await expect(region.first()).toContainText('Ohio refund records confirmed.');
    await page.getByRole('button', { name: 'Confirm actual PA completion sources after the last edit', exact: true }).click();
    await expect.poll(async () => (await completion(page, id)).sourceFactsConfirmed).toBe(true);
    const confirmed = await completion(page, id);
    const packet = required(confirmed.otherStateTaxes.reciprocalOhioRefundSources);
    expect(packet.originals.map(proof => [proof.originalIndex, Number(proof.ohioWithheld)])).toEqual([[0, 2000.6]]);
    // pair-1b-2025: PA tax 1,842 with no PA withholding or G-L credit; REV-1630 77; 1,919 due.
    const summary = paSummary(page);
    await expect(summary).toHaveCount(1);
    await expect(summary).toContainText('$1,842');
    await expect(summary).toContainText('$1,919');

    await page.locator('.guided-nav').getByRole('button', { name: 'Continue', exact: true }).click();
    await clickProgress(page, /^Review & Summary$/);
    const review = page.locator('.guided-review-card').filter({ has: page.getByText('Pennsylvania (PA)', { exact: true }) });
    await expect(review).toHaveCount(1);
    await expect(review).toContainText('$1,842');

    await clickProgress(page, /^State Return$/);
    await page.reload();
    expect(await completion(page, id)).toEqual(confirmed);
    await expect(control(page, 'Ohio refund requested')).toHaveValue('2001');
    await page.goto('/');
    await page.goto(`/returns/${id}`);
    expect(await completion(page, id)).toEqual(confirmed);
    await expect(control(page, 'Ohio Schedule of Adjustments line 14 deduction')).toHaveValue('60000');
    await expect(paSummary(page)).toContainText('$1,919');
    expect(errors).toEqual([]);
  });
});
