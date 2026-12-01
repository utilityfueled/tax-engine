/** Standalone Form 8815 review candidate. Spec: spec/federal/form-8815-2026-template.yaml. */
import { createHash } from "node:crypto";
import type Decimal from "decimal.js";
import { calculateFederalTax } from "@/engine/federal.js";
import { TaxYearInputSchema, type TaxYearInput } from "@/models/inputs.js";
import { d } from "@/utils/decimal.js";
import { markReviewPdf } from "../../export-policy.js";
import { loadPdfDocumentQuietly } from "../../pdf-utils.js";
import { removeTrustedTemplateLegacyFormData } from "../../trusted-review-template-cleanup.js";

export const FORM_8815_2026_CANDIDATE = Object.freeze({
  taxYear: 2026,
  sourceUrl: "https://www.irs.gov/pub/irs-pdf/f8815.pdf",
  annualSourceUrl: "https://www.irs.gov/pub/irs-prior/f8815--2026.pdf",
  sourceRevision: "Created 5/7/26",
  postedDate: "2026-11-30",
  retrievedAt: "2026-12-01T02:53Z",
  byteLength: 62835,
  sha256: "d4d100ec4c5e18b5ecb5f0b185965a18a158a4d2da64c377dd2c40d344964419",
  reviewStatus: "independent-review-pending",
  exportsEnabled: false,
  filingQualified: false,
});

const page = "topmostSubform[0].Page1[0].";
const firstStudent = "Table_Line1[0].Row1[0].";
const nativeSize = 9;

function exactFraction(ratio: Decimal): [integer: string, fraction: string] {
  if (!ratio.eq(ratio.toDecimalPlaces(3))) throw new Error("Form 8815 review requires an exact three-place fraction.");
  const [integer, fraction] = ratio.toFixed(3).split(".");
  return [integer, fraction];
}

function hasPrivateIdentifier(text: string, privateValues: readonly (string | undefined)[]): boolean {
  const comparable = text.normalize("NFKC").toLowerCase();
  const compactNumber = (value: string) => value.replace(/[\p{Pd}\s.()\u2212]/gu, "");
  return privateValues.some(value => {
    if (!value?.trim()) return false;
    const identifier = value.trim().normalize("NFKC").toLowerCase();
    const digits = compactNumber(identifier);
    return comparable.includes(identifier)
      || (/^\d{4,}$/u.test(digits) && compactNumber(comparable).includes(digits));
  });
}

function readReviewOriginals(input: TaxYearInput) {
  const { taxpayer, standardDeductionFacts: status, form8815: facts } = input;
  if (taxpayer.taxYear !== FORM_8815_2026_CANDIDATE.taxYear || taxpayer.filingStatus !== "single"
    || taxpayer.spouse || taxpayer.dependents.length > 0 || status?.primaryDeathDate !== null
    || status.spouseDeathDate || status.shortTaxYear !== false || status.dualStatusAlien !== false
    || status.nonresidentAlien !== false || status.residentJointElection === true) {
    throw new Error("Form 8815 review requires the current living single calendar-year filer.");
  }
  const redemptions = input.savingsBondRedemptions ?? [];
  const [bond] = redemptions;
  const [statement] = input.form1099Int;
  if (facts?.sourceFactsConfirmed !== true || facts.currentStatementReconciliationConfirmed !== true || facts.reissueSources
    || redemptions.length !== 1 || bond.sourceFactsComplete !== true || bond.reissueSourceId
    || bond.registeredOwner !== "taxpayer" || bond.ownershipConfirmed !== true
    || (bond.bondType !== "series_i" && bond.bondType !== "electronic_ee")
    || bond.priorYearInterestReported === undefined || !d(bond.priorYearInterestReported).isZero()
    || facts.priorYearInterestIncludedInCurrentStatements === undefined
    || !d(facts.priorYearInterestIncludedInCurrentStatements).isZero()
    || input.form1099Int.length !== 1 || statement.taxYear !== taxpayer.taxYear || statement.accountHolder !== "primary"
    || !statement.payer.trim() || !d(statement.usSavingsBondInterest).gt(0)) {
    throw new Error("Form 8815 review requires one reconciled current-year original Treasury redemption and statement.");
  }
  const expenses = facts.educationExpenses ?? [];
  const [expense] = expenses;
  if (expenses.length !== 1 || expense.relationship !== "taxpayer" || expense.paidTaxYear !== taxpayer.taxYear
    || expense.expenseType !== "tuition_and_required_fees" || !expense.qualificationConfirmed || !expense.coordinationConfirmed
    || !d(expense.educationCreditExpenses).isZero() || !d(expense.taxFreeDistributionExpenses).isZero()
    || input.educationExpenses || input.form1099Q.length > 0) {
    throw new Error("Form 8815 review requires one eligible, coordinated original tuition expense for the taxpayer.");
  }
  const { firstName, lastName, ssn } = taxpayer.primary;
  const { beneficiaryName, institutionName, institutionAddress } = expense;
  const components = [firstName, lastName, beneficiaryName, institutionName, institutionAddress];
  if (components.some(value => !value.trim() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value))) {
    throw new Error("Form 8815 review requires a single line for each original name and institution component.");
  }
  const taxpayerName = `${firstName} ${lastName}`;
  const institution = `${institutionName}\n${institutionAddress}`;
  const privateValues = [
    ssn, expense.beneficiaryTaxId, statement.payerTin, statement.accountReference,
    bond.bondIdentifier, bond.sourceId, expense.sourceId,
  ];
  if ([taxpayerName, beneficiaryName, institution].some(value => hasPrivateIdentifier(value, privateValues))) {
    throw new Error("Form 8815 review cannot project source text with a known private identifier.");
  }
  return { taxpayerName, beneficiaryName, institution, statement };
}

/** Project a bounded original return onto the pinned IRS blank with a review notice. */
export async function fillForm88152026OrdinaryCandidate(rawInput: TaxYearInput, template: Uint8Array) {
  const bytes = Uint8Array.from(template);
  if (createHash("sha256").update(bytes).digest("hex") !== FORM_8815_2026_CANDIDATE.sha256) {
    throw new Error("Unreviewed Form 8815 template revision.");
  }
  const parsed = TaxYearInputSchema.safeParse(rawInput);
  if (!parsed.success) throw new Error("Form 8815 review requires a valid current federal input.");
  const input = parsed.data;
  const { taxpayerName, beneficiaryName, institution, statement } = readReviewOriginals(input);
  const federal = calculateFederalTax(input);
  const { form8815: result, scheduleB } = federal;
  const redemption = result?.redemptionResults[0];
  const box3 = d(statement.usSavingsBondInterest);
  if (!result?.sourceFactsVerified || !redemption?.eligible || !redemption.currentYearInterest?.eq(box3)
    || !result.totalInterest.eq(box3)) {
    throw new Error("Form 8815 review requires eligible original redemption interest matching the current whole-dollar Box 3.");
  }
  const scheduleBLine3 = result.excludableSavingsBondInterest;
  if (!scheduleBLine3.gt(0) || !scheduleB?.savingsBondExclusion.eq(scheduleBLine3)) {
    throw new Error("Form 8815 review requires a positive exclusion and a matching Schedule B line 3.");
  }
  const line11 = result.modifiedAGI.minus(result.phaseOutThreshold);
  const expenseFraction = exactFraction(result.expenseRatio);
  const phaseOutRatio = result.lines.find(line => line.line === "12")?.value;
  const phaseOutReduction = result.lines.find(line => line.line === "13")?.value;
  if (!phaseOutRatio || !phaseOutReduction) throw new Error("Form 8815 review is missing the canonical phase-out lines.");

  const document = await loadPdfDocumentQuietly(bytes);
  removeTrustedTemplateLegacyFormData(document);
  const form = document.getForm();
  const font = form.getDefaultFont();
  const setText = (number: number, value: string, prefix = "") => {
    const field = form.getTextField(`${page}${prefix}f1_${number}[0]`);
    const [widget] = field.acroField.getWidgets();
    const inset = 1 + (widget.getBorderStyle()?.getWidth() ?? 0);
    let widths: number[];
    try {
      widths = value.split("\n").map(line => font.widthOfTextAtSize(line, nativeSize));
    } catch {
      throw new Error("Form 8815 review contains unrenderable native field text.");
    }
    if (Math.max(...widths) + 2 * inset > widget.getRectangle().width) {
      throw new Error("Form 8815 review values must fit at the native text size.");
    }
    field.setFontSize(nativeSize);
    field.setText(value);
  };
  setText(1, taxpayerName);
  setText(3, beneficiaryName, firstStudent);
  setText(4, institution, firstStudent + "ColB[0].");
  for (const [field, amount] of [
    [9, result.grossQualifiedExpenses], [10, result.nontaxableEducationalBenefits], [11, result.qualifiedExpenses],
    [12, result.totalProceeds], [13, result.totalInterest], [16, result.excludableBeforePhaseOut],
    [17, result.modifiedAGI], [18, result.phaseOutThreshold], [19, line11], [23, scheduleBLine3],
  ] as const) setText(field, amount.toFixed());
  setText(14, expenseFraction[0]);
  setText(15, expenseFraction[1]);
  if (line11.gt(0)) {
    const [integer, fraction] = exactFraction(phaseOutRatio);
    setText(20, integer);
    setText(21, fraction);
  }
  setText(22, line11.gt(0) ? phaseOutReduction.toFixed() : "-0-");
  form.updateFieldAppearances(font);
  await markReviewPdf(document);
  return { document, scheduleBLine3 };
}
