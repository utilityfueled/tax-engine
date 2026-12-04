import {z} from "zod";
import {d} from "@/utils/decimal.js";
import {DirectQualifiedDividendFacts2026Schema} from "./direct-qualified-dividend-facts.js";

const cents = z.string().regex(/^\d+(?:\.\d{1,2})?$/u);
const zero = cents.refine(value => d(value).isZero());
const domesticDividend = z.strictObject({
  taxYear: z.union([z.literal(2025),z.literal(2026)]), accountHolder: z.enum(["primary", "spouse"]),
  payer:z.string().trim().min(1), payerTin:z.string().trim().min(1), accountReference:z.string().trim().min(1),
  originalStatementReference:z.string().trim().min(1), ordinaryDividends:cents, qualifiedDividends:cents,
  directQualifiedDividendFacts2026:DirectQualifiedDividendFacts2026Schema.optional(),
  federalWithheld:cents, totalCapitalGainDistributions:cents, section1250Gain:zero, section1202Gain:zero, collectiblesGain:zero,
  nondividendDistributions:zero, section199ADividends:zero, foreignTaxPaid:zero, exemptInterestDividends:zero,
  specifiedPrivateActivityBondInterest:zero, stateWithheld:zero,
}).refine(row => (d(row.ordinaryDividends).gt(0) || d(row.totalCapitalGainDistributions).gt(0)) && d(row.qualifiedDividends).lte(row.ordinaryDividends) &&
  d(row.federalWithheld).lte(d(row.ordinaryDividends).plus(row.totalCapitalGainDistributions)) &&
  (row.taxYear===2025 || d(row.qualifiedDividends).isZero() ? !row.directQualifiedDividendFacts2026 :
    row.directQualifiedDividendFacts2026?.positionEnded===false && row.directQualifiedDividendFacts2026.relatedPaymentObligation===false),
  "Confirm one domestic dividend statement, eligible Box 1a/1b or Box 2a distributions, and the original holding records where applicable.");

export const OrdinaryQualifiedDividendSchema = domesticDividend.safeExtend({ accountHolder: z.literal("primary") });

export const JointQualifiedDividendSchema = domesticDividend.safeExtend({
  taxYear: z.literal(2025), totalCapitalGainDistributions: zero, directQualifiedDividendFacts2026: z.never().optional(),
}).refine(row => d(row.qualifiedDividends).gte("0.50"), "Confirm qualified dividends that round to a positive amount on the joint return.");

export const CapitalDistributionExceptionSchema = z.strictObject({
  capitalRecordsReference: z.string().trim().min(1),
  statementRecipientLastFour: z.string().regex(/^\d{4}$/u),
  onlyGainFromThisDomesticFundConfirmed: z.literal(true),
  noCapitalLossOrCarryoverConfirmed: z.literal(true),
  noQofDeferralConfirmed: z.literal(true),
});
