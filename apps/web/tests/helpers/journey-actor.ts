// Pointer or keyboard-only actions for the PA/OH reciprocal journeys (spec: state/pa-oh-reciprocal-pairs.yaml browser-1b-2025,
// browser-2b-2025). Keyboard mode never clicks, fills or assigns focus: it reaches each control with Tab or Shift+Tab, presses
// Enter on buttons, types into text fields and uses select typeahead (or arrow keys) on native selects.
import { expect, type Locator, type Page } from '@playwright/test';

export type JourneyMode = 'pointer' | 'keyboard';
export interface JourneyActor { mode: JourneyMode; press(target: Locator): Promise<void>; enter(field: Locator, value: string): Promise<void>; tabs: number }

const tabbableSelector = 'a[href],button,input,select,textarea,[tabindex]';

/** Presses Tab or Shift+Tab, one key at a time, until the target has focus; reads DOM order only to pick the direction. */
export async function tabTo(page: Page, target: Locator, actor: Pick<JourneyActor, 'tabs'>) {
  await expect(target).toHaveCount(1);
  for (let step = 0; step < 400; step += 1) {
    const distance = await target.evaluate((element, selector) => {
      if (document.activeElement === element) return 0;
      const order = [...document.querySelectorAll<HTMLElement>(selector)].filter(node => node.tabIndex >= 0
        && !(node as HTMLButtonElement).disabled && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden');
      const to = order.indexOf(element as HTMLElement);
      if (to < 0) throw new Error('The target is not reachable by Tab');
      const from = document.activeElement instanceof HTMLElement ? order.indexOf(document.activeElement) : -1;
      return from < 0 ? to + 1 : to - from;
    }, tabbableSelector);
    if (distance === 0) return;
    await page.keyboard.press(distance > 0 ? 'Tab' : 'Shift+Tab');
    actor.tabs += 1;
  }
  throw new Error('The target was not reached within 400 Tab presses');
}

export function journeyActor(page: Page, mode: JourneyMode): JourneyActor {
  const actor: JourneyActor = {
    mode, tabs: 0,
    async press(target) {
      if (mode === 'pointer') { await target.click(); return; }
      await tabTo(page, target, actor);
      await page.keyboard.press('Enter');
    },
    async enter(field, value) {
      const tag = await field.evaluate(node => node.tagName);
      if (mode === 'pointer') {
        if (tag === 'SELECT') await field.selectOption(value);
        else { await field.fill(value); await field.press('Tab'); }
        return;
      }
      await tabTo(page, field, actor);
      if (tag === 'SELECT') {
        const label = await field.evaluate((node, wanted) => [...(node as HTMLSelectElement).options].find(option => option.value === wanted)?.text ?? '', value);
        if (!label) throw new Error(`No option ${value}`);
        // Typeahead one key at a time; stop as soon as the select holds the value, since a change can re-render the panel.
        for (const key of label) {
          if (await field.inputValue() === value) break;
          await tabTo(page, field, actor);
          await page.keyboard.type(key);
        }
        for (let step = 0; step < 30 && await field.inputValue() !== value; step += 1) { await tabTo(page, field, actor); await page.keyboard.press('ArrowDown'); }
        await expect(field).toHaveValue(value);
        return;
      }
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type(value);
      await page.keyboard.press('Tab');
      actor.tabs += 1;
    },
  };
  return actor;
}

/** Keyboard only: tabbing past confirmed PA currency fields reopens their packets (defect pinned in
 * pa-oh-reciprocal-keyboard-focus.spec.ts). Press each reconfirmation the page now shows, in order, as a keyboard user would. */
export async function reconfirmReopenedPackets(page: Page, actor: JourneyActor) {
  const pressed: string[] = [];
  for (const name of ['Confirm all actual PA source records after the last edit', 'Confirm all actual PA return sources after the last edit']) {
    const button = page.getByRole('button', { name, exact: true });
    if (await button.count() !== 1 || !await button.isVisible()) continue;
    await actor.press(button);
    pressed.push(name);
  }
  return pressed;
}
