// @vitest-environment jsdom
// Spec: spec/federal/guided-adoption-prior-benefits.yaml.
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { AdoptionSourceDetails } from '@/components/guided-interview/adoption-source-details';
import type { AdoptionCreditData } from '@/lib/guided-adoption-facts';
it('collects actual adoption history without defaulting source facts', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement('div'); document.body.appendChild(element); const root = createRoot(element);
  let latest: AdoptionCreditData = { children: [{ isForeignAdoption: true }] };
  function Harness() { const [data, setData] = useState(latest); return <AdoptionSourceDetails data={data} onChange={next => { latest = next; setData(next); }} />; }
  async function click(label: string) { const button = [...element.querySelectorAll('button')].find(node => node.textContent === label); if (!button) throw new Error(`Missing ${label}`); await act(async () => button.click()); }
  async function change(label: string, value: string) {
    const input = [...element.querySelectorAll('label')].find(node => node.querySelector('.guided-field-label')?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>('input,select');
    if (!input) throw new Error(`Missing ${label}`);
    await act(async () => { Object.getOwnPropertyDescriptor(input.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')?.set?.call(input, value); input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
  }
  try {
    await act(async () => root.render(<Harness />)); await click('Add historical employer-benefit sources');
    expect(latest.children[0].priorYearForeignBenefitHistory).toEqual({});
    await click('Add original prior benefit statement'); expect(latest.children[0].priorYearForeignBenefitHistory?.records).toEqual([{}]);
    await change('Prior benefit 1 original benefits', '1000.10'); await change('Prior benefit 1 amount allocated to this child', '0');
    await change('Prior benefit 1 allocated amount was included in prior income', 'false');
    expect(latest.children[0].priorYearForeignBenefitHistory?.records?.[0]).toMatchObject({ originalEmployerBenefits: '1000.10', benefitsAllocatedToChild: '0', allocatedBenefitsIncludedInPriorIncome: false });
    expect(latest.children[0].priorYearForeignBenefitHistory?.records?.[0].taxYear).toBeUndefined();
    await change('Historical benefit sources checked after the last edit', 'true');
    await change('Prior benefit 1 actual receipt year', '2024');
    expect(latest.children[0].priorYearForeignBenefitHistory?.sourceFactsConfirmed).toBeNull();
    await change('Historical benefit sources checked after the last edit', 'true');
    await change("Child's actual first name", 'Sam');
    expect(latest.children[0].priorYearForeignBenefitHistory?.sourceFactsConfirmed).toBeNull();
    await change('Prior benefit 1 allocated amount was included in prior income', '');
    expect(latest.children[0].priorYearForeignBenefitHistory?.records?.[0].allocatedBenefitsIncludedInPriorIncome).toBeNull();
    expect(element.querySelector('input[type="number"]')).toBeNull();
    await click('Remove historical employer-benefit sources'); expect(latest.children[0].priorYearForeignBenefitHistory).toBeUndefined();
  } finally { await act(async () => root.unmount()); element.remove(); }
});

it('collects incapacity for one payment year and clears it after payment or child changes', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement('div');
  document.body.appendChild(element);
  const root = createRoot(element);
  let latest: AdoptionCreditData = { children: [{
    childFirstName: 'Sam', childBirthYear: '2000', expensesConfirmed: true,
    expensesByYear: [{ year: '2024', amount: '3000' }, { year: '2026', amount: '4000' }],
  }] };
  function Harness() {
    const [data, setData] = useState(latest);
    return <AdoptionSourceDetails taxYear={2026} data={data} onChange={next => { latest = next; setData(next); }} />;
  }
  async function change(label: string, value: string) {
    const input = [...element.querySelectorAll('label')].find(node => node.querySelector('.guided-field-label')?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>('input,select');
    if (!input) throw new Error(`Missing ${label}`);
    await act(async () => {
      const isSelect = input.tagName === 'SELECT';
      Object.getOwnPropertyDescriptor(isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event(isSelect ? 'change' : 'input', { bubbles: true }));
    });
  }
  const confirmation = (year: string) => `Do records confirm the child was physically or mentally incapable of self-care when all of these ${year} expenses were paid?`;
  try {
    await act(async () => root.render(<Harness />));
    await change(confirmation('2026'), 'true');
    expect(latest.children[0].expensesByYear).toEqual([
      { year: '2024', amount: '3000' }, { year: '2026', amount: '4000', incapableOfSelfCareWhenPaid: true },
    ]);
    await change('Expense year 2', '2025');
    expect(latest.children[0].expensesByYear?.[1].incapableOfSelfCareWhenPaid).toBeUndefined();
    await change(confirmation('2025'), 'true');
    await change('Qualified unreimbursed expenses 2', '4500');
    expect(latest.children[0].expensesByYear?.[1].incapableOfSelfCareWhenPaid).toBeUndefined();
    await change(confirmation('2024'), 'true');
    await change(confirmation('2025'), 'true');
    await change("Child's actual first name", 'Taylor');
    expect(latest.children[0].expensesByYear?.every(row => row.incapableOfSelfCareWhenPaid === undefined)).toBe(true);
  } finally {
    await act(async () => root.unmount());
    element.remove();
  }
});

it('collects one domestic attempt without inventing child identifiers', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement('div');
  document.body.appendChild(element);
  const root = createRoot(element);
  let latest: AdoptionCreditData = { children: [] };
  function Harness() {
    const [data, setData] = useState(latest);
    return <AdoptionSourceDetails taxYear={2026} data={data} onChange={next => { latest = next; setData(next); }} />;
  }
  async function change(label: string, value: string) {
    const input = [...element.querySelectorAll('label')].find(node => node.querySelector('.guided-field-label')?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>('input,select');
    if (!input) throw new Error(`Missing ${label}`);
    await act(async () => {
      const isSelect = input.tagName === 'SELECT';
      Object.getOwnPropertyDescriptor(isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event(isSelect ? 'change' : 'input', { bubbles: true }));
    });
  }
  try {
    await act(async () => root.render(<Harness />));
    const add = [...element.querySelectorAll('button')].find(node => node.textContent === 'Add domestic attempt without an identified child');
    expect(add).toBeDefined();
    await act(async () => add?.click());
    expect(latest.children).toEqual([]);
    expect(latest.singleDomesticAttempt2026).toEqual({});
    expect(element.textContent).not.toContain("Child's actual birth year");
    expect(element.textContent).not.toContain("Child's SSN, ATIN or ITIN");
    await change('Private adoption records reference', 'My source packet');
    expect(latest.singleDomesticAttempt2026?.packetReference).toBe('My source packet');
    await change('Qualified unreimbursed expenses actually paid in 2025', '1000.10');
    await change('Do payment records support the full qualified 2025 amount?', 'true');
    expect(latest.singleDomesticAttempt2026?.qualifiedExpensesReconciledConfirmed).toBe(true);
    await change('Actual date the agency closed the attempt unsuccessfully', '2025-11-15');
    expect(latest.singleDomesticAttempt2026?.qualifiedExpensesReconciledConfirmed).toBeNull();
    await change('Do payment records support the full qualified 2025 amount?', 'true');
    await change('Qualified unreimbursed expenses actually paid in 2025', '1500');
    expect(latest.singleDomesticAttempt2026?.qualifiedExpensesReconciledConfirmed).toBeNull();
    await change('Do payment records support the full qualified 2025 amount?', 'true');
    await change('Do records confirm the home study was completed by an authorized placement agency?', 'true');
    await change('Private adoption records reference', 'Replacement source packet');
    expect(latest.singleDomesticAttempt2026).toMatchObject({
      packetReference: 'Replacement source packet', qualifiedExpensesReconciledConfirmed: null, authorizedAgencyHomeStudyConfirmed: null,
    });
  } finally {
    await act(async () => root.unmount());
    element.remove();
  }
});
