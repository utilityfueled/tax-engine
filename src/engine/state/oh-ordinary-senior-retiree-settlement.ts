import { z } from "zod";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { calculateOhioIT1040 } from "./oh-it-1040.js";
import { calculateOhioITSD2210 } from "./oh-it-sd-2210.js";
import type { calculateOhioOrdinarySeniorRetiree } from "./oh-ordinary-senior-retiree-calculation.js";

const accountAmount = z.string().trim().regex(/^\d{1,12}(?:\.\d{1,2})?$/u);
const accountSources = z.strictObject({
  sourceReference: z.string().trim().min(1).max(200),
  observationDate: z.iso.date(),
  taxYear: z.literal(2025),
  estimatedPayments: accountAmount,
  extensionPayments: accountAmount,
  appliedPriorOverpayment: accountAmount,
  originalReturnAndNoOtherActivityConfirmed: z.literal(true),
  payElectronicallyWithReturn: z.boolean(),
});

/** Spec: state/oh-ordinary-senior-retiree-settlement.yaml. */
export function calculateOhioOrdinarySeniorRetireeSettlement(
  income: ReturnType<typeof calculateOhioOrdinarySeniorRetiree>,
  source: unknown,
  verifiedNoWithholding: boolean,
  filingDate: string,
) {
  if (!verifiedNoWithholding) throw new Error("Verify the originals show no state or local withholding.");
  const account = accountSources.safeParse(source);
  if (!account.success || !isActualDate(filingDate) || !filingDate.startsWith("2026-") || account.data.observationDate !== filingDate) {
    throw new Error("Confirm the original 2025 Ohio account with records current on your 2026 filing day.");
  }
  const estimatedPayments = d(account.data.estimatedPayments).plus(account.data.extensionPayments).plus(account.data.appliedPriorOverpayment);
  if (!estimatedPayments.isZero()) throw new Error("This Ohio return requires explicit zero estimated payments, extension payments and applied prior overpayment.");

  const principal = income.lines.taxAfterCredits;
  const penalty = calculateOhioITSD2210({ taxYear: 2025, currentYearTaxLiability: principal, ohioWithholding: d(0), estimatedPayments });
  if (!penalty.safeHarborC || principal.eq(1)) throw new Error("This Ohio filing copy supports zero or $2 through $500 in tax after credits.");
  if (principal.gt(0) && !account.data.payElectronicallyWithReturn) {
    throw new Error("Confirm that you plan to pay the full Ohio balance electronically on the filing day.");
  }
  const days = Math.max(0, (Date.parse(filingDate + "T00:00:00Z") - Date.UTC(2026, 3, 15)) / 86_400_000);
  const interest = roundDollar(principal.times("0.07").times(days).div(365));

  return calculateOhioIT1040({
    taxYear: 2025,
    filingStatus: "single",
    federalAgi: income.lines.federalAgi,
    deductions: income.lines.deductions,
    exemptions: 1,
    nonrefundableCredits: income.lines.nonrefundableCredits,
    underpaymentPenalty: penalty.line17_totalPenalty,
    ohioWithholding: d(0),
    estimatedPayments,
    latePaymentInterest: interest,
  });
}
