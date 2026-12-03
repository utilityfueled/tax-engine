import { RefundableFields } from "./refundable-child-paper-fields";
import type { HeadHouseholdDraft } from "@/lib/guided-head-household-child";
import { DaycarePaperFields } from "./daycare-paper-fields";
import { BooleanFact, TextFact } from "./fact-fields";
import { ChildPaperFields } from "./joint-wage-paper-fields";

export function HeadHouseholdPaperFields({ year, value, onChange, employeeBenefits }: { employeeBenefits?: boolean; year: number | null; value?: HeadHouseholdDraft; onChange: (next: HeadHouseholdDraft) => void }) {
  const facts = value ?? {};
  const edit = (patch: Partial<HeadHouseholdDraft>) => onChange({ ...facts, ...patch });
  return <fieldset className="guided-fieldset"><legend>Head of household and child tax credit</legend>
    <BooleanFact label="Were you unmarried at the end of the tax year?" value={facts.unmarriedAtYearEnd} onChange={unmarriedAtYearEnd => edit({ unmarriedAtYearEnd })} />
    <TextFact label="Record used to total your household costs" value={facts.sourceReference ?? ""} onChange={sourceReference => edit({ sourceReference })} />
    <p>Count rent, property tax, mortgage interest, home insurance, repairs, utilities and food eaten at home. Exclude clothing, education, health care, vacations, life insurance, transportation and the value of services.</p>
    <TextFact label="Total cost of keeping up this home for the year" value={facts.totalCost ?? ""} onChange={totalCost => edit({ totalCost })} />
    <TextFact label="Amount you paid toward those household costs" value={facts.paidByTaxpayer ?? ""} onChange={paidByTaxpayer => edit({ paidByTaxpayer })} />
    {!facts.daycare && (facts.refundableChild === undefined
      ? <button type="button" onClick={() => edit({ refundableChild: {}, child: { ...facts.child, ordinaryWagesAndChildCreditOnly: undefined } })}>Add earned income and additional child tax credit records</button>
      : <button type="button" onClick={() => edit({ refundableChild: undefined })}>Remove refundable child credit records</button>)}
    {!facts.refundableChild && (facts.daycare
      ? <button type="button" onClick={() => edit({daycare:undefined})}>Remove daycare payment records</button>
      : <button type="button" onClick={() => edit({daycare:{},child:{...facts.child,ordinaryWagesAndChildCreditOnly:undefined}})}>Add daycare payment records</button>)}
    {facts.daycare && <DaycarePaperFields receipt={facts.daycare} employeeBenefits={employeeBenefits} onChange={daycare => edit({ daycare })} />}
    <ChildPaperFields refundable={Boolean(facts.refundableChild || facts.daycare)} child={facts.child ?? {}} joint={false} updateChild={patch => edit({ child: { ...facts.child, ...patch } })} />
    {facts.refundableChild && <RefundableFields year={year} facts={facts.refundableChild} update={patch => edit({ refundableChild: { ...facts.refundableChild, ...patch } })} />}
  </fieldset>;
}
