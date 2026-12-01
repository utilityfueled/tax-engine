import { z } from "zod";
import { isActualDate } from "@/utils/civil-date.js";
import { isIncompleteDividendAccountReference } from "@/utils/dividend-account-reference.js";

const reference = z.string().trim().min(1);
const date = z.string().refine(isActualDate, "Enter an actual civil date.");
const dollarsAndCents = z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Enter a nonnegative amount in dollars and cents.");

export const DirectQualifiedDividendFacts2026Schema = z.object({
  sourceTaxYear: z.literal(2026),
  sourceAsOfDate: date,
  statementReference: reference,
  accountReference: reference.refine(value => !isIncompleteDividendAccountReference(value), "Enter a stable, unambiguous account reference."),
  accountHolder: z.enum(["primary", "spouse"]),
  issuerName: reference,
  securityIdentifier: reference,
  lotReference: reference,
  paymentReference: reference,
  positionReference: reference,
  relatedPaymentReference: reference,
  originalBox1bAmount: dollarsAndCents,
  acquiredOn: date,
  exDividendOn: date,
  paidOn: date,
  heldThrough: date,
  positionEnded: z.boolean(),
  sourceFactsConfirmed: z.boolean(),
  singleDomesticCommonStockLotConfirmed: z.boolean(),
  entireBox1bAllocatedConfirmed: z.boolean(),
  noDiminishedRiskConfirmed: z.boolean(),
  relatedPaymentObligation: z.boolean(),
  relatedPaymentAmount: dollarsAndCents,
});

export type DirectQualifiedDividendFacts2026 = z.infer<typeof DirectQualifiedDividendFacts2026Schema>;
