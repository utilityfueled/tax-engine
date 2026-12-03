import { z } from "zod";
import { d } from "@/utils/decimal.js";

/** For the in-memory paper rendering call only. Bank fields must never enter the saved return. */
const electionSchema = z.strictObject({
  taxYear: z.union([z.literal(2025), z.literal(2026)]),
  refundAmount: z.string().regex(/^[1-9]\d*$/),
  routingNumber: z.string().regex(/^(?:0[1-9]|1[0-2]|2[1-9]|3[0-2])\d{7}$/),
  accountNumber: z.string().regex(/^(?=.*[A-Za-z0-9])[A-Za-z0-9-]{1,17}$/),
  accountType: z.enum(["checking", "savings"]),
  confirmed: z.literal(true),
});

export type OrdinaryW2RefundElection = z.infer<typeof electionSchema>;

export function readOrdinaryW2RefundElection(raw: unknown, year: number, fullRefund: string | undefined): OrdinaryW2RefundElection {
  const election = electionSchema.safeParse(raw);
  if (!election.success) throw new Error("Check the direct-deposit account type, bank numbers and confirmation.");
  const { taxYear, refundAmount, routingNumber } = election.data;
  if (taxYear !== year || refundAmount !== fullRefund) throw new Error("Confirm the refund amount for this return and tax year.");
  const weights = [3, 7, 1] as const;
  const check = [...routingNumber].reduce((sum, digit, index) => sum + Number(digit) * weights[index % 3], 0);
  if (check % 10 !== 0) throw new Error("Check the nine-digit routing number against your bank's direct-deposit instructions.");
  return election.data;
}

const refundWithoutBankSchema = electionSchema.pick({ taxYear: true, refundAmount: true, confirmed: true });
export type RefundWithoutBank = z.infer<typeof refundWithoutBankSchema>;

export function confirmRefundWithoutBank(raw: unknown, taxYear: number, refundAmount: string | undefined) {
  const result = refundWithoutBankSchema.safeParse(raw);
  if (!result.success || result.data.taxYear !== taxYear || result.data.refundAmount !== refundAmount) {
    throw new Error("Confirm the full refund and tax year for this return without bank information.");
  }
}

const estimatedTaxCreditSchema = z.strictObject({
  taxYear: z.union([z.literal(2025), z.literal(2026)]),
  estimatedTaxYear: z.number().int(),
  amount: z.string().regex(/^[1-9]\d*$/u),
  confirmed: z.literal(true),
});

const splitCreditSchema = estimatedTaxCreditSchema.extend({ refundRemainder: z.literal(true) });
export type OrdinaryW2CreditElection = z.infer<typeof estimatedTaxCreditSchema> & { refundRemainder?: true };

export function remainingRefundAfterCredit(overpayment: string, credit: string): string | undefined {
  if (!/^[1-9]\d*$/u.test(credit) || !/^[1-9]\d*$/u.test(overpayment) || d(credit).gte(overpayment)) return undefined;
  return d(overpayment).minus(credit).toFixed(0);
}

export function confirmedSplitOverpayment(raw: unknown, taxYear: number, overpayment?: string) {
  const parsed = splitCreditSchema.safeParse(raw);
  if (!parsed.success || !overpayment || parsed.data.taxYear !== taxYear || parsed.data.estimatedTaxYear !== taxYear + 1) {
    throw new Error("Confirm the amount to apply to next year's estimated tax on this return.");
  }
  const refund = remainingRefundAfterCredit(overpayment, parsed.data.amount);
  if (!refund) throw new Error("The partial estimated tax credit must be less than the total overpayment.");
  return { credit: parsed.data.amount, refund };
}

/** This election is printed on the current return only. */
export function confirmedEstimatedTaxCredit(raw: unknown, taxYear: number, overpayment: string | undefined): string {
  const parsed = estimatedTaxCreditSchema.safeParse(raw);
  if (!parsed.success || parsed.data.taxYear !== taxYear || parsed.data.estimatedTaxYear !== taxYear + 1 ||
      parsed.data.amount !== overpayment) {
    throw new Error("Confirm the full overpayment and following estimated tax year for this return.");
  }
  return parsed.data.amount;
}
