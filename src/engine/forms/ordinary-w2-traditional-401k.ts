import { z } from "zod";
import { d, roundDollar } from "@/utils/decimal.js";
import { saverCreditRateAtIncome } from "./form-8880.js";

const cents = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/u);
export const Traditional401kWorkpaperSchema = z.strictObject({
  plan: z.literal("traditional-non-simple-401k"),
  planSourceReference: z.string().trim().min(1),
  totalElectiveDeferrals: cents,
  onlyPlanConfirmed: z.literal(true),
  noExcessOrCorrectiveDistributionsConfirmed: z.literal(true),
});

/** Spec: federal/ordinary-w2-traditional-401k.yaml. Box 1 already excludes the deferral. */
export function verifyOrdinaryW2TraditionalDeferral(
  year: 2025 | 2026, wages: string, codeD: string | undefined,
  originalW2Reference: string, facts: z.infer<typeof Traditional401kWorkpaperSchema>,
) {
  if (!cents.safeParse(codeD).success || !d(codeD).gt(0) ||
      !d(codeD).eq(facts.totalElectiveDeferrals) || facts.planSourceReference === originalW2Reference ||
      d(codeD).gt(year === 2025 ? "23500" : "24500")) {
    throw new Error("Check the annual elective deferral against the original W-2 and separate plan statement.");
  }
  if (!saverCreditRateAtIncome("single", roundDollar(d(wages)), year).isZero()) {
    throw new Error("Review eligibility and actual contributions on Form 8880 before preparing this return.");
  }
}
