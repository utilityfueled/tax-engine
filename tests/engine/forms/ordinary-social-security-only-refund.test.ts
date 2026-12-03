import { expect, it } from "vitest";
import { calculateOrdinarySocialSecurityOnlyRefund } from "@/engine/forms/ordinary-social-security-only-refund.js";

function completeYear() {
  return {
    taxpayer: { taxYear: 2025, filingStatus: "single" as const, dependents: [],
      primary: { firstName: "Robin", lastName: "Example", ssn: "111-22-3333", dateOfBirth: "1959-04-12", employmentValidSsnIssuedByDueDate: true },
      address: { street: "42 Example Road", city: "Columbus", state: "OH", zip: "43215" } },
    standardFacts: { primaryBlind: false, primaryCanBeClaimedAsDependent: false, primaryDeathDate: null,
      nonresidentAlien: false, dualStatusAlien: false, shortTaxYear: false },
    checkedAllSourcesThrough: "2025-12-31",
    retirement: {
      statement: { sourceType: "ssa-1099", sourceTaxYear: "2025", accountReference: "2025 original SSA statement",
        beneficiaryRole: "primary", recipient: "Robin Example", beneficiaryTaxIdLast4: "3333", benefitsPaid: "19620.60",
        benefitsRepaid: "0", netBenefits: "19620.60", federalWithheld: "1388.49", sourceFactsConfirmed: true, priorYearBenefits: false },
      evidence: { recipientSsn: "111-22-3333", medicarePremiums: "0", retirementOnlyConfirmed: true, noOtherItemsConfirmed: true },
    },
  };
}

it("computes an identified Social Security-only refund from exact Box 6", () => {
  const result = calculateOrdinarySocialSecurityOnlyRefund(completeYear());
  expect(result.exactWithholding.toFixed()).toBe("1388.49");
  expect(result.form1040.lines).toMatchObject({ "6a": "19621", "6b": "0", "9": "0", "11b": "0", "15": "0", "24": "0",
    "25b": "1388", "25d": "1388", "33": "1388", "34": "1388", "35a": "1388" });
  expect(result.form1040.lines["37"]).toBeUndefined();
});

it("uses the age and SSN facts for the standard and additional senior deductions", () => {
  const input = completeYear();
  input.taxpayer.primary.dateOfBirth = "1961-01-01";
  expect(calculateOrdinarySocialSecurityOnlyRefund(input).form1040.lines).toMatchObject({ "12e": "17750", "13b": "6000", "14": "23750" });
  input.taxpayer.primary.employmentValidSsnIssuedByDueDate = false;
  expect(calculateOrdinarySocialSecurityOnlyRefund(input).form1040.lines).toMatchObject({ "12e": "17750", "13b": undefined, "14": "17750" });
  input.taxpayer.primary.dateOfBirth = "1961-01-02";
  expect(calculateOrdinarySocialSecurityOnlyRefund(input).form1040.lines).toMatchObject({ "12e": "15750", "13b": undefined, "14": "15750" });
});

it("holds a taxable benefit, a mismatched original, or an unsupported payment", () => {
  const input = completeYear();
  const attempt = (patch: Partial<typeof input.retirement.statement>) => calculateOrdinarySocialSecurityOnlyRefund({
    ...input, retirement: { ...input.retirement, statement: { ...input.retirement.statement, ...patch } },
  });
  expect(() => attempt({ benefitsPaid: "50003", netBenefits: "50003" })).toThrow(/taxable benefits/i);
  expect(() => attempt({ beneficiaryTaxIdLast4: "3334" })).toThrow(/reconcile the beneficiary/i);
  expect(() => attempt({ benefitsRepaid: "1", netBenefits: "19619.60" })).toThrow(/repayments/i);
  expect(() => attempt({ federalWithheld: "0.49" })).toThrow(/positive whole-dollar/i);
  expect(() => calculateOrdinarySocialSecurityOnlyRefund({ ...input, checkedAllSourcesThrough: "2025-12-30" })).toThrow();
});
