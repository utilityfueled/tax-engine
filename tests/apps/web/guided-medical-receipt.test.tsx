// @vitest-environment jsdom
// Spec: spec/federal/schedule-a-medical-receipt-2026.yaml
import React, { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { SectionDeductions } from '@/components/guided-interview/section-deductions';
import { buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { emptyDeductionData, parseGuidedFlowState, setInterviewTaxYear, startInterview, updateSectionData, validateSection } from '@/lib/guided-interview-flow';
import { medicalReceipt2026 } from '../../fixtures/medical-receipt-2026';
import { completePersonalInfo } from '../../guided-interview/complete-facts';
import { mountGuidedPanel } from './guided-panel-dom';

it('holds the saved amount until the receipt and reimbursement are confirmed', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 29, 12));
  const household = updateSectionData(
    startInterview({ filingStatus: 'single', incomeTypes: [], lifeEvents: [], stateCode: null }, 2026),
    'personal-info', { ...structuredClone(completePersonalInfo), spouse: undefined },
  );
  const initial = updateSectionData(household, 'deductions', { ...emptyDeductionData, method: 'itemized', medicalExpenses: '20000' });
  let current = initial;
  function Harness() {
    const [state, setState] = useState(initial);
    return <SectionDeductions data={state.sectionData.deductions} taxYear={state.taxYear}
      filingStatus={state.segmentation.filingStatus} onDataChange={data => {
        current = updateSectionData(state, 'deductions', data);
        setState(current);
      }} />;
  }
  const panel = await mountGuidedPanel(<Harness />);
  try {
    expect.soft(buildTaxInputFromGuidedData(initial)).toBeNull();
    expect.soft(validateSection(initial, 'deductions').fieldErrors?.medicalReceipt).toMatch(/receipt/i);
    await panel.click('Add medical receipt');
    await panel.change('Private medical receipt reference', medicalReceipt2026.receiptReference);
    await panel.change('Date you paid the bill', medicalReceipt2026.paidOn);
    await panel.change('Amount you paid', medicalReceipt2026.grossPaid);
    await panel.change('Did your insurer reimburse you for this bill?', 'true');
    await panel.change('Private insurance payment reference', medicalReceipt2026.reimbursement.paymentReference);
    await panel.change('Date you received the reimbursement', medicalReceipt2026.reimbursement.receivedOn);
    await panel.change('Insurance reimbursement you received', medicalReceipt2026.reimbursement.amount);
    await panel.change('I paid with after-tax funds for my own eligible care', 'true');
    await panel.change('These are all my medical expenses and payments, with no amounts claimed elsewhere', 'true');
    await panel.change('The insurer paid me for this receipt', 'true');
    expect(validateSection(current, 'deductions').status).toBe('complete');
    const saved = parseGuidedFlowState(JSON.stringify(current));
    if (!saved?.sectionData.deductions) throw new Error('Missing reopened receipt facts');
    expect(buildTaxInputFromGuidedData(saved)?.scheduleA).toMatchObject({ medicalExpenses: '20000', medicalReceipt: medicalReceipt2026 });
    const standard = updateSectionData(saved, 'deductions', { ...saved.sectionData.deductions, method: 'standard' });
    expect(buildTaxInputFromGuidedData(standard)?.scheduleA?.medicalReceipt).toBeUndefined();
    expect(standard.sectionData.deductions?.medicalReceipt).toEqual(saved.sectionData.deductions.medicalReceipt);
    const priorYear = setInterviewTaxYear(saved, 2025);
    expect(priorYear.sectionData.deductions?.medicalReceipt?.receiptReference).toBe(medicalReceipt2026.receiptReference);
    expect(validateSection(priorYear, 'deductions').fieldErrors?.medicalReceipt).toMatch(/matching 2026/i);
    const owner = saved.sectionData['personal-info'];
    if (!owner) throw new Error('Missing the synthetic taxpayer');
    const changedOwner = updateSectionData(saved, 'personal-info', { ...owner, firstName: 'Other Example' });
    expect(changedOwner.sectionData.deductions?.medicalReceipt?.ownCarePaidAfterTaxConfirmed).toBeNull();
    expect(buildTaxInputFromGuidedData(changedOwner)).toBeNull();
    vi.setSystemTime(new Date(2026, 10, 28, 12));
    expect(validateSection(saved, 'deductions').fieldErrors?.medicalReceipt).toMatch(/as-of date/i);
    expect(buildTaxInputFromGuidedData(saved)).toBeNull();
    vi.setSystemTime(new Date(2026, 10, 29, 12));
    await panel.change('Insurance reimbursement you received', '14999.99');
    expect(panel.control('The insurer paid me for this receipt').value).toBe('');
    expect(buildTaxInputFromGuidedData(current)).toBeNull();
    expect(current.sectionData.deductions?.medicalExpenses).toBe('20000');
  } finally {
    await panel.dispose();
    vi.useRealTimers();
  }
});

it('requires an explicit saved zero to reconcile to the receipt', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 29, 12));
  try {
    const household = updateSectionData(
      startInterview({ filingStatus: 'single', incomeTypes: [], lifeEvents: [], stateCode: null }, 2026),
      'personal-info', { ...structuredClone(completePersonalInfo), spouse: undefined },
    );
    const draft = {
      receiptReference: medicalReceipt2026.receiptReference, paidOn: medicalReceipt2026.paidOn, grossPaid: medicalReceipt2026.grossPaid,
      reimbursementReceived: true, reimbursementAmount: medicalReceipt2026.reimbursement.amount,
      reimbursementReceivedOn: medicalReceipt2026.reimbursement.receivedOn, reimbursementReference: medicalReceipt2026.reimbursement.paymentReference,
      ownCarePaidAfterTaxConfirmed: true, completeNonoverlappingExpenseConfirmed: true, insurerPaidTaxpayerForReceiptConfirmed: true,
    };
    const saved = (medicalExpenses: string, reimbursementAmount: string = draft.reimbursementAmount) => {
      const record = { ...emptyDeductionData, method: 'itemized' as const, medicalExpenses, medicalReceipt: { ...draft, reimbursementAmount } };
      return updateSectionData(updateSectionData(household, 'deductions', record), 'deductions', record);
    };
    expect.soft(buildTaxInputFromGuidedData(saved(''))?.scheduleA?.medicalReceipt).toEqual(medicalReceipt2026);
    expect.soft(buildTaxInputFromGuidedData(saved(''))?.scheduleA?.medicalExpenses).toBeUndefined();
    expect.soft(validateSection(saved('0'), 'deductions').fieldErrors?.medicalReceipt).toMatch(/medical receipt.*reconcile/i);
    expect.soft(buildTaxInputFromGuidedData(saved('0'))).toBeNull();
    expect(buildTaxInputFromGuidedData(saved('0', medicalReceipt2026.grossPaid))?.scheduleA?.medicalExpenses).toBe('0');
  } finally {
    vi.useRealTimers();
  }
});
