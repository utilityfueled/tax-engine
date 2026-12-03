import { z } from "zod";
import { d } from "@/utils/decimal.js";

export const ordinaryPlanPayrollFields = ["box12CodeD", "box12CodeAA", "box12CodeE", "box12CodeBB", "box12CodeEE"] as const;
export type OrdinaryPlanPayroll = Partial<Record<typeof ordinaryPlanPayrollFields[number], string>>;

const cents = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/u);
export const Traditional401kWorkpaperSchema = z.strictObject({
  plan: z.enum(["traditional-non-simple-401k", "non-simple-401k-with-designated-roth",
    "traditional-403b", "403b-with-designated-roth", "governmental-457b-roth-only"]),
  ordinaryRoth457ContributionsConfirmed: z.literal(true).optional(),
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
  const is457 = facts.plan === "governmental-457b-roth-only";
  const hasRoth = is457 || facts.plan === "non-simple-401k-with-designated-roth" || facts.plan === "403b-with-designated-roth";
  const pretaxCode = is457 ? undefined : is403b ? "box12CodeE" : "box12CodeD";
  const rothCode = is457 ? "box12CodeEE" : is403b ? "box12CodeBB" : "box12CodeAA";
  for (const field of ordinaryPlanPayrollFields) {
    if (field !== pretaxCode && field !== rothCode && !d(cents.parse(payroll[field] ?? "0")).isZero()) {
      throw new Error("The ordinary W-2 boxes must match the contribution codes of the single confirmed plan.");
    }
  }
  if (is457 && !facts.ordinaryRoth457ContributionsConfirmed) {
    throw new Error("Confirm the governmental plan's contributions and includible compensation on the annual plan record.");
  }
  if (is403b && !facts.annualAdditionsWithinLimitConfirmed) {
    throw new Error("Confirm the 403(b) annual additions limits from your plan records.");
  }
  const pretax = cents.parse((pretaxCode && payroll[pretaxCode]) ?? "0");
  const roth = cents.parse(payroll[rothCode] ?? "0");
  const total = d(pretax).plus(roth);
  if (!total.gt(0) || d(roth).gt(wages) || d(roth).gt(0) !== hasRoth ||
      !total.eq(facts.totalElectiveDeferrals) || facts.planSourceReference === originalW2Reference ||
      total.gt(year === 2025 ? "23500" : "24500")) {
    throw new Error("Check the annual elective deferral against the original W-2 and separate plan statement.");
  }
}
