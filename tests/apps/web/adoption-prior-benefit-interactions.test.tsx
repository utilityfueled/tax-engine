// @vitest-environment jsdom
// Spec: spec/federal/guided-adoption-prior-benefits.yaml.
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { AdoptionSourceDetails } from '@/components/guided-interview/adoption-source-details';
import { SectionCredits } from '@/components/guided-interview/section-credits';
import type { AdoptionCreditData } from '@/lib/guided-adoption-facts';
import { emptyCreditsData } from '@/lib/guided-interview-flow';

it('collects a separate adoption carryforward and clears only affected proof confirmations', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement('div'); document.body.appendChild(element);
  const root = createRoot(element);
  let latest: AdoptionCreditData = { children: [] };
  function Harness({ taxYear = 2026 }: { taxYear?: number }) {
    const [data, setData] = useState(latest);
    return <SectionCredits data={{ ...emptyCreditsData, adoption: data }} taxYear={taxYear} filingStatus="mfs" hasDependents={false}
      onDataChange={next => { if (next.adoption) { latest = next.adoption; setData(next.adoption); } }} />;
  }
  async function change(label: string, value: string) {
    const input = [...element.querySelectorAll('label')].find(node => node.querySelector('.guided-field-label')?.textContent === label)?.querySelector('input,select');
    if (!input) throw new Error(`Missing ${label}`);
    await act(async () => {
      const isSelect = input.tagName === 'SELECT';
      Object.getOwnPropertyDescriptor(isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event(isSelect ? 'change' : 'input', { bubbles: true }));
    });
  }
  try {
    await act(async () => root.render(<Harness taxYear={2025} />));
    expect(element.textContent).not.toContain('Add 2025 adoption credit carryforward for a separate return');
    await act(async () => root.render(<Harness />));
    const start = [...element.querySelectorAll('button')].find(node => node.textContent === 'Add 2025 adoption credit carryforward for a separate return');
    if (!start) throw new Error('Missing separate adoption carryforward method');
    await act(async () => start.click());
    expect(latest.mfsCarryforward2026?.priorTaxpayerTin).toBeUndefined();
    expect(latest.mfsCarryforward2026?.filedForm8839Line18).toBeUndefined();
    await change('Actual filing date of the 2025 return', '2026-04-10');
    await change('Taxpayer TIN on the filed 2025 return', '111-22-3333');
    await change('2025 Form 8839 line 18 credit used', '0.00');
    await change('Do the records confirm no current adoption credit or employer adoption benefits?', 'true');
    await change('Does the filed 2025 return show Single status and these original identities?', 'true');
    await change('Do the entered balances reconcile to the corrected 2025 carryforward worksheet?', 'true');
    expect(latest.mfsCarryforward2026).toMatchObject({ priorReturnFiledOn: '2026-04-10', priorTaxpayerTin: '111-22-3333',
      filedForm8839Line18: '0.00', filedSingleReturnConfirmed: true, correctedCarryforwardReconciled: true });
    await change('2025 Form 8839 line 18 credit used', '10.25');
    expect(latest.mfsCarryforward2026).toMatchObject({ filedForm8839Line18: '10.25', filedSingleReturnConfirmed: true, correctedCarryforwardReconciled: null });
    await change('Taxpayer TIN on the filed 2025 return', '123-45-6789');
    expect(latest.mfsCarryforward2026).toMatchObject({ filedForm8839Line18: '10.25', priorTaxpayerTin: '123-45-6789', filedSingleReturnConfirmed: null,
      noCurrentAdoptionCreditOrBenefitsConfirmed: true });
  } finally { await act(async () => root.unmount()); element.remove(); }
});

it('lets a separate filer clear retained generic carryforward and employer worksheet entries', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const element = document.createElement('div');
  document.body.appendChild(element);
  const root = createRoot(element);
  const oldRows = [{ originTaxYear: '2024', amount: '12.00' }, { originTaxYear: '2025', amount: '2280' }];
  let latest: AdoptionCreditData = {
    children: [], mfsCarryforward2026: { correctedCarryforwardReconciled: true },
    carryforwards: oldRows, carryforwardReconciled2025: false, exclusionMagi: '0.00',
  };
  function Harness() {
    const [data, setData] = useState(latest);
    return <AdoptionSourceDetails data={data} taxYear={2026} filingStatus="mfs"
      onChange={next => { latest = next; setData(next); }} />;
  }
  const employerWorksheetField = () => [...element.querySelectorAll('label')].find(node =>
    node.querySelector('.guided-field-label')?.textContent === 'Employer-benefit exclusion MAGI from the actual worksheet')?.querySelector('input');
  const removeButton = (index: number) => [...element.querySelectorAll('button')].find(node =>
    node.textContent === `Remove adoption carryforward ${index}`);
  try {
    await act(async () => root.render(<Harness />));
    expect(latest.carryforwards).toEqual(oldRows);
    expect(removeButton(2)).toBeDefined();
    await act(async () => removeButton(1)?.click());
    expect(latest.carryforwards).toEqual([oldRows[1]]);
    await act(async () => removeButton(1)?.click());
    expect(latest.carryforwards).toEqual([]);
    expect(latest.carryforwardReconciled2025).toBe(false);
    expect(latest.mfsCarryforward2026).toEqual({ correctedCarryforwardReconciled: true });
    expect(element.textContent).not.toContain('Do carryforwards reconcile to the corrected 2025 refundable-credit worksheet?');
    const field = employerWorksheetField();
    expect(field?.value).toBe('0.00');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, '');
      field?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(latest.exclusionMagi).toBe('');
    expect(employerWorksheetField()).toBeUndefined();
    const ordinaryHint = 'The employer-benefit exclusion MAGI is required when benefits or an eligible special-needs plan are present.';
    expect(element.textContent).not.toContain(ordinaryHint);
    await act(async () => root.render(<AdoptionSourceDetails data={{ children: [{}] }} taxYear={2026} filingStatus="single" onChange={() => {}} />));
    expect(employerWorksheetField()?.value).toBe('');
    expect(element.textContent).toContain(ordinaryHint);
  } finally {
    await act(async () => root.unmount());
    element.remove();
  }
});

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
