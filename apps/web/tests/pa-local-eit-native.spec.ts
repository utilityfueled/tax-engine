// Spec: spec/state/pa-local-eit-final-return.yaml#guided-interview, #guided-payments (round three item f).
// Fictional Cheltenham (460301, 1.5%) resident, Abington work site: Box 16 30,000 -> line 9 450; Box 19 475 -> line 10 475;
// a 50 estimated payment -> line 11 50, line 13 525, refund 75 (hand-derived).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { guidedPAW2Complete } from '../../../tests/fixtures/guided-pa-w2-complete';
import { buildSectionRoute, type GuidedFlowState } from '../src/lib/guided-interview-flow';

function control(page: Page, label: string): Locator {
  return page.locator('label').filter({ has: page.getByText(label, { exact: true }) }).locator('input,select');
}
async function enter(page: Page, label: string, value: string) {
  const field = control(page, label);
  await expect(field).toHaveCount(1);
  if (await field.evaluate(node => node.tagName) === 'SELECT') await field.selectOption(value);
  else { await field.fill(value); await field.press('Tab'); }
}
async function local(page: Page, id: string) {
  const state = await page.evaluate(id => JSON.parse(localStorage.getItem(`tax-engine.guided-flow-state.v1:${id}`) ?? 'null') as GuidedFlowState | null, id);
  return state?.sectionData['state-return']?.paLocalEITSources;
}
const panel = (page: Page) => page.getByRole('region', { name: 'Pennsylvania local earned income tax', exact: true });
const result = (page: Page) => page.getByRole('region', { name: 'Local return CHELTENHAM TWP', exact: true });
const confirm = 'Confirm local earned income tax records';
const w2 = 'W-2 1 (Fictional Complete W2 Employer) row 1';

async function seed(page: Page) {
  const f = guidedPAW2Complete('PA', { locality: 'ABINGTON TWP', wages: '30000', withheld: '475.00' }), state = structuredClone(f.state);
  expect(state.sectionData['state-return']).not.toHaveProperty('paLocalEITSources');
  const route = buildSectionRoute(state.segmentation), index = route.findIndex(section => section.id === 'state-return');
  if (index < 0) throw Error('The state interview route is required');
  state.phase = 'interview'; state.currentSectionIndex = index;
  // Reachable review steps; every local fact starts absent and is entered through the UI.
  state.completedSections = route.map(section => section.id);
  await page.goto('/returns/new');
  await expect(page).toHaveURL(/\/returns\/(?!new(?:[/?#]|$))[a-z0-9-]+(?:\?create=1)?$/i);
  const id = new URL(page.url()).pathname.split('/').at(-1);
  if (!id || id === 'new') throw Error('A distinct local synthetic workspace is required');
  await expect.poll(() => page.evaluate(id => Boolean(JSON.parse(localStorage.getItem('tax-engine.return-workspaces.v1') ?? '{}').workspaces?.[id]), id)).toBe(true);
  await page.evaluate(({ id, state }) => {
    localStorage.setItem(`tax-engine:guided-mode:${id}`, 'true');
    localStorage.setItem(`tax-engine.guided-flow-state.v1:${id}`, JSON.stringify(state));
  }, { id, state });
  await page.reload();
  return id;
}
async function expectRefund(page: Page) {
  const r = result(page);
  await expect(r).toBeVisible();
  await expect(r).toContainText('File with Berkheimer Tax Administrator');
  for (const [label, value] of [['Local tax (line 9)', '$450'], ['Allowed withholding (line 10)', '$475'], ['Total payments and credits (line 13)', '$525'], ['Refund (line 14)', '$75'], ['Total amount due (line 19)', '$0']]) {
    await expect(r.locator('.guided-ticker-breakdown-row').filter({ has: page.getByText(label, { exact: true }) }).locator('.guided-ticker-breakdown-value')).toHaveText(value);
  }
}

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`PA local earned income tax at ${viewport.width}px`, () => {
    test('enters the Act 32 records, keeps unknown distinct from zero, confirms by keyboard and reopens', async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      const errors: string[] = [], requests: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('request', request => requests.push(request.url() + '\n' + (request.postData() ?? '')));
      const id = await seed(page);
      await panel(page).getByRole('button', { name: 'Add local earned income tax records', exact: true }).click();
      await page.getByRole('button', { name: 'Add residence', exact: true }).click();
      const options = await control(page, 'Residence 1 municipality (PSD code)').locator('option').evaluateAll(nodes => nodes.map(node => (node as HTMLOptionElement).value).filter(Boolean));
      expect(options).toContain('460301');
      for (const [label, value] of [
        ['Local records reference', 'Fictional complete local records'],
        ['Residence calendar reference', 'Fictional residence calendar'],
        ['Residence 1 municipality (PSD code)', '460301'],
        ['Residence 1 lived there from', '2025-01-01'],
        ['Residence 1 lived there through', '2025-12-31'],
        ['Residence 1 address record reference', 'Fictional lease'],
      ]) await enter(page, label, value);
      await page.getByRole('button', { name: 'Copy local rows from my W-2s', exact: true }).click();
      await expect(control(page, `${w2} Box 19 local tax withheld`)).toHaveValue('475.00');
      for (const [label, value] of [
        [`${w2} tax type`, 'act32_eit'],
        [`${w2} work location (PSD code)`, '460101'],
        [`${w2} classification reference`, 'Fictional work-site letter'],
        ['Income scope reference', 'Fictional income scope'],
        ['My only earned income is W-2 compensation', 'true'],
        ['I have no unreimbursed employee business expenses', 'true'],
        ['I have no other earned income (tips not on a W-2, 1099-MISC, Form 8919)', 'true'],
        ['I have no business net profits or losses (Schedule C, F, 1099-NEC, K-1)', 'true'],
        ['I paid no out-of-state local tax and claim no Act 172 credit', 'true'],
        ['Collector account reference', 'Fictional collector account'],
        ['I listed every local payment and credit from the collector account', 'true'],
        ['If I overpaid', 'refund'],
        ['Return status', 'expected'],
        ['Filing date', '2026-04-15'],
      ]) await enter(page, label, value);
      // Unknown payments answer is not none.
      await page.getByRole('button', { name: confirm, exact: true }).click();
      await expect(panel(page)).toContainText('unknown is not none');
      expect((await local(page, id))?.sourceFactsConfirmed).toBeNull();
      await enter(page, 'Local estimated payments or prior-year credit', 'some');
      await page.getByRole('button', { name: 'Add estimated payment', exact: true }).click();
      for (const [label, value] of [
        ['Estimated payment 1 municipality', '460301'],
        ['Estimated payment 1 date', '2025-04-15'],
        ['Estimated payment 1 confirmation or check number', 'PRIVATE-PA-LOCAL-EST-1'],
      ]) await enter(page, label, value);
      // Blank amount is unknown, never zero.
      await page.getByRole('button', { name: confirm, exact: true }).click();
      await expect(panel(page)).toContainText('Estimated payment 1 amount is unknown');
      await expect(result(page)).toHaveCount(0);
      await control(page, 'Estimated payment 1 amount').scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`pa-local-unknown-${viewport.width}.png`) });
      await enter(page, 'Estimated payment 1 amount', '50');
      const button = page.getByRole('button', { name: confirm, exact: true });
      await button.focus();
      await expect(button).toBeFocused();
      await button.press('Enter');
      await expect.poll(async () => (await local(page, id))?.sourceFactsConfirmed).toBe(true);
      await expectRefund(page);
      await result(page).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`pa-local-confirmed-${viewport.width}.png`) });

      // Reopen from local storage; the confirmed records and the result come back unchanged.
      const saved = await local(page, id);
      await page.goto('/'); await page.goto(`/returns/${id}`);
      await expectRefund(page);
      expect(await local(page, id)).toEqual(saved);
      await page.locator('.guided-progress-steps').getByRole('button', { name: 'Review & Summary', exact: true }).click();
      const review = page.getByRole('region', { name: 'Local earned income tax final review', exact: true });
      await expect(review).toContainText('CHELTENHAM TWP (460301), 2025-01-01 through 2025-12-31 — Berkheimer Tax Administrator');
      await expect(review).toContainText('$75');
      await review.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`pa-local-review-${viewport.width}.png`) });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(errors).toEqual([]);
      for (const secret of ['PRIVATE-PA-LOCAL-EST-1', 'Fictional lease']) expect(requests.join('\n')).not.toContain(secret);
      await testInfo.attach('browser-checks', { body: JSON.stringify({ viewport, consoleErrors: errors.length, requestCount: requests.length, line9: '450', line10: '475', line13: '525', refund: '75' }), contentType: 'application/json' });
    });
  });
}
