// Spec: spec/federal/guided-input.yaml, energy-source-facts
import { describe, expect, it } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyCreditsData, emptyEnergyCreditData, updateSectionData, validateSection, type EnergyCreditData } from "@/lib/guided-interview-flow";
import { startCompleteInterview } from "./complete-facts";
import { energySource, sourceImprovement, sourceCleanProperty } from "../fixtures/energy-source";

function withEnergy(energy: EnergyCreditData, taxYear = 2025) {
  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: null }, taxYear);
  return { ...state, sectionData: { ...state.sectionData, credits: { ...emptyCreditsData, energy } } };
}
const actualEnergy = { ...emptyEnergyCreditData, ...energySource, carryforwardSourceTaxYear: "2024" };
const door = { ...sourceImprovement, category: "exterior_door" as const, qualifiedCost: "1000.10", installationCompletedDate: "2025-04-01", qualificationConfirmed: true, manufacturerQualifiedId: "A1B2" };

describe("guided energy source facts", () => {
  it("preserves individual categories dates qualification and confirmed carryforward", () => {
    const energy = { ...actualEnergy, exteriorDoorsWindowsCost: "1000.30", qualifiedImprovements: [door, { ...door, sourceId: "window", category: "windows_skylights" as const, qualifiedCost: "0.20", qualificationConfirmed: false }], cleanEnergyProperties: [{ ...sourceCleanProperty, category: "fuel_cell" as const, qualifiedCost: "20000", installationCompletedDate: "2025-06-01", qualificationConfirmed: true, fuelCellKilowattCapacity: "0.5" }], residenceEligibilityConfirmed: true, priorYearCarryforward: "0", carryforwardSourceTaxYear: "2024", carryforwardConfirmed: true };
    const state = withEnergy(energy);
    expect(validateSection(state, "credits").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(state)?.energyCredits).toEqual({ ...energySource, qualifiedImprovements: [{ ...energy.qualifiedImprovements[0], qualifiedCost: "1000.1" }, { ...energy.qualifiedImprovements[1], qualifiedCost: "0.2" }], cleanEnergyProperties: energy.cleanEnergyProperties });
  });
  it("blocks unknown eligibility invalid dates missing identifiers and unreconciled totals", () => {
    const valid = { ...actualEnergy, qualifiedImprovements: [door] };
    for (const energy of [
      { ...emptyEnergyCreditData, solarElectricCost: "10000" },
      { ...valid, residenceEligibilityConfirmed: undefined },
      { ...valid, qualifiedImprovements: [{ ...door, installationCompletedDate: "2025-02-30" }] },
      { ...valid, qualifiedImprovements: [{ ...door, manufacturerQualifiedId: "" }] },
      { ...valid, exteriorDoorsWindowsCost: "1001" },
      { ...valid, qualifiedImprovements: [{ ...door, qualificationConfirmed: null }] },
      { ...valid, priorYearCarryforward: "100", carryforwardSourceTaxYear: "2023", carryforwardConfirmed: true },
    ]) {
      const state = withEnergy(energy);
      expect(validateSection(state, "credits").status).toBe("partial");
      expect(buildTaxInputFromGuidedData(state)).toBeNull();
    }
  });
  it("requires an actual roof classification and keeps a confirmed ineligible roof out of the credit", () => {
    const unknown = withEnergy({ ...emptyEnergyCreditData, roofCost: "2000" });
    expect(buildTaxInputFromGuidedData(unknown)).toBeNull();
    const ineligible = withEnergy({ ...emptyEnergyCreditData, roofCost: "2000", legacyRoofTreatment: "not_eligible" });
    expect(validateSection(ineligible, "credits").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(ineligible)?.energyCredits).toBeUndefined();
    const solar = withEnergy({ ...actualEnergy, qualifiedImprovements: [], roofCost: "2000", solarElectricCost: "10000", legacyRoofTreatment: "qualified_solar_component", residenceEligibilityConfirmed: true, cleanEnergyProperties: [{ ...sourceCleanProperty, category: "solar_electric", qualifiedCost: "12000", installationCompletedDate: "2025-10-01", qualificationConfirmed: true }] });
    expect(buildTaxInputFromGuidedData(solar)?.energyCredits?.cleanEnergyProperties?.[0].qualifiedCost).toBe("12000");
  });
  it("preserves a confirmed 2025 carryforward without inventing new 2026 expenditures", () => {
    const state = withEnergy({ ...emptyEnergyCreditData, priorYearCarryforward: "1500.09", carryforwardSourceTaxYear: "2025", carryforwardConfirmed: true }, 2026);
    expect(buildTaxInputFromGuidedData(state)?.energyCredits).toEqual({ priorYearCarryforward: "1500.09", carryforwardSourceTaxYear: 2025, carryforwardConfirmed: true });
    const newCost = { ...emptyEnergyCreditData, residenceEligibilityConfirmed: true, qualifiedImprovements: [{ ...door, installationCompletedDate: "2026-03-01" }] };
    expect(buildTaxInputFromGuidedData(withEnergy(newCost, 2026))).toBeNull();
    const confirmed = withEnergy({ ...newCost, priorYearCarryforward: "0", carryforwardSourceTaxYear: "2025", carryforwardConfirmed: true }, 2026);
    expect(buildTaxInputFromGuidedData(confirmed)?.energyCredits?.priorYearCarryforward).toBe("0");
    // Retained physical source fields must still be valid, even though new2026 costs are ineligible.
    for (const value of ["not a number", "-1"]) {
      const invalid = withEnergy({ ...newCost, priorYearCarryforward: "0", carryforwardSourceTaxYear: "2025", carryforwardConfirmed: true,
        qualifiedImprovements: [{ ...door, installationCompletedDate: "2026-03-01", panelLoadAmps: value }] }, 2026);
      expect(buildTaxInputFromGuidedData(invalid)).toBeNull();
    }
  });

  it.each([
    ["amount", { priorYearCarryforward: "0" }],
    ["source year", { carryforwardSourceTaxYear: "2024" }],
  ])("holds an edited 2026 carryforward %s until its actual source is reconfirmed", (_fact, edit) => {
    const energy = { ...emptyEnergyCreditData, priorYearCarryforward: "1500.09", carryforwardSourceTaxYear: "2025", carryforwardConfirmed: true };
    const state = withEnergy(energy, 2026);
    const changed = updateSectionData(state, "credits", { ...emptyCreditsData, energy: { ...energy, ...edit } });
    expect(changed.sectionData.credits?.energy?.carryforwardConfirmed).toBeNull();
    expect(validateSection(changed, "credits").status).toBe("partial");
    expect(buildTaxInputFromGuidedData(changed)).toBeNull();

    const corrected = { ...changed.sectionData.credits?.energy, ...edit, carryforwardSourceTaxYear: "2025" };
    const readyForReview = updateSectionData(changed, "credits", { ...emptyCreditsData, energy: corrected });
    expect(buildTaxInputFromGuidedData(readyForReview)).toBeNull();
    const reviewed = updateSectionData(readyForReview, "credits", { ...emptyCreditsData, energy: { ...corrected, carryforwardConfirmed: true } });
    expect(buildTaxInputFromGuidedData(reviewed)?.energyCredits?.priorYearCarryforward).toBe(corrected.priorYearCarryforward);
  });

  it("retains the 2026 carryforward confirmation on an unrelated edit", () => {
    const energy = { ...emptyEnergyCreditData, priorYearCarryforward: "1500.09", carryforwardSourceTaxYear: "2025", carryforwardConfirmed: true };
    const state = withEnergy(energy, 2026);
    const changed = updateSectionData(state, "credits", { ...emptyCreditsData, energy: { ...energy, residenceEligibilityConfirmed: false } });
    expect(changed.sectionData.credits?.energy?.carryforwardConfirmed).toBe(true);
    expect(buildTaxInputFromGuidedData(changed)?.energyCredits?.priorYearCarryforward).toBe("1500.09");
  });
});
