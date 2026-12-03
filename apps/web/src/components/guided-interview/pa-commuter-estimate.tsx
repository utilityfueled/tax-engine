"use client";

import { Fragment } from "react";
import type { CommuterPayroll, PACommuterDraft } from "@/engine/state/pa-2026-commuter-wage-estimate";
import { formatGuidedCurrency } from "@/lib/guided-currency";
import { emptyStateReturnData, type GuidedFlowState, type StateReturnData } from "@/lib/guided-interview-flow";
import { reviewPACommuterEstimate } from "@/lib/guided-pa-commuter-estimate";
import { BooleanFact, TextFact } from "./fact-fields";

const confirmations = {
  nyResidence: "New York is my only domicile. I have no Pennsylvania abode and expect this to continue through December 31.",
  onSiteWork: "I do all work on site in each employer’s state. Only that state’s income tax is withheld by that employer.",
  wagesOnly: "These statements cover all pay through the review date. I expect only regular cash wages with identical federal and state taxable amounts through December 31.",
  childlessSingle: "I expect to file single, cannot be claimed as a dependent and have no claimed dependents or possible qualifying children for the earned income credit.",
  noOtherPAItems: "I expect no other income, adjustments, Pennsylvania deductions, credits, payments, carryovers or use tax.",
} as const;

const fields = {
  employee: "Employee first and last name", employer: "Employer name", reference: "Payroll statement reference",
  paidOn: "Most recent pay date", wages: "Taxable wages paid to date", withholding: "State income tax withheld to date",
  expectedWages: "Additional wages expected through December 31", expectedWithholding: "Additional state withholding expected through December 31",
} as const;

function projectedAmounts(state: GuidedFlowState) {
  try {
    const r = reviewPACommuterEstimate(state);
    const amounts = [
      ["Projected Pennsylvania wages", r.paWages], ["Projected New York wages", r.nyWages],
      ["Estimated Pennsylvania income tax", r.paTax], ["Projected Pennsylvania withholding", r.paWithholding],
      ...(r.shortfall.gt(0) ? [["Estimated withholding shortfall", r.shortfall]] as const : [["Estimated excess withholding", r.excess]] as const),
    ] as const;
    return <dl>{amounts.map(([label, amount]) =>
      <Fragment key={String(label)}><dt>{label}</dt><dd>{formatGuidedCurrency(amount)}</dd></Fragment>)}</dl>;
  } catch (e) {
    return <p role="status">{e instanceof Error ? e.message : "Review the payroll records."}</p>;
  }
}

export function PACommuterEstimate({ state, hasAnnualDocuments, onChange }: { state: GuidedFlowState; hasAnnualDocuments: boolean; onChange: (data: StateReturnData) => void }) {
  const data = state.sectionData["state-return"] ?? emptyStateReturnData;
  const draft = data.pa2026CommuterWages;
  const update = (change: PACommuterDraft) => onChange({ ...data, pa2026CommuterWages: { ...draft, ...change } });
  if (hasAnnualDocuments) return draft ? <p>Reconcile the saved payroll forecast with the attached documents in the return review.</p> : null;
  return <section className="guided-card" aria-label="2026 Pennsylvania commuter estimate">
    <h3>Estimate Pennsylvania tax before your W-2s arrive</h3>
    <p>For a New York resident working one job in New York and a second job on site in Pennsylvania.</p>
    {!draft ? <button type="button" className="utility-button" onClick={() => update({})}>Enter payroll statements</button> : <>
      <TextFact label="Payroll review date" type="date" value={draft.observedOn ?? ""} onChange={observedOn => update({ observedOn })} />
      {(["ny", "pa"] as const).map(key => <fieldset key={key}><legend>{key === "pa" ? "Pennsylvania" : "New York"} employer</legend>
        {(Object.keys(fields) as (keyof CommuterPayroll)[]).map(field => <TextFact key={field} label={fields[field]}
          type={field === "paidOn" ? "date" : "text"} value={draft[key]?.[field] ?? ""}
          onChange={value => update({ [key]: { ...draft[key], [field]: value } })} />)}
      </fieldset>)}
      {(Object.keys(confirmations) as (keyof typeof confirmations)[]).map(key => <BooleanFact key={key}
        label={confirmations[key]} value={draft[key]} onChange={value => update({ [key]: value })} />)}
      <p>Enter 0 when no more pay or withholding is expected. This projection covers Pennsylvania state income tax only. It excludes local tax, interest and penalties.</p>
      {projectedAmounts(state)}
      <button type="button" className="utility-button" onClick={() => {
        const next = { ...data }; delete next.pa2026CommuterWages; onChange(next);
      }}>Remove payroll estimate</button>
    </>}
  </section>;
}
