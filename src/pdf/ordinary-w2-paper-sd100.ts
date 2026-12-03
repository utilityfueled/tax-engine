/** Spec: state/oh-w2-paper-extensions.yaml#resident-school-district-return. */
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import type { OhioResidentReturnResult } from "@/engine/state/oh-return.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { openOhioSchoolPaperTemplate } from "./mappings/2025/oh-school-paper-template.js";
import { fillOhioSchoolPaymentCoupon } from "./mappings/2025/oh-school-payment-coupon.js";
import { selectOhioStatus } from "./mappings/2025/oh-ordinary-paper-template.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import type { OhioW2PaperDetails } from "./ordinary-w2-paper-oh1040.js";

export async function renderOhioResidentSchoolPaper(input: TaxYearInput, ohio: OhioResidentReturnResult,
  paper: OhioW2PaperDetails, template: Uint8Array) {
  const sd = ohio.sd100, school = input.ohioSchoolDistrict, source = ohio.schoolDistrictSource;
  const header = input.ohioReturnHeaderSources;
  const district = sd?.districtDetails[0];
  if (!sd || !school || !source || !header || !district || sd.districtDetails.length !== 1 ||
      input.taxpayer.filingStatus !== "single" ||
      input.taxpayer.dependents.length || input.w2s.length > 2 || school.w2Sources.length !== input.w2s.length ||
      district.districtNumber !== header.finderOriginal.districtCode || !district.residencyFactor.eq(1) ||
      !sd.line1_ohioAgi.eq(ohio.it1040.line3_ohioAgi) || !sd.line4_exemptions.eq(ohio.it1040.line4_exemptions) ||
      school.payments.currentTiming.kind !== "expected" || school.payments.currentTiming.asOfDate !== header.asOfDate ||
      input.ohioPayments?.currentTiming.kind !== "expected" || school.payments.currentTiming.expectedDate !== input.ohioPayments.currentTiming.expectedDate ||
      school.payments.paymentRows.length || !sd.line20_creditCarryforward.isZero() ||
      !sd.line9_underpaymentPenalty.isZero() || !sd.line17_latePaymentInterest.isZero()) {
    throw new Error("Match the full-year school originals and both Ohio accounts before preparing the SD 100.");
  }
  const payment = school.payments.remainingTaxPayment, timing = school.payments.currentTiming;
  const balance = sd.line18_totalAmountDue, refund = sd.line21_refund;
  const due = source.methodVersion === "oh-2025-sd100-timely-balance-sources-v1" &&
    payment.status === "expected_payment" && payment.date === timing.expectedDate && timing.expectedDate <= "2026-04-15" &&
    balance.gt(1) && balance.lte(500) && sd.line16_taxDue.eq(balance) && d(payment.amountAppliedToTax).eq(balance) &&
    source.remainingTaxPayment?.outstandingTaxBalance.eq(balance) && source.remainingTaxPayment.actualPaymentApplied.isZero() &&
    sd.line10_totalLiability.minus(sd.line11_sdWithholding).eq(balance) && sd.line19_overpayment.isZero() && refund.isZero();
  const refundByCheck = source.methodVersion === "oh-2025-sd100-ordinary-sources-v1" && payment.status === "no_remaining_tax" &&
    balance.isZero() && sd.line16_taxDue.isZero() && refund.gt(1) && sd.line11_sdWithholding.minus(sd.line10_totalLiability).eq(refund);
  const exact = source.methodVersion === "oh-2025-sd100-ordinary-sources-v1" && payment.status === "no_remaining_tax" &&
    sd.line11_sdWithholding.gt(0) && sd.line11_sdWithholding.eq(sd.line10_totalLiability) &&
    sd.line15_netPayments.eq(sd.line10_totalLiability) && sd.line16_taxDue.isZero() && balance.isZero() &&
    sd.line19_overpayment.isZero() && refund.isZero();
  if (exact) {
    const credited = school.payments.account.currentOriginalReturnPaymentCredited;
    if (credited === undefined || !d(credited).isZero()) throw new Error("Confirm the school's actual original-payment credit, including a known zero.");
  }
  if (!due && !exact && !refundByCheck) throw new Error("Check the school refund election or the full timely district payment and its date.");
  const method = due ? paper.schoolPaymentMethod : undefined;
  if (due && method !== "paper-check" && method !== "electronic") throw new Error("Choose the payment method for your school district balance.");
  const doc = await openOhioSchoolPaperTemplate(template, method === "paper-check");
  const values: Record<string, string> = {
    TP_FN: paper.firstName.toUpperCase(), TP_MI: paper.middleInitial.trim().toUpperCase(), TP_LN: paper.lastName.toUpperCase(),
    TP_SSN: paper.ssn.replaceAll("-", ""), TP_SSN1: paper.ssn.replaceAll("-", ""), ADDRESS1: paper.street.toUpperCase(),
    ADDRESS2: paper.apartment.toUpperCase(), CITY: paper.city.toUpperCase(), STATE: paper.state.toUpperCase(), ZIP: paper.zip,
    COUNTY: header.countyOriginal.countyName.trim().slice(0, 4).toUpperCase(), PHONE_NUM: paper.telephone.replace(/[ ()-]/gu, ""),
    SD_NUM0: district.districtNumber, RES_END0: "12-31", day0: "365", res_factor0: "1.0000",
    L1: sd.line1_ohioAgi.toFixed(0), L3: sd.line3_magi.toFixed(0), L4: sd.line4_exemptions.toFixed(0),
    L5: sd.line5_magiLessExemptions.toFixed(0), L8: sd.line8_totalTaxAfterCredits.toFixed(0),
    L10: sd.line10_totalLiability.toFixed(0), L11: sd.line11_sdWithholding.toFixed(0), L14: sd.line13_totalPayments.toFixed(0),
    L16: sd.line15_netPayments.toFixed(0),
    ...(due || exact ? { L17: balance.toFixed(0), L19: balance.toFixed(0) } : { L20: sd.line19_overpayment.toFixed(0), L22: refund.toFixed(0) }),
    TotalWithholding: sd.line11_sdWithholding.toFixed(0),
  };
  const earned = district.taxType === "earned_income";
  const rate = district.rate.toFixed(4).slice(1);
  const rateField = doc.getForm().getTextField(earned ? "COLA37" : "COLA25");
  if (rateField.getMaxLength() !== 4) throw new Error("The official SD 100 rate field changed.");
  rateField.setMaxLength(5);
  if (earned) {
    const i = source.residentIncome;
    Object.assign(values, { L7: sd.line7_earnedIncomeTax.toFixed(0), COLASD2: district.districtNumber,
      COLA30: i.line29.toFixed(0), COLA31: i.line30.toFixed(0), COLA32: i.line31.toFixed(0),
      COLA35: i.line32.toFixed(0), COLA36: i.line33.toFixed(0), COLA37: rate,
      COLA38: district.grossTax.toFixed(0), COLA40: district.taxAfterCredits.toFixed(0), LINE41: sd.line7_earnedIncomeTax.toFixed(0) });
  } else {
    Object.assign(values, { L6: sd.line6_traditionalTax.toFixed(0), COLASD: district.districtNumber,
      COLA23: district.taxBase.toFixed(0), COLA24: sd.line5_magiLessExemptions.toFixed(0), COLA25: rate,
      COLA26: district.grossTax.toFixed(0), COLA28: district.taxAfterCredits.toFixed(0), LINE29: sd.line6_traditionalTax.toFixed(0) });
  }
  let count = 0;
  let withheld = d(0);
  for (const employer of school.w2Sources) {
    const w2 = input.w2s[employer.w2Index];
    const state = w2?.stateLocalSources?.stateRows[0];
    if (!w2 || !state?.employerStateID) throw new Error("Check the school withholding employer and Ohio ID on each W-2.");
    for (const declared of employer.localRows) {
      const row = w2.stateLocalSources?.localRows.find(local => local.printedRow === declared.printedRow);
      if (!row || declared.classification !== "school_district" || declared.districtCode !== district.districtNumber)
        throw new Error("The school paper return requires the residence district on each reported school withholding row.");
      if (d(row.withheld).isZero()) continue;
      const prefix = 'SchedW_B_L' + (++count) + '_';
      if (count > 5) throw new Error("School district withholding requires a continuation schedule.");
      for (const [box, value] of Object.entries({ PS: "P", SD: district.districtNumber, EIN: w2.employer.ein.replaceAll("-", ""),
        WAGE: roundDollar(d(w2.wages)).toFixed(0), FITW: roundDollar(d(w2.federalWithheld)).toFixed(0), OHID: state.employerStateID.slice(0, 8),
        OHWAGE: roundDollar(d(row.wages)).toFixed(0), OHIT: roundDollar(d(row.withheld)).toFixed(0) })) values[prefix + box] = value;
      withheld = withheld.plus(roundDollar(d(row.withheld)));
    }
  }
  if (!count || !withheld.eq(sd.line11_sdWithholding)) throw new Error("Check every SD withholding row against school line 11.");
  const write = await officialPaperTextWriter(doc);
  for (const [key, value] of Object.entries(values)) {
    for (const widget of doc.getForm().getTextField(key).acroField.getWidgets()) {
      const {x, y, width, height} = widget.getRectangle();
      if (width < 0 || height < 0) widget.setRectangle({ x: Math.min(x, x + width), y: Math.min(y, y + height), width: Math.abs(width), height: Math.abs(height) });
    }
    write(key, value);
  }
  if (method === "paper-check") fillOhioSchoolPaymentCoupon(doc, paper, district.districtNumber, balance.toFixed(2), timing.asOfDate, write);
  doc.getForm().updateFieldAppearances(await doc.embedFont(StandardFonts.Helvetica));
  selectOhioStatus(doc, "CHK_FILING_STATUS", "1");
  selectOhioStatus(doc, "PRIMARY_CHK0", "1");
  doc.getForm().flatten({ updateFieldAppearances: false });
  const packet = await PDFDocument.create();
  for (const page of await packet.copyPages(doc, method === "paper-check" ? [0, 1, 2, 3, 4] : [0, 1, 2, 3])) {
    page.node.delete(PDFName.of("Annots")); page.node.delete(PDFName.of("AA")); packet.addPage(page);
  }
  packet.setTitle("2025 Ohio SD 100 and Schedule of School District Withholding");
  return { packet: await packet.save(), refund: refund.toFixed(0), amountDue: balance.toFixed(0), paymentMethod: method };
}
