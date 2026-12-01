// @vitest-environment jsdom
// Spec: spec/federal/guided-tax-refund.yaml.
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { SectionUnemployment } from '@/components/guided-interview/section-unemployment';
import type { UnemploymentData } from '@/lib/guided-interview-flow';
import { actualRefundEntry } from '../../fixtures/guided-tax-refund';

it('collects actual refund history without defaults and invalidates edits', async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  const element=document.createElement('div'); document.body.appendChild(element); const root=createRoot(element);
  let latest:UnemploymentData={compensation:'',federalWithheld:'',entries:[actualRefundEntry()]};
  function Harness(){const [data,setData]=useState(latest);return <SectionUnemployment data={data} onDataChange={next=>{latest=next;setData(next);}}/>;}
  async function click(label:string){const button=[...element.querySelectorAll('button')].find(node=>node.textContent===label);if(!button)throw new Error(`Missing ${label}`);await act(async()=>button.click());}
  async function change(label:string,value:string){const input=[...element.querySelectorAll('label')].find(node=>node.querySelector('.guided-field-label')?.textContent===label)?.querySelector<HTMLInputElement|HTMLSelectElement>('input,select');if(!input)throw new Error(`Missing ${label}`);await act(async()=>{Object.getOwnPropertyDescriptor(input.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value')?.set?.call(input,value);input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}));});}
  try{
    await act(async()=>root.render(<Harness/>));await click('Add historical refund worksheet');expect(latest.taxRefund).toEqual({});
    await click('Copy current refund records');expect(latest.taxRefund?.originalRefundSources?.[0].amount).toBe('1000.25');
    expect(latest.taxRefund?.priorTaxYear).toBeUndefined();
    await change('Did you itemize in the deduction year?','true');await change('Actual prior Schedule A tax election','sales');
    await change('Historical state and local property taxes paid','0');expect(latest.taxRefund?.priorYearPropertyTaxesPaid).toBe('0');
    await change('Refund worksheet checked after the last edit','true');expect(latest.taxRefund?.sourceFactsConfirmed).toBe(true);
    await change('Historical state and local property taxes paid','0.01');expect(latest.taxRefund?.sourceFactsConfirmed).toBeNull();
    await change('Actual prior Schedule A tax election','income');
    expect(latest.taxRefund?.priorRecoveriesBeforeReceiptYear).toBeUndefined();
    expect(latest.taxRefund?.priorYearNolCarryover).toBeUndefined();
    await change('Recoveries received before this receipt year for the historical deductions','0');
    await change('Historical NOL carryover affecting the recovery worksheet','0');
    expect(latest.taxRefund?.priorRecoveriesBeforeReceiptYear).toBe('0');
    expect(latest.taxRefund?.priorYearNolCarryover).toBe('0');
    await change('Actual year refunded taxes were paid and deducted','2023');expect(latest.entries?.[0].refundExpenseTaxYear).toBe('2023');
    expect(element.querySelector('input[type="number"]')).toBeNull();expect(latest.taxRefund).not.toHaveProperty('taxableRefund');
    await click('Remove historical refund worksheet');expect(latest.taxRefund).toBeUndefined();
  }finally{await act(async()=>root.unmount());element.remove();}
});

it('collects and reconfirms the actual 2026 refund receipt date', async () => {
  vi.setSystemTime(new Date(2026, 8, 21, 12));
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement('div');
  document.body.append(element);
  const root = createRoot(element);
  let latest: UnemploymentData = {
    compensation: '', federalWithheld: '',
    entries: [{ ...actualRefundEntry(), sourceTaxYear: '2026', sourceFormRevision: '2026-12' }],
    taxRefund: {},
  };
  function Harness() {
    const [data, setData] = useState(latest);
    return <SectionUnemployment data={data} onDataChange={next => { latest = next; setData(next); }} />;
  }
  async function capture() {
    const button = [...element.querySelectorAll('button')].find(node => node.textContent === 'Copy current refund records');
    if (!button) throw new Error('Missing copy control');
    await act(async () => button.click());
  }
  try {
    await act(async () => root.render(<Harness />));
    const dateLabel = [...element.querySelectorAll('label')].find(label =>
      label.querySelector('.guided-field-label')?.textContent === 'Actual Box 2 refund, credit or offset date');
    const date = dateLabel?.querySelector('input');
    if (!date) throw new Error('Missing actual receipt date control');
    async function setDate(value: string) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(date, value);
        date?.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    expect(date.value).toBe('');
    await capture();
    expect(element.querySelector('[role="alert"]')?.textContent).toMatch(/actual.*receipt date/i);
    await setDate('2026-09-21');
    expect(latest.entries?.[0]).toMatchObject({ refundReceivedDate: '2026-09-21', sourceFactsConfirmed: null });
    await capture();
    expect(latest.taxRefund?.originalRefundSources?.[0]).toMatchObject({ amount: '1000.25', refundReceivedDate: '2026-09-21' });
    const checked = [...element.querySelectorAll('label')].find(label =>
      label.querySelector('.guided-field-label')?.textContent === 'Refund worksheet checked after the last edit')?.querySelector('select');
    if (!checked) throw new Error('Missing worksheet confirmation control');
    await act(async () => {
      checked.value = 'true';
      checked.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(latest.taxRefund?.sourceFactsConfirmed).toBe(true);
    await setDate('');
    expect(latest.entries?.[0].refundReceivedDate).toBe('');
    expect(latest.taxRefund?.sourceFactsConfirmed).toBeNull();
    expect(latest.taxRefund?.originalRefundSources?.[0].refundReceivedDate).toBe('2026-09-21');
  } finally {
    await act(async () => root.unmount());
    element.remove();
    vi.useRealTimers();
  }
});
