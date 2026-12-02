// Spec: spec/state/pa-oh-reciprocal-pairs.yaml browser-keyboard-2025. Found by the keyboard-only 1B/2B journeys: tabbing
// past a confirmed PA payroll amount, without typing, rewrites it with grouping commas and clears the confirmation.
// CurrencyField's blur reformat sends onChange whenever the display differs (components/guided-interview/currency-field.tsx:78-82)
// and the PA residency panel treats every change as an edit (components/guided-interview/pa-residency-details.tsx:58, :157-159).
import { expect, test } from '@playwright/test';
import { paResidentOhioRefundBrowserState } from '../../../tests/fixtures/pa-oh-reciprocal-browser';
import { tabTo } from './helpers/journey-actor';
import { distribution, savedGuidedState, seedGuidedState, startGuidedReturn } from './helpers/journey-distribution';

test.fixme('tabbing past a confirmed PA payroll amount keeps the amount and the confirmation', async ({ page }) => {
  // Fails today (run 2026-12-02 against the self-host build of 7ca962f0: saved "60,000.25"). Reported to the coordinator:
  // a keyboard-only taxpayer cannot move through the PA residency panel without unconfirming it. Remove fixme once focus
  // and blur without an edit leave the saved packet unchanged.
  test.info().annotations.push({ type: 'distribution', description: distribution });
  await page.clock.setFixedTime(new Date('2026-03-02T12:00:00'));
  await page.setViewportSize({ width: 1280, height: 900 });
  const id = await startGuidedReturn(page);
  await seedGuidedState(page, id, paResidentOhioRefundBrowserState());
  const before = (await savedGuidedState(page, id)).sectionData['state-return']?.paResidencySources;
  expect(before?.sourceFactsConfirmed).toBe(true);
  expect(before?.wages[0]?.payroll[0]?.grossCompensation).toBe('60000.25');
  const gross = page.locator('label').filter({ has: page.getByText('Payroll 1 segment 1 actual gross', { exact: true }) }).locator('input');
  // Reach the field by Tab only and leave it by Tab: it gains and loses focus with no key typed into it.
  await tabTo(page, gross, { tabs: 0 });
  await page.keyboard.press('Tab');
  await expect(gross).not.toBeFocused();
  const after = (await savedGuidedState(page, id)).sectionData['state-return']?.paResidencySources;
  expect(after?.wages[0]?.payroll[0]?.grossCompensation).toBe('60000.25');
  expect(after?.sourceFactsConfirmed).toBe(true);
});
