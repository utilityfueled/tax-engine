/** Private physical summary mapping. Spec: spec/federal/schedule-1-a.yaml. */
import { createHash } from "node:crypto";
import { z } from "zod";
import { d, sum } from "@/utils/decimal.js";

const blankSha256 = "d9fa8bcd087b92d10cad7be644b7369e18ecd719d9524f5b0849d2a9a2840b54";
const summaryCells = {
  line3: "form1[0].Page1[0].f1_09[0]",
  line15: "form1[0].Page1[0].f1_109[0]",
  line27: "form1[0].Page2[0].f2_45[0]",
  line36: "form1[0].Page3[0].f3_14[0]",
  line43: "form1[0].Page3[0].f3_22[0]",
  line44: "form1[0].Page3[0].f3_23[0]",
} as const;

const source = {
  taxYear: z.literal(2026),
  returnReference: z.string().trim().min(1),
  sourceReference: z.string().trim().min(1),
  confirmed: z.literal(true),
};
// These 71-point native fields use 9-point Helvetica. Keep the printed amount
// within 12 characters (including the sign) and normalize explicit zero cents.
const wholeAmount = z.string().regex(/^\d{1,12}(?:\.0{1,2})?$/u);
const magi = z.string().regex(/^(?:\d{1,12}|-\d{1,11})(?:\.0{1,2})?$/u);
const workpapers = z.strictObject({
  schedule1A: z.strictObject({
    ...source, line3: magi, line15: wholeAmount, line27: wholeAmount,
    line36: wholeAmount, line43: wholeAmount, line44: wholeAmount,
  }),
  form1040: z.strictObject({ ...source, line13a: wholeAmount }),
});

/** Reconcile reported totals from two confirmed workpapers for the same return. */
export function projectSchedule1A2026Summary(rawWorkpapers: unknown, blank: Uint8Array) {
  if (createHash("sha256").update(blank).digest("hex") !== blankSha256) {
    throw new Error("Unexpected 2026 Schedule 1-A template revision.");
  }
  const { schedule1A, form1040 } = workpapers.parse(rawWorkpapers);
  if (schedule1A.returnReference !== form1040.returnReference) {
    throw new Error("Schedule 1-A and Form 1040 must identify the same return.");
  }
  const total = sum(d(schedule1A.line15), d(schedule1A.line27), d(schedule1A.line36), d(schedule1A.line43));
  if (!total.eq(schedule1A.line44)) throw new Error("Schedule 1-A line 44 must equal the sum of its deductions.");
  if (!total.eq(form1040.line13a)) throw new Error("Schedule 1-A line 44 must match Form 1040 line 13a.");

  const fields: Record<string, string> = {};
  for (const key of Object.keys(summaryCells) as (keyof typeof summaryCells)[]) {
    fields[summaryCells[key]] = d(schedule1A[key]).toFixed();
  }
  return { fields, form1040Line13a: total };
}
