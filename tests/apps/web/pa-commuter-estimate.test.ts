import { describe, expect, it } from "vitest";
import { emptyPersonalInfo, emptyStateReturnData, startInterview, updateSectionData } from "../../../apps/web/src/lib/guided-interview-flow";
import { reviewPACommuterEstimate } from "../../../apps/web/src/lib/guided-pa-commuter-estimate";

const when = "2026-12-03";
function workspace() {
  const initial = startInterview({ stateCode:"PA", filingStatus:"single", incomeTypes:["w2-wages"], lifeEvents:[] }, 2026);
  const person = updateSectionData(initial, "personal-info", {
    ...emptyPersonalInfo, dependentCountConfirmedForYear:2026, firstName:"Jordan", lastName:"Quinn", state:"NY", stateResidency:"nonresident",
  });
  const payroll = { employee:"Jordan Quinn", paidOn:when, reference:"November earnings", expectedWithholding:"0" };
  return updateSectionData(person,"state-return", { ...emptyStateReturnData, pa2026CommuterWages: {
    observedOn:when, nyResidence:true, onSiteWork:true, wagesOnly:true, childlessSingle:true, noOtherPAItems:true,
    pa:{ ...payroll, employer:"Troy", wages:"24000", expectedWages:"3000", withholding:"750", expectedWithholding:"90" },
    ny:{ ...payroll, employer:"Elmira", wages:"25000", expectedWages:"0", withholding:"900" },
  } });
}

// Spec: spec/state/pa-2026-commuter-wage-estimate.yaml
describe("saved Pennsylvania commuter projection", () => {
  it("replays the dated payroll without setting year-end return or payment facts", () => {
    const original = workspace();
    const reopened = JSON.parse(JSON.stringify(original));
    expect(reviewPACommuterEstimate(reopened,when).excess.toString()).toBe("11");
    expect(reopened.sectionData["state-return"].paOrdinaryReturnFacts).toBeUndefined();
    expect(reopened.sectionData["income-w2"]).toBeUndefined();
    const second = reopened.sectionData["state-return"].pa2026CommuterWages.pa;
    second.expectedWithholding = "0";
    expect(reviewPACommuterEstimate(reopened,when).shortfall.toString()).toBe("79");
    second.expectedWithholding = "";
    expect(() => reviewPACommuterEstimate(reopened,when)).toThrow();
  });
  it("holds changes to the taxpayer, household, residency, year and conflicting saved sources", () => {
    const s = workspace(), person = s.sectionData["personal-info"], data = s.sectionData["state-return"];
    if (!person || !data) throw new Error("Missing fixture sections");
    for (const next of [
      { ...s, taxYear:2025 }, { ...s, segmentation:{ ...s.segmentation, filingStatus:"mfj" as const } },
      ...[{ firstName:"Other" }, { state:"OH" }, { dependentCount:"1" }, { dependentCountConfirmedForYear:undefined }, { stateResidency:"full-year" as const }]
        .map(change => updateSectionData(s,"personal-info",{ ...person, ...change })),
      updateSectionData(s,"state-return",{ ...data, additionalStateWithholding:"1" }),
      updateSectionData(s,"state-return",{ ...data, stateEstimatedPayments:[{ date:when,amount:"1" }] }),
      updateSectionData(s,"review",{ qof2026Disclosure:true }),
      updateSectionData(s,"income-retirement",{ entries:[] }),
    ]) expect(() => reviewPACommuterEstimate(next,when)).toThrow();
  });
});
