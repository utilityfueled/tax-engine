/** Spec: spec/federal/ordinary-w2-employer-pension.yaml */
import { z } from "zod";
import { Form1099RSchema, type Taxpayer } from "@/models/inputs";
import { d, roundDollar } from "@/utils/decimal";
import { isActualDate } from "@/utils/civil-date";
import { isBeforeAge59AndHalfDate } from "@/utils/retirement-age";
import { calculateForm1099R } from "./form-1099-r";

const ref = z.string().trim().min(1);
const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u);
const zero = amount.refine(value => d(value).isZero());
export const PensionStatement = z.strictObject({
  taxYear: z.union([z.literal(2025), z.literal(2026)]), payer: ref, payerTin: z.string().regex(/^\d{2}-?\d{7}$/u),
  accountReference: ref, accountHolder: z.literal("primary"), distributionCode: z.literal("7"),
  iraSepSimple: z.literal(false), taxableAmountNotDetermined: z.literal(false),
  grossDistribution: amount, taxableAmount: amount, federalWithheld: amount,
  employeeContributions: zero, capitalGainIncluded: zero, netUnrealizedAppreciation: zero, otherSourceAmount: zero,
  inPlanRothRolloverAmount: zero, trumpAccount: z.literal(false).optional(), excessContributionEarnings: zero.optional(),
});
export const PensionEvidence = z.strictObject({
  recipientName: ref, recipientTinLast4: z.string().regex(/^\d{4}$/u), sourceReference: ref,
  firstPaymentDate: z.iso.date(), lastPaymentDate: z.iso.date(), ownPeriodicEmployerPensionConfirmed: z.literal(true),
  noAfterTaxInvestmentOrRolloverConfirmed: z.literal(true), otherBoxesAndItemsConfirmed: z.literal(true),
  copyBDelivery: z.enum(["separate-paper", "local-copy-b", "not-required"]),
  copyBSha256: z.string().regex(/^[0-9a-f]{64}$/u).optional(),
});
export function calculateOrdinaryEmployerPension(taxpayer: Taxpayer, record: z.output<typeof PensionStatement>,
  proof: z.output<typeof PensionEvidence>, wageSource: string, observedThrough: string) {
  const person = taxpayer.primary, year = taxpayer.taxYear;
  const normalize = (s: string) => s.trim().replace(/\s+/gu, " ").toUpperCase();
  if (record.taxYear !== year || !/^\d{9}$/u.test(record.payerTin.replace("-", "")) || /^0{9}$/u.test(record.payerTin.replace("-", "")) ||
      !d(record.taxableAmount).gt(0) || !d(record.grossDistribution).eq(record.taxableAmount) || d(record.federalWithheld).gt(record.taxableAmount) ||
      normalize(proof.recipientName) !== normalize(person.firstName+" "+person.lastName) || !person.ssn?.endsWith(proof.recipientTinLast4) ||
      normalize(proof.sourceReference) === normalize(wageSource) || !isActualDate(proof.firstPaymentDate) || !isActualDate(proof.lastPaymentDate) ||
      !proof.firstPaymentDate.startsWith(year+"-") || !proof.lastPaymentDate.startsWith(year+"-") ||
      proof.firstPaymentDate >= proof.lastPaymentDate || proof.lastPaymentDate > observedThrough ||
      !isActualDate(person.dateOfBirth) || isBeforeAge59AndHalfDate(new Date(person.dateOfBirth+"T00:00:00Z"), new Date(proof.firstPaymentDate+"T00:00:00Z")) ||
      (year === 2026 && (record.trumpAccount !== false || record.excessContributionEarnings === undefined)) ||
      (d(record.federalWithheld).isZero() !== (proof.copyBDelivery === "not-required")) ||
      (proof.copyBDelivery === "local-copy-b") !== Boolean(proof.copyBSha256)) {
    throw new Error("Reconcile the actual pension recipient, payments, taxable amount, withholding and required Copy B.");
  }
  const result=calculateForm1099R([Form1099RSchema.parse(record)], {taxYear:year,taxpayer,asOfDate:observedThrough});
  if (!result.pensionGrossReported.isZero() || !result.pensionTaxable.eq(record.taxableAmount) || !result.federalWithholding.eq(record.federalWithheld)) {
    throw new Error("This pension requires a separate retirement calculation.");
  }
  return { taxable:roundDollar(result.pensionTaxable), withheld:roundDollar(result.federalWithholding) };
}
