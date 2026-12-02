// Spec: spec/state/pa-oh-reciprocal-pairs.yaml browser-1b-2025. A full-year PA resident whose employer withheld Ohio tax
// (2,000.60) in error enters the Ohio refund records in the ordinary PA completion panel, confirms, reviews, saves and reopens.
import Decimal from 'decimal.js';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { journeyActor, type JourneyActor, type JourneyMode } from './helpers/journey-actor';
import { distribution, savedGuidedState, seedGuidedState, startGuidedReturn } from './helpers/journey-distribution';
import { paResidentOhioRefundBrowserState } from '../../../tests/fixtures/pa-oh-reciprocal-browser';

const required = <T,>(value: T | null | undefined): T => { if (value == null) throw new Error('Fictional source required'); return value; };
function control(page: Page, label: string): Locator { return page.locator('label').filter({ has: page.getByText(label, { exact: true }) }).locator('input,select'); }
const completion = async (page: Page, id: string) => required((await savedGuidedState(page, id)).sectionData['state-return']?.paOrdinaryReturnCompletionSources);
async function clickProgress(page: Page, actor: JourneyActor, name: RegExp) {
  const step = page.locator('.guided-progress-step').filter({ hasText: name });
  const target = await step.evaluate(node => node.tagName === 'BUTTON') ? step : step.getByRole('button').first();
  if (actor.mode === 'pointer') await target.evaluate(node => node.scrollIntoView({ block: 'center', inline: 'center' }));
  await actor.press(target);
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

const journeys: Array<{ viewport: { width: number; height: number }; mode: JourneyMode }> = [
  { viewport: { width: 1280, height: 900 }, mode: 'pointer' }, { viewport: { width: 390, height: 844 }, mode: 'pointer' },
  { viewport: { width: 1280, height: 900 }, mode: 'keyboard' },
];

for (const { viewport, mode } of journeys) test.describe(`PA resident Ohio refund (1B) at ${viewport.width}px${mode === 'keyboard' ? ', keyboard only' : ''} (${distribution})`, () => {
  test('enters the Ohio refund records, confirms, reviews, saves and reopens', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-03-02T12:00:00'));
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    test.info().annotations.push({ type: 'distribution', description: distribution }, { type: 'input', description: mode });
    const actor = journeyActor(page, mode);
    const id = await startGuidedReturn(page);
    await seedGuidedState(page, id, paResidentOhioRefundBrowserState());

    const region = page.getByRole('group', { name: 'Ohio tax withheld in error' }).or(page.locator('[aria-label="Ohio tax withheld in error"]'));
    await actor.press(page.getByRole('button', { name: 'Add Ohio withholding refund records', exact: true }));
    await actor.press(page.getByRole('button', { name: 'Add Ohio refund W-2', exact: true }));
    for (const [label, value] of records) await actor.enter(control(page, label), value);
    // Tabbing past the confirmed PA amounts leaves both PA packets confirmed (PA lane fix 38738140; before it, keyboard
    // traversal saved grouped amounts and cleared both confirmations).
    const traversed = required((await savedGuidedState(page, id)).sectionData['state-return']);
    expect([traversed.paResidencySources?.sourceFactsConfirmed, traversed.paOrdinaryReturnFacts?.sourceFactsConfirmed]).toEqual([true, true]);
    await actor.press(page.getByRole('button', { name: 'Confirm Ohio refund records', exact: true }));
    await expect(region.first()).toContainText('Ohio refund records confirmed.');
    // guided-1b-ohio-attachments: Ohio 2025 IT 1040 booklet pages 5 and 17.
    await expect(region.first()).toContainText('complete the Schedule of Ohio Withholding and include copies of the W-2s that show the Ohio tax withheld');
    await actor.press(page.getByRole('button', { name: 'Confirm actual PA completion sources after the last edit', exact: true }));
    await expect.poll(async () => (await completion(page, id)).sourceFactsConfirmed).toBe(true);
    const confirmed = await completion(page, id);
    const packet = required(confirmed.otherStateTaxes.reciprocalOhioRefundSources);
    expect(packet.originals.map(proof => [proof.originalIndex, new Decimal(proof.ohioWithheld).toFixed()])).toEqual([[0, '2000.6']]);
    // pair-1b-2025: PA tax 1,842 with no PA withholding or G-L credit; REV-1630 77; 1,919 due.
    const summary = paSummary(page);
    await expect(summary).toHaveCount(1);
    await expect(summary).toContainText('$1,842');
    await expect(summary).toContainText('$1,919');

    await actor.press(page.locator('.guided-nav').getByRole('button', { name: 'Continue', exact: true }));
    await clickProgress(page, actor, /^Review & Summary$/);
    const review = page.locator('.guided-review-card').filter({ has: page.getByText('Pennsylvania (PA)', { exact: true }) });
    await expect(review).toHaveCount(1);
    await expect(review).toContainText('$1,842');

    await clickProgress(page, actor, /^State Return$/);
    await page.reload();
    expect(await completion(page, id)).toEqual(confirmed);
    await expect(control(page, 'Ohio refund requested')).toHaveValue('2001');
    await page.goto('/');
    await page.goto(`/returns/${id}`);
    expect(await completion(page, id)).toEqual(confirmed);
    await expect(control(page, 'Ohio Schedule of Adjustments line 14 deduction')).toHaveValue('60000');
    await expect(paSummary(page)).toContainText('$1,919');
    expect(errors).toEqual([]);
    if (mode === 'keyboard') test.info().annotations.push({ type: 'tab-presses', description: String(actor.tabs) });
  });
});
