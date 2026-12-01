"use client";

import { filedEducationAmountGroups, supportsGuidedEducationRecapture, type GuidedEducationRecapture } from "@/lib/guided-education-recapture";
import type { FilingStatus } from "@/lib/guided-interview-flow";
import { CurrencyField } from "./currency-field";
import { BooleanFact, TextFact } from "./fact-fields";

export function EducationRecaptureDetails({ data, taxYear, filingStatus, onChange }: {
  data?: GuidedEducationRecapture;
  taxYear?: number | null;
  filingStatus?: FilingStatus | null;
  onChange: (data: GuidedEducationRecapture | undefined) => void;
}) {
  const eligible = supportsGuidedEducationRecapture(taxYear, filingStatus);
  if (!data) {
    return eligible && <button type="button" className="utility-button" onClick={() => onChange({ priorReturn: {}, tuition: {}, refund: {} })}>
      Add prior education credit refund
    </button>;
  }

  const remove = <button type="button" className="utility-button" onClick={() => onChange(undefined)}>Remove prior education credit refund</button>;
  if (!eligible) return <fieldset className="guided-fieldset">
    <legend>Prior education credit refund</legend>
    <p className="guided-hint">This saved worksheet applies to a 2026 single return. Restore that return selection to review it, or remove the worksheet.</p>
    {remove}
  </fieldset>;

  const { priorReturn = {}, tuition = {}, refund = {} } = data;
  const updatePrior = (patch: Partial<typeof priorReturn>) => onChange({ ...data, priorReturn: { ...priorReturn, ...patch } });
  const updateTuition = (patch: Partial<typeof tuition>) => onChange({ ...data, tuition: { ...tuition, ...patch } });
  const updateRefund = (patch: Partial<typeof refund>) => onChange({ ...data, refund: { ...refund, ...patch } });

  return <fieldset className="guided-fieldset">
    <legend>Prior education credit refund</legend>
    <p className="guided-hint">Use this worksheet if one institution refunded a 2025 tuition payment after you filed a 2025 single return that claimed the Lifetime Learning Credit. Use the filed return, its worksheets and the matched payment and refund records.</p>
    <fieldset className="guided-fieldset">
      <legend>Filed return</legend>
      <TextFact label="Taxpayer TIN on the filed 2025 return" value={priorReturn.taxpayerTin ?? ""} onChange={taxpayerTin => updatePrior({ taxpayerTin })} />
      <TextFact type="date" label="Date the 2025 federal return was filed" value={priorReturn.filedOn ?? ""} onChange={filedOn => updatePrior({ filedOn })} />
      <p className="guided-hint">Enter whole dollars from the filed records. Enter 0 when the records confirm zero. Leave line 32 blank when unknown. If you also complete the Form 2210 worksheet in Payments, this method requires confirmed zero on line 32.</p>
      {filedEducationAmountGroups.map(({ legend, fields }) => <fieldset key={legend} className="guided-fieldset">
        <legend>{legend}</legend>
        {fields.map(([key, label]) => <CurrencyField key={key} label={label} value={priorReturn[key] ?? ""} onChange={value => updatePrior({ [key]: value })} />)}
      </fieldset>)}
      <TextFact label="2025 Form 8863 line 17 factor as printed" value={priorReturn.form8863Line17 ?? ""} onChange={form8863Line17 => updatePrior({ form8863Line17 })} />
      <BooleanFact label="Confirmed the 2025 single return and education worksheets as filed" value={priorReturn.returnAndWorksheetConfirmed} onChange={returnAndWorksheetConfirmed => updatePrior({ returnAndWorksheetConfirmed })} />
      <BooleanFact label="Confirmed the prior tax liability and credits have not changed since filing" value={priorReturn.liabilityAndCreditsUnchangedConfirmed} onChange={liabilityAndCreditsUnchangedConfirmed => updatePrior({ liabilityAndCreditsUnchangedConfirmed })} />
      <BooleanFact label="Confirmed this was the only nonrefundable credit on that return" value={priorReturn.soleLifetimeLearningCreditConfirmed} onChange={soleLifetimeLearningCreditConfirmed => updatePrior({ soleLifetimeLearningCreditConfirmed })} />
      <BooleanFact label="Confirmed no Form 2555, Form 4563 or Puerto Rico exclusion changed prior education MAGI" value={priorReturn.noEducationMagiExclusionsConfirmed} onChange={noEducationMagiExclusionsConfirmed => updatePrior({ noEducationMagiExclusionsConfirmed })} />
    </fieldset>
    <fieldset className="guided-fieldset">
      <legend>Original tuition payment</legend>
      <TextFact type="date" label="2025 tuition payment date" value={tuition.paidOn ?? ""} onChange={paidOn => updateTuition({ paidOn })} />
      <CurrencyField label="Original tuition paid" value={tuition.amountPaid ?? ""} onChange={amountPaid => updateTuition({ amountPaid })} />
      <label className="guided-field">
        <span className="guided-field-label">Student on the filed 2025 return</span>
        <select className="guided-input" value={tuition.studentRole ?? ""} onChange={event => {
          const value = event.target.value;
          updateTuition({ studentRole: value === "taxpayer" || value === "dependent" ? value : undefined });
        }}>
          <option value="">Choose from filed records</option>
          <option value="taxpayer">Taxpayer</option>
          <option value="dependent">Dependent on the 2025 return</option>
        </select>
      </label>
      <TextFact label="Student TIN on the filed Form 8863" value={tuition.studentTin ?? ""} onChange={studentTin => updateTuition({ studentTin })} />
      <TextFact label="Institution EIN on the original tuition record" value={tuition.institutionEin ?? ""} onChange={institutionEin => updateTuition({ institutionEin })} />
      <TextFact label="Student account reference on the tuition record" value={tuition.studentAccountReference ?? ""} onChange={studentAccountReference => updateTuition({ studentAccountReference })} />
      <TextFact label="Original tuition payment reference" value={tuition.paymentReference ?? ""} onChange={paymentReference => updateTuition({ paymentReference })} />
      <BooleanFact label="Confirmed the filed student and tuition payment with no other expense adjustments" value={tuition.filedStudentAndPaymentConfirmed} onChange={filedStudentAndPaymentConfirmed => updateTuition({ filedStudentAndPaymentConfirmed })} />
      <BooleanFact label="Confirmed no 2026 expenses for the same academic period" value={tuition.no2026ExpensesForSamePeriodConfirmed} onChange={no2026ExpensesForSamePeriodConfirmed => updateTuition({ no2026ExpensesForSamePeriodConfirmed })} />
    </fieldset>
    <fieldset className="guided-fieldset">
      <legend>Posted refund</legend>
      <p className="guided-hint">Use the refund record and any institution records that link it to the student and original payment.</p>
      <TextFact type="date" label="2026 refund posting date" value={refund.receivedOn ?? ""} onChange={receivedOn => updateRefund({ receivedOn })} />
      <CurrencyField label="Actual refund received" value={refund.amountReceived ?? ""} onChange={amountReceived => updateRefund({ amountReceived })} />
      <TextFact label="Institution EIN verified for the refund" value={refund.institutionEin ?? ""} onChange={institutionEin => updateRefund({ institutionEin })} />
      <TextFact label="Student TIN verified for the refund" value={refund.studentTin ?? ""} onChange={studentTin => updateRefund({ studentTin })} />
      <TextFact label="Student account reference for the refund" value={refund.studentAccountReference ?? ""} onChange={studentAccountReference => updateRefund({ studentAccountReference })} />
      <TextFact label="Original payment reference linked to the refund" value={refund.paymentReference ?? ""} onChange={paymentReference => updateRefund({ paymentReference })} />
      <TextFact label="Posted refund receipt reference" value={refund.receiptReference ?? ""} onChange={receiptReference => updateRefund({ receiptReference })} />
      <BooleanFact label="Confirmed this was the sole actual refund from the institution for the original payment" value={refund.actualInstitutionRefundConfirmed} onChange={actualInstitutionRefundConfirmed => updateRefund({ actualInstitutionRefundConfirmed })} />
    </fieldset>
    {remove}
  </fieldset>;
}
