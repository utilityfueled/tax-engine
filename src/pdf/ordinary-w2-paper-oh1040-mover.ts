/**
 * Private identified 2025 Ohio return for a part-year resident or a full-year nonresident with wages only.
 * Spec: spec/state/oh-mover-paper.yaml. Additive to Codex's resident packet (src/pdf/ordinary-w2-paper-oh1040.ts): the same
 * IT 1040, Schedule of Credits and Schedule of Withholding pages of the exact 2025 bundle, with the residency status
 * (booklet printed page 15: part-year resident or nonresident, and the other state of residence), the IT NRC Section I page
 * with the Ohio residence dates (printed page 35), and each W-2 Copy 2 matched to the return. Pages follow the booklet's
 * assembly order (printed page 5): IT 1040, Schedule of Adjustments (a part-year resident of a reciprocity state with Ohio
 * pay earned while living there, line 14), Schedule of Credits, Schedule of Withholding, then the IT NRC.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateW2StateLocalSources } from "@/engine/forms/w2-state-local.js";
import { calculateOhioResidentReturnFromFederal } from "@/engine/state/oh-engine.js";
import { ohioMoverReciprocity } from "@/engine/state/oh-mover-reciprocity.js";
import { calculateOhioReturnHeaderSource, isOhioNonreciprocalOtherState, OHIO_RECIPROCAL_STATES } from "@/engine/state/oh-return-header-source.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import type { OhioW2PaperDetails } from "./ordinary-w2-paper-oh1040.js";
import { flattenOhioTemplate, ohioIdentified1040Amounts, ohio2025BundleHash, openOhioPaperTemplate, selectOhioStatus } from "./mappings/2025/oh-ordinary-paper-template.js";

/** The exact 2025 IT NRC (three pages; only the Section I page applies to wages). */
export const ohio2025NrcHash = "7e2f83559370510e129a6d720e090ae08aeefffcc75083c0b91561df85639c52";

const upper = (text: string) => text.trim().replace(/\s+/gu, " ").toUpperCase();
const domesticStates = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));
const amountText = (value: string) => /^\d+(?:\.\d{1,2})?$/u.test(value);

/** True when the saved return is a part-year or nonresident Ohio return (this module's cohort). */
export function isOhioMoverPaperReturn(input: TaxYearInput): boolean {
  const status = input.ohioResidency?.owners[0]?.status;
  return status === "part_year_resident" || status === "nonresident";
}

export async function prepareOhioMoverW2PaperPacket(args: { input: TaxYearInput; template: Uint8Array; nrcTemplate: Uint8Array; paper: OhioW2PaperDetails }) {
  const { input, paper } = args;
  const { taxpayer, ohioPayments: payments, ohioResidency: residence } = input;
  const { primary } = taxpayer;
  const owner = residence?.owners[0];
  const copies = [paper, ...(paper.additionalCopies ?? [])];
  const balance = payments?.remainingTaxPayment.status === "expected_payment";
  const partYear = owner?.status === "part_year_resident";
  const ohioPeriod = owner?.periods.find(period => period.domicileState === "OH");
  const otherPeriods = owner?.periods.filter(period => period.domicileState !== "OH") ?? [];
  const otherState = otherPeriods[0]?.domicileState ?? "";
  // Spec #reciprocity-mover: a part-year resident whose other home was a reciprocity state deducts the Ohio pay earned while
  // living there on Schedule of Adjustments line 14 (booklet p.20), so that page is added after the IT 1040 when it is not 0.
  const reciprocityMove = partYear && OHIO_RECIPROCAL_STATES.has(otherState);
  const paCommuter = owner?.status === "nonresident" && otherState === "PA" && !!residence?.reciprocalWageSources
    && input.w2s.length === 1 && !input.form1099Int?.length;
  if (taxpayer.taxYear !== 2025 || taxpayer.filingStatus !== "single" || taxpayer.spouse || taxpayer.dependents.length
    || !input.w2s.length || input.w2s.length > 7
    || input.w2s.some(item => item.accountHolder !== "primary" || item.taxYear !== 2025 || !item.stateLocalSources)
    || input.standardDeductionFacts?.primaryCanBeClaimedAsDependent !== false || input.standardDeductionFacts.primaryDeathDate
    || !residence || residence.owners.length !== 1 || !owner || !(owner.status === "part_year_resident" || owner.status === "nonresident")
    || residence.residentCreditSources || residence.businessSources || (residence.reciprocalWageSources && !paCommuter)
    || otherPeriods.length !== 1 || !(isOhioNonreciprocalOtherState(otherState) || reciprocityMove || paCommuter)
    || (partYear ? !ohioPeriod || !input.ohioReturnHeaderSources : ohioPeriod || otherPeriods[0]?.from !== "2025-01-01" || otherPeriods[0]?.to !== "2025-12-31")
    || input.ohioSchoolDistrict || !payments || payments.returnKind !== "original"
    || payments.currentTiming.kind !== "expected" || payments.filingExtension.kind !== "none" || payments.paymentExtension.kind !== "none"
    || payments.paymentRows.length || !(payments.remainingTaxPayment.status === "no_remaining_tax" || balance)) {
    throw new Error("Complete the 2025 single part-year or nonresident Ohio wage return (one move, or a full year in one other state that is not a reciprocity state, or an eligible Pennsylvania commuter with confirmed reciprocal employment originals), current payment records and Ohio residence sources.");
  }
  const ssn = paper.ssn.trim().replaceAll("-", "");
  const phone = paper.telephone.trim().replace(/[ ()-]/gu, "");
  const name = [paper.firstName, paper.middleInitial].map(upper).filter(Boolean).join(" ");
  if (!paper.confirmed || !upper(paper.firstName) || !upper(paper.lastName) || !/^[A-Z]?$/u.test(upper(paper.middleInitial))
    || name !== upper(primary.firstName) || upper(paper.lastName) !== upper(primary.lastName)
    || !/^\d{9}$/u.test(ssn) || ssn !== primary.ssn.replaceAll("-", "")) {
    throw new Error("Confirm your original 2025 Ohio W-2 Copy 2 and match its employee boxes to the return.");
  }
  // Spec #copy-2: each Copy 2 shows box 1 and the Ohio row (boxes 15-17). A mover's Ohio row may be below box 1; any other
  // row must be the other state of residence. Only the Ohio row goes on the Schedule of Withholding. Spec #two-employers:
  // a W-2 with no Ohio row (an employer in the other state) has no Ohio Copy 2; it must carry only the other state's rows.
  const ohioW2s = input.w2s.filter(item => item.stateLocalSources?.stateRows.some(row => row.state === "OH"));
  if (!ohioW2s.length || ohioW2s.length !== copies.length || input.w2s.some(item => !ohioW2s.includes(item)
    && (!item.stateLocalSources || item.stateLocalSources.localRows.length || item.stateLocalSources.stateRows.some(row => row.state !== otherState)))) {
    throw new Error("Enter one Ohio W-2 Copy 2 for each W-2 with an Ohio row (boxes 15-17); a W-2 with no Ohio row may show only the other state.");
  }
  const ohioRows = [];
  for (const [index, copy] of copies.entries()) {
    const item = ohioW2s[index], sources = item?.stateLocalSources;
    const oh = sources?.stateRows.filter(row => row.state === "OH") ?? [];
    const row = oh[0];
    const copyEin = copy.employerEin.trim().replaceAll("-", "");
    if (!item || !sources || oh.length !== 1 || !row || sources.localRows.length || sources.stateRows.some(other => other.state !== "OH" && other.state !== otherState)
      || row.employerStateIDStatus !== "reported" || !/^\d{9}$/u.test(copyEin) || copyEin !== item.employer.ein.replaceAll("-", "")
      || !/^\d{8,9}$/u.test(copy.ohioEmployerID) || row.employerStateID !== copy.ohioEmployerID
      || ![copy.wages, copy.federalWithheld, copy.stateWages, copy.stateWithheld].every(amountText)
      || !d(copy.wages).eq(item.wages) || !d(copy.federalWithheld).eq(item.federalWithheld)
      || !d(copy.stateWages).eq(row.wages) || !d(copy.stateWithheld).eq(row.withheld)
      || d(row.wages).gt(item.wages) || !d(row.withheld).gt(0)) {
      throw new Error(`Confirm your original 2025 Ohio W-2 Copy 2 number ${index + 1} and match its employer, wage and Ohio boxes to the return.`);
    }
    ohioRows.push(row);
  }
  if (!upper(paper.street) || !upper(paper.city) || !domesticStates.has(upper(paper.state)) || !/^\d{5}$/u.test(paper.zip)
    || !/^\d{10}$/u.test(phone)) throw new Error("Confirm your current U.S. mailing address and telephone for the Ohio refund check.");

  for (const [index, item] of input.w2s.entries()) if (item.stateLocalSources) calculateW2StateLocalSources(input, index, item.stateLocalSources);
  const header = partYear ? calculateOhioReturnHeaderSource(input, input.ohioReturnHeaderSources) : undefined;
  if (partYear && header?.methodVersion !== "oh-2025-py-ordinary-header-v1") throw new Error("Confirm the Ohio residence records for the part of the year you lived in Ohio.");
  const federal = calculateFederalTax(input);
  const ohio = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal });
  const it = ohio.it1040, credits = ohio.scheduleOfCredits, nrc = ohio.nonresidentCreditResult, adjustments = ohio.scheduleOfAdjustments;
  // Line 14 is the only adjustment: the reciprocity-period Ohio pay, rounded once (spec state/oh-mover-reciprocity.yaml).
  // The canonical Ohio return above independently validates the commuter's employer, payroll, domicile and withholding.
  const totalWages = input.w2s.reduce((sum, item) => sum.plus(item.wages), d(0));
  const line14 = paCommuter ? roundDollar(totalWages) : ohioMoverReciprocity(residence)?.deduction ?? d(0);
  const adjustmentsOk = adjustments.line14_totalAdditions.isZero() && adjustments.line14_reciprocityWages.eq(line14)
    && adjustments.line47_totalDeductions.eq(line14) && it.line2b_deductions.eq(line14);
  const adjustmentsPage = !line14.isZero();
  const totalWithheld = ohioRows.reduce((sum, row) => sum.plus(roundDollar(d(row.withheld))), d(0));
  // Spec #credits: the exemption credit (line 9) and the IT NRC credit (line 38) only; line 40 = 10 + 38 = IT 1040 line 9.
  const creditsOk = credits.line10_totalFirstBatch.eq(credits.line9_exemptionCredit) && credits.line36_totalSecondBatch.isZero()
    && credits.line39_residentCredit.isZero() && !!nrc && credits.line38_nonresidentCredit.eq(nrc.line20)
    && credits.line40_totalNonrefundableCredits.eq(credits.line10_totalFirstBatch.plus(credits.line38_nonresidentCredit))
    && it.line9_nonrefundableCredits.eq(credits.line40_totalNonrefundableCredits);
  // Spec #nrc-wages: Section I has only compensation (line 1); Part B (10-15) is zero for wages-only part-year residents.
  const nrcOk = !!nrc && !nrc.fullResidentOnly && [nrc.line2, nrc.line3, nrc.line4, nrc.line5, nrc.line6, nrc.line7, nrc.line8,
    nrc.line10, nrc.line11, nrc.line12, nrc.line13, nrc.line14, nrc.line15].every(value => value.isZero())
    && nrc.line9.eq(nrc.line1) && nrc.line16.eq(it.line3_ohioAgi) && nrc.line1.lte(roundDollar(totalWages));
  const due = it.line13_totalLiability.minus(it.line14_ohioWithholding);
  const balanceOk = balance && payments.remainingTaxPayment.status === "expected_payment" && due.gt(1) && due.lte(500)
    && d(payments.remainingTaxPayment.amountAppliedToTax).eq(due) && it.line26_refund.isZero() && it.line22_totalAmountDue.eq(due);
  const noExchange = !balance && due.abs().lte(1) && it.line22_totalAmountDue.isZero() && it.line26_refund.isZero();
  const refundOk = !balance && it.line26_refund.gt(1) && it.line26_refund.eq(it.line14_ohioWithholding.minus(it.line13_totalLiability));
  if (paCommuter && (!refundOk || !it.line3_ohioAgi.isZero() || !it.line13_totalLiability.isZero() || !nrc?.line1.isZero()
    || !it.line26_refund.eq(totalWithheld))) throw new Error("Confirm the full Ohio withholding refund on the Pennsylvania commuter’s wage-only return.");
  if (!federal.agi.eq(totalWages) || !federal.adjustmentsToIncome.isZero() || !nrcOk || !creditsOk || !adjustmentsOk
    || ohio.sd100 || ohio.residentCredit || !it.line14_ohioWithholding.eq(totalWithheld) || !(refundOk || balanceOk || noExchange)
    || [it.line16_refundableCredits, it.line11_underpaymentPenalty, it.line12_useTax, it.line15_estimatedPayments,
      it.line18_amendedPriorOverpayment, it.line21_latePaymentInterest, it.line24_creditCarryforward, it.line25_donations].some(value => !value.isZero())) {
    if (balance && due.gt(500)) throw new Error("An Ohio balance above $500 needs the IT/SD 2210 interest penalty worksheet, which this paper return does not include.");
    throw new Error("This Ohio return needs another schedule, payment or refund choice before it can be printed.");
  }

  const template = Uint8Array.from(args.template), nrcTemplate = Uint8Array.from(args.nrcTemplate);
  if (bytesToHex(sha256(template)) !== ohio2025BundleHash) throw new Error("Unexpected final 2025 Ohio IT 1040 template revision.");
  if (bytesToHex(sha256(nrcTemplate)) !== ohio2025NrcHash) throw new Error("Unexpected final 2025 Ohio IT NRC template revision.");
  const bundle = await openOhioPaperTemplate(template, 13), nrcDoc = await openOhioPaperTemplate(nrcTemplate, 3);
  const write = await officialPaperTextWriter(bundle), writeNrc = await officialPaperTextWriter(nrcDoc);
  const values: Record<string, string> = {
    TP_FN: upper(paper.firstName), TP_MI: upper(paper.middleInitial), TP_LN: upper(paper.lastName), TP_SSN: ssn, TP_SSN1: ssn,
    ADDRESS1: upper(paper.street), ADDRESS2: upper(paper.apartment), CITY: upper(paper.city), STATE: upper(paper.state),
    ZIP: paper.zip, PHONE_NUM: phone, L4_EXEMPT: "1", PRIM_NON_RES_STATE: otherState,
    // Booklet printed page 15: a nonresident enters school district 9999; a part-year resident, the Ohio majority residence.
    ...(header ? { SD_NUM: header.header.schoolDistrictNumber, COUNTY: header.header.ohioCounty } : { SD_NUM: "9999" }),
    L7a: it.line7_taxableNonbusinessIncome.toFixed(0), SchedW_A: it.line14_ohioWithholding.toFixed(0),
  };
  for (const [index, copy] of copies.entries()) {
    const item = ohioW2s[index], row = ohioRows[index];
    if (!item || !row) continue;
    const line = `SchedW_B_L${index + 1}_`;
    Object.assign(values, { [`${line}PS`]: "P", [`${line}EIN`]: copy.employerEin.trim().replaceAll("-", ""), [`${line}OHID`]: copy.ohioEmployerID.slice(0, 8),
      [`${line}WAGE`]: roundDollar(d(item.wages)).toFixed(0), [`${line}FITW`]: roundDollar(d(item.federalWithheld)).toFixed(0),
      [`${line}OHWAGE`]: roundDollar(d(row.wages)).toFixed(0), [`${line}OHIT`]: roundDollar(d(row.withheld)).toFixed(0) });
  }
  Object.assign(values, ohioIdentified1040Amounts(it));
  for (const line of credits.lines) if (/^\d+$/u.test(line.line)) values[`SchedC_L${line.line}`] = line.value.toFixed(0);
  values.SchedC_L40 = credits.line40_totalNonrefundableCredits.toFixed(0);
  // Schedule of Adjustments: line 14 reciprocity wages and line 47 total deductions; other lines stay blank.
  if (adjustmentsPage) Object.assign(values, { SchedA_L14: line14.toFixed(0), SchedA_L47: line14.toFixed(0) });
  for (const [field, value] of Object.entries(values)) {
    // Some official fields have reversed bounds, including the primary SSN.
    for (const widget of bundle.getForm().getTextField(field).acroField.getWidgets()) {
      const { x, y, width, height } = widget.getRectangle();
      if (width < 0 || height < 0) widget.setRectangle({ x: Math.min(x, x + width), y: Math.min(y, y + height), width: Math.abs(width), height: Math.abs(height) });
    }
    write(field, value);
  }
  // IT NRC Section I (printed page 35): column A is the federal amount, column B the Ohio amount; Part B is for part-year
  // residents only; dates are the Ohio residence period (MM DD YY).
  const nrcDate = (value: string) => `${value.slice(5, 7)} ${value.slice(8, 10)} ${value.slice(2, 4)}`;
  const nrcValues: Record<string, string> = {
    ssn, "1a": roundDollar(totalWages).toFixed(0), "1b": nrc.line1.toFixed(0), "2a": "0", "2b": "0", "3a": "0", "3b": "0", "4a": "0", "4b": "0",
    "5b": "0", "6b": "0", "7b": "0", "8b": "0", "9b": nrc.line9.toFixed(0), "16b": nrc.line16.toFixed(0), "17b": nrc.line17.toFixed(0),
    "18b": nrc.line18.toFixed(0), "19": nrc.line19.toFixed(4).replace(/^0\./u, "."), "20": nrc.line20.toFixed(0),
    ...(partYear && ohioPeriod ? { "prim-start": nrcDate(ohioPeriod.from), "prim-end": nrcDate(ohioPeriod.to),
      "10a": "0", "10b": "0", "11a": "0", "11b": "0", "12a": "0", "12b": "0", "13a": "0", "13b": "0", "14a": "0", "14b": "0", "15b": "0" } : {}),
  };
  for (const [field, value] of Object.entries(nrcValues)) writeNrc(field, value);
  bundle.getForm().updateFieldAppearances(await bundle.embedFont(StandardFonts.Helvetica));
  nrcDoc.getForm().updateFieldAppearances(await nrcDoc.embedFont(StandardFonts.Helvetica));
  selectOhioStatus(bundle, "CHK_FILING_STATUS", "1");
  selectOhioStatus(bundle, "CHK_PRIM_RES", partYear ? "2" : "3");
  await flattenOhioTemplate(bundle, true);
  await flattenOhioTemplate(nrcDoc, false);
  const packet = await PDFDocument.create();
  // Booklet p.5 order: IT 1040, Schedule of Adjustments, Schedule of Credits, Schedule of Withholding, then the IT NRC.
  const bundlePages = adjustmentsPage ? [0, 1, 2, 3, 6, 7, 10, 11] : [0, 1, 6, 7, 10, 11];
  for (const page of await packet.copyPages(bundle, bundlePages)) packet.addPage(page);
  for (const page of await packet.copyPages(nrcDoc, [0])) packet.addPage(page);
  packet.setTitle(adjustmentsPage ? "2025 Ohio IT 1040, Schedule of Adjustments, Schedule of Credits, Schedule of Withholding and IT NRC"
    : "2025 Ohio IT 1040, Schedule of Credits, Schedule of Withholding and IT NRC");
  return { packet: await packet.save(), refund: it.line26_refund.toFixed(0), amountDue: balance ? it.line22_totalAmountDue.toFixed(0) : "0", pageCount: bundlePages.length + 1,
    residency: owner.status, otherState };
}
