/**
 * Schedule 2 — Additional Taxes
 * Specs: spec/federal/schedule-2.yaml and spec/federal/schedule-2-2026-audit.yaml
 *
 * Part I: AMT + excess PTC repayment
 * Part II: SE tax, Additional Medicare, NIIT, etc.
 * Total flows to Form 1040 Line 23.
 */

import Decimal from "decimal.js";
import type { CalculatedLine } from "@/models/outputs.js";
import { sum } from "@/utils/decimal.js";
import { AuditTrail } from "@/utils/audit.js";

interface Schedule2CommonInput {
  amt?: Decimal; // Line 2 (Form 6251)
  excessAPTCRepayment?: Decimal; // Line 1a
  newVehicleTransferRepayment?: Decimal; // Line 1b
  usedVehicleTransferRepayment?: Decimal; // Line 1c
  selfEmploymentTax: Decimal; // Line 4 (Schedule SE)
  niitTax: Decimal;
  hsaAdditionalTax?: Decimal;
  hsaRecaptureTax?: Decimal;
  unreportedSSTax?: Decimal;
  form8919Tax?: Decimal;
  uncollectedSSTax?: Decimal;
  householdEmploymentTax?: Decimal;
  /** @deprecated Accepted for compatibility but never included; Form 2210 belongs on Form 1040 line 38. */
  estimatedTaxPenalty?: Decimal;
}

export interface Schedule2Input extends Schedule2CommonInput {
  taxYear?: 2025;
  additionalMedicareTax: Decimal; // Line 11 (Form 8959)
  penaltyTax?: Decimal; // Line 8 (Form 5329 and related distributions)
}

interface Schedule2Input2026 extends Schedule2CommonInput {
  taxYear: 2026;
  additionalMedicareTaxOnSelfEmployment: Decimal;
  additionalMedicareTaxOnWagesAndRRTA: Decimal;
  taxOnDistributions: Decimal;
  taxOnExcessContributionsAndAccumulations: Decimal;
}

export interface Schedule2Result {
  amt: Decimal;
  excessAPTCRepayment: Decimal;
  partITotal: Decimal; // Line 3

  selfEmploymentTax: Decimal;
  unreportedSSTax: Decimal;
  form8919Tax: Decimal;
  additionalMedicareTax: Decimal;
  niitTax: Decimal;
  hsaAdditionalTax: Decimal;
  hsaRecaptureTax: Decimal;
  householdEmploymentTax: Decimal;
  partIITotal: Decimal; // Line 21

  totalAdditionalTaxes: Decimal; // Line 21 → 1040 Line 23

  lines: CalculatedLine[];
}

export function calculateSchedule2(input: Schedule2Input | Schedule2Input2026): Schedule2Result {
  const audit = new AuditTrail();

  // ── Part I ────────────────────────────────────────────

  const amt = input.amt ?? new Decimal(0);
  audit.record("Sched 2", "2", "AMT", amt, "Form 6251");

  const excessAPTCRepayment = input.excessAPTCRepayment ?? new Decimal(0);
  audit.record("Sched 2", "1a", "Excess APTC repayment", excessAPTCRepayment, "Form 8962");

  const newVehicleTransferRepayment = input.newVehicleTransferRepayment ?? new Decimal(0);
  const usedVehicleTransferRepayment = input.usedVehicleTransferRepayment ?? new Decimal(0);
  audit.record("Sched 2", "1b", "New clean vehicle transferred-credit repayment", newVehicleTransferRepayment, "Form 8936 Schedule A new-vehicle repayment");
  audit.record("Sched 2", "1c", "Used clean vehicle transferred-credit repayment", usedVehicleTransferRepayment, "Form 8936 Schedule A used-vehicle repayment");
  const additionsToTax = sum(excessAPTCRepayment, newVehicleTransferRepayment, usedVehicleTransferRepayment);
  audit.record("Sched 2", "1z", "Additions to tax", additionsToTax, "Supported lines 1a + 1b + 1c");
  const partITotal = amt.plus(additionsToTax);
  audit.record("Sched 2", "3", "Part I total", partITotal, "Line 1z + Line 2");

  // ── Part II ───────────────────────────────────────────

  audit.record("Sched 2", "4", "Self-employment tax", input.selfEmploymentTax, "Schedule SE Line 12");
  const unreportedSSTax = input.unreportedSSTax ?? new Decimal(0);
  const form8919Tax = input.form8919Tax ?? new Decimal(0);
  const uncollectedSSTax = input.uncollectedSSTax ?? new Decimal(0);
  const hsaAdditionalTax = input.hsaAdditionalTax ?? new Decimal(0);
  const hsaRecaptureTax = input.hsaRecaptureTax ?? new Decimal(0);
  const householdEmploymentTax = input.householdEmploymentTax ?? new Decimal(0);
  const tipAndWageTax = unreportedSSTax.plus(form8919Tax);
  const hsaTaxes = hsaAdditionalTax.plus(hsaRecaptureTax);
  const additionalMedicareTax = input.taxYear === 2026
    ? input.additionalMedicareTaxOnSelfEmployment.plus(input.additionalMedicareTaxOnWagesAndRRTA)
    : input.additionalMedicareTax;

  let partIITotal: Decimal;
  if (input.taxYear === 2026) {
    const sectionATotal = sum(input.selfEmploymentTax, input.taxOnDistributions, input.niitTax,
      input.additionalMedicareTaxOnSelfEmployment, hsaTaxes);
    const otherEmploymentTax = sum(householdEmploymentTax, input.additionalMedicareTaxOnWagesAndRRTA, uncollectedSSTax);
    const sectionBTotal = sum(tipAndWageTax, otherEmploymentTax, input.taxOnExcessContributionsAndAccumulations);
    partIITotal = sectionATotal.plus(sectionBTotal);

    for (const [line, description, value, formula] of [
      ["5", "Additional tax on distributions from tax-favored accounts", input.taxOnDistributions, "Form 5329 lines 4 and 8 and supported Form 1099-Q additional tax"],
      ["6", "Net investment income tax", input.niitTax, "Form 8960 line 17"],
      ["11", "Additional Medicare Tax on self-employment income", input.additionalMedicareTaxOnSelfEmployment, "Form 8959 self-employment component (2026 draft line 18)"],
      ["13c", "Additional tax on HSA distributions", hsaAdditionalTax, "Form 8889 line 17b"],
      ["13d", "Additional tax from HSA testing-period failure", hsaRecaptureTax, "Form 8889 line 21"],
      ["14", "Subtotal of line 13 additional income taxes", hsaTaxes, "Supported lines 13c + 13d"],
      ["15", "Total additional income taxes", sectionATotal, "Supported lines 4 + 5 + 6 + 11 + 14"],
      ["16a", "Social Security and Medicare tax on unreported tips", unreportedSSTax, "Form 4137 line 13"],
      ["16b", "Uncollected Social Security and Medicare tax on wages", form8919Tax, "Form 8919 line 13"],
      ["16c", "Total additional Social Security and Medicare tax", tipAndWageTax, "Lines 16a + 16b"],
      ["17a", "Household employment taxes", householdEmploymentTax, "Schedule H line 26 or line 8 if Schedule H stops at line 9"],
      ["17b", "Additional Medicare Tax on wages and RRTA compensation", input.additionalMedicareTaxOnWagesAndRRTA, "Form 8959 wage and RRTA components (2026 draft line 12)"],
      ["17c", "Uncollected Social Security, Medicare, or RRTA tax", uncollectedSSTax, "Form W-2 box 12 codes A, B, M and N"],
      ["17d", "Total other employment taxes", otherEmploymentTax, "Lines 17a + 17b + 17c"],
      ["18", "Additional tax on excess contributions or accumulations", input.taxOnExcessContributionsAndAccumulations, "Supported Form 5329 contribution and accumulation taxes"],
      ["20", "Total additional employment and other taxes", sectionBTotal, "Supported lines 16c + 17d + 18"],
      ["21", "Total additional taxes", partIITotal, "Lines 15 + 20 → Form 1040 line 23"],
    ] as const) {
      audit.record("Sched 2", line, description, value, formula);
    }
  } else {
    audit.record(
      "Sched 2",
      "5",
      "Additional Social Security and Medicare tax on tips",
      unreportedSSTax,
      "Form 4137 Line 13"
    );

    audit.record(
      "Sched 2",
      "6",
      "Uncollected Social Security and Medicare tax on wages",
      form8919Tax,
      "Form 8919 Line 13"
    );

    audit.record(
      "Sched 2",
      "7",
      "Total of lines 5 and 6",
      tipAndWageTax,
      "Line 5 + Line 6",
      {
        "Line 5": unreportedSSTax,
        "Line 6": form8919Tax,
      }
    );

    audit.record(
      "Sched 2",
      "13",
      "Uncollected Social Security, Medicare, or RRTA tax",
      uncollectedSSTax,
      "Uncollected Social Security, Medicare, or RRTA tax on tips or group-term life insurance"
    );

    const penaltyTax = input.penaltyTax ?? new Decimal(0);
    audit.record(
      "Sched 2",
      "8",
      "Additional tax on IRAs and other qualified retirement plans",
      penaltyTax,
      "Form 5329 additional tax on early or other supported retirement-plan distributions"
    );

    audit.record("Sched 2", "11", "Additional Medicare Tax", input.additionalMedicareTax, "Form 8959 Line 18");
    audit.record("Sched 2", "12", "Net Investment Income Tax", input.niitTax, "Form 8960 Line 17");
    audit.record("Sched 2", "17c", "Additional tax on HSA distributions", hsaAdditionalTax, "Form 8889 Line 17b");
    audit.record("Sched 2", "17d", "Additional tax from HSA testing-period failure", hsaRecaptureTax, "Form 8889 Line 21");

    audit.record("Sched 2", "9", "Household employment taxes", householdEmploymentTax, "Schedule H Line 26");

    partIITotal = sum(
      input.selfEmploymentTax,
      tipAndWageTax,
      penaltyTax,
      householdEmploymentTax,
      input.additionalMedicareTax,
      input.niitTax,
      uncollectedSSTax,
      hsaAdditionalTax,
      hsaRecaptureTax
    );
    audit.record("Sched 2", "18", "Subtotal of line 17 additional taxes", hsaTaxes, "Supported lines 17c + 17d");
    audit.record("Sched 2", "19", "Net elective-payment recapture", new Decimal(0), "No supported Form 4255 recapture; estimated-tax penalty is reported on Form 1040 line 38");
    audit.record("Sched 2", "21", "Total other taxes", partIITotal, "Lines 4, 7 through 16, 18 and 19 → Form 1040 line 23; excludes Part I and estimated-tax penalty");
  }

  return {
    amt,
    excessAPTCRepayment,
    partITotal,
    selfEmploymentTax: input.selfEmploymentTax,
    unreportedSSTax,
    form8919Tax,
    additionalMedicareTax,
    niitTax: input.niitTax,
    hsaAdditionalTax,
    hsaRecaptureTax,
    householdEmploymentTax,
    partIITotal,
    totalAdditionalTaxes: partIITotal,
    lines: audit.getLines(),
  };
}
