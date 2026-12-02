/** Spec: spec/federal/ordinary-daycare-employee-benefits.yaml */
import { expect, it } from "vitest";
import { calculateHeadOfHouseholdChildForm1040, digestDaycareHouseholdSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { employeeDaycare } from "../../fixtures/ordinary-daycare-employee-benefits";

function calculate({sources, workpaper}: ReturnType<typeof employeeDaycare>) {
  return calculateHeadOfHouseholdChildForm1040(sources,{...workpaper,canonicalInputSha256:digestDaycareHouseholdSources(sources)},"2026-12-02");
}

it("reconciles gross daycare payment, employee reimbursement and credit expenses", () => {
  for (const year of [2025,2026] as const) {
    const result=calculate(employeeDaycare(year));
    const amounts=Object.fromEntries(result.daycare!.calculation.benefits!.lines.filter(row=>row.form==="Form 2441").map(row=>[row.line,row.value.toFixed()]));
    expect(amounts).toMatchObject({"12":"1200","13":"0","14":"0","15":"1200","16":"3600","17":"1200","18":"70000","19":"70000","20":"1200","21":year===2025?"5000":"7500","22":"0","23":"1200","24":"0","25":"1200","26":"0","27":"3000","28":"1200","29":"1800","30":"2400","31":"1800"});
    expect(result.form1040.lines).toMatchObject({"1a":"70000","16":year===2025?"5225":"5151","19":"2200","20":year===2025?"360":"630","22":year===2025?"2665":"2321","25a":"4000","35a":year===2025?"1335":"1679"});
  }
});

it("holds missing, contradictory and unsupported employee benefits", () => {
  type Example=ReturnType<typeof employeeDaycare>;
  for(const modify of [
    (x:Example)=>{x.sources.dependentCareBenefits.employeeBenefits[0].benefitsReported="1199.99";},
    (x:Example)=>{x.sources.dependentCareBenefits.employeeBenefits[0].sourceId="w2:1";},
    (x:Example)=>{x.sources.dependentCareBenefits.employeeBenefits[0].carriedForward="1";},
    (x:Example)=>{x.sources.dependentCareBenefits.planExclusionLimit="900";},
    (x:Example)=>{x.sources.dependentCareBenefits.providers[0].taxId="23-4567899";},
    (x:Example)=>{x.sources.dependentCareBenefits.qualifiedExpensesPaidForCredit="2399.99";},
    (x:Example)=>{x.sources.dependentCare.qualifyingPersons[0].qualifiedExpenses="3600";},
    (x:Example)=>{x.workpaper.daycareReceipt.reimbursedAmount="1199.99";},
    (x:Example)=>{x.workpaper.daycareReceipt.reimbursedOn="2025-08-01";},
    (x:Example)=>{x.workpaper.daycareReceipt.employeePlanReference=x.workpaper.daycareReceipt.reference;},
    (x:Example)=>{x.workpaper.daycareReceipt.onlyEmployeePlanReimbursementConfirmed=false;},
    (x:Example)=>{x.workpaper.originalW2s[0].record.box10DependentCareBenefits="1199.99";},
  ]) {const sample=employeeDaycare(2025);modify(sample);expect(()=>calculate(sample)).toThrow();}
});
