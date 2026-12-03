import { z } from "zod";
import { d } from "@/utils/decimal.js";

export const ordinaryPlanPayrollFields = ["box12CodeD", "box12CodeAA", "box12CodeE", "box12CodeBB"] as const;
export type OrdinaryPlanPayroll = Partial<Record<typeof ordinaryPlanPayrollFields[number], string>>;

const cents = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/u);
export const Traditional401kWorkpaperSchema = z.strictObject({
  plan: z.enum(["traditional-non-simple-401k", "non-simple-401k-with-designated-roth",
    "traditional-403b", "403b-with-designated-roth"]),
  annualAdditionsWithinLimitConfirmed: z.literal(true).optional(),
  planSourceReference: z.string().trim().min(1),
  totalElectiveDeferrals: cents,
  onlyPlanConfirmed: z.literal(true),
  noExcessOrCorrectiveDistributionsConfirmed: z.literal(true),
});

/** Box 1 already excludes eligible pre-tax deferrals and includes designated Roth deferrals. */
export function verifyOrdinaryW2TraditionalDeferral(
  year: 2025 | 2026, wages: string, payroll: OrdinaryPlanPayroll,
  originalW2Reference: string, facts: z.infer<typeof Traditional401kWorkpaperSchema>,
) {
  const is403b = facts.plan === "traditional-403b" || facts.plan === "403b-with-designated-roth";
  const hasRoth = facts.plan === "non-simple-401k-with-designated-roth" || facts.plan === "403b-with-designated-roth";
  const otherCodes = is403b ? [payroll.box12CodeD, payroll.box12CodeAA] : [payroll.box12CodeE, payroll.box12CodeBB];
  if (otherCodes.some(value => !d(cents.parse(value ?? "0")).isZero())) {
    throw new Error("The ordinary W-2 boxes must match the contribution codes of the single confirmed plan.");
  }
  if (is403b && !facts.annualAdditionsWithinLimitConfirmed) {
    throw new Error("Confirm the 403(b) annual additions limits from your plan records.");
  }
  const pretax = cents.parse((is403b ? payroll.box12CodeE : payroll.box12CodeD) ?? "0");
  const roth = cents.parse((is403b ? payroll.box12CodeBB : payroll.box12CodeAA) ?? "0");
  const total = d(pretax).plus(roth);
  if (!total.gt(0) || d(roth).gt(wages) || d(roth).gt(0) !== hasRoth ||
      !total.eq(facts.totalElectiveDeferrals) || facts.planSourceReference === originalW2Reference ||
      total.gt(year === 2025 ? "23500" : "24500")) {
    throw new Error("Check the annual elective deferral against the original W-2 and separate plan statement.");
  }
}
