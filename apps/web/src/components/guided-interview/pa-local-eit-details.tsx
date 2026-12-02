"use client";
/** Spec: state/pa-local-eit-final-return.yaml#guided-interview. Act 32 local earned income tax records. */
import { useState } from "react";
import type { TaxYearInput } from "@/models/inputs";
import type { PALocalEITPreviewMetrics } from "@/lib/guided-interview-bridge";
import { formatGuidedCurrency } from "@/lib/guided-currency";
import {
  confirmGuidedPALocalEITSources, emptyGuidedPALocalEITDraft, emptyGuidedPALocalEITEstimatedPayment, emptyGuidedPALocalEITPeriod, emptyGuidedPALocalEITPriorCredit, guidedPALocalEITMunicipalities,
  guidedPALocalEITRowsFromW2s, updateGuidedPALocalEITDraft, type GuidedPALocalEITDraft,
} from "@/lib/guided-pa-local-eit-sources";
import { BooleanFact, TextFact } from "./fact-fields";

function Choice({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (value: string) => void }) {
  return <label className="guided-field"><span className="guided-field-label">{label}</span><select className="guided-input" value={value} onChange={event => onChange(event.target.value)}>
    <option value="">Choose from the actual records</option>{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>;
}

const incomeFacts = [
  ["ordinaryW2CompensationOnlyConfirmed", "My only earned income is W-2 compensation"],
  ["noUnreimbursedEmployeeExpensesConfirmed", "I have no unreimbursed employee business expenses"],
  ["noOtherEarnedIncomeConfirmed", "I have no other earned income (tips not on a W-2, 1099-MISC, Form 8919)"],
  ["noNetProfitsOrLossesConfirmed", "I have no business net profits or losses (Schedule C, F, 1099-NEC, K-1)"],
  ["noOutOfStateOrAct172CreditConfirmed", "I paid no out-of-state local tax and claim no Act 172 credit"],
] as const;

export function PALocalEITDetails({ originalInput, taxYear, data, preview, onChange }: {
  originalInput: TaxYearInput | null; taxYear: number | null | undefined; data?: GuidedPALocalEITDraft;
  preview?: PALocalEITPreviewMetrics; onChange: (data: GuidedPALocalEITDraft | undefined) => void;
}) {
  const [message, setMessage] = useState("");
  if (!data) return <section aria-label="Pennsylvania local earned income tax"><h3>Local earned income tax (Act 32)</h3>
    <p className="guided-hint">Pennsylvania residents file a local earned income tax return with the tax collector for each municipality they lived in.</p>
    <button type="button" onClick={() => onChange(emptyGuidedPALocalEITDraft(taxYear))}>Add local earned income tax records</button></section>;
  const current = data, year = Number(current.taxYear) || taxYear || 0;
  const municipalities = guidedPALocalEITMunicipalities(year);
  const registerOptions: Array<[string, string]> = municipalities.map(m => [m.psdCode, `${m.municipality} (${m.county}) — PSD ${m.psdCode}`]);
  const update = (patch: Partial<GuidedPALocalEITDraft>) => { setMessage(""); onChange(updateGuidedPALocalEITDraft(current, patch)); };
  const period = (index: number, patch: Partial<GuidedPALocalEITDraft["residence"]["periods"][number]>) =>
    update({ residence: { ...current.residence, periods: current.residence.periods.map((p, i) => i === index ? { ...p, ...patch } : p) } });
  const row = (index: number, patch: Partial<GuidedPALocalEITDraft["w2LocalRows"][number]>) =>
    update({ w2LocalRows: current.w2LocalRows.map((r, i) => i === index ? { ...r, ...patch } : r) });
  const payments = (patch: Partial<GuidedPALocalEITDraft["payments"]>) => update({ payments: { ...current.payments, ...patch } });
  const estimate = (index: number, patch: Partial<GuidedPALocalEITDraft["payments"]["estimatedPayments"][number]>) =>
    payments({ estimatedPayments: current.payments.estimatedPayments.map((p, i) => i === index ? { ...p, ...patch } : p) });
  const credit = (index: number, patch: Partial<GuidedPALocalEITDraft["payments"]["priorYearCredits"][number]>) =>
    payments({ priorYearCredits: current.payments.priorYearCredits.map((p, i) => i === index ? { ...p, ...patch } : p) });
  const paymentStatus = current.payments.status ?? (current.payments.allPaymentsIncludedConfirmed === true && !current.payments.estimatedPayments.length && !current.payments.priorYearCredits.length ? "none" : "");
  const residenceOptions: Array<[string, string]> = current.residence.periods.filter(p => p.psdCode).map(p => [p.psdCode, `${p.municipalityName} — PSD ${p.psdCode}`]);
  const w2Name = (index: number | null) => index === null ? "W-2 ?" : `W-2 ${index + 1}${originalInput?.w2s[index] ? ` (${originalInput.w2s[index].employer.name})` : ""}`;

  return <section aria-label="Pennsylvania local earned income tax"><h3>Local earned income tax (Act 32)</h3>
    <p className="guided-hint">Choose each municipality from the official DCED register; the product supports only the municipalities listed. For any other PSD code it names the collector to contact. Review only; this does not file a local return.</p>
    <TextFact label="Local records reference" value={current.sourceReference} onChange={sourceReference => update({ sourceReference })} />

    <h4>Where you lived</h4>
    <TextFact label="Residence calendar reference" value={current.residence.sourceReference} onChange={sourceReference => update({ residence: { ...current.residence, sourceReference } })} />
    {current.residence.periods.map((p, index) => <fieldset className="guided-card" key={index}><legend>Residence {index + 1}</legend>
      <Choice label={`Residence ${index + 1} municipality (PSD code)`} value={p.psdCode} options={registerOptions}
        onChange={psdCode => period(index, { psdCode, municipalityName: municipalities.find(m => m.psdCode === psdCode)?.municipality ?? "" })} />
      <TextFact label={`Residence ${index + 1} lived there from`} type="date" value={p.from} onChange={from => period(index, { from })} />
      <TextFact label={`Residence ${index + 1} lived there through`} type="date" value={p.through} onChange={through => period(index, { through })} />
      <TextFact label={`Residence ${index + 1} address record reference`} value={p.addressSourceReference} onChange={addressSourceReference => period(index, { addressSourceReference })} />
      <button type="button" onClick={() => update({ residence: { ...current.residence, periods: current.residence.periods.filter((_, i) => i !== index) } })}>Remove residence {index + 1}</button>
    </fieldset>)}
    <button type="button" onClick={() => update({ residence: { ...current.residence, periods: [...current.residence.periods, emptyGuidedPALocalEITPeriod()] } })}>Add residence</button>

    <h4>W-2 local rows (Boxes 18-20)</h4>
    <p className="guided-hint">Enter each printed local row exactly as on the W-2. Leave a box blank when you do not know it; enter 0 only when the W-2 prints 0.</p>
    {current.w2LocalRows.map((r, index) => <fieldset className="guided-card" key={index}><legend>{w2Name(r.w2Index)} local row {r.printedRow ?? "?"}</legend>
      <TextFact label={`${w2Name(r.w2Index)} row ${r.printedRow ?? "?"} Box 18 local wages`} value={r.box18} onChange={box18 => row(index, { box18 })} />
      <TextFact label={`${w2Name(r.w2Index)} row ${r.printedRow ?? "?"} Box 19 local tax withheld`} value={r.box19} onChange={box19 => row(index, { box19 })} />
      <TextFact label={`${w2Name(r.w2Index)} row ${r.printedRow ?? "?"} Box 20 locality name`} value={r.box20} onChange={box20 => row(index, { box20 })} />
      <Choice label={`${w2Name(r.w2Index)} row ${r.printedRow ?? "?"} tax type`} value={r.classification}
        options={[["act32_eit", "Act 32 earned income tax"], ["philadelphia_wage_tax", "Philadelphia wage tax"], ["local_services_tax", "Local Services Tax (LST)"]]}
        onChange={classification => row(index, { classification: classification as typeof r.classification, ...(classification === "act32_eit" ? {} : { workPsdCode: "" }) })} />
      {r.classification === "act32_eit" && <Choice label={`${w2Name(r.w2Index)} row ${r.printedRow ?? "?"} work location (PSD code)`} value={r.workPsdCode} options={registerOptions} onChange={workPsdCode => row(index, { workPsdCode })} />}
      <TextFact label={`${w2Name(r.w2Index)} row ${r.printedRow ?? "?"} classification reference`} value={r.sourceReference} onChange={sourceReference => row(index, { sourceReference })} />
    </fieldset>)}
    <button type="button" onClick={() => { try { if (!originalInput) throw new Error("Complete the W-2s in Wages first"); update({ w2LocalRows: guidedPALocalEITRowsFromW2s(originalInput) }); }
      catch (error) { setMessage(error instanceof Error ? error.message : "Complete the W-2s in Wages first"); } }}>Copy local rows from my W-2s</button>

    <h4>Income scope</h4>
    <TextFact label="Income scope reference" value={current.income.sourceReference} onChange={sourceReference => update({ income: { ...current.income, sourceReference } })} />
    {incomeFacts.map(([key, label]) => <BooleanFact key={key} label={label} value={current.income[key]} onChange={value => update({ income: { ...current.income, [key]: value } })} />)}

    <h4>Payments and filing</h4>
    <TextFact label="Collector account reference" value={current.payments.sourceReference} onChange={sourceReference => update({ payments: { ...current.payments, sourceReference } })} />
    <Choice label="Local estimated payments or prior-year credit" value={paymentStatus}
      options={[["none", "None: no estimated payments and no prior-year credit"], ["some", "Yes: I will list each one"]]}
      onChange={status => payments({ status: status as "" | "none" | "some" })} />
    {current.payments.estimatedPayments.map((p, index) => <fieldset className="guided-card" key={`est-${index}`}><legend>Estimated payment {index + 1}</legend>
      <Choice label={`Estimated payment ${index + 1} municipality`} value={p.psdCode} options={residenceOptions} onChange={psdCode => estimate(index, { psdCode })} />
      <TextFact label={`Estimated payment ${index + 1} date`} type="date" value={p.date} onChange={date => estimate(index, { date })} />
      <TextFact label={`Estimated payment ${index + 1} amount`} value={p.amount} onChange={amount => estimate(index, { amount })} />
      <TextFact label={`Estimated payment ${index + 1} confirmation or check number`} value={p.confirmationNumber} onChange={confirmationNumber => estimate(index, { confirmationNumber })} />
      <button type="button" onClick={() => payments({ estimatedPayments: current.payments.estimatedPayments.filter((_, i) => i !== index) })}>Remove estimated payment {index + 1}</button>
    </fieldset>)}
    {current.payments.priorYearCredits.map((p, index) => <fieldset className="guided-card" key={`credit-${index}`}><legend>Prior-year credit {index + 1}</legend>
      <Choice label={`Prior-year credit ${index + 1} municipality`} value={p.psdCode} options={residenceOptions} onChange={psdCode => credit(index, { psdCode })} />
      <TextFact label={`Prior-year credit ${index + 1} amount`} value={p.amount} onChange={amount => credit(index, { amount })} />
      <TextFact label={`Prior-year credit ${index + 1} source (prior return or collector notice)`} value={p.sourceReference} onChange={sourceReference => credit(index, { sourceReference })} />
      <button type="button" onClick={() => payments({ priorYearCredits: current.payments.priorYearCredits.filter((_, i) => i !== index) })}>Remove prior-year credit {index + 1}</button>
    </fieldset>)}
    {paymentStatus === "some" && <><button type="button" onClick={() => payments({ estimatedPayments: [...current.payments.estimatedPayments, emptyGuidedPALocalEITEstimatedPayment()] })}>Add estimated payment</button>
      <button type="button" onClick={() => payments({ priorYearCredits: [...current.payments.priorYearCredits, emptyGuidedPALocalEITPriorCredit()] })}>Add prior-year credit</button></>}
    <BooleanFact label="I listed every local payment and credit from the collector account" value={current.payments.allPaymentsIncludedConfirmed}
      onChange={allPaymentsIncludedConfirmed => payments({ allPaymentsIncludedConfirmed })} />
    <Choice label="If I overpaid" value={current.overpaymentDisposition} options={[["refund", "Refund"], ["credit_next_year", "Credit to next year"]]}
      onChange={value => update({ overpaymentDisposition: value as GuidedPALocalEITDraft["overpaymentDisposition"] })} />
    <Choice label="Return status" value={current.timing.kind} options={[["expected", "I expect to file on"], ["filed", "I filed on"]]}
      onChange={kind => update({ timing: { ...current.timing, kind: kind as GuidedPALocalEITDraft["timing"]["kind"] } })} />
    <TextFact label="Filing date" type="date" value={current.timing.date} onChange={date => update({ timing: { ...current.timing, date } })} />

    <button type="button" onClick={() => { try { if (!originalInput) throw new Error("Complete the taxpayer and W-2 originals first");
      onChange(confirmGuidedPALocalEITSources(originalInput, current)); setMessage("Local records confirmed after the last edit."); }
      catch (error) { setMessage(error instanceof Error ? error.message : "Complete the local records first"); } }}>Confirm local earned income tax records</button>
    <p role="status">{message || (current.sourceFactsConfirmed === true ? "Local records confirmed; any edit requires confirming again." : "Local records require confirmation.")}</p>

    {preview?.status === "held" && <p role="alert">{preview.message}</p>}
    {preview?.status === "calculated" && <div aria-label="Local earned income tax review">{preview.returns.map(r =>
      <section className="guided-ticker-breakdown" key={r.psdCode} aria-label={`Local return ${r.municipality}`}>
        <h4>{r.municipality} ({r.psdCode}){preview.provisional ? " — provisional 2026" : ""}</h4>
        <p>{r.from} through {r.through}. File with {r.collector ?? "the collector named in the DCED register"}.</p>
        {([["Taxable earned income (line 8)", r.earnedIncome], ["Local tax (line 9)", r.tax], ["Allowed withholding (line 10)", r.withholding],
          ["Total payments and credits (line 13)", r.totalPayments], ["Refund (line 14)", r.refund], ["Credit to next year (line 15)", r.creditNextYear],
          ["Total amount due (line 19)", r.taxDue]] as const).map(([label, value]) =>
          <div key={label} className="guided-ticker-breakdown-row"><span className="guided-ticker-breakdown-label">{label}</span><span className="guided-ticker-breakdown-value">{formatGuidedCurrency(value)}</span></div>)}
      </section>)}</div>}
    <button type="button" onClick={() => onChange(undefined)}>Remove local earned income tax records</button>
  </section>;
}
