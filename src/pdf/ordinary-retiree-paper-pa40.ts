/** Spec: spec/state/pa-ordinary-retiree-refund-paper.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFButton, PDFCheckBox, PDFDocument, PDFName } from "pdf-lib";
import type { PAOrdinaryReturnResult } from "@/engine/state/pa-ordinary-return.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { flattenForm } from "./flatten-form.js";
import { PA_40_FIELDS as fields, preparePA40OfficialWidget, selectPA40OfficialWidget } from "./mappings/2025/pa-40-fields.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const official2025PA40 = "fcd7648601f3ce5a7a258be49c54aa1c604e1c61c1fe9175351451ac6087d8b3";
const moneyText = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u;
const phonePattern = /^(?:\d{10}|\(\d{3}\) ?\d{3}-\d{4}|\d{3}-\d{3}-\d{4})$/u;
const paperText = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();

export interface PennsylvaniaRetireePaperIdentity {
  firstName: string;
  middleInitial: string;
  lastName: string;
  suffix: string;
  ssn: string;
  street: string;
  apt?: string;
  city: string;
  state: string;
  zip: string;
  daytimeTelephone: string;
  schoolDistrictName: string;
  paperIdentityConfirmed: boolean;
}

function identifiedFields(identity: PennsylvaniaRetireePaperIdentity, schoolDistrictCode: string) {
  const { ssn, zip } = identity;
  const first = paperText(identity.firstName), middle = paperText(identity.middleInitial), last = paperText(identity.lastName);
  const suffix = paperText(identity.suffix).replace(/\.$/u, "");
  const street = paperText(identity.street), apt = paperText(identity.apt ?? ""), city = paperText(identity.city);
  const state = paperText(identity.state), district = paperText(identity.schoolDistrictName);
  const phone = identity.daytimeTelephone.trim();
  if (identity.paperIdentityConfirmed !== true || !first || !last || !street || !city || !district || state !== "PA" ||
    !/^[A-Z]?$/u.test(middle) || !/^[A-Z0-9]{0,5}$/u.test(suffix) || !/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u.test(ssn) ||
    !/^\d{5}$/u.test(zip) || !phonePattern.test(phone) || !/^\d{5}$/u.test(schoolDistrictCode) || schoolDistrictCode === "99999") {
    throw new Error("Confirm the complete Pennsylvania paper identity, address, telephone and December 31 school district.");
  }
  return {
    [fields.primarySSN]: ssn.replaceAll("-", ""), [fields.primaryFirstName]: first, [fields.primaryMiddleInitial]: middle,
    [fields.primaryLastName]: last, [fields.primarySuffix]: suffix, [fields.addressLine1]: apt || street,
    [fields.addressLine2]: apt ? street : "", [fields.city]: city, [fields.state]: state, [fields.zip]: zip,
    [fields.phone]: phone.replace(/\D/gu, ""), [fields.schoolCode]: schoolDistrictCode, [fields.schoolDistrictName]: district,
    [fields.yourOccupation]: "RETIRED", [fields.page2Names]: `${last}, ${first}${suffix ? ` ${suffix}` : ""}`,
  };
}

function refundOnlyFields(result: PAOrdinaryReturnResult, pensionStateWithholding: string) {
  if (result.methodVersion !== "pa-ordinary-return-v1" || result.taxYear !== 2025 || result.residencyStatus !== "resident" ||
    result.filingChoice !== "S" || result.dependentChildren !== 0 || result.timingStatus !== "expected") {
    throw new Error("This private paper copy requires a completed 2025 Pennsylvania full-year resident single return.");
  }

  const { pa40: pa, refundDisposition: disposition } = result;
  const mustBeZero = [pa.compensation, pa.unreimbursedExpenses, pa.netCompensation, pa.interest, pa.dividends, pa.netBusinessIncome,
    pa.netGainOrLoss, pa.netRentalIncome, pa.estateTrustIncome, pa.gamblingIncome, pa.totalPATaxableIncome, pa.otherDeductions,
    pa.adjustedPATaxableIncome, pa.taxForgivenessEligibilityIncome, pa.taxLiability, pa.useTax, pa.totalPATax, pa.creditFromPriorYear,
    pa.estimatedPayments, pa.extensionPayment, pa.nonresidentTaxWithheld, pa.totalEstimatedPaymentsAndCredits, pa.refundableCredits,
    pa.taxForgivenessCredit, pa.residentCredit, pa.otherCredits, pa.totalCredits, pa.netTaxLiability, pa.amountOwed, pa.taxDue,
    pa.underpaymentPenalty, pa.lateFilingOrPaymentPenalty, pa.latePaymentInterest, pa.penaltiesAndInterest, pa.totalAmountDue,
    result.rev1630.totalInterest, result.workingCredit.credit, result.wptcProcessing.credit];
  const hasActualUseTaxOrEstimates = result.lines.some(line => line.form === "PA-Ordinary-Return-Sources" &&
    (line.line === "use-tax" || line.line === "estimated-payments") && !line.value.isZero());
  if (mustBeZero.some(value => !value.isZero()) || hasActualUseTaxOrEstimates || result.penaltyCode !== null || result.rev1630.penaltyRequired ||
    result.employeeSources || result.residentCreditSources || result.reciprocalOhioRefund || result.voluntaryReciprocalRefund ||
    result.otherStateAccountsOutsideResidency?.length || result.pendingBusinessAccounts?.length || result.pendingOIDOHAccount ||
    result.scheduleC || result.scheduleD || result.scheduleE || result.scheduleDC ||
    [...result.scheduleA.lines, ...result.scheduleB.lines].some(line => !line.value.isZero())) {
    throw new Error("The refund-only Pennsylvania retiree copy holds for other income, tax, uses of credit, payments, penalties or schedules.");
  }

  const box14 = pensionStateWithholding.trim();
  const retirementLines = result.lines.filter(line => line.form === "PA-Eligible-Retirement");
  const [withholding] = retirementLines.filter(line => line.line === "withholding");
  if (!moneyText.test(box14) || !withholding?.value.eq(box14.replaceAll(",", "")) || retirementLines.length !== 2 ||
    !retirementLines.some(line => line.line === "excluded" && line.value.gt(0))) {
    throw new Error("Reconcile the original Pennsylvania pension withholding to the exact confirmed Box 14.");
  }
  const expected = roundDollar(d(box14.replaceAll(",", "")));
  if (expected.lte(1)) throw new Error("Pennsylvania paper refunds must be greater than $1.");
  if (![pa.stateWithholding, pa.totalPayments, pa.totalPaymentsAndCredits, pa.overpayment, pa.netOverpayment].every(value => value.eq(expected))) {
    throw new Error("Reconcile the pension withholding with the Pennsylvania payments and overpayment.");
  }
  if (!disposition.refund.eq(expected) || !disposition.nextYearCredit.isZero() || disposition.donations.length) {
    throw new Error("Confirm a full refund of the Pennsylvania overpayment.");
  }

  return {
    [fields.line1a]: pa.compensation.toFixed(0), [fields.line1c]: pa.netCompensation.toFixed(0),
    [fields.line9]: pa.totalPATaxableIncome.toFixed(0), [fields.line11]: pa.adjustedPATaxableIncome.toFixed(0),
    [fields.line12]: pa.taxLiability.toFixed(0), [fields.line13]: pa.stateWithholding.toFixed(0),
    [fields.line24]: pa.totalPaymentsAndCredits.toFixed(0), [fields.line25]: pa.useTax.toFixed(0),
    [fields.line28]: pa.totalAmountDue.toFixed(0), [fields.line29]: pa.netOverpayment.toFixed(0),
    [fields.line30]: disposition.refund.toFixed(0),
  };
}

/** Render the identified return only. The caller preserves the separate, original pension Copy B for attachment. */
export async function fillPennsylvaniaRetireePA40(args: {
  result: PAOrdinaryReturnResult;
  identity: PennsylvaniaRetireePaperIdentity;
  pensionStateWithholding: string;
  template: Uint8Array;
}): Promise<Uint8Array> {
  const template = Uint8Array.from(args.template);
  if (bytesToHex(sha256(template)) !== official2025PA40) throw new Error("Use the official 2025 PA-40 template.");
  const amounts = refundOnlyFields(args.result, args.pensionStateWithholding);
  const identity = identifiedFields(args.identity, args.result.schoolDistrictCode);
  const doc = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(doc);
  const form = doc.getForm();
  for (const field of form.getFields()) {
    if (field instanceof PDFButton && field.acroField.getWidgets().every(widget => (widget.getFlags() & 4) === 0)) form.removeField(field);
    else if (field instanceof PDFCheckBox) preparePA40OfficialWidget(form, field.getName());
  }
  const write = await officialPaperTextWriter(doc);
  for (const [field, value] of Object.entries({ ...identity, ...amounts })) if (value) write(field, value);
  selectPA40OfficialWidget(form, fields.residencyStatus, "1");
  selectPA40OfficialWidget(form, fields.filingStatus, "1");
  await flattenForm(form, { requireCurrentAppearances: true });
  for (const page of doc.getPages()) page.node.delete(PDFName.of("Annots"));
  const print = await PDFDocument.create();
  for (const page of await print.copyPages(doc, [0, 1])) print.addPage(page);
  return print.save();
}
