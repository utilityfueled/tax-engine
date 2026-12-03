/** Spec: spec/federal/ordinary-w2-withholding-safe-harbor.yaml. */
import { z } from "zod";
import { d, roundDollar } from "@/utils/decimal.js";
import type { OrdinaryW2Form1040Result } from "./form-1040-ordinary-w2-candidate.js";
import { calculateForm2210 } from "./form-2210.js";

export interface OrdinaryWithholdingReviewDraft {
  priorReturnReference?: string;
  priorReturnWasJoint?: boolean | null;
  regularMethodConfirmed?: boolean | null;
  farmerOrFisher?: boolean | null;
  requestIrsPenaltyBill?: true;
  priorZeroTax?: {
    year: number;
    filedForFullYear?: boolean | null;
    citizenOrResidentAllYear?: boolean | null;
    totalTaxBeforePayments?: string;
  };
}

const reviewSchema = z.strictObject({
  taxYear: z.union([z.literal(2025), z.literal(2026)]),
  sourceDigest: z.string().regex(/^[0-9a-f]{64}$/u),
  priorReturnReference: z.string().trim().min(1),
  priorReturnWasJoint: z.literal(false),
  regularMethodConfirmed: z.literal(true),
  farmerOrFisher: z.literal(false),
  requestIrsPenaltyBill: z.literal(true).optional(),
  priorZeroTax: z.strictObject({
    year: z.number().int(),
    filedForFullYear: z.literal(true),
    citizenOrResidentAllYear: z.literal(true),
    totalTaxBeforePayments: z.string().regex(/^\d+(?:\.\d{1,2})?$/u),
  }).optional(),
}).refine(review => !(review.requestIrsPenaltyBill && review.priorZeroTax));

export type OrdinaryW2PenaltyTreatment = "safe-harbor" | "irs-bill";

/** Called only after the ordinary single W-2 calculator reconciles the original with the return. */
export function ordinaryW2PenaltyTreatment(result: OrdinaryW2Form1040Result, box2: string,
  sourceDigest: string, review: unknown): OrdinaryW2PenaltyTreatment | undefined {
  const proof = reviewSchema.safeParse(review);
  if (!proof.success || proof.data.taxYear !== result.taxYear || proof.data.sourceDigest !== sourceDigest) return undefined;
  const { lines, taxYear } = result;
  const total = lines[taxYear === 2025 ? "24" : "24c"];
  if (!total || total !== lines["22"] || !lines["25a"] || lines["25a"] !== lines["33"]) return undefined;
  const tax = d(total);
  const original = d(box2);
  const reported = d(lines["25a"]);
  const required = tax.times("0.90");
  if (!roundDollar(original).eq(reported)) return undefined;
  if (proof.data.requestIrsPenaltyBill) return taxYear === 2025 ? "irs-bill" : undefined;
  const previous = proof.data.priorZeroTax;
  if (previous) {
    // IRC 6654(e)(2) is a separate exception even when withholding is zero.
    return previous.year === taxYear - 1 && d(previous.totalTaxBeforePayments).isZero() ? "safe-harbor" : undefined;
  }
  if (original.lt(required) || reported.lt(required)) return undefined;
  const check = calculateForm2210({
    taxYear, filingStatus: "single", currentYearTax: tax, incomeTaxAfterCredits: tax,
    withholding: reported, refundableCredits: d(0), estimatedPayments: d(0),
    facts: { priorYearJointReturn: false, withholdingMethod: "equal-installments", calculationMethod: "regular", waiverRequested: false },
  });
  return check.safeHarborMet && check.penalty.isZero() && !check.requiresForm2210 ? "safe-harbor" : undefined;
}

export function ordinaryWithholdingCoversInstallments(result: OrdinaryW2Form1040Result, box2: string,
  sourceDigest: string, review: unknown): boolean {
  return ordinaryW2PenaltyTreatment(result, box2, sourceDigest, review) === "safe-harbor";
}
