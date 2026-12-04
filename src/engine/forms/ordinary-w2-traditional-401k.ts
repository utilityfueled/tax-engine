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

const annualTraditional401kRecord = Traditional401kWorkpaperSchema.pick({
  planSourceReference: true, totalElectiveDeferrals: true,
}).extend({ employerEin: z.string().regex(/^\d{9}$/u) });

export const TwoTraditional401kPlansSchema = z.strictObject({
  first: annualTraditional401kRecord,
  second: annualTraditional401kRecord,
  annualPlanRecordsConfirmed: z.literal(true),
  onlyRegularTraditionalPlansConfirmed: z.literal(true),
  noExcessCatchUpOrCorrectionsConfirmed: z.literal(true),
});

export function verifyTwoTraditional401kPlans(
  payroll: readonly [OrdinaryPlanPayroll & { employer: { ein: string } }, OrdinaryPlanPayroll & { employer: { ein: string } }],
  originalReferences: readonly [string, string],
  plans: z.output<typeof TwoTraditional401kPlansSchema>,
) {
  const planRecords = [plans.first, plans.second];
  const references = [...originalReferences, ...planRecords.map(record => record.planSourceReference)];
  if (new Set(references.map(reference => reference.trim().toLowerCase())).size !== references.length) {
    throw new Error("Identify a separate annual plan record for each employer and both distinct W-2 originals.");
  }
  const amounts = payroll.map(w2 => d(cents.parse(w2.box12CodeD ?? "0")));
  if (payroll.some((w2, index) => w2.employer.ein.replaceAll("-", "") !== planRecords[index].employerEin ||
      !amounts[index].gt(0) || !amounts[index].eq(planRecords[index].totalElectiveDeferrals) ||
      ordinaryPlanPayrollFields.some(field => field !== "box12CodeD" && !d(w2[field]).isZero()))) {
    throw new Error("Match each employer’s annual deferrals to its positive W-2 Box 12 Code D. Review other contributions separately.");
  }
  if (amounts[0].plus(amounts[1]).gt("24500")) {
    throw new Error("Combined 2026 401(k) elective deferrals exceed the $24,500 limit. Review the excess deferrals before preparing this return.");
  }
}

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
