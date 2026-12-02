import { z } from "zod";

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
  if (taxYear !== year || refundAmount !== fullRefund) throw new Error("Confirm the full refund for this return and tax year.");
  const weights = [3, 7, 1] as const;
  const check = [...routingNumber].reduce((sum, digit, index) => sum + Number(digit) * weights[index % 3], 0);
  if (check % 10 !== 0) throw new Error("Check the nine-digit routing number against your bank's direct-deposit instructions.");
  return election.data;
}
