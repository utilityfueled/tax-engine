/** Spec: spec/federal/ordinary-w2-payment-voucher.yaml. */
import { z } from "zod";
import { d } from "@/utils/decimal.js";

const centsAmount = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u);
const paperPaymentSources = z.strictObject({
  taxYear: z.union([z.literal(2025), z.literal(2026)]),
  returnForm: z.enum(["1040", "1040-SR", "1040-NR"]),
  returnAmountOwed: centsAmount,
  annualReturnConfirmed: z.literal(true),
  payment: z.strictObject({
    method: z.enum(["check", "money-order"]),
    amount: centsAmount,
    singleInstrumentConfirmed: z.literal(true),
  }),
});

/** Return the exact paper instrument amount after checking it against the annual return. */
export function confirmedVoucherPaymentAmount(sources: unknown, year: 2025 | 2026): string {
  const parsed = paperPaymentSources.safeParse(sources);
  if (!parsed.success || parsed.data.taxYear !== year) throw new Error("Form 1040-V requires a confirmed annual return and paper payment");
  const { payment, returnAmountOwed } = parsed.data;
  const amount = d(payment.amount);
  if (amount.lte(0) || amount.gt(d(returnAmountOwed))) {
    throw new Error("Form 1040-V requires a positive payment within the confirmed amount owed");
  }
  if (payment.method === "check" && amount.gte(d("100000000"))) {
    throw new Error("Form 1040-V does not accept a single check of $100 million or more");
  }
  return amount.toFixed(2);
}
