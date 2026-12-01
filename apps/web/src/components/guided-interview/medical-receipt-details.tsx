'use client';

import { medicalReceiptDraftSchema, newMedicalReceiptDraft, type MedicalReceiptDraft } from '@/lib/guided-medical-receipt';
import { CurrencyField } from './currency-field';
import { BooleanFact, TextFact } from './fact-fields';

export function MedicalReceiptDetails({ data, available, onChange }: {
  data?: MedicalReceiptDraft;
  available: boolean;
  onChange: (next: MedicalReceiptDraft | undefined) => void;
}) {
  if (data === undefined) {
    return available ? <button type="button" onClick={() => onChange(newMedicalReceiptDraft())}>Add medical receipt</button> : null;
  }
  const saved = medicalReceiptDraftSchema.safeParse(data);
  const remove = <button type="button" onClick={() => onChange(undefined)}>Remove medical receipt</button>;
  if (!available || !saved.success) {
    return <section aria-label="Medical receipt">
      <p role="alert">The saved medical receipt needs a matching 2026 single return and a supported own-care payment.</p>
      {remove}
    </section>;
  }
  const draft = saved.data;
  const edit = (patch: Partial<MedicalReceiptDraft>) => onChange({ ...draft, ...patch });
  const hasPaymentDetails = [draft.reimbursementAmount, draft.reimbursementReceivedOn, draft.reimbursementReference].some(value => value.trim());
  return <section aria-label="Medical receipt" className="guided-expand-body">
    <h4>2026 medical receipt</h4>
    <p className="guided-hint">Use one receipt for your own care and include only the amount you paid from after-tax funds. Use references such as receipt-1 and insurance-payment-1 that omit names and medical details.</p>
    <div className="guided-form-grid">
      <TextFact label="Private medical receipt reference" value={draft.receiptReference} onChange={receiptReference => edit({ receiptReference })} />
      <TextFact label="Date you paid the bill" type="date" value={draft.paidOn} onChange={paidOn => edit({ paidOn })} />
      <CurrencyField label="Amount you paid" value={draft.grossPaid} onChange={grossPaid => edit({ grossPaid })} />
      <BooleanFact label="Did your insurer reimburse you for this bill?" value={draft.reimbursementReceived} onChange={reimbursementReceived => edit({ reimbursementReceived })} />
      {(draft.reimbursementReceived === true || hasPaymentDetails) && <>
        <TextFact label="Private insurance payment reference" value={draft.reimbursementReference} onChange={reimbursementReference => edit({ reimbursementReference })} />
        <TextFact label="Date you received the reimbursement" type="date" value={draft.reimbursementReceivedOn} onChange={reimbursementReceivedOn => edit({ reimbursementReceivedOn })} />
        <CurrencyField label="Insurance reimbursement you received" value={draft.reimbursementAmount} onChange={reimbursementAmount => edit({ reimbursementAmount })} />
        <BooleanFact label="The insurer paid me for this receipt" value={draft.insurerPaidTaxpayerForReceiptConfirmed} onChange={insurerPaidTaxpayerForReceiptConfirmed => edit({ insurerPaidTaxpayerForReceiptConfirmed })} />
      </>}
      <BooleanFact label="I paid with after-tax funds for my own eligible care" value={draft.ownCarePaidAfterTaxConfirmed} onChange={ownCarePaidAfterTaxConfirmed => edit({ ownCarePaidAfterTaxConfirmed })} />
      <div>
        <BooleanFact label="These are all my medical expenses and payments, with no amounts claimed elsewhere" value={draft.completeNonoverlappingExpenseConfirmed}
          onChange={completeNonoverlappingExpenseConfirmed => edit({ completeNonoverlappingExpenseConfirmed })} describedBy="medical-receipt-claim-scope" />
        <p className="guided-hint" id="medical-receipt-claim-scope">Exclude anything others paid directly and amounts paid or reimbursed with tax-free funds.</p>
      </div>
    </div>
    {remove}
  </section>;
}
