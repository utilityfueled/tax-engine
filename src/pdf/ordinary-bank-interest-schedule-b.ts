import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { BankInterestCopyBSchema, DomesticScheduleBAnswersSchema, JointOrdinaryBankInterestSchema, OrdinaryBankInterestSchema, SingleFilerBankInterestSchema, bankStatementPayerCount, exceedsScheduleBIncomeThreshold, taxableStatementInterest } from "@/models/ordinary-bank-interest.js";
import { JointQualifiedDividendSchema, OrdinaryQualifiedDividendSchema } from "@/models/ordinary-qualified-dividend.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const sources = z.object({bankInterest: z.union([SingleFilerBankInterestSchema, JointOrdinaryBankInterestSchema]),
  secondBankInterest: OrdinaryBankInterestSchema.optional(), scheduleBPartThree: DomesticScheduleBAnswersSchema.optional()});
const blanks = { 2025: "dd1ec3719954532bd219343d81385a2ada3c8e9573fc755a3893f1fbbecc63e2",
  2026: "f4b1827b12113dcdc2b5e14181b3c658fa5553a277dea02e5106000b592815af" };

/** Spec: federal/ordinary-bank-interest-schedule-b-paper.yaml. Native fields match for these two pinned annual blanks. */
export async function renderOrdinaryBankInterestScheduleB(raw: unknown, name: string, ssn: string, line2b: string, template?: Uint8Array) {
  const { bankInterest: bank, secondBankInterest, scheduleBPartThree } = sources.parse(raw);
  const payerCount = secondBankInterest && bankStatementPayerCount(bank, secondBankInterest);
  if (secondBankInterest && (!payerCount || secondBankInterest.taxYear !== bank.taxYear || !OrdinaryBankInterestSchema.safeParse(bank).success)) {
    throw new Error("Use two identified, primary-owned ordinary bank statements from the same tax year for Schedule B.");
  }
  const firstPayerInterest = taxableStatementInterest(bank).plus(secondBankInterest && payerCount === 1 ? secondBankInterest.interestIncome : "0");
  return renderDomesticScheduleB({year:bank.taxYear, interest:{payer:bank.payer, reported:firstPayerInterest.toFixed(), transfer:line2b},
    secondInterest: secondBankInterest && payerCount === 2 ? {payer: secondBankInterest.payer, reported: secondBankInterest.interestIncome} : undefined,
    name, ssn, answers:scheduleBPartThree, template});
}

export function renderOrdinaryDividendScheduleB(raw: unknown, name: string, ssn: string, line3b?: string, template?: Uint8Array, line2b?: string) {
  const {dividend, bankInterest, scheduleBPartThree} = z.object({dividend: z.union([OrdinaryQualifiedDividendSchema, JointQualifiedDividendSchema]),
    bankInterest: BankInterestCopyBSchema.optional(), scheduleBPartThree: DomesticScheduleBAnswersSchema.optional()}).parse(raw);
  return renderDomesticScheduleB({year:dividend.taxYear, dividends:{payer:dividend.payer, reported:dividend.ordinaryDividends, transfer:line3b},
    interest:bankInterest && {payer:bankInterest.payer, reported:bankInterest.interestIncome, transfer:line2b},
    name, ssn, answers:scheduleBPartThree, template});
}

interface ScheduleBPayer {payer:string; reported:string; transfer?:string}

async function renderDomesticScheduleB({year, interest, secondInterest, dividends, name, ssn, answers, template}: {
  year: 2025 | 2026; interest?:ScheduleBPayer; secondInterest?:ScheduleBPayer; dividends?:ScheduleBPayer; name: string; ssn: string;
  answers?: z.infer<typeof DomesticScheduleBAnswersSchema>; template?: Uint8Array;
}) {
  const interestTotal = d(interest?.reported ?? "0").plus(secondInterest?.reported ?? "0");
  const payers = [interest && {...interest, reported:interestTotal.toFixed()},dividends].filter((payer):payer is ScheduleBPayer => Boolean(payer));
  if (!payers.some(payer => exceedsScheduleBIncomeThreshold(payer.reported))) return undefined;
  const bytes = template && Uint8Array.from(template);
  if (!bytes || bytesToHex(sha256(bytes)) !== blanks[year] || !answers ||
      payers.some(payer => roundDollar(d(payer.reported)).toFixed() !== payer.transfer)) {
    throw new Error("Confirm the official annual Schedule B, foreign account and trust answers, and the amounts carried to Form 1040.");
  }
  const doc = await PDFDocument.load(bytes);
  removeTrustedTemplateLegacyFormData(doc);
  const write = await officialPaperTextWriter(doc);
  const page = "topmostSubform[0].Page1[0].";
  write(page + "f1_01[0]", name);
  write(page + "f1_02[0]", ssn);
  if (interest) {
    const {payer, reported} = interest;
    const amount = roundDollar(d(reported)).toFixed();
    write(page + "Line1_ReadOrder[0].f1_03[0]", payer);
    write(page + "f1_04[0]", amount);
    if (secondInterest) {
      write(page + "f1_05[0]", secondInterest.payer);
      write(page + "f1_06[0]", roundDollar(d(secondInterest.reported)).toFixed());
    }
    const total = roundDollar(interestTotal).toFixed();
    write(page + "f1_31[0]", total);
    write(page + "f1_33[0]", total);
  }
  if (dividends) {
    const {payer, reported} = dividends;
    const amount = roundDollar(d(reported)).toFixed();
    write(page + "ReadOrderControl[0].f1_34[0]", payer);
    write(page + "f1_35[0]", amount);
    write(page + "f1_64[0]", amount);
  }
  const form = doc.getForm();
  form.getCheckBox(page + "TagcorrectingSubform[0].c1_1[1]").check();
  form.getCheckBox(page + "c1_3[1]").check();
  await flattenForm(form, { requireCurrentAppearances: true });
  return doc.save();
}
