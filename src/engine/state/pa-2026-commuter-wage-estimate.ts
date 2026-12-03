import { z } from "zod";
import { STATE_TAX_CONSTANTS } from "@/models/constants.js";
import { FEDERAL_2026_INDEXED } from "@/models/federal-2026-indexed.js";
import { AuditTrail } from "@/utils/audit.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar, zeroFloor } from "@/utils/decimal.js";

const amount = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/);
const payroll = z.strictObject({
  employee: z.string().trim().min(1), employer: z.string().trim().min(1), reference: z.string().trim().min(1),
  paidOn: z.iso.date(), wages: amount, withholding: amount, expectedWages: amount, expectedWithholding: amount,
});
const facts = z.strictObject({
  taxYear: z.literal(2026), observedOn: z.iso.date(), nyResidence: z.literal(true), onSiteWork: z.literal(true),
  wagesOnly: z.literal(true), childlessSingle: z.literal(true), noOtherPAItems: z.literal(true),
  pa: payroll, ny: payroll,
});

export type CommuterPayroll = z.infer<typeof payroll>;
export type PACommuterDraft = {
  observedOn?: string;
  pa?: Partial<CommuterPayroll>;
  ny?: Partial<CommuterPayroll>;
  nyResidence?: boolean | null;
  onSiteWork?: boolean | null;
  wagesOnly?: boolean | null;
  childlessSingle?: boolean | null;
  noOtherPAItems?: boolean | null;
};

/** 2026 PA nonresident payroll projection, spec/state/pa-2026-commuter-wage-estimate.yaml. */
export function calculatePACommuterWageEstimate(input: unknown, today: string) {
  const parsed = facts.safeParse(input);
  if (!parsed.success) throw new Error("Complete both payroll records, remaining amounts and confirmations. Enter 0 when an amount is zero.");
  const source = parsed.data;
  if (!isActualDate(today) || !source.observedOn.startsWith("2026-") || source.observedOn > today) {
    throw new Error("Use an actual 2026 payroll review date no later than today.");
  }
  if (source.pa.employer.toLowerCase() === source.ny.employer.toLowerCase()) {
    throw new Error("Use separate Pennsylvania and New York employers for this estimate.");
  }
  if (source.pa.employee.toLowerCase() !== source.ny.employee.toLowerCase()) {
    throw new Error("Both 2026 payroll statements must belong to the same employee.");
  }
  for (const row of [source.pa, source.ny]) {
    if (!row.paidOn.startsWith("2026-") || row.paidOn > source.observedOn) {
      throw new Error("Each statement must show a 2026 pay date on or before the review date.");
    }
    if (!d(row.wages).gt(0) || d(row.withholding).gt(row.wages) || d(row.expectedWithholding).gt(row.expectedWages)) {
      throw new Error("Each employer must have paid wages. Check the corresponding actual and expected withholding.");
    }
    if (source.observedOn === "2026-12-31" && !d(row.expectedWages).isZero()) {
      throw new Error("At the close of December 31, include all 2026 pay in the actual records.");
    }
  }
  const paPay = d(source.pa.wages).plus(source.pa.expectedWages);
  const nyPay = d(source.ny.wages).plus(source.ny.expectedWages);
  if (paPay.plus(nyPay).lt(FEDERAL_2026_INDEXED.eitc.completedPhaseOutSingleHoH[0])) {
    throw new Error("Below $19,540 in combined wages, this estimate needs a review of tax credits.");
  }

  const audit = new AuditTrail();
  const form = "PA 2026 nonresident wage estimate";
  const paWages = audit.record(form, "pa-pay", "PA compensation", roundDollar(paPay), "Round PA actual plus expected wages", { actual: source.pa.wages, expected: source.pa.expectedWages });
  const nyWages = audit.record(form, "ny-pay", "NY compensation", roundDollar(nyPay), "Round NY actual plus expected wages", { actual: source.ny.wages, expected: source.ny.expectedWages });
  const paTax = audit.record(form, "tax", "Projected Pennsylvania tax", roundDollar(paWages.times(STATE_TAX_CONSTANTS.pa[2026].personalIncomeTaxRate)), "PA compensation × 3.07%, rounded", { paWages });
  const paWithholding = audit.record(form, "withholding", "Projected PA withholding", roundDollar(d(source.pa.withholding).plus(source.pa.expectedWithholding)), "Round PA actual plus expected withholding", { actual: source.pa.withholding, expected: source.pa.expectedWithholding });
  const difference = audit.record(form, "difference", "Withholding less income tax", paWithholding.minus(paTax), "Projected PA withholding less tax", { paWithholding, paTax });
  return { paWages, nyWages, paTax, paWithholding, excess: zeroFloor(difference), shortfall: zeroFloor(difference.negated()), lines: audit.getLines() };
}
