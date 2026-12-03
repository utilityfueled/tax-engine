import { z } from "zod";
import { d } from "@/utils/decimal.js";

/** The source may contain zero entries in ancillary boxes, but only box 1 contributes income. */
const money = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/u);
const zero = money.refine(value => d(value).isZero());
export const OrdinaryBankInterestSchema = z.strictObject({
  taxYear: z.union([z.literal(2025), z.literal(2026)]),
  accountHolder: z.literal("primary"), payer: z.string().trim().min(1),
  payerTin: z.string().trim().min(1).optional(), accountReference: z.string().trim().min(1).optional(),
  interestIncome: money.refine(value => d(value).gt(0)),
  federalWithheld: zero, earlyWithdrawalPenalty: zero, usSavingsBondInterest: zero,
  foreignTaxPaid: zero, taxExemptInterest: zero, privateActivityBondInterest: zero,
  stateWithheld: zero, paDirectObligationInterest: zero.optional(),
});

type OrdinaryBankStatement = z.infer<typeof OrdinaryBankInterestSchema>;

const bankEmployerId = z.string().trim().regex(/^\d{2}-?\d{7}$/u)
  .refine(value => value.replace("-", "") !== "000000000");

type BankIdentification = Pick<OrdinaryBankStatement, "payer" | "payerTin" | "accountReference">;

/** Read only an account identifier. A statement date or document number can also end in four digits. */
export function printedBankAccountEnding(reference: string | undefined): string | undefined {
  const match = reference?.trim().match(/^(?:(?:checking|savings)(?: account)? |account )?(?:ending(?: in)? )?(?:[*x•]+[ -]?)?(\d{4,})$/iu);
  return match?.[1]?.slice(-4);
}

/** Identify the payers on two separate statements, holding ambiguous or repeated accounts. */
export function bankStatementPayerCount(first: BankIdentification, second: BankIdentification): 1 | 2 | undefined {
  const firstTin = bankEmployerId.safeParse(first.payerTin);
  const secondTin = bankEmployerId.safeParse(second.payerTin);
  if (!first.accountReference || !second.accountReference || !firstTin.success || !secondTin.success) return undefined;
  const sameTin = firstTin.data.replace("-", "") === secondTin.data.replace("-", "");
  const sameName = first.payer.toLowerCase() === second.payer.toLowerCase();
  if (sameTin !== sameName) return undefined;
  if (!sameTin) return 2;
  const firstEnding = printedBankAccountEnding(first.accountReference);
  const secondEnding = printedBankAccountEnding(second.accountReference);
  return firstEnding && secondEnding && firstEnding !== secondEnding ? 1 : undefined;
}

export function haveDistinctBankPayers(first: OrdinaryBankStatement, second: OrdinaryBankStatement): boolean {
  return bankStatementPayerCount(first, second) === 2;
}

export const JointOrdinaryBankInterestSchema = OrdinaryBankInterestSchema.extend({
  accountHolder: z.enum(["primary", "spouse"]),
  accountReference: z.string().trim().min(1),
  payerTin: bankEmployerId,
});

/** Uploaded recipient Copy B can verify ordinary interest and backup withholding. */
export const BankInterestCopyBSchema = OrdinaryBankInterestSchema.extend({ federalWithheld: money });

export const SingleFilerBankInterestSchema = BankInterestCopyBSchema.extend({
  interestIncome: money, earlyWithdrawalPenalty: money, usSavingsBondInterest: money,
}).refine(record => d(record.earlyWithdrawalPenalty).isZero() || d(record.usSavingsBondInterest).isZero(),
  "The bank CD penalty return supports Box 1 interest and Box 2 penalties on one statement.")
  .refine(record => d(record.federalWithheld).isZero() ||
    (d(record.interestIncome).gt(0) && d(record.earlyWithdrawalPenalty).isZero() && d(record.usSavingsBondInterest).isZero()),
    "Review Box 4 against the original domestic savings statement showing Box 1 interest.")
  .refine(record => taxableStatementInterest(record).gt(0) || d(record.earlyWithdrawalPenalty).gt(0),
    "Enter the taxable interest or early withdrawal penalty shown on the statement.");

export function taxableStatementInterest(record: { interestIncome: string; usSavingsBondInterest: string }) {
  return d(record.interestIncome).plus(record.usSavingsBondInterest);
}

export const BankCdPenaltyReportingSchema = z.strictObject({
  recipientTinLastFour: z.string().regex(/^\d{4}$/u),
  bankTimeDepositConfirmed: z.literal(true),
});

export const TreasuryInterestReportingSchema = z.strictObject({
  reportingHistoryReference: z.string().trim().min(1),
  recipientTinLastFour: z.string().regex(/^\d{4}$/u),
  noPreviouslyReportedInterest: z.literal(true),
  entireBox3TaxableThisYear: z.literal(true),
});

export const DomesticScheduleBAnswersSchema = z.strictObject({
  hasForeignAccounts: z.literal(false), hasForeignTrust: z.literal(false),
});

/** The IRS threshold applies to the unrounded source statement. */
export function exceedsScheduleBIncomeThreshold(amount: string) {
  return d(amount).gt("1500");
}

export { exceedsScheduleBIncomeThreshold as requiresOrdinaryBankScheduleB };
