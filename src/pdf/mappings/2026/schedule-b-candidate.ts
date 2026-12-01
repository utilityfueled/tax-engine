/** Disabled Schedule B review candidate. Spec: spec/federal/schedule-b-2026-template.yaml. */
import { createHash } from "node:crypto";
import type Decimal from "decimal.js";
import { z } from "zod";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateScheduleB, type ScheduleBResult } from "@/engine/schedules/schedule-b.js";
import { TaxYearInputSchema, type TaxYearInput } from "@/models/inputs.js";
import { readScheduleBReviewOriginals } from "@/models/schedule-b-review-sources.js";
import { d, roundDollar, sum } from "@/utils/decimal.js";
import { markReviewPdf } from "../../export-policy.js";
import { loadPdfDocumentQuietly } from "../../pdf-utils.js";
import { removeTrustedTemplateLegacyFormData } from "../../trusted-review-template-cleanup.js";
import { fillForm88152026OrdinaryCandidate } from "./form-8815-candidate.js";

const page1 = "topmostSubform[0].Page1[0].";
const nativeSize = 9;

const originalPrivateIdentity = z.looseObject({
  sourceReference: z.string(),
  payerTin: z.string(),
  accountReference: z.string(),
});
const companionSources = z.looseObject({ originals: z.array(originalPrivateIdentity).min(1).max(16) });
const treasuryStatement = z.looseObject({
  form: z.literal("1099-int"),
  box1: z.string().regex(/^0(?:\.0{1,2})?$/u),
  box3: z.string().regex(/^\d{1,12}(?:\.0{1,2})?$/u),
  treasuryOnlyConfirmed: z.literal(true),
});

export const SCHEDULE_B_2026_CANDIDATE = Object.freeze({
  taxYear: 2026,
  sourceUrl: "https://www.irs.gov/pub/irs-pdf/f1040sb.pdf",
  annualSourceUrl: "https://www.irs.gov/pub/irs-prior/f1040sb--2026.pdf",
  aboutUrl: "https://www.irs.gov/forms-pubs/about-schedule-b-form-1040",
  catalogUrl: "https://www.irs.gov/forms-instructions-and-publications?find=1040&items_per_page=25&order=posted_date&page=0&sort=desc",
  instructionsUrl: "https://www.irs.gov/pub/irs-pdf/i1040sb.pdf",
  sourceRevision: "Created 6/9/26",
  postedDate: "2026-11-24",
  retrievedAt: "2026-11-24T20:32:40Z",
  byteLength: 72863,
  sha256: "f4b1827b12113dcdc2b5e14181b3c658fa5553a277dea02e5106000b592815af",
  reviewStatus: "independent-review-pending",
  exportsEnabled: false,
  filingQualified: false,
  nativeTextFields: Object.freeze(Array.from({ length: 66 }, (_, index) => {
    const fieldNumber = index + 1;
    const grouping = fieldNumber === 3 ? "Line1_ReadOrder[0]." : fieldNumber === 34 ? "ReadOrderControl[0]." : "";
    return `${page1}${grouping}f1_${String(fieldNumber).padStart(2, "0")}[0]`;
  })),
  nativeCheckboxFields: Object.freeze([
    "TagcorrectingSubform[0].c1_1[0]", "TagcorrectingSubform[0].c1_1[1]",
    "c1_2[0]", "c1_2[1]", "c1_3[0]", "c1_3[1]",
  ].map(name => page1 + name)),
});

function projectDollars(amounts: Decimal[], total: Decimal) {
  if (!sum(...amounts).eq(total)) throw new Error("Schedule B original amounts must reconcile to the exact calculated total.");
  const displayRows = amounts.map(roundDollar);
  const displayTotal = roundDollar(total);
  if (!sum(...displayRows).eq(displayTotal)) throw new Error("Schedule B displayed payer amounts must reconcile to the rounded total.");
  return { rows: displayRows.map(value => value.toFixed()), total: displayTotal.toFixed() };
}

function readCandidateInput(rawInput: TaxYearInput, template: Uint8Array) {
  const bytes = Uint8Array.from(template);
  if (createHash("sha256").update(bytes).digest("hex") !== SCHEDULE_B_2026_CANDIDATE.sha256) {
    throw new Error("Unreviewed Schedule B template revision.");
  }
  const input = TaxYearInputSchema.safeParse(rawInput);
  if (!input.success) throw new Error("Schedule B review requires valid original and foreign account facts on the current input.");
  return { bytes, input: input.data };
}

function assertDomesticResult(result: ScheduleBResult) {
  if (!result.isRequired) throw new Error("Schedule B review requires a Schedule B that is required by the original ordinary income.");
  if (result.interestReportingRows !== undefined || !result.previouslyReportedSavingsBondInterest.isZero()
    || !result.partThreeComplete || result.hasForeignAccounts !== false || result.hasForeignTrust !== false) {
    throw new Error("Schedule B review requires the ordinary domestic original calculation.");
  }
}

/** Validate the actual Treasury row and reuse the strict original-inventory matcher for identity and supported boxes. */
function readCompanionOriginals(input: TaxYearInput, rawSources: unknown) {
  const sources = companionSources.safeParse(rawSources);
  if (!sources.success) throw new Error("Schedule B companion requires the complete original statement inventory.");
  const rows = sources.data.originals.filter(row => row.form === "1099-int");
  const actual = treasuryStatement.safeParse(rows[0]);
  if (!actual.success || rows.length !== 1 || "ordinaryOnlyConfirmed" in actual.data || input.form1099Int.length !== 1) {
    throw new Error("Schedule B companion requires one confirmed original Treasury statement with explicit Boxes 1 and 3.");
  }
  const [statement] = input.form1099Int;
  const { box1, box3, treasuryOnlyConfirmed, ...identity } = actual.data;
  if (!d(box1).eq(d(statement.interestIncome)) || !d(box3).gt(0) || !d(box3).eq(d(statement.usSavingsBondInterest))) {
    throw new Error("Schedule B companion original Treasury Boxes 1 and 3 must reconcile to the canonical statement.");
  }

  // Match the verified Treasury amount through the existing single-amount inventory check.
  // This temporary projection is used only for source matching, never for tax calculation.
  const originalForMatching = { ...identity, box1: box3, ordinaryOnlyConfirmed: treasuryOnlyConfirmed };
  const originals = readScheduleBReviewOriginals({
    ...input,
    form1099Int: [{ ...statement, interestIncome: box3, usSavingsBondInterest: "0" }],
    savingsBondRedemptions: [],
    form8815: undefined,
  }, { ...sources.data, originals: sources.data.originals.map(row => row === rows[0] ? originalForMatching : row) });
  const privateIdentifiers = sources.data.originals.flatMap(({ sourceReference, payerTin, accountReference }) => [
    sourceReference, payerTin, accountReference,
  ]);
  return { originals, privateIdentifiers };
}

/** Render one privately bound, redacted ordinary Schedule B worksheet for internal review. */
export async function fillScheduleB2026OrdinaryCandidate(rawInput: TaxYearInput, sources: unknown, template: Uint8Array) {
  const { bytes, input } = readCandidateInput(rawInput, template);
  const originals = readScheduleBReviewOriginals(input, sources);
  const result = calculateScheduleB(input);
  assertDomesticResult(result);
  if (!result.savingsBondExclusion.isZero() || !result.taxableInterest.eq(result.totalInterest)) {
    throw new Error("Schedule B review requires the ordinary domestic original calculation.");
  }
  return renderCandidate(bytes, originals, result);
}

/** Build a private Schedule B companion only after the same return clears the official Form 8815 candidate. */
export async function fillScheduleB2026Form8815CompanionCandidate(
  rawInput: TaxYearInput, sources: unknown, template: Uint8Array, form8815Template: Uint8Array,
) {
  // Capture one parsed return and reconciled originals before either document loads.
  const { bytes, input } = readCandidateInput(rawInput, template);
  const { originals, privateIdentifiers } = readCompanionOriginals(input, sources);
  const { document: form8815, scheduleBLine3 } = await fillForm88152026OrdinaryCandidate(input, form8815Template, privateIdentifiers);
  const result = calculateFederalTax(input).scheduleB;
  if (!result || !scheduleBLine3.gt(0) || !result.savingsBondExclusion.eq(scheduleBLine3)
    || !result.totalInterest.minus(scheduleBLine3).eq(result.taxableInterest)) {
    throw new Error("Schedule B companion requires the same Form 8815 transfer and exact taxable interest.");
  }
  assertDomesticResult(result);
  const scheduleB = await renderCandidate(bytes, originals, result);
  return { scheduleB, form8815 };
}

async function renderCandidate(
  bytes: Uint8Array, { interest, dividends }: ReturnType<typeof readScheduleBReviewOriginals>, result: ScheduleBResult,
) {
  const shownInterest = projectDollars(interest, result.totalInterest);
  const shownDividends = projectDollars(dividends, result.totalOrdinaryDividends);

  const document = await loadPdfDocumentQuietly(bytes);
  removeTrustedTemplateLegacyFormData(document);
  const form = document.getForm(), font = form.getDefaultFont();
  const { nativeTextFields, nativeCheckboxFields } = SCHEDULE_B_2026_CANDIDATE;
  const setText = (fieldNumber: number, value: string) => {
    const field = form.getTextField(nativeTextFields[fieldNumber - 1]);
    const [widget] = field.acroField.getWidgets();
    const inset = 1 + (widget.getBorderStyle()?.getWidth() ?? 0);
    if (font.widthOfTextAtSize(value, nativeSize) + 2 * inset > widget.getRectangle().width) {
      throw new Error("Schedule B review values must fit at the native text size.");
    }
    field.setFontSize(nativeSize);
    field.setText(value);
  };
  for (const [index, value] of shownInterest.rows.entries()) {
    setText(3 + index * 2, `Interest payer ${index + 1}`);
    setText(4 + index * 2, value);
  }
  if (shownInterest.rows.length) {
    setText(31, shownInterest.total);
    if (result.savingsBondExclusion.gt(0)) setText(32, roundDollar(result.savingsBondExclusion).toFixed());
    setText(33, roundDollar(result.taxableInterest).toFixed());
  }
  for (const [index, value] of shownDividends.rows.entries()) {
    setText(34 + index * 2, `Dividend payer ${index + 1}`);
    setText(35 + index * 2, value);
  }
  if (shownDividends.rows.length) setText(64, shownDividends.total);
  form.getCheckBox(nativeCheckboxFields[1]).check(); // Line 7a first question, No.
  form.getCheckBox(nativeCheckboxFields[5]).check(); // Line 8, No.
  form.updateFieldAppearances(font);
  await markReviewPdf(document);
  return document;
}
