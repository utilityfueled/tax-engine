/** Spec: spec/federal/form-8995-a-2026-template.yaml. Private draft review only. */
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { calculateForm8995A } from "@/engine/forms/form-8995-a.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { markReviewPdf } from "../../export-policy.js";

const page1 = "topmostSubform[0].Page1[0].";
const page2 = "topmostSubform[0].Page2[0].";

export const FORM_8995_A_2026_CANDIDATE = Object.freeze({
  taxYear: 2026,
  retrievedAt: "2026-12-01",
  mappingVersion: "2026.1-draft-candidate",
  reviewStatus: "independent-review-pending",
  filingQualified: false,
  templates: Object.freeze({
    form8995a: "ab37e54f8be99cbc3a2e3c338324b9450e51c4ea8ebbd8fc9a752ce7fab43a49",
    form1040: "e044e765ace334c76bda7910bd3193fc813c7789d06340124359b885c98d58d0",
  }),
});

const reference = z.string().trim().min(1);
const wholeDollars = z.string().regex(/^(0|[1-9]\d{0,14})$/);
const dollarsAndCents = z.string().regex(/^(0|[1-9]\d{0,14})(\.\d{1,2})?$/);
const originalsSchema = z.strictObject({
  originalsConfirmed: z.literal(true),
  business: z.strictObject({
    taxYear: z.literal(2026),
    recordReference: reference,
    qualifiedIncome: dollarsAndCents.refine(amount => d(amount).gt(0)),
    w2Wages: dollarsAndCents,
    qualifiedPropertyBasis: dollarsAndCents,
    materiallyParticipated: z.boolean(),
    onlyQualifiedNonSstbSoleProprietorshipConfirmed: z.literal(true),
  }),
  returnWorksheet: z.strictObject({
    taxYear: z.literal(2026),
    filingStatus: z.literal("single"),
    recordReference: reference,
    taxableIncomeBeforeQbiWithoutSection68: wholeDollars,
    netCapitalGain: wholeDollars,
    qualifiedDividends: wholeDollars,
    noQbiLossCarryoverConfirmed: z.literal(true),
    noReitOrPtpComponentConfirmed: z.literal(true),
    noCooperativePatronageConfirmed: z.literal(true),
  }),
});

const partIVFields = {
  27: 36, 28: 37, 29: 38, 30: 39, 31: 40, 32: 41, 33: 42, 34: 43,
  35: 44, 36: 45, 37: 46, 38: 47, 39: 48, 40: 49, 41: 50, 42: 51,
};
type Templates = Record<keyof typeof FORM_8995_A_2026_CANDIDATE.templates, Uint8Array>;

export async function renderPrivateForm8995A2026Review(rawOriginals: unknown, blanks: Templates) {
  const { templates } = FORM_8995_A_2026_CANDIDATE;
  for (const name of Object.keys(templates) as (keyof Templates)[]) {
    if (createHash("sha256").update(blanks[name]).digest("hex") !== templates[name]) {
      throw new Error("Unreviewed Form 8995-A or Form 1040 draft template revision.");
    }
  }
  const originals = originalsSchema.safeParse(rawOriginals);
  if (!originals.success) throw new Error("Form 8995-A review requires confirmed original business and 2026 return worksheet facts.");
  const { business, returnWorksheet } = originals.data;
  const { filingStatus, taxYear } = returnWorksheet;
  const taxableIncomeBeforeQBI = d(returnWorksheet.taxableIncomeBeforeQbiWithoutSection68);
  const simplifiedThreshold = FEDERAL_2026_CONSTANTS.qbi.simplifiedThreshold[filingStatus];
  const phaseInRange = FEDERAL_2026_CONSTANTS.qbi.phaseInRange[filingStatus];
  if (taxableIncomeBeforeQBI.lte(simplifiedThreshold.plus(phaseInRange))) {
    throw new Error("Form 8995-A review is limited to taxable income above the 2026 phase-in range.");
  }
  const result = calculateForm8995A({
    taxYear, taxableIncomeBeforeQBI, simplifiedThreshold, phaseInRange,
    netCapitalGain: d(returnWorksheet.netCapitalGain), qualifiedDividends: d(returnWorksheet.qualifiedDividends),
    qbiSources: [{
      name: "Qualified sole proprietorship", qbi: d(business.qualifiedIncome), w2Wages: d(business.w2Wages),
      ubia: d(business.qualifiedPropertyBasis), isSST: false, materiallyParticipated: business.materiallyParticipated,
    }],
  });
  const [trade] = result.businesses;
  if (!trade) throw new Error("Form 8995-A review is missing the qualified business calculation.");
  const wageShare = roundDollar(trade.line4AdjustedW2.times("0.25"));
  const propertyShare = roundDollar(trade.line6AdjustedUBIA.times("0.025"));
  if (!wageShare.plus(propertyShare).eq(trade.line8TwentyFivePlusTwoPointFive)) {
    throw new Error("Form 8995-A review requires displayed lines 6 and 8 to reconcile with line 9.");
  }

  const [deduction, returnDoc] = await Promise.all([PDFDocument.load(blanks.form8995a), PDFDocument.load(blanks.form1040)]);
  const form = deduction.getForm();
  const columnA = [
    [2, "09", trade.line2AdjustedQBI], [3, "12", trade.line10TwentyPercentQBI], [4, "15", trade.line4AdjustedW2],
    [5, "18", trade.line7FiftyPercentW2], [6, "21", wageShare], [7, "24", trade.line6AdjustedUBIA], [8, "27", propertyShare],
    [9, "30", trade.line8TwentyFivePlusTwoPointFive], [10, "33", trade.line9W2UBIALimit], [11, "36", trade.line11LesserOfLimitOrQBI],
    [13, "42", trade.line15QBIComponent], [14, "45", result.totalPatronReduction], [15, "48", trade.line15QBIComponent],
  ] as const;
  for (const [line, id, amount] of columnA) {
    form.getTextField(`${page1}Table_PartII[0].Row${line}[0].f1_${id}[0]`).setText(amount.toFixed(0));
  }
  form.getTextField(`${page1}Table_PartII[0].Row16[0].f1_51[0]`).setText(result.totalQBIComponent.toFixed(0));
  for (const [line, id] of Object.entries(partIVFields)) {
    const row = result.lines.find(entry => entry.form === "8995-A" && entry.line === line);
    if (!row) throw new Error(`Form 8995-A review is missing its calculation for line ${line}.`);
    form.getTextField(`${page2}f2_${id}[0]`).setText(row.value.toFixed(0));
  }
  returnDoc.getForm().getTextField(`${page2}f2_05[0]`).setText(result.qbiDeduction.toFixed(0));
  await Promise.all([markReviewPdf(deduction), markReviewPdf(returnDoc)]);
  const [form8995a, form1040] = await Promise.all([deduction.save(), returnDoc.save()]);
  return { form8995a, form1040, form1040Line13b: result.qbiDeduction };
}
