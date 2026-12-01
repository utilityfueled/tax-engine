// Spec: spec/federal/guided-input.yaml, child-credit-identity; spec/federal/form-8812.yaml, dependent-taxpayer-claim
import { describe, expect, it } from "vitest";
import { buildTaxInputFromGuidedData, buildW2Inputs } from "@/lib/guided-interview-bridge";
import { personalFactErrors } from "@/lib/guided-taxpayer-facts";
import { w2FactErrors } from "@/lib/guided-w2-facts";
import { type PersonalInfoData } from "@/lib/guided-interview-flow";
import { completeDependent, completePersonalInfo, startCompleteInterview } from "./complete-facts";

function actualFacts(): PersonalInfoData {
  return { ...completePersonalInfo, employmentValidSsnIssuedByDueDate: true, tinIssuedByDueDate: true,
    childTaxCredit: { bonaFidePuertoRicoResident: false, possessionIncomeExclusion: "0", nonTaxableCombatPayElection: "0" },
    dependentCount: "1", dependents: [{ ...completeDependent, ctcSsnEligible: true, odcTinEligible: true }] };
}
function input(facts: PersonalInfoData, year: number, status: "single" | "mfj" = "single") {
  const state = startCompleteInterview({ filingStatus: status, incomeTypes: [], lifeEvents: [], stateCode: "OH" });
  return buildTaxInputFromGuidedData({ ...state, taxYear: year, sectionData: { "personal-info": facts } });
}
describe("guided child credit identity facts", () => {
  it("preserves actual code Q and requires a matching year and owner for a positive amount", () => {
    const original = { employerName: "Synthetic employer", employerEin: "99-8887777", wages: "2000", federalWithheld: "0", box12CodeQ: "2,250.50" };
    expect(w2FactErrors([original], "single", 2026)).toHaveProperty("w2-0-sourceTaxYear");
    expect(w2FactErrors([original], "single", 2026)).toHaveProperty("w2-0-accountHolder");
    const complete = { ...original, sourceTaxYear: "2026", accountHolder: "primary" as const };
    expect(w2FactErrors([complete], "single", 2026)).not.toHaveProperty("w2-0-box12CodeQ");
    expect(buildW2Inputs([complete])[0]).toMatchObject({ taxYear: 2026, accountHolder: "primary", box12CodeQ: "2250.50" });
    expect(buildW2Inputs([{ ...complete, box12CodeQ: "0" }])[0]).toMatchObject({ box12CodeQ: "0" });
    expect(buildW2Inputs([{ ...complete, box12CodeQ: "" }])[0]).not.toHaveProperty("box12CodeQ");
    expect(w2FactErrors([{ ...complete, box12CodeQ: "-0.01" }], "single", 2026)).toHaveProperty("w2-0-box12CodeQ");
  });

  it("requires actual identity facts for claimed child credits in either guided year", () => {
    for (const year of [2025, 2026]) {
      const facts = actualFacts();
      expect(input(facts, year)).not.toBeNull();
      for (const incomplete of [
        { ...facts, employmentValidSsnIssuedByDueDate: undefined },
        { ...facts, dependents: [{ ...completeDependent, ctcSsnEligible: undefined }] },
        { ...facts, childTaxCredit: undefined },
        { ...facts, childTaxCredit: { ...facts.childTaxCredit, possessionIncomeExclusion: "" } },
      ]) expect(input(incomplete, year)).toBeNull();
    }
  });

  it("holds an otherwise eligible child credit when filer claimability needs reconciliation", () => {
    const youngChild = { ...completeDependent, dateOfBirth: "2023-06-01" };
    const otherDependent = { ...completeDependent, relationship: "parent" as const, dateOfBirth: "1960-05-01",
      qualifiesForCTC: false, qualifiesForODC: true };
    for (const year of [2024, 2025, 2026]) {
      const primary = actualFacts();
      primary.dateOfBirth = "2006-01-01";
      primary.dependents = [youngChild];
      primary.standardDeductionFacts = { ...primary.standardDeductionFacts,
        primaryCanBeClaimedAsDependent: true, dependentEarnedIncome: "28000" };
      const joint = actualFacts();
      joint.standardDeductionFacts = { ...joint.standardDeductionFacts,
        spouseCanBeClaimedAsDependent: true, dependentEarnedIncome: "28000" };
      joint.dependents = [otherDependent];
      if (year === 2024) {
        expect(input(primary, year)?.standardDeductionFacts?.primaryCanBeClaimedAsDependent).toBe(true);
        expect(input(joint, year, "mfj")?.standardDeductionFacts?.spouseCanBeClaimedAsDependent).toBe(true);
        continue;
      }
      for (const [facts, status] of [[primary, "single"], [joint, "mfj"]] as const) {
        const saved = JSON.parse(JSON.stringify(facts)) as PersonalInfoData;
        expect.soft(personalFactErrors(saved, status, year)).toHaveProperty("ctcDependentTaxpayer",
          expect.stringMatching(/solely.*withheld income tax or estimated tax payments/i));
        expect.soft(input(saved, year, status) === null).toBe(true);
        expect(saved).toEqual(facts);
      }
      expect(input({ ...primary, dependents: [{ ...youngChild, ctcSsnEligible: false }] }, year))
        .not.toBeNull();
      expect(input({ ...primary, dependents: [{ ...youngChild, qualifiesForCTC: false }] }, year))
        .not.toBeNull();
      expect(input({ ...joint, dependents: [{ ...otherDependent, odcTinEligible: false }] }, year, "mfj"))
        .not.toBeNull();
      expect(input({ ...joint, standardDeductionFacts: { ...joint.standardDeductionFacts, spouseCanBeClaimedAsDependent: false } }, year, "mfj"))
        .not.toBeNull();
      expect(personalFactErrors({ ...primary, standardDeductionFacts: { ...primary.standardDeductionFacts,
        primaryCanBeClaimedAsDependent: null } }, "single", year)).toMatchObject({
        "standard-primaryCanBeClaimedAsDependent": expect.any(String),
      });
    }
  });

  it("rejects explicit relative categories for CTC and preserves independently confirmed ODC", () => {
    for (const year of [2025, 2026]) {
      for (const relationship of ["parent", "other"] as const) {
        const facts = actualFacts();
        facts.dependents = [{ ...completeDependent, relationship }];
        expect(personalFactErrors(facts, "single", year)["dependent-0-relationship"]).toMatch(/relationship.*Child Tax Credit/i);
        expect(input(facts, year)).toBeNull();

        facts.dependents = [{ ...completeDependent, relationship,
          dateOfBirth: relationship === "parent" ? "1955-05-01" : completeDependent.dateOfBirth,
          qualifiesForCTC: false, qualifiesForODC: true, odcTinEligible: true }];
        expect(input(facts, year)?.taxpayer.dependents[0]).toMatchObject({
          relationship, qualifiesForCTC: false, qualifiesForODC: true, odcTinEligible: true,
        });
      }
    }
  });

  it("forwards known false and exact possession amounts without converting eligibility", () => {
    const facts = actualFacts();
    facts.employmentValidSsnIssuedByDueDate = false;
    facts.tinIssuedByDueDate = false;
    facts.dependents![0]!.ctcSsnEligible = false;
    facts.childTaxCredit = { bonaFidePuertoRicoResident: false, puertoRicoExcludedIncome: "9007199254740993.00", form4563ExcludedIncome: "0.01", nonTaxableCombatPayElection: "0" };
    const result = input(facts, 2026);
    expect(result?.taxpayer.primary).toMatchObject({ employmentValidSsnIssuedByDueDate: false, tinIssuedByDueDate: false });
    expect(result?.taxpayer.dependents[0]).toMatchObject({ qualifiesForCTC: true, ctcSsnEligible: false, qualifiesForODC: false });
    expect(result?.childTaxCredit).toEqual({ ...facts.childTaxCredit, puertoRicoExcludedIncome: "9007199254740993", possessionIncomeExclusion: "9007199254740993.01" });
    expect(input({ ...facts, childTaxCredit: { ...facts.childTaxCredit, possessionIncomeExclusion: "-1" } }, 2026)).toBeNull();
  });
  it("requires the other joint filer's actual timely TIN and keeps ODC separate", () => {
    const facts = actualFacts();
    facts.spouse = { ...facts.spouse!, employmentValidSsnIssuedByDueDate: false, tinIssuedByDueDate: true };
    expect(input(facts, 2026, "mfj")?.taxpayer.spouse?.tinIssuedByDueDate).toBe(true);
    expect(input({ ...facts, spouse: { ...facts.spouse, tinIssuedByDueDate: undefined } }, 2026, "mfj")).toBeNull();
    facts.dependents = [{ ...completeDependent, qualifiesForCTC: false, qualifiesForODC: true, odcTinEligible: false }];
    facts.childTaxCredit = { possessionIncomeExclusion: "0" };
    expect(input(facts, 2026, "mfj")?.taxpayer.dependents[0]?.odcTinEligible).toBe(false);
    expect(personalFactErrors({ ...facts, tinIssuedByDueDate: false }, "mfj", 2026)).toHaveProperty("primaryIdentity");
  });
});
