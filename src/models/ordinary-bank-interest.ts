import { z } from "zod";
import { d } from "@/utils/decimal.js";

/** The source may contain zero entries in ancillary boxes, but only box 1 contributes income. */
const money = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/u);
const zero = money.refine(value => d(value).isZero());
export const OrdinaryBankInterestSchema = z.strictObject({
  taxYear: z.union([z.literal(2025), z.literal(2026)]),
  accountHolder: z.literal("primary"), payer: z.string().trim().min(1),
  payerTin: z.string().trim().min(1).optional(), accountReference: z.string().trim().min(1).optional(),
  interestIncome: money.refine(value => d(value).gt(0) && d(value).lte(1500)),
  federalWithheld: zero, earlyWithdrawalPenalty: zero, usSavingsBondInterest: zero,
  foreignTaxPaid: zero, taxExemptInterest: zero, privateActivityBondInterest: zero,
  stateWithheld: zero, paDirectObligationInterest: zero.optional(),
});
