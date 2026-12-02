import { z } from "zod";
import { d } from "@/utils/decimal.js";

const cents = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/u);
export const Traditional401kWorkpaperSchema = z.strictObject({
  plan: z.enum(["traditional-non-simple-401k", "non-simple-401k-with-designated-roth"]),
  planSourceReference: z.string().trim().min(1),
  totalElectiveDeferrals: cents,
  onlyPlanConfirmed: z.literal(true),
  noExcessOrCorrectiveDistributionsConfirmed: z.literal(true),
});

/** Box 1 already excludes eligible pre-tax deferrals and includes designated Roth deferrals. */
export function verifyOrdinaryW2TraditionalDeferral(
  year: 2025 | 2026, wages: string, codeD: string | undefined, codeAA: string | undefined,
  originalW2Reference: string, facts: z.infer<typeof Traditional401kWorkpaperSchema>,
) {
  const pretax = cents.parse(codeD ?? "0");
  const roth = cents.parse(codeAA ?? "0");
  const total = d(pretax).plus(roth);
  if (!total.gt(0) || d(roth).gt(wages) || d(roth).gt(0) !== (facts.plan === "non-simple-401k-with-designated-roth") ||
      !total.eq(facts.totalElectiveDeferrals) || facts.planSourceReference === originalW2Reference ||
      total.gt(year === 2025 ? "23500" : "24500")) {
    throw new Error("Check the annual elective deferral against the original W-2 and separate plan statement.");
  }
}
