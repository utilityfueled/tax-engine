/** Spec: spec/federal/form-8995-2026-template.yaml. Private draft review only. */
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { calculateForm8995 } from "@/engine/forms/form-8995.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { d } from "@/utils/decimal.js";
import { markReviewPdf } from "../../export-policy.js";

const page1 = "topmostSubform[0].Page1[0].";
const page2 = "topmostSubform[0].Page2[0].";

export const FORM_8995_2026_CANDIDATE = Object.freeze({
  taxYear: 2026,
  retrievedAt: "2026-12-01",
  mappingVersion: "2026.1-draft-candidate",
  reviewStatus: "independent-review-pending",
  filingQualified: false,
  templates: Object.freeze({
    form8995: "d698390e2990de21b8df9ccb485f9309b817707d4871581118337bf7c1b14fd8",
    form1040: "e044e765ace334c76bda7910bd3193fc813c7789d06340124359b885c98d58d0",
  }),
});

const recordReference = z.string().trim().min(1);
const wholeDollars = z.string().regex(/^(0|[1-9]\d{0,14})$/);
const originalsSchema = z.strictObject({
  originalsConfirmed: z.literal(true),
  business: z.strictObject({
    taxYear: z.literal(2026),
    recordReference,
    qualifiedIncome: z.string().regex(/^(0|[1-9]\d{0,14})(\.\d{1,2})?$/).refine(amount => d(amount).gt(0)),
    materiallyParticipated: z.boolean(),
    onlyQualifiedSoleProprietorshipConfirmed: z.literal(true),
    notCooperativePatronConfirmed: z.literal(true),
  }),
  returnWorksheet: z.strictObject({
    taxYear: z.literal(2026),
    filingStatus: z.literal("single"),
    recordReference,
    taxableIncomeBeforeQbi: z.string().regex(/^(0|-?[1-9]\d{0,14})$/),
    netCapitalGain: wholeDollars,
    qualifiedDividends: wholeDollars,
    noQbiLossCarryoverConfirmed: z.literal(true),
    noReitOrPtpComponentConfirmed: z.literal(true),
  }),
});

const auditFields = {
  "1i": "Table[0].Row1i[0].f1_5[0]",
  "2": "f1_18[0]", "3": "f1_19[0]", "4": "f1_20[0]", "5": "f1_21[0]",
  "6": "f1_22[0]", "7": "f1_23[0]", "8": "f1_24[0]", "9": "f1_25[0]",
  "10": "f1_26[0]", "11": "f1_27[0]", "12": "f1_28[0]", "13": "f1_29[0]", "14": "f1_30[0]",
  "15": "f1_31[0]", "16": "f1_32[0]", "17": "f1_33[0]", "18": "f1_34[0]", "19": "f1_35[0]",
};

type Templates = Record<keyof typeof FORM_8995_2026_CANDIDATE.templates, Uint8Array>;

export async function renderPrivateForm89952026Review(rawOriginals: unknown, blanks: Templates) {
  const candidate = FORM_8995_2026_CANDIDATE;
  for (const name of Object.keys(candidate.templates) as (keyof Templates)[]) {
    if (createHash("sha256").update(blanks[name]).digest("hex") !== candidate.templates[name]) {
      throw new Error("Unreviewed Form 8995 or Form 1040 draft template revision.");
    }
  }
  const parsed = originalsSchema.safeParse(rawOriginals);
  if (!parsed.success) throw new Error("Form 8995 review requires confirmed original business and 2026 return worksheet facts.");
  const { business, returnWorksheet } = parsed.data;
  const taxableIncomeBeforeQBI = d(returnWorksheet.taxableIncomeBeforeQbi);
  if (taxableIncomeBeforeQBI.gt(FEDERAL_2026_CONSTANTS.qbi.simplifiedThreshold[returnWorksheet.filingStatus])) {
    throw new Error("Form 8995 review is limited to the 2026 simplified computation threshold.");
  }
  const result = calculateForm8995({
    taxYear: returnWorksheet.taxYear,
    qbiSources: [{ name: "Qualified sole proprietorship", qbi: d(business.qualifiedIncome), materiallyParticipated: business.materiallyParticipated }],
    taxableIncomeBeforeQBI,
    netCapitalGain: d(returnWorksheet.netCapitalGain),
    qualifiedDividends: d(returnWorksheet.qualifiedDividends),
  });

  const [deduction, returnDoc] = await Promise.all([PDFDocument.load(blanks.form8995), PDFDocument.load(blanks.form1040)]);
  const deductionForm = deduction.getForm();
  const returnForm = returnDoc.getForm();
  for (const [line, field] of Object.entries(auditFields)) {
    const row = result.lines.find(entry => entry.form === "Form 8995" && entry.line === line);
    if (!row) throw new Error(`Form 8995 review is missing its calculation for line ${line}.`);
    deductionForm.getTextField(page1 + field).setText(row.value.toFixed(0));
  }
  returnForm.getTextField(page2 + "f2_05[0]").setText(result.qbiDeduction.toFixed(0));
  await Promise.all([markReviewPdf(deduction), markReviewPdf(returnDoc)]);
  const [form8995, form1040] = await Promise.all([deduction.save(), returnDoc.save()]);
  return { form8995, form1040, form1040Line13b: result.qbiDeduction };
}
