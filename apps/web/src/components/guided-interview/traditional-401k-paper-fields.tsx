"use client";

import type { GuidedTraditional401kDraft } from "@/lib/guided-traditional-401k-paper";
import { BooleanFact, TextFact } from "./fact-fields";
import { CurrencyField } from "./source-currency-field";

export function Traditional401kPaperFields({ value = {}, onChange }: {
  value?: GuidedTraditional401kDraft;
  onChange: (plan?: GuidedTraditional401kDraft) => void;
}) {
  const edit = (patch: Partial<GuidedTraditional401kDraft>) => onChange({ ...value, ...patch });
  return <fieldset className="guided-card">
    <legend>Employer 401(k) plan</legend>
    <label className="guided-field">
      <span className="guided-field-label">Plan type in your employer’s records</span>
      <select className="guided-input" value={value.plan ?? ""} onChange={event => edit({ plan: event.target.value as GuidedTraditional401kDraft["plan"] })}>
        <option value="">Choose the plan type</option>
        <option value="traditional-non-simple-401k">Traditional 401(k), other than a SIMPLE 401(k)</option>
        <option value="non-simple-401k-with-designated-roth">401(k) with designated Roth contributions, other than a SIMPLE 401(k)</option>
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
    {Object.keys(value).length > 0 && <button type="button" className="utility-button" onClick={() => onChange()}>Clear these plan details</button>}
  </fieldset>;
}
