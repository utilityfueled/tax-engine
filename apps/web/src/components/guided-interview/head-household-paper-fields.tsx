import type { HeadHouseholdDraft } from "@/lib/guided-head-household-child";
import { BooleanFact, TextFact } from "./fact-fields";
import { ChildPaperFields } from "./joint-wage-paper-fields";

export function HeadHouseholdPaperFields({ value, onChange }: { value?: HeadHouseholdDraft; onChange: (next: HeadHouseholdDraft) => void }) {
  const facts = value ?? {};
  const edit = (patch: Partial<HeadHouseholdDraft>) => onChange({ ...facts, ...patch });
  return <fieldset className="guided-fieldset"><legend>Head of household and child tax credit</legend>
    <BooleanFact label="Were you unmarried at the end of the tax year?" value={facts.unmarriedAtYearEnd} onChange={unmarriedAtYearEnd => edit({ unmarriedAtYearEnd })} />
    <TextFact label="Record used to total your household costs" value={facts.sourceReference ?? ""} onChange={sourceReference => edit({ sourceReference })} />
    <p>Count rent, property tax, mortgage interest, home insurance, repairs, utilities and food eaten at home. Exclude clothing, education, health care, vacations, life insurance, transportation and the value of services.</p>
    <TextFact label="Total cost of keeping up this home for the year" value={facts.totalCost ?? ""} onChange={totalCost => edit({ totalCost })} />
    <TextFact label="Amount you paid toward those household costs" value={facts.paidByTaxpayer ?? ""} onChange={paidByTaxpayer => edit({ paidByTaxpayer })} />
    <ChildPaperFields child={facts.child ?? {}} joint={false} updateChild={patch => edit({ child: { ...facts.child, ...patch } })} />
  </fieldset>;
}
