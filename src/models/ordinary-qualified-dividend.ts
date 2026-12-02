import {z} from "zod";
import {d} from "@/utils/decimal.js";
import {DirectQualifiedDividendFacts2026Schema} from "./direct-qualified-dividend-facts.js";

const cents = z.string().regex(/^\d+(?:\.\d{1,2})?$/u);
const zero = cents.refine(value => d(value).isZero());
export const OrdinaryQualifiedDividendSchema = z.strictObject({
  taxYear: z.union([z.literal(2025),z.literal(2026)]), accountHolder:z.literal("primary"),
  payer:z.string().trim().min(1), payerTin:z.string().trim().min(1), accountReference:z.string().trim().min(1),
  originalStatementReference:z.string().trim().min(1), ordinaryDividends:cents, qualifiedDividends:cents,
  directQualifiedDividendFacts2026:DirectQualifiedDividendFacts2026Schema.optional(),
  federalWithheld:zero, totalCapitalGainDistributions:zero, section1250Gain:zero, section1202Gain:zero, collectiblesGain:zero,
  nondividendDistributions:zero, section199ADividends:zero, foreignTaxPaid:zero, exemptInterestDividends:zero,
  specifiedPrivateActivityBondInterest:zero, stateWithheld:zero,
}).refine(row => d(row.ordinaryDividends).gt(0) && d(row.qualifiedDividends).lte(row.ordinaryDividends) &&
  (row.taxYear===2025 || d(row.qualifiedDividends).isZero() ? !row.directQualifiedDividendFacts2026 :
    row.directQualifiedDividendFacts2026?.positionEnded===false && row.directQualifiedDividendFacts2026.relatedPaymentObligation===false),
  "Confirm one domestic dividend statement, any eligible Box 1b portion, no sales, and no other distributions.");
