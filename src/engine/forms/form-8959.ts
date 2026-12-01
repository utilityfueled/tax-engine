/**
 * Form 8959 — Additional Medicare Tax
 * Specs: spec/federal/form-8959.yaml and spec/federal/form-8959-2026-audit.yaml
 *
 * 0.9% additional tax on Medicare wages/SE and separately on actual RRTA
 * Medicare compensation. RRTA source method: spec/federal/rrta-tip-payroll.yaml.
 * Threshold: $200K single/HoH/QSS, $250K MFJ, $125K MFS.
 */

import Decimal from "decimal.js";
import type { TaxYearInput } from "@/models/inputs.js";
import type { CalculatedLine } from "@/models/outputs.js";
import type { FilingStatus, YearConstants } from "@/models/constants.js";
import { d, zeroFloor, roundDollar, sum } from "@/utils/decimal.js";
import { AuditTrail } from "@/utils/audit.js";
import { calculateUnreportedTipPayroll } from "./unreported-tip-payroll.js";
import { calculateForm8919 } from "./form-8919.js";
import { calculateRRTAPayrollSources } from "./rrta-payroll-sources.js";

export interface Form8959Result {
  medicareWages: Decimal; // Line 1
  unreportedTips: Decimal; // Line 2
  form8919Wages: Decimal; // Line 3
  selfEmploymentEarnings: Decimal; // 2025 line 8, 2026 draft line 13
  totalEarnings: Decimal;
  threshold: Decimal; // Filing-status threshold used in each income part
  excessOverThreshold: Decimal;
  additionalMedicareTax: Decimal; // 2025 line 18
  // Line 24: Additional Medicare withholding credited to Form 1040 line 25c
  withholdingCredit: Decimal;
  lines: CalculatedLine[];
  schedule2TaxComponents2026?: {
    additionalMedicareTaxOnSelfEmployment: Decimal; // 2026 draft line 18
    additionalMedicareTaxOnWagesAndRRTA: Decimal; // 2026 draft line 12
  };
}

export function calculateForm8959(
  input: TaxYearInput,
  selfEmploymentEarnings: Decimal,
  filingStatus: FilingStatus,
  constants: YearConstants
): Form8959Result {
  const audit = new AuditTrail();
  const draft2026 = input.taxpayer.taxYear === 2026;
  const rrta = calculateRRTAPayrollSources(input, constants);
  if (rrta && !selfEmploymentEarnings.isZero()) throw new Error("RRTA self-employment earnings require a separately supported payroll method.");
  if (rrta && filingStatus !== input.taxpayer.filingStatus) throw new Error("RRTA filing status must match the actual household.");
  const rate = constants.additionalMedicareTax.rate;
  const threshold = constants.additionalMedicareTax.threshold[filingStatus];

  // Line 1: Medicare wages from W-2s
  const medicareWages = roundDollar(input.w2s.reduce(
    (acc, w2) => acc.plus(d(w2.medicareWages)),
    new Decimal(0)
  ));
  audit.record("Form 8959", "1", "Medicare wages from W-2s", medicareWages,
    "Sum W-2 Box 5");

  const tipPayroll = calculateUnreportedTipPayroll(input, constants);
  const unreportedTips = tipPayroll.medicareTips;
  audit.record("Form 8959", "2", "Unreported tips subject to Medicare tax", unreportedTips,
    "Sum actual owner Form4137 line6 amounts");
  const owner = input.form8919?.accountHolder;
  const ownerW2s = owner === undefined ? input.w2s : input.w2s.filter(w2 =>
    (w2.accountHolder ?? (filingStatus !== "married_filing_jointly" ? "primary" : undefined)) === owner);
  const form8919 = input.form8919 ? calculateForm8919(input.form8919, constants, {
    socialSecurityWagesAndTipsAlreadyReported: sum(...ownerW2s.map(w2 => d(w2.socialSecurityWages))),
    w2SocialSecurityTipsAlreadyReported: sum(...ownerW2s.map(w2 => d(w2.socialSecurityTips))),
    form4137SocialSecurityTipsAlreadyReported: sum(...tipPayroll.forms.filter(form => owner === undefined || form.accountHolder === undefined || form.accountHolder === owner).map(form => form.line10)),
  }) : undefined;
  const form8919Wages = form8919?.line6 ?? new Decimal(0);
  audit.record("Form 8959", "3", "Form 8919 wages subject to Medicare tax", form8919Wages,
    "Supported Form 8919 Line 6");

  // Medicare wages and self-employment have separate tax lines and dollar rounding.
  const effectiveSE = roundDollar(zeroFloor(selfEmploymentEarnings));
  const wageBase = medicareWages.plus(roundDollar(unreportedTips)).plus(roundDollar(form8919Wages));
  const wageExcess = zeroFloor(wageBase.minus(threshold));
  const wageTax = roundDollar(wageExcess.times(rate));
  const remainingSEThreshold = zeroFloor(threshold.minus(wageBase));
  const seExcess = zeroFloor(effectiveSE.minus(remainingSEThreshold));
  const seTax = roundDollar(seExcess.times(rate));
  for (const [line, description, value, formula] of [
    ["4", "Medicare wages and tips", wageBase, "Lines 1 + 2 + 3"],
    ["5", "Wage threshold", threshold, `${filingStatus} threshold`],
    ["6", "Wages over threshold", wageExcess, "max(0, line 4 - line 5)"],
    ["7", "Additional Medicare Tax on wages", wageTax, "round(line 6 × 0.009)"],
  ] as const) audit.record("Form 8959", line, description, value, formula);
  const recordSelfEmploymentPart = () => {
    const [incomeLine, thresholdLine, wagesLine, remainingLine, excessLine, taxLine] =
      draft2026 ? ["13", "14", "15", "16", "17", "18"] : ["8", "9", "10", "11", "12", "13"];
    for (const [line, description, value, formula] of [
      [incomeLine, "Self-employment earnings", effectiveSE, "Nonnegative Schedule SE line 6"],
      [thresholdLine, "Self-employment threshold", threshold, `${filingStatus} threshold`],
      [wagesLine, "Wages reducing SE threshold", wageBase, "Line 4"],
      [remainingLine, "Remaining SE threshold", remainingSEThreshold, `max(0, line ${thresholdLine} - line ${wagesLine})`],
      [excessLine, "SE earnings over threshold", seExcess, `max(0, line ${incomeLine} - line ${remainingLine})`],
      [taxLine, "Additional Medicare Tax on self-employment", seTax,
        `round(line ${excessLine} × 0.009)${draft2026 ? " to Schedule 2 line 11" : ""}`],
    ] as const) audit.record("Form 8959", line, description, value, formula);
  };

  const rrtaCompensation = rrta ? roundDollar(rrta.medicareCompensation) : new Decimal(0);
  const rrtaExcess = zeroFloor(rrtaCompensation.minus(threshold));
  const rrtaTax = rrta ? roundDollar(rrtaExcess.times(rate)) : new Decimal(0);
  const totalEarnings = wageBase.plus(effectiveSE).plus(rrtaCompensation);
  const excessOverThreshold = wageExcess.plus(seExcess).plus(rrtaExcess);
  const additionalMedicareTax = wageTax.plus(seTax).plus(rrtaTax);
  const wageAndRRTATax = wageTax.plus(rrtaTax);
  if (!draft2026) recordSelfEmploymentPart();
  if (rrta) {
    const [compensationLine, thresholdLine, excessLine, taxLine] = draft2026 ? ["8", "9", "10", "11"] : ["14", "15", "16", "17"];
    for (const [line, description, value, formula] of [
      [compensationLine, "Original RRTA Medicare compensation", rrtaCompensation,
        `Rounded actual original W2 Box14${draft2026 ? "a" : ""} Tier1 Medicare compensation, separately sourced`],
      [thresholdLine, "RRTA threshold", threshold, "Actual filing-status threshold; independent of wage and SE compensation"],
      [excessLine, "RRTA compensation over threshold", rrtaExcess, `max(0, line${compensationLine}-line${thresholdLine})`],
      [taxLine, "Additional Medicare Tax on RRTA compensation", rrtaTax, `round(line${excessLine}*.009)`],
    ] as const) audit.record("Form 8959", line, description, value, formula);
  }
  if (draft2026) {
    audit.record("Form 8959", "12", "Additional Medicare Tax on Medicare wages and RRTA compensation", wageAndRRTATax,
      "Lines 7 + 11 to Schedule 2 line 17b");
    recordSelfEmploymentPart();
  } else {
    audit.record("Form 8959", "18", "Additional Medicare Tax", additionalMedicareTax,
      rrta ? "Lines7+13+17, each separately rounded at .009" : "Lines 7 + 13 (each separately rounded at 0.009); no RRTA compensation supplied");
  }

  // Part V: Employers withhold Additional Medicare Tax
  // on wages over $200K regardless of filing status. Credit for excess withholding.
  const regularMedicareRate = new Decimal("0.0145");
  const totalMedicareWithheld = input.w2s.reduce(
    (acc, w2) => acc.plus(d(w2.medicareWithheld)),
    new Decimal(0)
  );
  const roundedMedicareWithheld = roundDollar(totalMedicareWithheld);
  const roundedMedicareWages = roundDollar(medicareWages);
  const expectedRegularMedicare = roundDollar(roundedMedicareWages.times(regularMedicareRate));
  const wageWithholdingCredit = zeroFloor(roundedMedicareWithheld.minus(expectedRegularMedicare));
  const rrtaWithholdingCredit = rrta ? roundDollar(rrta.additionalMedicareWithheld) : new Decimal(0);
  const withholdingCredit = wageWithholdingCredit.plus(rrtaWithholdingCredit);
  audit.record("Form 8959", "19", "Medicare withholding", roundedMedicareWithheld, "Rounded sum W-2 box 6");
  audit.record("Form 8959", "20", "Medicare wages for withholding reconciliation", roundedMedicareWages, "Rounded sum W-2 box 5");
  audit.record("Form 8959", "21", "Regular Medicare withholding", expectedRegularMedicare, "Line 20 × 1.45%, rounded dollars");
  audit.record("Form 8959", "22", "Additional Medicare withholding on wages", wageWithholdingCredit, "max(0, line 19 - line 21)");
  if (rrta) audit.record("Form 8959", "23", "Actual RRTA Additional Medicare withholding", rrtaWithholdingCredit,
    `Rounded actual original W2 Box14${draft2026 ? "a" : ""} Additional Medicare withholding only`);
  audit.record("Form 8959", "24", "Additional Medicare withholding credit", withholdingCredit, rrta ? "Lines22+23 to Form1040line25c, actual RRTA withholding once" : "Supported non-RRTA line 22 → Form 1040 line 25c");

  return {
    medicareWages,
    unreportedTips,
    form8919Wages,
    selfEmploymentEarnings: effectiveSE,
    totalEarnings,
    threshold,
    excessOverThreshold,
    additionalMedicareTax,
    withholdingCredit,
    lines: audit.getLines(),
    ...(draft2026 && {
      schedule2TaxComponents2026: {
        additionalMedicareTaxOnSelfEmployment: seTax,
        additionalMedicareTaxOnWagesAndRRTA: wageAndRRTATax,
      },
    }),
  };
}
