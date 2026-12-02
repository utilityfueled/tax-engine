/** Spec: spec/federal/ordinary-head-household-daycare.yaml. */
import { expect, it } from "vitest";
import { household } from "../../fixtures/ordinary-head-household-child";
import { calculateHeadOfHouseholdChildForm1040, digestDaycareHouseholdSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";

function example(year: 2025 | 2026) {
  const { sources: family, work } = household(year);
  const dependentCare = {
    expenses:"3600.00", qualifyingIndividuals:1, primaryEarnedIncome:"70000", excludedDependentCareBenefits:"0",
    eligibilityConfirmed:true, sourceFactsConfirmed:true, priorYearExpenseCredit:"0", receivedBenefits:false, usesDeemedIncome:false,
    providers:[{name:"Fictional Daycare", address:"100 Example St, Harrisburg, PA 17101", taxId:"23-4567890", identifierType:"tin", householdEmployee:false,amountPaid:"3600"}],
    qualifyingPersons:[{firstName:"Avery",lastName:"Example",identifierType:"tax_id",taxId:"345-67-8910",over12Disabled:false,qualifyingPersonConfirmed:true,qualifiedExpenses:"3600"}],
  };
  const daycareReceipt = { reference:"Daycare bill and settled payment 19", careFrom:year+"-06-01", careThrough:year+"-08-31", paidOn:year+"-09-01",
    street:"100 Example St", city:"Harrisburg", state:"PA", zip:"17101", taxpayerPaidEligibleExpensesConfirmed:true, eligibleCenterAndWorkConfirmed:true, onlyDaycareAndChildCreditConfirmed:true };
  const sources = {...family,dependentCare};
  const { ordinaryWagesAndChildCreditOnly: _ordinary, ...originals } = work;
  const workpaper = {...originals, daycareReceipt, canonicalInputSha256:digestDaycareHouseholdSources(sources)};
  return {sources,workpaper};
}
it("matches the daycare originals to the qualifying child and limits the care credit", () => {
  for (const year of [2025,2026] as const) {
    const {sources,workpaper} = example(year);
    const result=calculateHeadOfHouseholdChildForm1040(sources,workpaper,"2026-12-02");
    expect(result.form1040.lines).toMatchObject({"16":year===2025?"5225":"5151","19":"2200","20":year===2025?"600":"1050","22":year===2025?"2425":"1901","35a":year===2025?"1575":"2099"});
    expect(result.schedule8812.lines.find(row=>row.line==="13")?.value.toFixed()).toBe(year===2025?"4625":"4101");
    for(const patch of [{paidOn:"2027-01-02"},{careFrom:year+"-10-01"},{city:"Another City"},{eligibleCenterAndWorkConfirmed:false}]) {
      expect(()=>calculateHeadOfHouseholdChildForm1040(sources,{...workpaper,daycareReceipt:{...workpaper.daycareReceipt,...patch}},"2026-12-02")).toThrow();
    }
    sources.dependentCare.qualifyingPersons[0].taxId="333-44-5555";
    expect(()=>calculateHeadOfHouseholdChildForm1040(sources,{...workpaper,canonicalInputSha256:digestDaycareHouseholdSources(sources)},"2026-12-02")).toThrow();
  }
});

it("rejects incomplete, duplicated and unmatched care before or after saving", () => {
  for (const mutate of [
    (record: ReturnType<typeof example>["sources"]["dependentCare"]) => { record.providers[0].amountPaid = "3599.99"; },
    (record: ReturnType<typeof example>["sources"]["dependentCare"]) => { record.providers.push({...record.providers[0]}); },
    (record: ReturnType<typeof example>["sources"]["dependentCare"]) => { record.primaryEarnedIncome = "70000.01"; },
    (record: ReturnType<typeof example>["sources"]["dependentCare"]) => { record.receivedBenefits = true; },
  ]) {
    const { sources, workpaper } = example(2025);
    mutate(sources.dependentCare);
    expect(() => calculateHeadOfHouseholdChildForm1040(sources, {...workpaper,canonicalInputSha256:digestDaycareHouseholdSources(sources)}, "2026-12-02")).toThrow();
  }
  const {sources, workpaper} = example(2025);
  sources.taxpayer.dependents[0].dateOfBirth = "2012-08-31";
  workpaper.childRecord.dateOfBirth = "2012-08-31";
  expect(() => calculateHeadOfHouseholdChildForm1040(sources,{...workpaper,canonicalInputSha256:digestDaycareHouseholdSources(sources)}, "2026-12-02")).toThrow(/age/);
  workpaper.daycareReceipt.careThrough = "2025-08-30";
  sources.dependentCare.expenses = sources.dependentCare.providers[0].amountPaid = sources.dependentCare.qualifyingPersons[0].qualifiedExpenses = "2499.50";
  const assessed = calculateHeadOfHouseholdChildForm1040(sources,{...workpaper,canonicalInputSha256:digestDaycareHouseholdSources(sources)}, "2026-12-02");
  expect(assessed.daycare?.calculation.qualifyingExpenses.toFixed()).toBe("2500");
  expect(assessed.form1040.lines["20"]).toBe("500");
});
