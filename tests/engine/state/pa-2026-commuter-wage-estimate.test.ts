import { describe, expect, it } from "vitest";
import { calculatePACommuterWageEstimate } from "@/engine/state/pa-2026-commuter-wage-estimate";

const today = "2026-12-03";
const wages = {
  taxYear: 2026, observedOn: today, nyResidence: true, onSiteWork: true,
  wagesOnly: true, childlessSingle: true, noOtherPAItems: true,
  ny: { employee: "Jordan Quinn", employer: "Elmira Shop", reference: "November YTD", paidOn: "2026-11-30", wages: "25000", withholding: "900", expectedWages: "0", expectedWithholding: "0" },
  pa: { employee: "Jordan Quinn", employer: "Troy Shop", reference: "November payroll", paidOn: "2026-11-25", wages: "24000", withholding: "750", expectedWages: "3000", expectedWithholding: "90" },
};

// Spec: spec/state/pa-2026-commuter-wage-estimate.yaml
describe("2026 PA nonresident commuter wage estimate", () => {
  it("keeps each jurisdiction and future pay separate", () => {
    const result = calculatePACommuterWageEstimate(wages, today);
    expect([result.paWages, result.nyWages, result.paTax, result.paWithholding, result.excess, result.shortfall].map(String))
      .toEqual(["27000", "25000", "829", "840", "11", "0"]);
    expect(result.lines.length).toBeGreaterThan(3);
  });
  it("calculates a shortfall, an exact match and cent rounding", () => {
    for (const [prior, projected, excess, shortfall] of [["700", "790", "0", "39"], ["739", "829", "0", "0"], ["750.50", "841", "12", "0"]]) {
      const r = calculatePACommuterWageEstimate({ ...wages, pa: { ...wages.pa, withholding: prior } }, today);
      expect([r.paWithholding,r.excess,r.shortfall].map(String)).toEqual([projected,excess,shortfall]);
    }
    const r = calculatePACommuterWageEstimate({ ...wages, pa: { ...wages.pa, wages:"24000.25", expectedWages:"3000.25", withholding:"750.25", expectedWithholding:"90.25" } }, today);
    expect([r.paWages,r.paWithholding].map(String)).toEqual(["27001","841"]);
  });
  it("guards actual dates, income limits and unsupported forecasts", () => {
    const pa = { ...wages.pa, wages:"9000", expectedWages:"0", expectedWithholding:"0" };
    for (const bad of [
      { ...wages, observedOn:"2026-12-04" }, { ...wages, observedOn:"2026-02-30" }, { ...wages, taxYear:2025 },
      { ...wages, pa: { ...pa, paidOn:"2026-12-04" } }, { ...wages, nyResidence:false }, { ...wages, pa: { ...pa, employee:"Other Worker" } },
      { ...wages, pa: { ...pa, wages:"0", withholding:"0" } },
      { ...wages, pa: { ...pa, employer:" elmira shop " } }, { ...wages, ny: { ...wages.ny, reference:" " } },
      { ...wages, pa: { ...pa, expectedWages:"" } }, { ...wages, pa: { ...pa, expectedWithholding: "1" } },
      { ...wages, pa: { ...pa, withholding:"9000.01" } }, { ...wages, childlessSingle:null },
      { ...wages, pa, ny: { ...wages.ny, wages:"10539.99" } },
    ]) expect(() => calculatePACommuterWageEstimate(bad,today)).toThrow();
    expect(calculatePACommuterWageEstimate({ ...wages, pa, ny: { ...wages.ny, wages:"10540" } },today).paTax.toString()).toBe("276");
    expect(calculatePACommuterWageEstimate(wages,"2027-01-01").paTax.toString()).toBe("829");
    expect(() => calculatePACommuterWageEstimate({ ...wages, observedOn:"2027-01-01" },"2027-01-01")).toThrow();
  });
});
