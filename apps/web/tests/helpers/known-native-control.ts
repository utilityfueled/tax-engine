/** Spec: browser/school-part-year-known-native-control.yaml. Expected kind is a fixture contract, not a DOM inference. */
import {expect,type Locator,type Page} from '@playwright/test';
export type NativeControlKind='input'|'select';
export type RunNativeControlAction = (action: 'label' | 'fill' | 'select' | 'tab', run: () => Promise<unknown>) => Promise<unknown>;
const runNativeControlAction: RunNativeControlAction = (_action, run) => run();

async function tabFromFilledInput(page: Page, field: Locator, label: string, value: string) {
 const focused = await page.evaluate(({ label, value }) => {
   const input = document.activeElement;
   if (!(input instanceof HTMLInputElement) || input.value !== value) return false;
   const group = input.closest('label');
   return group?.querySelector(':scope > span')?.textContent === label
     && group.querySelectorAll('input,select').length === 1;
 }, { label, value });
 if (focused) await page.keyboard.press('Tab');
 else await field.press('Tab');
}

export async function enterKnownNativeControl(page:Page,label:string,value:string,kind:NativeControlKind,run = runNativeControlAction,options?: {preferFocusedTab?: boolean}):Promise<void>{
 if(kind!=='input'&&kind!=='select')throw Error('Explicit native field kind required');
 const span=page.locator('label').getByText(label,{exact:true}),field=span.locator('..').locator('input,select');
 await run('label', () => expect(span).toHaveCount(1));
 if (kind === 'select') {
   await run('select', () => field.selectOption(value));
 } else {
   await run('fill', () => field.fill(value));
   await run('tab', () => options?.preferFocusedTab
     ? tabFromFilledInput(page, field, label, value)
     : field.press('Tab'));
 }
}
