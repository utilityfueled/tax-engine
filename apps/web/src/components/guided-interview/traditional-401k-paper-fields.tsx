"use client";

import type { GuidedTraditional401kDraft } from "@/lib/guided-traditional-401k-paper";
import { BooleanFact, TextFact } from "./fact-fields";
import { CurrencyField } from "./source-currency-field";

export function Traditional401kPaperFields({ employeeName, employerName, value = {}, onChange }: {
  employeeName?: string; employerName?: string;
  value?: GuidedTraditional401kDraft;
  onChange: (plan?: GuidedTraditional401kDraft) => void;
}) {
  const edit = (patch: Partial<GuidedTraditional401kDraft>) => onChange({ ...value, ...patch });
  return <fieldset className="guided-card">
    <legend>{employeeName && `${employeeName} · `}{employerName ? `Retirement plan at ${employerName}` : "Employer retirement plan"}</legend>
    <label className="guided-field">
      <span className="guided-field-label">Plan type in your employer’s records</span>
      <select className="guided-input" value={value.plan ?? ""} onChange={event => edit({ plan: event.target.value as GuidedTraditional401kDraft["plan"], annualAdditionsWithinLimitConfirmed: undefined, ordinaryRoth457ContributionsConfirmed: undefined })}>
        <option value="">Choose the plan type</option>
        <option value="traditional-non-simple-401k">Traditional 401(k), other than a SIMPLE 401(k)</option>
        <option value="non-simple-401k-with-designated-roth">401(k) with designated Roth contributions, other than a SIMPLE 401(k)</option>
        <option value="traditional-403b">403(b) with pre-tax deferrals only</option>
        <option value="403b-with-designated-roth">403(b) with designated Roth contributions</option>
        <option value="governmental-457b-roth-only">Governmental 457(b) with only designated Roth contributions</option>
        <option value="other">SIMPLE 401(k), another plan or unknown</option>
      </select>
    </label>
    <TextFact label="Employer payroll or plan record reference" value={value.planSourceReference ?? ""}
      onChange={planSourceReference => edit({ planSourceReference })} />
    <CurrencyField label="Total elective deferrals for the year from your plan records" value={value.totalElectiveDeferrals ?? ""}
      onChange={totalElectiveDeferrals => edit({ totalElectiveDeferrals })} />
    <BooleanFact label="Was this your only elective deferral plan for the year?" value={value.onlyPlanConfirmed}
      onChange={onlyPlanConfirmed => edit({ onlyPlanConfirmed })} />
    <BooleanFact label="Do your records confirm there were no excess elective deferrals or corrective distributions?" value={value.noExcessOrCorrectiveDistributionsConfirmed}
      onChange={noExcessOrCorrectiveDistributionsConfirmed => edit({ noExcessOrCorrectiveDistributionsConfirmed })} />
    {(value.plan === "traditional-403b" || value.plan === "403b-with-designated-roth") &&
      <BooleanFact label="Do the plan records show that annual additions were within both the dollar limit and your includible compensation limit?"
        value={value.annualAdditionsWithinLimitConfirmed} onChange={annualAdditionsWithinLimitConfirmed => edit({ annualAdditionsWithinLimitConfirmed })} />}
    {value.plan === "governmental-457b-roth-only" &&
      <BooleanFact label="Do the plan records show that your Roth payroll deferrals were within your annual includible compensation and that you had no employer contributions, other deferrals or catch-up contributions?"
        value={value.ordinaryRoth457ContributionsConfirmed}
        onChange={ordinaryRoth457ContributionsConfirmed => edit({ ordinaryRoth457ContributionsConfirmed })} />}
    {Object.keys(value).length > 0 && <button type="button" className="utility-button" onClick={() => onChange()}>Clear these plan details</button>}
  </fieldset>;
}
