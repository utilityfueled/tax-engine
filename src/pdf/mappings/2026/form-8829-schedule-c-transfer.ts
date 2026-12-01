/** Private numeric renter transfer. Spec: spec/federal/form-8829-schedule-c-2026-transfer.yaml. */
import { createHash } from "node:crypto";
import { calculateScheduleC } from "@/engine/schedules/schedule-c.js";
import { TaxYearInputSchema, type Form8829Input, type TaxYearInput } from "@/models/inputs.js";
import { d } from "@/utils/decimal.js";
import { markReviewPdf } from "../../export-policy.js";
import { loadPdfDocumentQuietly } from "../../pdf-utils.js";
import { removeReviewActiveContent } from "../../review-active-content.js";
import { removeTrustedTemplateLegacyFormData } from "../../trusted-review-template-cleanup.js";
import {
  FORM_8829_2026_CANDIDATE, buildForm8829RenterReviewInput, fillForm8829RenterReviewCandidate,
} from "./form-8829-candidate.js";
import { SCHEDULE_C_2026_CANDIDATE } from "./schedule-c-candidate.js";

interface RenterTransferSources {
  renter: Parameters<typeof buildForm8829RenterReviewInput>[0];
  original1099Nec: {
    taxYear: number;
    accountHolder: "primary" | "spouse";
    payer: string;
    payerTin: string;
    recipientSsn: string;
    nonemployeeCompensation: string;
    sourceReference: string;
    currentOriginalConfirmed: boolean;
    completeBusinessReceiptsConfirmed: boolean;
    noSeparateBusinessExpensesConfirmed: boolean;
  };
}

interface RenterTransferTemplates {
  form8829: Uint8Array;
  scheduleC: Uint8Array;
}

const taxYear = FORM_8829_2026_CANDIDATE.taxYear;
const wholeDollars = /^\d{1,12}(?:\.0{1,2})?$/u;
const taxIdentifier = /^(?:\d{9}|\d{2}-\d{7}|\d{3}-\d{2}-\d{4})$/u;
const nativeSize = 9;

function normalizedTaxId(value?: string): string | undefined {
  const text = value?.trim();
  return text && taxIdentifier.test(text) ? text.replaceAll("-", "") : undefined;
}

function pinTemplate(template: Uint8Array, sha256: string, form: string): Uint8Array {
  const bytes = Uint8Array.from(template);
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) throw new Error(`Unreviewed ${form} template revision.`);
  return bytes;
}

function allZero(amounts: readonly (string | number | undefined)[]): boolean {
  return amounts.every(amount => d(amount).isZero());
}

function assertRenterExpenses(retained: Form8829Input, verified: Form8829Input) {
  const { areaUsedForBusiness, totalAreaOfHome, grossIncomeLimit, indirectExpenses, directExpenses, ...adjustments } = retained;
  const { rent, utilities, ...otherIndirect } = indirectExpenses ?? {};
  if (areaUsedForBusiness !== verified.areaUsedForBusiness || totalAreaOfHome !== verified.totalAreaOfHome
    || !d(rent).eq(d(verified.indirectExpenses?.rent)) || !d(utilities).eq(d(verified.indirectExpenses?.utilities))
    || (grossIncomeLimit !== undefined && !d(grossIncomeLimit).eq(d(verified.grossIncomeLimit)))
    || !allZero([...Object.values(adjustments), ...Object.values(directExpenses ?? {}), ...Object.values(otherIndirect)])) {
    throw new Error("Form 8829 renter originals conflict with the retained Schedule C home expense facts.");
  }
}

/** Render the two unregistered native worksheets from the same verified ordinary business. */
export async function fillForm8829ScheduleCRenter2026Candidate(
  rawInput: TaxYearInput,
  sources: RenterTransferSources,
  templates: RenterTransferTemplates,
) {
  const formBytes = pinTemplate(templates.form8829, FORM_8829_2026_CANDIDATE.sha256, "Form 8829");
  const scheduleBytes = pinTemplate(templates.scheduleC, SCHEDULE_C_2026_CANDIDATE.sha256, "Schedule C");
  const parsed = TaxYearInputSchema.safeParse(rawInput);
  if (!parsed.success) throw new Error("Form 8829 paired review requires valid current federal input.");
  const input = parsed.data;
  const { taxpayer, scheduleC: business, standardDeductionFacts: status } = input;
  const home = business?.homeOffice;
  if (taxpayer.taxYear !== taxYear || taxpayer.filingStatus !== "single" || taxpayer.spouse
    || status?.primaryDeathDate !== null || status.spouseDeathDate || status.shortTaxYear !== false
    || status.nonresidentAlien !== false || status.dualStatusAlien !== false || status.residentJointElection === true
    || business?.accountHolder !== "primary" || business.accountingMethod !== "cash"
    || home?.method !== "actual" || !home.form8829 || home.actualAmount !== undefined || home.squareFeet !== undefined) {
    throw new Error("Form 8829 paired review requires a current living single cash-basis proprietor with an actual renter method.");
  }
  if (business.sourceFacts || business.standardMileage || business.professionalWagering || business.form6198PartII2026
    || business.allInvestmentAtRisk === false || input.form4562 || input.form4797 || input.form2555 || input.form8919
    || input.form1099K.length || input.form1099Misc.length || input.form8824?.length || input.cryptoIncome
    || input.dependentCareBenefits || input.formW2G?.length
    || !allZero([business.returnsAndAllowances, business.costOfGoodsSold, business.otherIncome, ...Object.values(business.expenses ?? {})])) {
    throw new Error("Schedule C paired review requires the ordinary original receipts without other expenses or income adjustments.");
  }
  const [statement] = input.form1099Nec;
  const original = sources.original1099Nec;
  const recipientId = normalizedTaxId(original.recipientSsn);
  const payerId = normalizedTaxId(original.payerTin);
  if (input.form1099Nec.length !== 1 || statement.taxYear !== taxYear || statement.accountHolder !== "primary"
    || original.taxYear !== taxYear || original.accountHolder !== "primary"
    || !recipientId || recipientId !== normalizedTaxId(taxpayer.primary.ssn)
    || !payerId || payerId !== normalizedTaxId(statement.payerTin) || !original.payer.trim()
    || original.payer.trim() !== statement.payer.trim() || !original.sourceReference.trim()
    || original.currentOriginalConfirmed !== true || original.completeBusinessReceiptsConfirmed !== true
    || original.noSeparateBusinessExpensesConfirmed !== true || !wholeDollars.test(original.nonemployeeCompensation)
    || !d(original.nonemployeeCompensation).gt(0) || !d(original.nonemployeeCompensation).eq(d(statement.nonemployeeCompensation))
    || (business.grossReceipts !== undefined && !d(business.grossReceipts).eq(d(statement.nonemployeeCompensation)))) {
    throw new Error("Schedule C paired review requires one confirmed current Form 1099-NEC original matching the retained receipts.");
  }

  const verifiedHome = buildForm8829RenterReviewInput(sources.renter);
  assertRenterExpenses(home.form8829, verifiedHome);
  const result = calculateScheduleC(input, business);
  const { tentativeProfit: scheduleCLine29, homeOfficeDeduction: scheduleCLine30, netProfit: scheduleCLine31 } = result;
  const homeLine = (number: string) => result.lines.find(line => line.form === "Form 8829" && line.line === number)?.value;
  if (!scheduleCLine29.eq(d(verifiedHome.grossIncomeLimit)) || !homeLine("8")?.eq(scheduleCLine29)
    || !scheduleCLine30.gt(0) || !homeLine("36")?.eq(scheduleCLine30)
    || !scheduleCLine31.eq(scheduleCLine29.minus(scheduleCLine30)) || scheduleCLine31.lt(0)) {
    throw new Error("Form 8829 and Schedule C transfers must reconcile to the same-return tentative profit and allowed expense.");
  }

  const form8829 = await fillForm8829RenterReviewCandidate(sources.renter, formBytes);
  removeReviewActiveContent(form8829);
  const scheduleC = await loadPdfDocumentQuietly(scheduleBytes);
  removeTrustedTemplateLegacyFormData(scheduleC);
  const form = scheduleC.getForm();
  const font = form.getDefaultFont();
  const fields = SCHEDULE_C_2026_CANDIDATE.fields;
  for (const [fieldName, amount] of [
    [fields.line1, result.grossReceipts], [fields.line2, result.returnsAndAllowances], [fields.line3, result.netReceipts],
    [fields.line4, result.costOfGoodsSold], [fields.line5, result.grossProfit], [fields.line6, result.otherIncome],
    [fields.line7, result.grossIncome], [fields.line28, result.totalExpenses], [fields.line29, scheduleCLine29],
    [fields.line30, scheduleCLine30], [fields.line31, scheduleCLine31],
  ] as const) {
    const field = form.getTextField(fieldName);
    const [widget] = field.acroField.getWidgets();
    const inset = 1 + (widget.getBorderStyle()?.getWidth() ?? 0);
    const text = amount.toFixed();
    if (font.widthOfTextAtSize(text, nativeSize) + 2 * inset > widget.getRectangle().width) {
      throw new Error("Schedule C paired review amounts must fit at the native text size.");
    }
    field.setFontSize(nativeSize);
    field.setText(text);
  }
  form.updateFieldAppearances(font);
  await markReviewPdf(scheduleC);
  return { form8829, scheduleC, transfers: { scheduleCLine29, scheduleCLine30, scheduleCLine31 } };
}
