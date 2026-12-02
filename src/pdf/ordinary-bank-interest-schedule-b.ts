import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { DomesticScheduleBAnswersSchema, OrdinaryBankInterestSchema, exceedsScheduleBIncomeThreshold } from "@/models/ordinary-bank-interest.js";
import { OrdinaryQualifiedDividendSchema } from "@/models/ordinary-qualified-dividend.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const sources = z.object({bankInterest: OrdinaryBankInterestSchema, scheduleBPartThree: DomesticScheduleBAnswersSchema.optional()});
const blanks = { 2025: "dd1ec3719954532bd219343d81385a2ada3c8e9573fc755a3893f1fbbecc63e2",
  2026: "f4b1827b12113dcdc2b5e14181b3c658fa5553a277dea02e5106000b592815af" };

/** Spec: federal/ordinary-bank-interest-schedule-b-paper.yaml. Native fields match for these two pinned annual blanks. */
export async function renderOrdinaryBankInterestScheduleB(raw: unknown, name: string, ssn: string, line2b: string, template?: Uint8Array) {
  const { bankInterest: bank, scheduleBPartThree } = sources.parse(raw);
  return renderDomesticScheduleB({ year: bank.taxYear, payer: bank.payer, reported: bank.interestIncome, kind: "interest",
    name, ssn, transfer: line2b, answers: scheduleBPartThree, template });
}

export function renderOrdinaryDividendScheduleB(raw: unknown, name: string, ssn: string, line3b: string, template?: Uint8Array) {
  const {dividend, scheduleBPartThree} = z.object({dividend: OrdinaryQualifiedDividendSchema,
    scheduleBPartThree: DomesticScheduleBAnswersSchema.optional()}).parse(raw);
  return renderDomesticScheduleB({ year: dividend.taxYear, payer: dividend.payer, reported: dividend.ordinaryDividends, kind: "dividends",
    name, ssn, transfer: line3b, answers: scheduleBPartThree, template });
}

async function renderDomesticScheduleB({year, payer, reported, kind, name, ssn, transfer, answers, template}: {
  year: 2025 | 2026; payer: string; reported: string; kind: "interest" | "dividends"; name: string; ssn: string;
  transfer: string; answers?: z.infer<typeof DomesticScheduleBAnswersSchema>; template?: Uint8Array;
}) {
  if (!exceedsScheduleBIncomeThreshold(reported)) return undefined;
  const amount = roundDollar(d(reported)).toFixed();
  const bytes = template && Uint8Array.from(template);
  if (!bytes || bytesToHex(sha256(bytes)) !== blanks[year] || !answers || amount !== transfer) {
    throw new Error("Confirm the official annual Schedule B, foreign account and trust answers, and the amount carried to Form 1040.");
  }
  const doc = await PDFDocument.load(bytes);
  removeTrustedTemplateLegacyFormData(doc);
  const write = await officialPaperTextWriter(doc);
  const page = "topmostSubform[0].Page1[0].";
  write(page + "f1_01[0]", name);
  write(page + "f1_02[0]", ssn);
  if (kind === "interest") {
    write(page + "Line1_ReadOrder[0].f1_03[0]", payer);
    write(page + "f1_04[0]", amount);
    write(page + "f1_31[0]", amount);
    write(page + "f1_33[0]", amount);
  } else {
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
