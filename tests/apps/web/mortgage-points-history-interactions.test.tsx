// @vitest-environment jsdom
// Spec: spec/federal/guided-mortgage-points-history.yaml
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { DeductionSourceDetails } from '@/components/guided-interview/deduction-source-details';
import { emptyDeductionData, type DeductionData } from '@/lib/guided-interview-flow';
import { completeMortgageSource, completeMortgageWorksheet } from '../../guided-interview/complete-facts';

it('preserves actual mortgage points history and invalidates changed confirmations', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  let latest: DeductionData = { ...emptyDeductionData, method: 'itemized', mortgageEntries: [{ ...completeMortgageSource }], mortgageWorksheet: { ...completeMortgageWorksheet } };
  function Harness({ taxYear = 2025 }: { taxYear?: number }) { const [value, setValue] = useState(latest); return <DeductionSourceDetails taxYear={taxYear} data={value} onChange={next => { latest = next; setValue(next); }} />; }
  async function change(label: string, value: string) {
    const control = [...container.querySelectorAll('label')].find(node => node.querySelector('.guided-field-label')?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input,select,textarea');
    if (!control) throw new Error(`Missing ${label}`);
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'value')?.set;
    if (!setter) throw new Error(`Missing setter for ${label}`);
    await act(async () => { setter.call(control, value); control.dispatchEvent(new Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
  }
  try {
    await act(async () => root.render(<Harness />));
    await change('Actual points deduction method', 'ratable');
    expect(latest.mortgageEntries?.[0]?.pointsHistory).toBeUndefined();
    await change('Points worksheet tax year', '2025'); await change('Original eligible points excluding service fees', '9007199254740993.01');
    await change('Points deducted before this tax year', '0');
    await change('Actual comparable-loan terms are established', 'false');
    expect(latest.mortgageEntries?.[0]?.pointsHistory).toMatchObject({ sourceTaxYear: '2025', originalPoints: '9007199254740993.01', priorPointsDeducted: '0', comparableLoanTerms: false });
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.unamortizedPointsAtStartOfYear).toBeUndefined();
    await change('Actual comparable-loan terms are established', '');
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.comparableLoanTerms).toBeNull();
    await change('Have you confirmed the complete annual home-debt worksheet after the last change?', 'true');
    await change('Have you checked all mortgage source and qualification facts after the last edit?', 'true');
    await change('Original loan, current statement, payment share and past points deductions reconcile', 'true');
    await change('Original eligible points excluding service fees', '');
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.originalPoints).toBe('');
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.historyConfirmed).toBeNull();
    expect(latest.mortgageEntries?.[0]?.sourceFactsConfirmed).toBeNull(); expect(latest.mortgageWorksheet?.sourceFactsConfirmed).toBeNull();
    await change('Actual points deduction method', 'completed_amortization'); await change('Actual completed points method', 'early_termination');
    await change('Was the old mortgage refinanced with the same lender?', 'false');
    await change('Actual points deduction method', 'ratable'); await change('Actual points deduction method', 'completed_amortization');
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.sameLenderRefinance).toBe(false);
    expect(latest.mortgageEntries?.[0]?.pointsPaid).toBe('0');
    await change('Actual completed points method', 'same_lender_refinancing');
    await change('Have the actual completed points method and its pre-limit deduction been checked?', 'true');
    await change('Which period does the completed points amount cover?', 'successor_only');
    expect(latest.mortgageEntries?.[0]?.pointsHistory).toMatchObject({ sameLenderWorksheetScope: 'successor_only', completedMethodConfirmed: null });
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.successorPaymentsInYear).toBeUndefined();
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.successorPaymentIntervalMonths).toBeUndefined();
    await change('Actual number of replacement-loan payments this tax year', '6');
    await change('Actual months between replacement-loan payments', '1');
    expect(latest.mortgageEntries?.[0]?.pointsHistory).toMatchObject({ successorPaymentsInYear: '6', successorPaymentIntervalMonths: '1' });
    await change('Which period does the completed points amount cover?', 'full_year');
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.sameLenderWorksheetScope).toBe('full_year');
    await change('Which period does the completed points amount cover?', 'successor_only');
    await change('Actual completed points method', 'early_termination');
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.sameLenderWorksheetScope).toBeUndefined();
    await change('Actual completed points method', 'same_lender_refinancing');
    await change('Which period does the completed points amount cover?', 'successor_only');
    await change('Actual points deduction method', 'ratable');
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.sameLenderWorksheetScope).toBeUndefined();
    expect(container.textContent).not.toContain('Actual dates of 2026 loan payments');
    await act(async () => root.render(<Harness taxYear={2026} />));
    await change('Have you confirmed the complete annual home-debt worksheet after the last change?', 'true');
    await change('Have you checked all mortgage source and qualification facts after the last edit?', 'true');
    await change('Original loan, current statement, payment share and past points deductions reconcile', 'true');
    await change('Actual dates of 2026 loan payments', '2026-03-05\n2026-04-05');
    expect(latest.mortgageEntries?.[0]?.pointsHistory).toMatchObject({ paymentDatesText: '2026-03-05\n2026-04-05', historyConfirmed: null });
    expect(latest.mortgageEntries?.[0]?.sourceFactsConfirmed).toBeNull();
    expect(latest.mortgageWorksheet?.sourceFactsConfirmed).toBeNull();
    expect(container.textContent).not.toContain('Origination date of the loan whose points are being spread');
    await change('Actual loan type', 'refinance');
    await change('Origination date of the loan whose points are being spread', '2024-06-05');
    expect(latest.mortgageEntries?.[0]?.pointsHistory?.pointsLoanOriginationDate).toBe('2024-06-05');
  } finally { await act(async () => root.unmount()); container.remove(); }
});
